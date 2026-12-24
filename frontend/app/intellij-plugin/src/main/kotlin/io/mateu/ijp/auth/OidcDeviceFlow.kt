package io.mateu.ijp.auth

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.time.Duration

/**
 * OAuth 2.0 Device Authorization Grant (RFC 8628) against an OpenID Connect provider — the sign-in
 * flow that suits an IDE: no redirect URI to register, the user approves in their own browser.
 *
 * Platform-free on purpose (plain `java.net.http` + Jackson), so it is unit-tested against a local
 * HTTP server; [io.mateu.ijp.auth.MateuAuthService] adds the IDE pieces (browser, progress, PasswordSafe).
 */
class OidcDeviceFlow(
    private val config: OidcConfig,
    private val http: HttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build(),
    private val mapper: ObjectMapper = ObjectMapper(),
    /** Injectable for tests: how to wait between polls. */
    private val sleeper: (Long) -> Unit = { Thread.sleep(it) },
) {

    data class Endpoints(val deviceAuthorization: String, val token: String)

    /** The issuer this flow signs in with (for messages). */
    val issuer: String? get() = config.issuer

    data class DeviceCode(
        val deviceCode: String,
        val userCode: String,
        val verificationUri: String,
        val verificationUriComplete: String?,
        val intervalSeconds: Long,
        val expiresInSeconds: Long,
        /** The PKCE verifier of this request's challenge, sent back with every token poll. */
        val codeVerifier: String? = null,
    ) {
        /** The page to open: the "complete" URI pre-fills the user code when the provider offers it. */
        val browseUri: String get() = verificationUriComplete ?: verificationUri
    }

    /** [idToken] only says who signed in ([OidcSessions.personOf]); it is never sent. */
    data class Tokens(val accessToken: String, val refreshToken: String?, val expiresInSeconds: Long?, val idToken: String? = null)

    class OidcException(message: String) : RuntimeException(message)

    /** The provider answered that the refresh token is no longer good (`invalid_grant`): drop it. */
    class RefreshTokenRevoked : RuntimeException("The refresh token is no longer valid.")

    /** Explicit endpoints win; otherwise they come from `{issuer}/.well-known/openid-configuration`. */
    fun endpoints(): Endpoints {
        val device = config.deviceAuthorizationEndpoint?.ifBlank { null }
        val token = config.tokenEndpoint?.ifBlank { null }
        if (device != null && token != null) return Endpoints(device, token)
        val issuer = config.issuer?.trimEnd('/')?.ifBlank { null }
            ?: throw OidcException("Configure an OIDC issuer (or both the device and token endpoints).")
        val discovery = getJson("$issuer/.well-known/openid-configuration")
        return Endpoints(
            device ?: discovery.path("device_authorization_endpoint").textOrNull()
                ?: throw OidcException("The provider at $issuer does not advertise a device_authorization_endpoint."),
            token ?: discovery.path("token_endpoint").textOrNull()
                ?: throw OidcException("The provider at $issuer does not advertise a token_endpoint."),
        )
    }

    /**
     * What the provider offers for an interactive sign-in. [device] null = no device grant (Google's web
     * clients, Apple, many social IdPs): then [loopback] signs in with Authorization Code + PKCE through a
     * redirect to this machine (RFC 8252). Explicit endpoints in the settings win over discovery.
     */
    data class Discovery(val device: String?, val token: String?, val authorization: String?)

    fun discovery(): Discovery {
        val device = config.deviceAuthorizationEndpoint?.ifBlank { null }
        val token = config.tokenEndpoint?.ifBlank { null }
        if (device != null && token != null) return Discovery(device, token, null)
        val issuer = config.issuer?.trimEnd('/')?.ifBlank { null }
            ?: throw OidcException("Configure an OIDC issuer (or both the device and token endpoints).")
        val doc = getJson("$issuer/.well-known/openid-configuration")
        return Discovery(
            device ?: doc.path("device_authorization_endpoint").textOrNull(),
            token ?: doc.path("token_endpoint").textOrNull(),
            doc.path("authorization_endpoint").textOrNull(),
        )
    }

    /**
     * Authorization Code + PKCE with a LOOPBACK redirect (RFC 8252 §7.3), for a provider with no device
     * grant: a one-shot listener on `http://127.0.0.1:<random port>/callback`, the authorize page opened
     * in the system browser by [browse], the code (checked against our `state`) exchanged with the PKCE
     * verifier. The provider must accept a loopback redirect for this client — any port (RFC 8252 §7.3:
     * Google's desktop clients, Entra's "mobile and desktop" platform with `http://localhost`/`127.0.0.1`,
     * Keycloak with a `http://127.0.0.1` redirect URI pattern). [cancelled] is polled; [timeoutMillis] bounds the wait.
     */
    fun loopback(
        discovery: Discovery = discovery(),
        browse: (String) -> Unit,
        cancelled: () -> Boolean = { false },
        timeoutMillis: Long = 5 * 60_000,
    ): Tokens {
        val authorize = discovery.authorization
            ?: throw OidcException("The provider at ${config.issuer} advertises neither a device_authorization_endpoint nor an authorization_endpoint.")
        val tokenEndpoint = discovery.token ?: throw OidcException("The provider at ${config.issuer} does not advertise a token_endpoint.")
        val verifier = Pkce.verifier()
        val state = Pkce.verifier()
        val nonce = Pkce.verifier()
        val answer = java.util.concurrent.CompletableFuture<Map<String, String>>()
        val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress(java.net.InetAddress.getLoopbackAddress(), 0), 0)
        server.createContext("/callback") { ex ->
            val params = queryOf(ex.requestURI.rawQuery)
            // only OUR answer counts: anything else on this port (another tab, a stray request) is ignored
            val ours = params["state"] == state
            val html = if (ours && params["code"] != null) LOOPBACK_DONE else LOOPBACK_FAILED
            val bytes = html.toByteArray(StandardCharsets.UTF_8)
            ex.responseHeaders.add("Content-Type", "text/html; charset=utf-8")
            ex.responseHeaders.add("Cache-Control", "no-store")
            ex.sendResponseHeaders(if (ours) 200 else 400, bytes.size.toLong())
            ex.responseBody.use { it.write(bytes) }
            if (ours) answer.complete(params)
        }
        server.start()
        try {
            val redirectUri = "http://127.0.0.1:${server.address.port}/callback"
            val query = linkedMapOf(
                "response_type" to "code",
                "client_id" to config.clientId,
                "redirect_uri" to redirectUri,
                "state" to state,
                "nonce" to nonce,
                "code_challenge" to Pkce.challenge(verifier),
                "code_challenge_method" to "S256",
            )
            config.scope?.ifBlank { null }?.let { query["scope"] = it }
            config.audience?.ifBlank { null }?.let { query["audience"] = it }
            val separator = if (authorize.contains('?')) "&" else "?"
            browse(authorize + separator + encode(query))
            val deadline = System.currentTimeMillis() + timeoutMillis
            var params: Map<String, String>? = null
            while (params == null) {
                if (cancelled()) throw OidcException("Sign-in cancelled.")
                if (System.currentTimeMillis() > deadline) throw OidcException("The sign-in took too long. Try again.")
                params = runCatching { answer.get(250, java.util.concurrent.TimeUnit.MILLISECONDS) }.getOrNull()
            }
            params["error"]?.let { throw OidcException(if (it == "access_denied") "Sign-in was denied." else params["error_description"] ?: it) }
            val code = params["code"] ?: throw OidcException("The provider sent no authorization code.")
            val form = mutableMapOf(
                "grant_type" to "authorization_code",
                "code" to code,
                "redirect_uri" to redirectUri,
                "client_id" to config.clientId,
                "code_verifier" to verifier,
            )
            val (status, body) = postForm(tokenEndpoint, form)
            if (status !in 200..299) throw OidcException(errorOf(body) ?: "Token request failed (HTTP $status).")
            return tokensOf(body)
        } finally {
            server.stop(0)
        }
    }

    private fun queryOf(raw: String?): Map<String, String> =
        raw.orEmpty().split('&').filter { it.isNotBlank() }.associate {
            val parts = it.split('=', limit = 2)
            java.net.URLDecoder.decode(parts[0], StandardCharsets.UTF_8) to java.net.URLDecoder.decode(parts.getOrElse(1) { "" }, StandardCharsets.UTF_8)
        }

    private fun encode(form: Map<String, String>): String = form.entries.joinToString("&") { (k, v) ->
        URLEncoder.encode(k, StandardCharsets.UTF_8) + "=" + URLEncoder.encode(v, StandardCharsets.UTF_8)
    }

    /**
     * Step 1: ask for a device code + the user code the user confirms in the browser.
     *
     * With PKCE (S256): a client set up for the phone app — Authorization Code + PKCE required, which
     * is what Keycloak's "PKCE Method: S256" does — refuses a device request without a challenge
     * ("Missing parameter: code_challenge_method"), and the same client serves both apps. A provider
     * that does not use PKCE on the device grant ignores the two parameters.
     */
    fun start(endpoints: Endpoints = endpoints()): DeviceCode {
        val verifier = Pkce.verifier()
        val form = mutableMapOf(
            "client_id" to config.clientId,
            "code_challenge" to Pkce.challenge(verifier),
            "code_challenge_method" to "S256",
        )
        config.scope?.ifBlank { null }?.let { form["scope"] = it }
        val (status, body) = postForm(endpoints.deviceAuthorization, form)
        if (status !in 200..299) {
            // the provider refuses the device grant for this client: say what to switch on, not the
            // provider's own words ("Client is not allowed to initiate OAuth 2.0 Device Authorization Grant")
            if (body.path("error").asText("") == "unauthorized_client") throw OidcException(
                "The sign-in provider does not let the desktop app sign in to this UI: its client " +
                    "\"${config.clientId}\" needs the OAuth 2.0 Device Authorization Grant switched on " +
                    "(Keycloak: Clients › ${config.clientId} › Capability config).",
            )
            throw OidcException(errorOf(body) ?: "Device authorization failed (HTTP $status).")
        }
        return DeviceCode(
            deviceCode = body.path("device_code").textOrNull() ?: throw OidcException("No device_code in the response."),
            userCode = body.path("user_code").asText(""),
            verificationUri = body.path("verification_uri").textOrNull()
                ?: body.path("verification_url").textOrNull() // Google's legacy spelling
                ?: throw OidcException("No verification_uri in the response."),
            verificationUriComplete = body.path("verification_uri_complete").textOrNull(),
            intervalSeconds = body.path("interval").asLong(5).coerceAtLeast(1),
            expiresInSeconds = body.path("expires_in").asLong(600),
            codeVerifier = verifier,
        )
    }

    /**
     * Step 2: poll the token endpoint until the user approves (or denies / the code expires).
     * Honours `authorization_pending` and `slow_down` (+5s per RFC 8628 §3.5). [cancelled] is checked
     * before every poll so an IDE progress indicator can abort it.
     */
    fun poll(endpoints: Endpoints, code: DeviceCode, cancelled: () -> Boolean = { false }): Tokens {
        var interval = code.intervalSeconds
        var waited = 0L
        while (true) {
            if (cancelled()) throw OidcException("Sign-in cancelled.")
            if (waited >= code.expiresInSeconds) throw OidcException("The sign-in code expired. Try again.")
            sleeper(interval * 1000)
            waited += interval
            if (cancelled()) throw OidcException("Sign-in cancelled.")
            val form = mutableMapOf(
                "grant_type" to DEVICE_GRANT,
                "device_code" to code.deviceCode,
                "client_id" to config.clientId,
            )
            code.codeVerifier?.let { form["code_verifier"] = it }
            val (status, body) = postForm(endpoints.token, form)
            if (status in 200..299) return tokensOf(body)
            when (body.path("error").asText("")) {
                "authorization_pending" -> continue
                "slow_down" -> interval += 5
                "access_denied" -> throw OidcException("Sign-in was denied.")
                "expired_token" -> throw OidcException("The sign-in code expired. Try again.")
                else -> throw OidcException(errorOf(body) ?: "Token request failed (HTTP $status).")
            }
        }
    }

    /**
     * Asks the provider to revoke [refreshToken] (RFC 7009), at the `revocation_endpoint` its discovery
     * document advertises. False when it advertises none or the call fails: signing out never waits
     * for it — the token is deleted locally whatever the provider says.
     */
    fun revoke(refreshToken: String): Boolean = try {
        val issuer = config.issuer?.trimEnd('/')?.ifBlank { null }
        val endpoint = issuer?.let { getJson("$it/.well-known/openid-configuration").path("revocation_endpoint").textOrNull() }
        if (endpoint == null) {
            false
        } else {
            val (status, _) = postForm(endpoint, mapOf("token" to refreshToken, "token_type_hint" to "refresh_token", "client_id" to config.clientId))
            status in 200..299
        }
    } catch (e: Exception) {
        false
    }

    /** Exchange a refresh token for a fresh access token; null when the provider refuses it. */
    fun refresh(refreshToken: String, endpoints: Endpoints = endpoints()): Tokens? {
        val form = mutableMapOf(
            "grant_type" to "refresh_token",
            "refresh_token" to refreshToken,
            "client_id" to config.clientId,
        )
        val (status, body) = postForm(endpoints.token, form)
        // a dead token (revoked, expired, rotated elsewhere) is said so, so the caller forgets it
        // instead of posting it again on every request
        if (status in 400..401 && body.path("error").asText("") == "invalid_grant") throw RefreshTokenRevoked()
        if (status !in 200..299) return null
        return tokensOf(body).let { if (it.refreshToken == null) it.copy(refreshToken = refreshToken) else it }
    }

    private fun tokensOf(body: JsonNode) = Tokens(
        // Mateu backends validate a JWT bearer; prefer the access token, fall back to the id token
        // (some providers issue opaque access tokens for clients without an API audience).
        accessToken = body.path("access_token").textOrNull() ?: body.path("id_token").textOrNull()
            ?: throw OidcException("No access_token in the token response."),
        refreshToken = body.path("refresh_token").textOrNull(),
        expiresInSeconds = body.path("expires_in").takeIf { it.isNumber }?.asLong(),
        idToken = body.path("id_token").textOrNull(),
    )

    private fun errorOf(body: JsonNode): String? =
        body.path("error_description").textOrNull() ?: body.path("error").textOrNull()

    private fun getJson(url: String): JsonNode {
        val req = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(20))
            .header("Accept", "application/json").GET().build()
        val res = http.send(req, HttpResponse.BodyHandlers.ofString())
        if (res.statusCode() !in 200..299) throw OidcException("OIDC discovery failed (HTTP ${res.statusCode()}) at $url")
        return mapper.readTree(res.body())
    }

    private fun postForm(url: String, form: Map<String, String>): Pair<Int, JsonNode> {
        val encoded = encode(form)
        val req = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(20))
            .header("Content-Type", "application/x-www-form-urlencoded")
            .header("Accept", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(encoded)).build()
        val res = http.send(req, HttpResponse.BodyHandlers.ofString())
        val body = runCatching { mapper.readTree(res.body()) }.getOrNull() ?: mapper.createObjectNode()
        return res.statusCode() to body
    }

    companion object {
        const val DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code"

        private const val LOOPBACK_DONE =
            "<!doctype html><html><head><meta charset=\"utf-8\"><title>Signed in</title></head>" +
                "<body style=\"font-family:sans-serif;padding:2rem\"><p>You are signed in. You can close this tab and go back to the app.</p></body></html>"
        private const val LOOPBACK_FAILED =
            "<!doctype html><html><head><meta charset=\"utf-8\"><title>Sign-in</title></head>" +
                "<body style=\"font-family:sans-serif;padding:2rem\"><p>This sign-in did not come from the app, or it failed. Go back to the app and try again.</p></body></html>"
    }
}

/** What the device flow needs; read from the project's Mateu settings. */
data class OidcConfig(
    val issuer: String?,
    val clientId: String,
    val scope: String? = "openid profile offline_access",
    val deviceAuthorizationEndpoint: String? = null,
    val tokenEndpoint: String? = null,
    /** Extra `audience` some providers (Auth0) need to mint a JWT access token. */
    val audience: String? = null,
)

private fun JsonNode.textOrNull(): String? = if (isTextual && asText().isNotBlank()) asText() else null

/** PKCE (RFC 7636) with S256: a random verifier and its base64url SHA-256 challenge. */
internal object Pkce {
    private val random = java.security.SecureRandom()

    fun verifier(): String {
        val bytes = ByteArray(32).also(random::nextBytes)
        return java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    }

    fun challenge(verifier: String): String {
        val digest = java.security.MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(StandardCharsets.US_ASCII))
        return java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(digest)
    }
}
