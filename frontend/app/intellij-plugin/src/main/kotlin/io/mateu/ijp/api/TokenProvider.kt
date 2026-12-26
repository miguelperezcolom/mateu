package io.mateu.ijp.api

/**
 * Where the transport gets its credentials from. Kept platform-free (no IntelliJ API) so the client
 * can be exercised headlessly; the plugin's implementation reads the IDE's credential store
 * (`io.mateu.ijp.auth.MateuAuthService`).
 */
interface TokenProvider {

    /** The bearer token to send, or null to send no `Authorization` header. */
    fun accessToken(): String?

    /**
     * The token there is now, without asking the provider for a new one: null when it would have to be
     * refreshed. Cheap enough to be read on every request.
     */
    fun heldToken(): String? = accessToken()

    /**
     * The backend answered 401 with [rejected] (the token we sent, possibly null). Return true when a
     * NEW token is now available (refreshed, or the user signed in) and the call should be retried
     * once; false to fail the call. Called off the EDT.
     */
    fun onUnauthorized(rejected: String?): Boolean = false

    /**
     * Whose session this is, for what is remembered per identity (the task ledger): the identity
     * provider and client, or a marker for a manual token. Null = anonymous.
     */
    fun sessionScope(): String? = null

    /** Who [token] was issued for, when the token itself doesn't say (an opaque one); null = not known. */
    fun personOf(token: String): String? = null

    /**
     * Fails with [PersonChangedException] when whoever is signed in now isn't the person this UI has been
     * used by. [accessToken] and [heldToken] fail the same way: nothing is sent, not even without a token.
     */
    fun requireSamePerson() {}

    companion object {
        val NONE: TokenProvider = object : TokenProvider {
            override fun accessToken(): String? = null
        }

        /** A fixed token (tests, probes). */
        fun of(token: String?): TokenProvider = object : TokenProvider {
            override fun accessToken(): String? = token?.ifBlank { null }
        }
    }
}

/** `Authorization` header value for [token], or null when there is nothing to send. */
fun bearer(token: String?): String? = token?.trim()?.ifBlank { null }?.let { "Bearer $it" }
