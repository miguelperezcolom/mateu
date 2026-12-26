package io.mateu.ijp.auth

import java.util.concurrent.ConcurrentHashMap

/**
 * One OpenID Connect sign-in per UI — the desktop twin of the phone app's per-entry sessions
 * (`src/hub/uiStore.ts` keeps each UI's tokens apart).
 *
 * A session is keyed by the backend it talks to AND the identity provider that issued it
 * ([SessionKey]): the desktop hub switches the project between UIs, and switching must neither sign
 * you out of the one you leave (its refresh token stays stored, its access token stays cached) nor
 * hand one UI's token to another. Keying by the issuer too means a UI whose manifest moves to another
 * provider never sends the old provider's refresh token to the new one.
 *
 * Pure: the secret store is injected, so the keying, the migration and the switching are unit-tested
 * without the IDE (the plugin passes [MateuCredentials.store], PasswordSafe).
 */
class OidcSessions(
    private val secrets: SecretStore,
    /** Told about every refresh token signing out / removing a UI throws away, so the provider can
     *  revoke it too (MateuCredentials calls the provider's revocation endpoint, off the EDT). */
    private val revoker: (SessionKey, String) -> Unit = { _, _ -> },
) {

    /** Where refresh tokens live (PasswordSafe in the IDE, a map in tests). */
    interface SecretStore {
        fun get(account: String): String?
        fun set(account: String, secret: String?)
    }

    data class SessionKey(val backend: String, val issuer: String, val clientId: String) {
        /** The PasswordSafe account of this session's refresh token. */
        val refreshAccount: String get() = "refresh_token@${norm(backend)}|${norm(issuer)}|$clientId"

        companion object {
            fun of(backend: String, issuer: String, clientId: String) =
                SessionKey(norm(backend), norm(issuer), clientId.trim())

            /** No trailing slash, and the scheme and host in lower case (`https://ID.acme.com` is the
             *  same provider as `https://id.acme.com`); the path keeps its case. */
            internal fun norm(url: String): String {
                val u = url.trim().trimEnd('/')
                val m = Regex("^([a-zA-Z][a-zA-Z0-9+.-]*://[^/?#]*)(.*)$").find(u) ?: return u
                return m.groupValues[1].lowercase() + m.groupValues[2]
            }
        }
    }

    private val accessTokens = ConcurrentHashMap<SessionKey, String>()
    /** Who each session's access token was issued for: the token and the person its sign-in's id token named. */
    private val people = ConcurrentHashMap<SessionKey, Pair<String, String>>()
    private val refreshLocks = ConcurrentHashMap<SessionKey, Any>()

    /**
     * One sign-in, or the time between two: each sign-in and each sign-out starts another, a renewal doesn't.
     * It tells people apart when their tokens name nobody. [person] is the one the sign-in named, if any.
     */
    class SignIn(val person: String? = null, somebody: Boolean = false) {
        /** Whether anybody was signed in during it. */
        @Volatile var somebody = somebody
            internal set
    }

    private val signIns = ConcurrentHashMap<SessionKey, SignIn>()

    /** The sign-in this session is in now. */
    fun signInOf(key: SessionKey): SignIn = signIns.computeIfAbsent(key) { SignIn() }

    /** Always BEFORE the tokens change: whoever reads the new token finds the new sign-in. */
    private fun next(key: SessionKey, signIn: SignIn) {
        signInOf(key).let { if (isSignedIn(key)) it.somebody = true }
        signIns[key] = signIn
    }

    /** Held while a session's tokens change, never during a request: a sign-in, a sign-out and the end of a
     *  refresh each happen whole. */
    private val changing = Any()

    /** One refresh at a time PER SESSION, for the whole IDE — every project shares these sessions (the
     *  lock used to be each project's own: two windows on one UI refreshed the same token twice). */
    fun <T> refreshing(key: SessionKey, block: () -> T): T = synchronized(refreshLocks.computeIfAbsent(key) { Any() }) { block() }

    /** Somebody signed in: both tokens at once, in place of whatever there was. */
    fun signedIn(key: SessionKey, tokens: OidcDeviceFlow.Tokens) = synchronized(changing) {
        next(key, SignIn(io.mateu.ijp.offline.DesktopOffline.personOfJwt(tokens.accessToken) ?: personIn(tokens), somebody = true))
        storeRefreshToken(key, tokens.refreshToken)
        keep(key, tokens, personIn(tokens))
    }

    /** Whoever signed in is stored beside the refresh token: a renewal need not say it again. */
    private fun keep(key: SessionKey, tokens: OidcDeviceFlow.Tokens, person: String?) {
        if (refreshToken(key) != null) secrets.set(personAccount(key.refreshAccount), person)
        if (person == null) people.remove(key) else people[key] = tokens.accessToken to person
        rememberAccessToken(key, tokens.accessToken)
    }

    private fun personIn(tokens: OidcDeviceFlow.Tokens) = io.mateu.ijp.offline.DesktopOffline.personOfJwt(tokens.idToken)

    /** Who [token] of this session was issued for, as its sign-in's id token said; null = not known. */
    fun personOf(key: SessionKey, token: String): String? = people[key]?.takeIf { it.first == token }?.second

    /**
     * The access token of this session, renewed with its refresh token when there is none ([exchange] is
     * the request to the provider). The answer counts only if that refresh token is still the session's:
     * after a sign-out, or somebody else's sign-in, it is of a session that is over.
     */
    fun renew(key: SessionKey, exchange: (String) -> OidcDeviceFlow.Tokens?): String? = refreshing(key) {
        accessToken(key) ?: refreshToken(key)?.let { used ->
            var revoked = false
            val tokens = try {
                exchange(used)
            } catch (e: OidcDeviceFlow.RefreshTokenRevoked) {
                revoked = true
                null
            } catch (e: Exception) {
                null
            }
            synchronized(changing) {
                val stored = secrets.get(key.refreshAccount)?.ifBlank { null }
                if (stored == used) {
                    if (revoked) { signInOf(key).somebody = true; storeRefreshToken(key, null) }
                    if (tokens != null) {
                        val person = personIn(tokens) ?: secrets.get(personAccount(key.refreshAccount))?.ifBlank { null }
                        tokens.refreshToken?.let { storeRefreshToken(key, it) }
                        keep(key, tokens, person)
                    }
                } else if (stored == null && accessToken(key) == null) {
                    // signed out meanwhile: the token the provider has just issued is nobody's
                    tokens?.refreshToken?.takeIf { it != used }?.let { revoker(key, it) }
                }
                accessToken(key)
            }
        }
    }

    /** The cached access token of this session, if any (never another session's). */
    fun accessToken(key: SessionKey): String? = accessTokens[key]

    fun rememberAccessToken(key: SessionKey, token: String?) {
        if (token.isNullOrBlank()) accessTokens.remove(key)
        else { signInOf(key).somebody = true; accessTokens[key] = token }
    }

    /** A token the backend refused: drop it only if it is still the cached one. */
    fun evict(key: SessionKey, rejected: String?) {
        if (rejected != null) accessTokens.remove(key, rejected)
    }

    /**
     * The stored refresh token of this session. Before per-UI sessions, the refresh token was keyed by
     * the backend alone ([legacyRefreshAccount]), with no record of the provider that issued it. It
     * is NOT moved to this key: the key's issuer is whatever the backend's manifest names NOW, and a
     * re-pointed (or compromised) backend naming another issuer would have received the old
     * provider's refresh token (final review M12). It is deleted instead — one more sign-in.
     */
    fun refreshToken(key: SessionKey): String? {
        secrets.get(key.refreshAccount)?.ifBlank { null }?.let { return it }
        if (secrets.get(legacyRefreshAccount(key.backend)) != null) {
            secrets.set(legacyRefreshAccount(key.backend), null)
        }
        return null
    }

    /**
     * Keeps this session's refresh token. The backend's index of stored sessions ([indexAccount]) is
     * how an earlier one is found again: a token stored under the provider or client the manifest
     * named BEFORE is deleted now (the credential store cannot be listed), not left there for ever.
     */
    fun storeRefreshToken(key: SessionKey, token: String?) {
        val value = token?.ifBlank { null }
        secrets.set(key.refreshAccount, value)
        val others = indexOf(key.backend).filter { it != key.refreshAccount }
        if (value == null) {
            secrets.set(personAccount(key.refreshAccount), null)
            writeIndex(key.backend, others)
        } else {
            others.forEach { secrets.set(it, null); secrets.set(personAccount(it), null) }
            writeIndex(key.backend, listOf(key.refreshAccount))
        }
    }

    private fun indexOf(backend: String): List<String> =
        secrets.get(indexAccount(backend))?.split('\n')?.map { it.trim() }?.filter { it.startsWith("refresh_token@") }.orEmpty()

    private fun writeIndex(backend: String, accounts: List<String>) =
        secrets.set(indexAccount(backend), accounts.distinct().joinToString("\n").ifBlank { null })

    fun isSignedIn(key: SessionKey): Boolean = accessToken(key) != null || refreshToken(key) != null

    /** Sign out of ONE UI: its cached and stored tokens (and a not yet migrated legacy one); the
     *  provider is asked to revoke the refresh token ([revoker]). */
    fun signOut(key: SessionKey): Unit = synchronized(changing) {
        next(key, SignIn())
        accessTokens.remove(key)
        people.remove(key)
        secrets.get(key.refreshAccount)?.ifBlank { null }?.let { revoker(key, it) }
        storeRefreshToken(key, null)
        secrets.set(legacyRefreshAccount(key.backend), null)
    }

    /** A UI removed from the hub: every session it may have had at that backend — the ones named and
     *  every one its index still lists (an earlier provider or client). */
    fun forget(backend: String, keys: Collection<SessionKey>): Unit = synchronized(changing) {
        keys.forEach(::signOut)
        val b = SessionKey.norm(backend)
        signIns.keys.filter { it.backend == b && it !in keys }.forEach { next(it, SignIn()) }
        accessTokens.keys.removeIf { it.backend == b }
        people.keys.removeIf { it.backend == b }
        indexOf(b).forEach { secrets.set(it, null); secrets.set(personAccount(it), null) }
        secrets.set(indexAccount(b), null)
        secrets.set(legacyRefreshAccount(b), null)
    }

    companion object {
        /** The pre-per-UI account: `refresh_token@<backend>` (MateuCredentials.Kind.REFRESH_TOKEN). */
        fun legacyRefreshAccount(backend: String) = "refresh_token@${backend.trim().trimEnd('/')}"

        /** Who signed in (a digest), beside the refresh token of [refreshAccount]. */
        internal fun personAccount(refreshAccount: String) = "person@" + refreshAccount.removePrefix("refresh_token@")

        /** The accounts this backend's sessions were stored under (newline-separated; no secret in it). */
        fun indexAccount(backend: String) = "refresh_index@${SessionKey.norm(backend)}"
    }
}
