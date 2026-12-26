package io.mateu.ijp.api

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/**
 * HTTP client for the Mateu sync endpoint. Framework-neutral port of the JavaFX renderer's client
 * (`frontend/app/javafx/.../api/MateuApiClient.java`): plain `java.net.http.HttpClient` + Jackson,
 * parsing the `UIIncrementDto` as an untyped [JsonNode] tree.
 *
 * Wire contract: `POST {baseUrl}/mateu/v3/sync/{route|_no_route}` with a JSON body of
 * `{route, consumedRoute, actionId, serverSideType, initiatorComponentId, componentState, appState,
 * parameters}` and header `X-Session-Id` (+ `Authorization: Bearer …` when [tokenProvider] has a token)
 * — both only when the target is trusted with them ([CredentialScope]).
 *
 * A 401 is answered ONCE: first the [tokenProvider] (refresh / sign in), then the legacy
 * [SessionGuard] hook; when either produces new credentials the request is REBUILT (so it carries the
 * new token) and retried a single time.
 */
class MateuApiClient(
    val baseUrl: String,
    private val sessionId: String,
    private val mapper: ObjectMapper = ObjectMapper(),
    /** Credentials: a Bearer token is sent on every Mateu call when the provider has one. */
    var tokenProvider: TokenProvider = TokenProvider.NONE,
    /** Whether a request to a url may carry the credentials (see [CredentialScope]); by default only
     *  this client's own backend. */
    private val credentialsFor: (String) -> Boolean = CredentialScope(baseUrl)::mayCarryCredentials,
    /** The deployment-skew baselines ([BuildSkew]); the IDE session's shared one by default. */
    private val skew: BuildSkew = BuildSkew.SHARED,
) {
    /** Host hook: the backend was redeployed ([BuildSkew.Notice.UPDATED], once) or a refusal came
     *  from a screen an older deployment built ([BuildSkew.Notice.STALE]). Called on the request's thread. */
    var onBuildNotice: ((BuildSkew.Notice) -> Unit)? = null

    /** True when a request to [url] (this client's backend by default) may carry the credentials. */
    fun carriesCredentials(url: String = baseUrl): Boolean = credentialsFor(url)

    /** The credential headers (`X-Session-Id`, `Authorization`) a request to [url] carries — none
     *  when [url] is not trusted with them (an island or a chat a remote answer named). */
    fun credentialHeaders(url: String = baseUrl, token: String? = tokenProvider.accessToken()): Map<String, String> {
        if (!carriesCredentials(url)) return emptyMap()
        val headers = linkedMapOf("X-Session-Id" to sessionId)
        bearer(token)?.let { headers["Authorization"] = it }
        return headers
    }

    /**
     * A request to [url] came back 401 with [refusedToken]: the ONE re-authentication chance every
     * Mateu call gets — the [tokenProvider] (refresh / sign in), then the legacy [SessionGuard] hook.
     * True when the caller should retry once (with freshly built credential headers). Never for a url
     * not trusted with the credentials: an anonymous endpoint's 401 is not ours to fix.
     */
    fun reauthenticate(url: String, refusedToken: String?): Boolean =
        carriesCredentials(url) && (tokenProvider.onUnauthorized(refusedToken) || SessionGuard.handleSessionExpired())

    /** Host hook: told ONCE when the server's `wireVersion` is another major (see [WireVersion]). */
    var onWireMismatch: ((String) -> Unit)? = null

    @Volatile private var wireReported = false

    private val http: HttpClient = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(30))
        .build()

    fun runAction(
        route: String?,
        consumedRoute: String?,
        actionId: String?,
        serverSideType: String?,
        initiatorComponentId: String?,
        componentState: Map<String, Any?>,
        appState: Map<String, Any?>,
        parameters: Map<String, Any?>,
        /** `MicroFrontend.chrome` of the island asking (NONE / COMPACT / PAGE), else null: the
         *  remote's server then sends no window commands ([io.mateu.ijp.state.EmbeddedChrome]). */
        embeddedChrome: String? = null,
        /** Where the action came from ([ActionOrigin]): the request's `origin`. */
        origin: ActionOrigin? = null,
        /** An `@Action(offline = QUEUE)` call: its first attempt already carries the key a queued retry
         *  would send, so an answer lost on the way never applies the change twice. */
        idempotencyKey: String? = null,
        /** The step-up proof the server issued for this very request ([StepUp]). */
        stepUpProof: String? = null,
        /** Whether the request may go with a token ([runActionWithHeaders]). */
        mayGoWith: ((token: String?) -> Boolean)? = null,
    ): JsonNode {
        // before offline operation too: it would keep the change in the copy of whoever is signed in now
        tokenProvider.requireSamePerson()
        val answer = runActionOnce(route, consumedRoute, actionId, serverSideType, initiatorComponentId, componentState, appState,
            parameters, embeddedChrome, origin, idempotencyKey, stepUpProof, mayGoWith)
        // a @StepUp action the server held: the user confirms who they are and the SAME request is
        // repeated with the proof the server issued ([StepUp])
        val challenge = StepUp.challengeOf(answer) ?: return answer
        val ask = StepUp.asker ?: return answer
        if (stepUpProof != null) return answer
        // no proof means two things: the user closed the question, or no attempt was accepted
        var cancelled = false
        val proof = StepUp.confirm(challenge, { c, error -> ask(c, error).also { if (it == null) cancelled = true } }, { response ->
            StepUp.verdictOf(post(route, consumedRoute, StepUp.VERIFY_ACTION, serverSideType, initiatorComponentId, componentState,
                appState, mapOf("challenge" to challenge.challenge, "response" to response), embeddedChrome, origin = origin))
        }, StepUp.texts(io.mateu.ijp.ui.MoneyValues.uiLocale()).failed) ?: return StepUp.unconfirmed(answer, cancelled)
        return runAction(route, consumedRoute, actionId, serverSideType, initiatorComponentId, componentState, appState, parameters,
            embeddedChrome, origin, idempotencyKey, proof, mayGoWith)
    }

    private fun runActionOnce(
        route: String?,
        consumedRoute: String?,
        actionId: String?,
        serverSideType: String?,
        initiatorComponentId: String?,
        componentState: Map<String, Any?>,
        appState: Map<String, Any?>,
        parameters: Map<String, Any?>,
        embeddedChrome: String?,
        origin: ActionOrigin?,
        idempotencyKey: String?,
        stepUpProof: String?,
        mayGoWith: ((token: String?) -> Boolean)?,
    ): JsonNode {
        val headers = buildMap {
            idempotencyKey?.let { put("Idempotency-Key", it) }
            stepUpProof?.let { put(StepUp.HEADER, it) }
        }
        // A static bundle answers the LOADS, as on the web; an ACTION goes on to the server (a hybrid
        // site has one) — a host that only serves files has none, and that is what the user reads.
        val local = bundle
        if (local != null) {
            if (actionId.isNullOrEmpty()) local.answer(route, consumedRoute)?.let { return it }
            try {
                return post(route, consumedRoute, actionId, serverSideType, initiatorComponentId, componentState, appState, parameters, embeddedChrome, headers, origin = origin, mayGoWith = mayGoWith)
            } catch (e: NoServerException) {
                throw RuntimeException(
                    if (actionId.isNullOrEmpty()) "Not found: ${route?.ifEmpty { "/" } ?: "/"}"
                    else "This UI has no server: \"$actionId\" cannot run here.",
                )
            }
        }
        val gate = offline ?: return post(route, consumedRoute, actionId, serverSideType, initiatorComponentId, componentState, appState, parameters, embeddedChrome, headers, origin = origin, mayGoWith = mayGoWith)
        // offline operation (io.mateu.ijp.offline): the server first; a route a pack covers is answered
        // on this computer when the connection is down or the request fails as offline / timeout
        val rq = io.mateu.ijp.offline.OfflineSession.Request(
            route ?: "", consumedRoute ?: "", actionId ?: "", serverSideType, initiatorComponentId ?: "", componentState, parameters,
            queueable = idempotencyKey != null,
        )
        return gate.via(rq) { post(route, consumedRoute, actionId, serverSideType, initiatorComponentId, componentState, appState, parameters, embeddedChrome, headers, origin = origin, mayGoWith = mayGoWith) }
    }

    /**
     * Every call of a catalogue REST source (a YAML page's rows, record, writes) passes here: offline
     * operation answers the ones a dataset binds from this computer when the connection is down
     * (design/offline/protocol.md §7); null = straight to [online].
     */
    @Volatile var restInterceptor: ((io.mateu.ijp.offline.RestSources.Call, () -> JsonNode) -> JsonNode)? = null

    fun interceptRest(call: io.mateu.ijp.offline.RestSources.Call?, online: () -> JsonNode): JsonNode {
        tokenProvider.requireSamePerson()
        val hook = restInterceptor
        return if (call == null || call.ref.isBlank() || hook == null) online() else hook(call, online)
    }

    /** The UI's offline operation, when it works offline (set by the host once the UI is known). */
    @Volatile var offline: io.mateu.ijp.offline.OfflineGate? = null

    /**
     * A Mateu action with extra request headers (the offline sync's `Idempotency-Key`), straight to the
     * server: never answered on this computer, never through the static bundle.
     *
     * [mayGoWith] decides by the token the request would carry (null = none), each time it is sent, the
     * repeat after a 401 included: false = it isn't sent, and fails as a 401. That is how a change made
     * offline goes out only as whoever made it.
     */
    fun runActionWithHeaders(
        route: String?,
        consumedRoute: String?,
        actionId: String?,
        serverSideType: String?,
        initiatorComponentId: String?,
        componentState: Map<String, Any?>,
        appState: Map<String, Any?>,
        parameters: Map<String, Any?>,
        headers: Map<String, String>,
        mayGoWith: ((token: String?) -> Boolean)? = null,
    ): JsonNode = post(route, consumedRoute, actionId, serverSideType, initiatorComponentId, componentState, appState, parameters, null, headers, mayGoWith = mayGoWith)

    /** The UI's static bundle, when it ships one ([StaticBundle]): route loads are answered from it. */
    @Volatile var bundle: StaticBundle? = null

    private class NoServerException(message: String) : RuntimeException(message)

    /** What a host with nothing at /mateu answers (the same rule as the phone's `isNoServer`). */
    private val NO_SERVER_STATUSES = setOf(404, 405, 501)

    private fun post(
        route: String?,
        consumedRoute: String?,
        actionId: String?,
        serverSideType: String?,
        initiatorComponentId: String?,
        componentState: Map<String, Any?>,
        appState: Map<String, Any?>,
        parameters: Map<String, Any?>,
        embeddedChrome: String?,
        extraHeaders: Map<String, String> = emptyMap(),
        origin: ActionOrigin? = null,
        mayGoWith: ((token: String?) -> Boolean)? = null,
    ): JsonNode {
        val routeStripped = when {
            route == null -> ""
            route.startsWith("/") -> route.substring(1)
            else -> route
        }
        val urlSegment = if (routeStripped.isEmpty()) "_no_route" else routeStripped
        val bodyRoute = if (routeStripped.isEmpty()) "" else "/$routeStripped"

        val body = LinkedHashMap<String, Any?>()
        body["route"] = bodyRoute
        body["consumedRoute"] = consumedRoute ?: ""
        body["actionId"] = actionId ?: ""
        body["serverSideType"] = serverSideType
        body["initiatorComponentId"] = initiatorComponentId
        body["componentState"] = componentState
        body["appState"] = appState
        body["parameters"] = parameters
        body["embeddedChrome"] = embeddedChrome
        body["origin"] = origin?.toWire()
        // Omit null values so the JSON matches the web frontend's behaviour.
        body.values.removeIf { it == null }

        val json = mapper.writeValueAsString(body)
        val url = "$baseUrl/mateu/v3/sync/$urlSegment"
        log("[Mateu] --> POST $url")
        log("[Mateu]     body: $json")

        fun request(token: String?): HttpRequest {
            val b = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(Duration.ofSeconds(60))
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .header(BuildSkew.RENDERER_HEADER, BuildSkew.rendererHeaderValue())
            credentialHeaders(url, token).forEach { (k, v) -> b.header(k, v) }
            extraHeaders.forEach { (k, v) -> b.header(k, v) }
            return b.POST(HttpRequest.BodyPublishers.ofString(json)).build()
        }

        val trusted = carriesCredentials(url)
        val token = if (trusted) tokenProvider.accessToken() else null
        if (mayGoWith?.invoke(token) == false) throw UnauthorizedException.at(url)
        // no answer at all (offline, the server down) is a connection failure as it is — a hybrid
        // site (bundle + /mateu proxied to a backend) HAS a server; only a host that answers with
        // nothing at /mateu is "no server" (GA-5.9)
        var response = ServerActivity.track(ServerActivity.labelOf(url)) { http.send(request(token), HttpResponse.BodyHandlers.ofString()) }
        // a host serving only the bundle's files: no `/mateu/v3/sync` behind it
        if (bundle != null && response.statusCode() in NO_SERVER_STATUSES) throw NoServerException("HTTP ${response.statusCode()}")
        // Session expiry / missing credentials: one chance to re-authenticate, then retry once
        // (only against a backend trusted with them: an anonymous island's 401 is not ours to fix).
        if (response.statusCode() == 401 && trusted &&
            (tokenProvider.onUnauthorized(token) || SessionGuard.handleSessionExpired())
        ) {
            val renewed = tokenProvider.accessToken()
            // somebody else may have signed in meanwhile
            if (mayGoWith?.invoke(renewed) == false) throw UnauthorizedException.at(url)
            response = ServerActivity.track(ServerActivity.labelOf(url)) { http.send(request(renewed), HttpResponse.BodyHandlers.ofString()) }
        }
        if (response.statusCode() == 401) throw UnauthorizedException.at(url)
        val responseBody = response.body()
        log("[Mateu] <-- ${response.statusCode()}")
        observeBuild(url, response.statusCode(), response.headers().firstValue(BuildSkew.BUILD_HEADER).orElse(null), responseBody)
        log(
            "[Mateu]     response (first 3000 chars): " +
                if (responseBody.length > 3000) responseBody.substring(0, 3000) + "..." else responseBody,
        )
        if (response.statusCode() >= 400) {
            throw RuntimeException("HTTP ${response.statusCode()}: $responseBody")
        }
        val tree = mapper.readTree(responseBody)
        observeWireVersion(tree)
        return tree
    }

    /**
     * An `sse` action (a LongTask): POST to the stream endpoint and hand each increment to
     * [onIncrement] AS IT ARRIVES — the progress dialog moves while the task runs, as on the web.
     * Same body as a sync call; runs on the caller's (background) thread until the stream ends.
     */
    fun runActionStream(
        route: String?,
        consumedRoute: String?,
        actionId: String?,
        serverSideType: String?,
        initiatorComponentId: String?,
        componentState: Map<String, Any?>,
        appState: Map<String, Any?>,
        parameters: Map<String, Any?>,
        embeddedChrome: String? = null,
        origin: ActionOrigin? = null,
        onIncrement: (JsonNode) -> Unit,
    ) {
        val routeStripped = (route ?: "").removePrefix("/")
        val urlSegment = if (routeStripped.isEmpty()) "_no_route" else routeStripped
        val body = linkedMapOf<String, Any?>(
            "route" to if (routeStripped.isEmpty()) "" else "/$routeStripped",
            "consumedRoute" to (consumedRoute ?: ""),
            "actionId" to (actionId ?: ""),
            "serverSideType" to serverSideType,
            "initiatorComponentId" to initiatorComponentId,
            "componentState" to componentState,
            "appState" to appState,
            "parameters" to parameters,
            "embeddedChrome" to embeddedChrome,
            "origin" to origin?.toWire(),
        ).filterValues { it != null }
        val url = "$baseUrl/mateu/v3/sse/$urlSegment"
        log("[Mateu] --> POST (stream) $url")
        val json = mapper.writeValueAsString(body)
        fun request(token: String?): HttpRequest {
            val b = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .header("Content-Type", "application/json")
                .header("Accept", "text/event-stream")
                .header(BuildSkew.RENDERER_HEADER, BuildSkew.rendererHeaderValue())
            credentialHeaders(url, token).forEach { (k, v) -> b.header(k, v) }
            return b.POST(HttpRequest.BodyPublishers.ofString(json)).build()
        }
        val trusted = carriesCredentials(url)
        val token = if (trusted) tokenProvider.accessToken() else null
        var response = http.send(request(token), HttpResponse.BodyHandlers.ofLines())
        // Session expiry, exactly as runAction: one chance to re-authenticate, then the stream is
        // retried once with the REBUILT request (the new token) — nothing has been streamed yet.
        if (response.statusCode() == 401 && trusted &&
            (tokenProvider.onUnauthorized(token) || SessionGuard.handleSessionExpired())
        ) {
            response.body().close()
            response = http.send(request(tokenProvider.accessToken()), HttpResponse.BodyHandlers.ofLines())
        }
        if (response.statusCode() == 401) {
            response.body().close()
            throw UnauthorizedException.at(url)
        }
        val build = response.headers().firstValue(BuildSkew.BUILD_HEADER).orElse(null)
        if (response.statusCode() >= 400) {
            val text = response.body().use { lines -> lines.iterator().asSequence().joinToString("\n") }
            observeBuild(url, response.statusCode(), build, text)
            throw RuntimeException("HTTP ${response.statusCode()}")
        }
        observeBuild(url, response.statusCode(), build, null)
        response.body().use { lines ->
            val iterator = lines.iterator()
            for (raw in iterator) {
                val line = raw.trim()
                if (!line.startsWith("data:")) continue
                val increment = runCatching { mapper.readTree(line.removePrefix("data:").trim()) }.getOrNull()
                    // the last line, and not a whole answer: the connection was cut in the middle of it
                    ?: if (iterator.hasNext()) continue else throw java.io.IOException("The connection was cut")
                observeWireVersion(increment)
                onIncrement(increment)
            }
        }
    }

    /**
     * The deployment skew check of one Mateu response: the first `X-Mateu-Build` per backend is its
     * baseline; a success with another build tells the host once; a Mateu 403 with another build is
     * a STALE screen — told to the host and thrown as [StaleScreenException], so the generic
     * "forbidden" text is not shown as well.
     */
    internal fun observeBuild(url: String, status: Int, build: String?, body: String?) {
        val notice = skew.observe(
            BuildSkew.backendKeyOf(url), build, ok = status in 200..299,
            mateuForbidden = BuildSkew.isMateuForbidden(status, body),
        )
        if (notice == BuildSkew.Notice.NONE) return
        onBuildNotice?.invoke(notice)
        if (notice == BuildSkew.Notice.STALE) throw StaleScreenException("HTTP 403: stale screen (build $build)")
    }

    /** The first response of another wire major is reported (once); rendering goes on regardless. */
    internal fun observeWireVersion(tree: JsonNode?) {
        if (wireReported || tree == null || !tree.isObject) return
        val message = WireVersion.mismatch(tree.path("wireVersion").takeIf { it.isTextual }?.asText()) ?: return
        wireReported = true
        System.err.println("[Mateu] $message")
        onWireMismatch?.invoke(message)
    }

    /**
     * Fetch an arbitrary (non-Mateu) REST endpoint — the client-side leg of @RestAction/@RestData.
     * No Mateu session headers; returns the parsed JSON body. Throws on a non-2xx response.
     */
    fun fetchExternal(url: String, method: String, headers: Map<String, String>, body: String?): JsonNode {
        tokenProvider.requireSamePerson()
        val builder = HttpRequest.newBuilder()
            // a root-relative source (`/explorer-api/…`) is the app backend's, as in the browser
            .uri(URI.create(Urls.resolve(baseUrl, url)))
            .timeout(Duration.ofSeconds(60))
            .header("Accept", "application/json")
        headers.forEach { (k, v) -> builder.header(k, v) }
        val publisher =
            if (method == "GET" || method == "HEAD") HttpRequest.BodyPublishers.noBody()
            else HttpRequest.BodyPublishers.ofString(body ?: "")
        if (method != "GET" && method != "HEAD" && !body.isNullOrBlank()) builder.header("Content-Type", "application/json")
        val request = builder.method(method, publisher).build()
        val response = ServerActivity.track(ServerActivity.labelOf(url)) { http.send(request, HttpResponse.BodyHandlers.ofString()) }
        // what the service said, and the fields it named (a validation answer), for the form
        if (response.statusCode() >= 400) {
            val errorBody = response.body()
            throw ServiceRestException(response.statusCode(), ServiceErrors.messageOf(errorBody),
                ServiceErrors.fieldErrorsOf(errorBody).orEmpty())
        }
        return mapper.readTree(response.body())
    }

    private fun log(line: String) {
        if (VERBOSE) println(line)
    }

    fun initialLoad(route: String?, appState: Map<String, Any?>): JsonNode =
        runAction(route, "_empty", "", null, "ux_main", emptyMap(), appState, emptyMap())

    fun navigate(route: String?, consumedRoute: String?, serverSideType: String?, appState: Map<String, Any?>, embeddedChrome: String? = null): JsonNode =
        runAction(route, consumedRoute ?: "_empty", "", serverSideType, "ux_main", emptyMap(), appState, emptyMap(), embeddedChrome)

    companion object {
        /** Wire logging to stdout (the bodies can carry personal data and tokens' effects): opt-in
         *  with `-Dmateu.debug=true`. */
        val VERBOSE: Boolean = System.getProperty("mateu.debug").toBoolean()
    }
}

/** The backend kept answering 401 after the one re-authentication attempt. */
open class UnauthorizedException(message: String) : RuntimeException(message) {
    companion object {
        fun at(url: String) = UnauthorizedException("Not authorized by the Mateu backend ($url): sign in to continue.")
    }
}

/** Not sent: whoever is signed in now isn't the person who has been using this UI ([TokenProvider.requireSamePerson]). */
class PersonChangedException(message: String) : UnauthorizedException(message)
