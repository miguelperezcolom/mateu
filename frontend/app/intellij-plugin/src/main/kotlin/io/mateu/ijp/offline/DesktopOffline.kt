package io.mateu.ijp.offline

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.mateu.ijp.api.MateuApiClient
import java.io.File
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * Whether the backend is reachable — our own traffic is the evidence (a success = reachable, a
 * connection failure = not), and while it is not, a probe every [probeSeconds] asks again (any HTTP
 * answer at all counts). The way back fires [onBack]: the sync trigger "connection back".
 */
class Connectivity(private val baseUrl: String, private val probeSeconds: Long = 15) {
    @Volatile var online: Boolean = true
        private set
    private val listeners = CopyOnWriteArrayList<(Boolean) -> Unit>()
    private val scheduler = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "mateu-offline-probe").apply { isDaemon = true } }
    private var probe: ScheduledFuture<*>? = null
    private val http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build()

    fun subscribe(listener: (Boolean) -> Unit) { listeners += listener }

    fun reachable() = change(true)
    fun unreachable() = change(false)

    @Synchronized
    private fun change(now: Boolean) {
        if (online == now) return
        online = now
        if (!now) probe = scheduler.scheduleWithFixedDelay({ if (probeOnce()) reachable() }, probeSeconds, probeSeconds, TimeUnit.SECONDS)
        else { probe?.cancel(false); probe = null }
        listeners.forEach { runCatching { it(now) } }
    }

    /** Any answer from the backend's root counts as reachable. */
    fun probeOnce(): Boolean = runCatching {
        http.send(HttpRequest.newBuilder(URI.create(baseUrl.trimEnd('/') + "/")).timeout(Duration.ofSeconds(5)).GET().build(), HttpResponse.BodyHandlers.discarding())
        true
    }.getOrDefault(false)

    fun dispose() = scheduler.shutdownNow()
}

/**
 * The desktop's offline operation for ONE AppSession: the [OfflineSession] of its UI and owner, wired to
 * the plugin's HTTP client. [MateuApiClient.runAction] hands every Mateu request to [via], which does
 * what React Native's `viaOffline` does: the server is asked first; a route a pack covers is answered
 * HERE when the connection is known to be down, or when the request fails as offline / timeout.
 */
class DesktopOffline(
    private val api: MateuApiClient,
    private val mapper: ObjectMapper,
    uiKey: String,
    owner: String,
    private val currentOwner: () -> String?,
    databases: OfflineDatabases,
    locale: () -> java.util.Locale?,
    notify: (String, String) -> Unit,
    filesDir: File,
    val connectivity: Connectivity = Connectivity(api.baseUrl),
) : OfflineGate {
    /** Only ever with a token of the person this copy belongs to (see [MateuApiClient.runActionWithHeaders]). */
    val asOwner: (String?) -> Boolean = { token -> ownerOf(token, api.tokenProvider.sessionScope(), api.tokenProvider::personOf) == owner }

    private val local = LocalFileBytes(File(filesDir, "files"))

    val session = OfflineSession(OfflineSession.Ports(
        uiId = uiKey, owner = owner,
        openStore = { create -> databases.open(uiKey, owner, create) },
        call = { app, actionId, parameters, headers -> toMap(api.runActionWithHeaders(app.route, "", actionId, app.serverSideType, "mateu-offline", emptyMap(), emptyMap(), parameters, headers, asOwner)) },
        sendAction = { action, headers -> sendQueued(action, headers) },
        currentOwner = currentOwner,
        online = { connectivity.online },
        locale = locale,
        notify = notify,
        files = DesktopFilesPort(api, local, asOwner),
        keepFilesLocally = local::keep,
    ))

    init {
        connectivity.subscribe { online -> if (online) session.syncLater() }
    }

    @Suppress("UNCHECKED_CAST")
    private fun toMap(node: JsonNode): Row = mapper.convertValue(node, Map::class.java) as Row

    private fun toNode(map: Row): JsonNode = mapper.valueToTree(map)

    private fun sendQueued(action: Row, headers: Map<String, String>): Row = toMap(api.runActionWithHeaders(
        action.str("route"), action.str("consumedRoute") ?: "", action.str("actionId"), action.str("serverSideType"),
        action.str("initiatorComponentId"), action["componentState"].asRow().orEmpty(), emptyMap(), action["parameters"].asRow().orEmpty(), headers, asOwner,
    ))

    /** A catalogue REST source call (a YAML page): answered here when a dataset binds it and the connection is down. */
    fun interceptRest(call: RestSources.Call, online: () -> JsonNode): JsonNode {
        if (!session.active) return online()
        val out = session.interceptRest(call) { mapper.convertValue(online(), Any::class.java) }
        return mapper.valueToTree(out) ?: com.fasterxml.jackson.databind.node.NullNode.instance
    }

    /** Keeps a queued action in the log (see [OfflineSession.enqueueAction]). */
    fun enqueueAction(request: Row, key: String, label: String): Boolean = session.enqueueAction(request, key, label)

    /** Picks an earlier activation up (its database exists): this UI opens offline from its first screen. */
    fun resume(): Boolean = session.resume()

    /** Where a request meets offline operation (MateuApiClient.runAction calls it). */
    override fun via(rq: OfflineSession.Request, send: () -> JsonNode): JsonNode {
        // the sync's own requests go to the server as they are
        if (rq.actionId.startsWith("_offline-") && rq.actionId != Conflicts.RESOLVE_ACTION) return send()
        val covered = session.covers(rq)
        if (rq.actionId == Conflicts.RESOLVE_ACTION && covered) localAnswer(rq)?.let { return it }
        if (covered && !connectivity.online) localAnswer(rq)?.let { return it }
        // an `offline = QUEUE` action with the connection known to be down: kept at once (AppContext
        // files it in the log), without waiting for the network to fail
        if (rq.queueable && !connectivity.online && session.active) throw java.io.IOException("offline: the action is kept for later")
        val increment = try {
            send().also { connectivity.reachable() }
        } catch (e: Exception) {
            val kind = Failures.classify(e).kind
            if (kind == "offline" || kind == "timeout") {
                connectivity.unreachable()
                if (covered) localAnswer(rq)?.let { return it }
            }
            throw e
        }
        if (!session.active && !declaresOffline(increment)) return increment
        if (session.active && !covered) return increment
        // somebody else signed in while it was on its way: their answer isn't for this person's copy
        if (runCatching(currentOwner).getOrNull() != session.owner) return increment
        return runCatching { toNode(session.observe(rq, toMap(increment))) }
            .onFailure { println("[Mateu] offline: an answer could not be observed (${it.javaClass.simpleName}: ${it.message?.take(200)})") }
            .getOrDefault(increment)
    }

    private fun localAnswer(rq: OfflineSession.Request): JsonNode? =
        runCatching { session.answer(rq) }.onFailure { println("[Mateu] offline: local answer failed (${it.javaClass.simpleName})") }
            .getOrNull()?.let { toNode(withoutUploadTickets(it)) }

    /**
     * A template answered here carries the upload tickets the server issued when it built the pack (long
     * expired, and unusable offline anyway): without them a file field keeps the file IN the value (a data
     * URI), which the session moves to a local file ([LocalFileBytes.keep]) and the sync uploads.
     */
    @Suppress("UNCHECKED_CAST")
    private fun withoutUploadTickets(answer: Row): Row {
        fun walk(n: Any?) {
            when (n) {
                is List<*> -> n.forEach(::walk)
                is MutableMap<*, *> -> {
                    (n["attributes"] as? MutableMap<String, Any?>)?.let { a ->
                        if (a.containsKey("uploadTicket")) { a.remove("uploadTicket"); a.remove("uploadUrl"); a.remove("uploadDirect") }
                    }
                    n.values.forEach(::walk)
                }
            }
        }
        walk(answer)
        return answer
    }

    fun dispose() {
        session.close()
    }

    companion object {
        private val JSON = ObjectMapper()

        /** Is the answer an App that declares offline data? (cheap: no conversion of other answers) */
        fun declaresOffline(increment: JsonNode): Boolean =
            increment.path("fragments").any { f -> f.path("component").path("metadata").let { it.path("type").asText() == "App" && it.path("offline").asBoolean(false) } }

        /** The person a JWT names — a digest of its iss + sub + tenant; null for any other token. Never verified
         *  here: the server verifies it, this only partitions the device's data. */
        fun personOfJwt(token: String?): String? {
            val claims = token?.split('.')?.takeIf { it.size == 3 }?.let {
                runCatching { JSON.readValue(Base64.getUrlDecoder().decode(it[1].trimEnd('=')), Map::class.java) }.getOrNull()
            } ?: return null
            val sub = claims["sub"]?.toString() ?: return null
            val tenant = (claims["tid"] ?: claims["tenant"] ?: claims["tenant_id"] ?: "").toString()
            return OfflineDatabases.digest("${claims["iss"] ?: ""}|$sub|$tenant")
        }

        /**
         * The owner a database belongs to: the person the access token names, else the one its sign-in's id
         * token named ([personOf]). A token that names nobody → null: online only, as on the web (webOwner.ts),
         * since a copy that can't be matched to a person could be shown or sent as somebody else. No sign-in
         * configured and no token → "anonymous"; a token all the same (sign-in was configured with the UI
         * open) → null, nobody this copy knows.
         */
        fun ownerOf(token: String?, scope: String?, personOf: (String) -> String? = { null }): String? {
            if (scope == null) return if (token.isNullOrBlank()) ANONYMOUS else null
            if (token.isNullOrBlank()) return null
            return personOfJwt(token) ?: personOf(token)
        }

        /** A token typed in by hand that names nobody: it is a sign-in of its own, the same one when typed again. */
        fun ownerOfTypedToken(token: String) = OfflineDatabases.digest("token|$token")

        const val ANONYMOUS = "anonymous"

        /** The copy everybody whose token names nobody shared up to 3.3.3: nobody's now ([NobodysChanges]). */
        fun sharedOwner(scope: String) = OfflineDatabases.digest("scope|$scope")
    }
}

/**
 * Who is signed in to a UI with sign-in, by its token; and the last one seen, for when there is no token
 * (offline it can't be renewed).
 */
class SignedInOwner(
    private val tokens: io.mateu.ijp.api.TokenProvider,
    private val scope: String,
    private val isSignedIn: () -> Boolean,
    private val read: () -> String?,
    private val write: (String?) -> Unit,
) {
    /** everybody whose token this open UI has seen ("?" = a token that names nobody) */
    private val seen = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()

    private fun ownerOf(token: String?): String? {
        val owner = DesktopOffline.ownerOf(token, scope, tokens::personOf)
        if (owner != null || token != null) seen += owner ?: "?"
        // a token that names nobody: whoever was here before is not the one signed in now
        if ((owner != null || token != null) && read() != owner) write(owner)
        return owner
    }

    fun held(): String? = ownerOf(tokens.heldToken())

    /** Whether the UI has only ever been [person]'s (null = somebody no token names): what it shows may stay. */
    fun onlyOf(person: String?): Boolean = seen.all { it == person }

    /** Nobody signed in has used it yet. */
    val unused: Boolean get() = seen.isEmpty()

    /** Whoever was seen last. */
    fun last(): String? = read()

    fun find(): String? {
        // signed out: nobody — the database stays locked until the same person signs in
        if (!isSignedIn()) return null
        val token = try { tokens.accessToken() } catch (e: io.mateu.ijp.api.PersonChangedException) { return null } catch (e: Exception) { null }
        if (token != null) return ownerOf(token)
        // with no connection: their copy opens all the same, so the UI has been theirs
        return read()?.takeIf { it != DesktopOffline.sharedOwner(scope) }?.also { seen += it }
    }
}

/**
 * The changes on this computer that can't be tied to anybody: made with no sign-in, before it was set up, or
 * in the copy everybody whose token names nobody shared up to 3.3.3. Whoever signs in is told only how many
 * there are and may discard them: nobody can check whose they are, so they are not shown, given or sent.
 */
class NobodysChanges(private val databases: OfflineDatabases, private val uiKey: String, scopes: Collection<String>, private val filesDirOf: (owner: String) -> File) {
    private val owners = listOf(DesktopOffline.ANONYMOUS) + scopes.map(DesktopOffline::sharedOwner)
    private var found: Map<String, List<String>>? = null

    private fun <T> open(owner: String, use: (OfflineSession) -> T): T? {
        if (!databases.fileOf(uiKey, owner).exists()) return null
        val files = LocalFileBytes(File(filesDirOf(owner), "files"))
        val session = OfflineSession(OfflineSession.Ports(
            uiId = uiKey, owner = owner,
            openStore = { databases.open(uiKey, owner, create = false) },
            call = { _, _, _, _ -> throw TransportException(401, "HTTP 401: not the owner") },
            currentOwner = { null }, online = { false },
            files = object : OfflineFiles.Port {
                override fun upload(localRef: String, ticket: UploadTicket): String = throw TransportException(401, "HTTP 401: not the owner")
                override fun release(localRef: String) = files.remove(OfflineFiles.parseLocalFileRef(localRef)?.id)
            },
        ))
        return try { session.resume(); use(session) } finally { session.close() }
    }

    /** How many, counted once: nobody adds to them while a UI with sign-in is open. Off the EDT. */
    @Synchronized
    fun count(): Int = (found ?: owners.associateWith { owner -> open(owner) { s -> s.entries().map { it.changeId } }.orEmpty() }
        .also { found = it }).values.sumOf { it.size }

    /** Discards the ones [count] told about, and only those. */
    @Synchronized
    fun discard() {
        found.orEmpty().forEach { (owner, ids) -> if (ids.isNotEmpty()) open(owner) { s -> ids.forEach(s::discard) } }
        found = null
    }
}

/**
 * Who is signed in, read on every request. A token at hand says it at once, so another person's sign-in
 * and a sign-out count from the next request. Only the answer without a token is kept for a few seconds:
 * finding it asks the provider for a new one.
 */
class OwnerCache(
    private val held: () -> String?,
    private val now: () -> Long = System::currentTimeMillis,
    private val compute: () -> String?,
) {
    private class Answer(val value: String?, val at: Long)

    @Volatile private var answer: Answer? = null
    @Volatile private var signOuts = 0

    fun get(): String? {
        runCatching(held).getOrNull()?.let { answer = null; return it }
        val time = now()
        answer?.takeIf { time - it.at <= 5_000 }?.let { return it.value }
        val before = signOuts
        val value = runCatching(compute).getOrNull()
        synchronized(this) {
            // somebody signed out while it was being found: it is of the session before
            if (signOuts != before) return null
            answer = Answer(value, time)
        }
        return value
    }

    /** Signing out. */
    fun clear() = synchronized(this) { signOuts++; answer = null }
}

/** Where a Mateu request meets offline operation ([MateuApiClient.offline]). */
fun interface OfflineGate {
    fun via(rq: OfflineSession.Request, send: () -> JsonNode): JsonNode
}

/**
 * The offline operation of an AppSession across sign-ins: one [DesktopOffline] per OWNER, made when a
 * person is known and closed (its database locked, left on disk) when nobody or someone else is —
 * signing in after the app opened, signing out and another person signing in all just work. The
 * owner is read on every request ([owner]: cheap, a token's claims).
 */
class OwnerBoundOffline(
    private val owner: () -> String?,
    private val make: (owner: String, connectivity: Connectivity) -> DesktopOffline,
    val connectivity: Connectivity,
    /** Signing out: whoever [owner] remembers without a token is forgotten. */
    private val forgetOwner: () -> Unit = {},
    /** Signed out, but the data to delete at sign-out could not be deleted. */
    private val onNotWiped: () -> Unit = {},
    /** What nobody can be tied to, told to whoever is signed in; null for a UI with no sign-in. */
    val nobodys: NobodysChanges? = null,
    /** Whether whoever is signed in now is the only one this open UI has been used by. */
    val stillTheirs: () -> Boolean = { true },
    /** Whether somebody is signed in whom no token names. */
    private val namesNobody: () -> Boolean = { false },
    private val onNameless: () -> Unit = {},
) : OfflineGate {
    @Volatile var current: DesktopOffline? = null
        private set
    private val listeners = CopyOnWriteArrayList<(DesktopOffline?) -> Unit>()
    @Volatile private var disposed = false

    /** The UI has offline data and there is no copy, because the sign-in doesn't say who it is of. */
    @Volatile var nameless = false
        private set

    fun subscribe(listener: (DesktopOffline?) -> Unit): () -> Unit {
        listeners += listener
        listener(current)
        return { listeners -= listener }
    }

    /** The offline operation of whoever is signed in now (opening / closing as the person changes). */
    @Synchronized
    fun refresh(): DesktopOffline? {
        if (disposed) return null
        val now = runCatching(owner).getOrNull()
        val cur = current
        if (cur != null && cur.session.owner == now) return cur
        cur?.dispose()
        current = now?.let { make(it, connectivity) }?.also { it.resume() }
        listeners.forEach { runCatching { it(current) } }
        return current
    }

    override fun via(rq: OfflineSession.Request, send: () -> JsonNode): JsonNode {
        val offline = refresh()
        if (offline != null) { nameless = false; return offline.via(rq, send) }
        return send().also { if (DesktopOffline.declaresOffline(it) && namesNobody()) { nameless = true; onNameless() } }
    }

    /** Whether whoever is signed in now works offline (an `offline = QUEUE` action can be kept). */
    fun canQueue(): Boolean = refresh()?.session?.status?.active == true

    /** Keeps an `offline = QUEUE` action that could not reach the server; false = not kept. */
    fun enqueueAction(request: Row, key: String, label: String): Boolean =
        refresh()?.enqueueAction(request, key, label) ?: false

    /** [MateuApiClient.restInterceptor]: the current person's offline operation, if any. */
    fun interceptRest(call: RestSources.Call, online: () -> JsonNode): JsonNode =
        refresh()?.interceptRest(call, online) ?: online()

    /**
     * Sign-out: the `wipeOnSignOut` datasets go, the database is closed (locked until the same person is
     * back) and [endSession] drops the tokens. One step for [refresh]: in between it would open the copy again.
     */
    @Synchronized
    fun signOut(endSession: () -> Unit = {}) {
        // whatever happens to the copy, the session ends
        val wiped = current?.let { copy -> runCatching { copy.session.signOut() }.getOrDefault(false) } ?: true
        current = null
        try { endSession() } finally {
            forgetOwner()
            if (!wiped) onNotWiped()
        }
        listeners.forEach { runCatching { it(null) } }
    }

    @Synchronized
    fun dispose() {
        disposed = true
        current?.dispose()
        current = null
        connectivity.dispose()
    }
}

/** The bytes of files chosen offline, one file per id, in the UI's offline folder. */
class LocalFileBytes(private val dir: File) {
    private fun safe(id: String?) = id?.takeIf { Regex("^[A-Za-z0-9._-]{1,128}$").matches(it) }

    fun write(id: String, bytes: ByteArray) { dir.mkdirs(); File(dir, safe(id)!!).writeBytes(bytes) }
    fun file(id: String?): File? = safe(id)?.let { File(dir, it) }?.takeIf { it.isFile }
    fun remove(id: String?) { safe(id)?.let { File(dir, it).delete() } }

    /** Every data URI in a file field becomes a local reference (the bytes go to [dir]). */
    fun keep(record: Row, fileFields: List<String>, newId: () -> String): Row {
        var out = record
        for (field in fileFields) {
            val value = record[field] as? String ?: continue
            val m = Regex("^data:([^;,]*)(;[^,]*)?,(.*)$", RegexOption.DOT_MATCHES_ALL).find(value) ?: continue
            val type = m.groupValues[1].ifBlank { "application/octet-stream" }
            val bytes = if (m.groupValues[2].contains(";base64", true)) Base64.getMimeDecoder().decode(m.groupValues[3])
            else java.net.URLDecoder.decode(m.groupValues[3], Charsets.UTF_8).toByteArray()
            val id = newId().replace(Regex("[^A-Za-z0-9._-]"), "")
            write(id, bytes)
            val ext = type.substringAfter('/').substringBefore('+').substringBefore(';').let { if (it == "jpeg") "jpg" else it.replace(Regex("[^a-zA-Z0-9]"), "").ifBlank { "bin" } }
            out = LinkedHashMap(out).apply { put(field, OfflineFiles.localFileRef(OfflineFiles.LocalFile(id, "$field.$ext", type, bytes.size.toLong()))) }
        }
        return out
    }
}

/** The engine's upload port on the desktop: the plugin's own [io.mateu.ijp.ui.FileUploader]. */
class DesktopFilesPort(
    private val api: MateuApiClient,
    private val bytes: LocalFileBytes,
    private val mayGoWith: (token: String?) -> Boolean = { true },
) : OfflineFiles.Port {
    override fun upload(localRef: String, ticket: UploadTicket): String {
        val ref = OfflineFiles.parseLocalFileRef(localRef) ?: throw TransportException(400, OfflineFiles.FILE_NOT_UPLOADED, OfflineFiles.FILE_NOT_UPLOADED)
        val file = bytes.file(ref.id) ?: throw TransportException(400, OfflineFiles.FILE_NOT_UPLOADED, OfflineFiles.FILE_NOT_UPLOADED)
        val config = io.mateu.ijp.ui.FileUploads.Config(uploadUrl = ticket.uploadUrl, uploadTicket = ticket.ticket, uploadDirect = ticket.direct, maxBytes = ticket.maxBytes)
        try {
            return io.mateu.ijp.ui.FileUploader(api.baseUrl, ::credentials)
                .upload(config, file.toPath(), ref.name ?: ref.id, ref.type, ref.size ?: file.length())
        } catch (e: io.mateu.ijp.ui.UploadException) {
            // never reached the server: a connection failure (the run waits), else the server's refusal
            if (e.status == 0) throw java.io.IOException("upload: no answer", e)
            throw TransportException(e.status, e.message ?: OfflineFiles.FILE_NOT_UPLOADED, e.message)
        }
    }

    private fun credentials(url: String): Map<String, String> {
        val token = api.tokenProvider.accessToken()
        if (!mayGoWith(token)) throw TransportException(401, "HTTP 401: not the owner")
        return api.credentialHeaders(url, token)
    }

    override fun release(localRef: String) = bytes.remove(OfflineFiles.parseLocalFileRef(localRef)?.id)
}
