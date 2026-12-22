using System.Security.Claims;
using Mateu.Uidl;
using Microsoft.AspNetCore.Http;

namespace Mateu.AspNetCore;

/// <summary>Configuration of <c>AddMateu(o => …)</c>.</summary>
public sealed class MateuOptions
{
    /// <summary>Resolves the caller's <see cref="Mateu.Uidl.Identity"/> — what
    /// [EyesOnly]/[ReadOnlyUnless]/[DisabledUnless] match against — from the current request.
    /// Defaults to <see cref="ClaimsIdentityMapper.FromUser"/>: the authenticated
    /// <c>HttpContext.User</c>'s role, group, scope and permission claims (whatever authentication
    /// the host configured: JWT bearer, cookies, Windows…). Null for an anonymous caller, which every
    /// gate with a declared dimension then denies.</summary>
    public Func<HttpContext, Identity?> Identity { get; set; } = ClaimsIdentityMapper.FromUser;

    /// <summary>Resolves the <c>${secret.KEY}</c> placeholders of PROXIED REST sources. When null, an
    /// <see cref="ISecretsProvider"/> registered as a service is used, and failing that the
    /// environment variable <c>MATEU_SECRET_&lt;KEY&gt;</c>.</summary>
    public Func<string, string?>? Secrets { get; set; }

    /// <summary>Whether an unexpected exception's message reaches the screen. Null (the default)
    /// means "only in the Development environment"; elsewhere the user sees a generic message and a
    /// correlation id, and the details go to the log. A <see cref="UserFacingException"/> always
    /// shows its message.</summary>
    public bool? DetailedErrors { get; set; }

    /// <summary>Development mode (live reload): specs watched, every cache dropped on change and
    /// <c>GET /mateu/dev/events</c> + <c>POST /mateu/dev/reload</c> served. Null (the default) means
    /// "only when the MATEU_DEV environment variable is true" — never set it in a production profile.</summary>
    public bool? Dev { get; set; }

    /// <summary>The build id every response of a Mateu endpoint carries in <c>X-Mateu-Build</c> (what a
    /// renderer compares to tell the app was redeployed, or that a refusal comes from a newer build).
    /// Null (the default) reads <c>MATEU_BUILD_ID</c>; none → a fingerprint computed once of Mateu's
    /// version, the registered UI types' assemblies (MVIDs) and names, and the YAML specs served —
    /// identical on every replica of one release. Reduced to <c>[A-Za-z0-9._-]</c>, at most 64 chars.</summary>
    public string? BuildId { get; set; }

    /// <summary>The browser security headers every response carries (CSP, Permissions-Policy,
    /// Referrer-Policy, X-Content-Type-Options, COOP, CORP, X-Frame-Options) — keys as in Java's
    /// <c>mateu.security-headers.*</c> (<c>["connect-src"] = "https://api.example.com"</c>), over the
    /// <c>MATEU_SECURITY_HEADERS_&lt;KEY&gt;</c> environment variables; <c>["enabled"] = "false"</c>
    /// turns them off. Null (the default) uses the environment variables and the secure defaults.</summary>
    public Dictionary<string, string>? SecurityHeaders { get; set; }

    /// <summary>A mirror of Oracle's CDN (<c>https://static.oracle.com/cdn</c>) the Redwood renderer's
    /// page loads JET, Spectra, the Visual Builder runtime and the gallery images from — for an
    /// organisation that hosts those files itself (e.g. <c>https://cdn.example.com/oracle/cdn</c>).
    /// Mateu never bundles Oracle's files; it only re-points the URLs of the page it serves. Null (the
    /// default) reads <c>MATEU_ORACLE_CDN_URL</c>; blank = off. A value that is not an absolute http(s)
    /// URL, or that carries a quote, <c>&lt;</c>, <c>&gt;</c> or whitespace, is ignored with a warning.
    /// Java: <c>mateu.oracle-cdn.url</c>.</summary>
    /// <summary>Where a signed-in caller's saved listing views are kept: <c>"server"</c> (default:
    /// the app's ISavedViewStore service, else in memory) or <c>"browser"</c>. Env twin
    /// <c>MATEU_SAVED_VIEWS_STORAGE</c>. EXPERIMENTAL.</summary>
    public string SavedViewsStorage { get; set; } =
        System.Environment.GetEnvironmentVariable("MATEU_SAVED_VIEWS_STORAGE") ?? "server";

    public string? OracleCdnUrl { get; set; }

    /// <summary>Pins the UI language for every request: a BCP 47 tag such as <c>es</c> or <c>pt-BR</c>.
    /// Mateu's own texts and the app shell's <c>locale</c> (<c>&lt;html lang&gt;</c>, the client chrome,
    /// money formatting) use it instead of the browser's <c>Accept-Language</c>; an app's own
    /// <c>ITranslator.Locale</c> still wins. Null (the default) reads <c>MATEU_LOCALE</c>; unset = the
    /// browser decides, as before. An invalid value is ignored with a warning. Java: <c>mateu.locale</c>.</summary>
    public string? Locale { get; set; }

    /// <summary>Honour the <c>X-Forwarded-Prefix</c> a prefix-stripping reverse proxy sets: the served
    /// page (only with <c>MapMateu(ui: …)</c>) then loads its assets and calls the API under that
    /// prefix. Null (the default) reads <c>MATEU_FORWARDED_PREFIX_TRUSTED</c>; off, the header is
    /// ignored (any client can send it) and the request's <c>PathBase</c> (<c>UsePathBase</c>) is the
    /// prefix. Java: <c>mateu.forwarded-prefix.trusted</c>.</summary>
    public bool? ForwardedPrefixTrusted { get; set; }
    /// <summary>The prefix a reverse proxy strips in front of the app (<c>/crm</c>: the proxy serves
    /// it at <c>https://host/crm/</c> and forwards <c>/x</c>), so the served page writes its assets,
    /// its API base and its PWA links under it. Null reads <c>MATEU_PUBLIC_BASE_PATH</c>. Not needed
    /// with <c>app.UsePathBase</c>, nor when the app trusts the proxy's <c>X-Forwarded-Prefix</c>
    /// (<c>UseForwardedHeaders</c> with <c>ForwardedHeaders.XForwardedPrefix</c>): both set the
    /// request's <c>PathBase</c>, which is read too. Java: <c>mateu.public-base-path</c>.</summary>
    public string? PublicBasePath { get; set; }

    /// <summary>Serve every UI as an installable Progressive Web App: the served page links a web app
    /// manifest and registers a network-first service worker (an offline shell; never the API or the
    /// REST-source data), both under <c>{mount}/mateu/v3/pwa/</c>. Null (the default) means ON unless the
    /// environment variable <c>MATEU_PWA_ENABLED</c> is <c>false</c>; always off in development mode.
    /// Switched off, the worker's URL answers a worker that unregisters itself. Java:
    /// <c>mateu.pwa.enabled</c>.</summary>
    public bool? Pwa { get; set; }

    /// <summary>The ways to sign in every client offers (web, phone, desktop), in display order: one
    /// provider → straight to it, several → a sign-in chooser. Used when the environment variable
    /// <c>MATEU_AUTH_PROVIDERS</c> names none (it wins, with <c>MATEU_AUTH_PROVIDERS_&lt;ID&gt;_*</c>).
    /// Mateu offers the sign-in only: your authentication (JWT bearer, cookies…) validates what the
    /// client then sends. Java: <c>mateu.auth.providers</c> / <c>SignInProvidersSupplier</c>.</summary>
    public List<SignInProvider> SignIn { get; set; } = [];

    /// <summary>Sign in before the first screen (true, the default) or only when a call is refused
    /// with a 401 (false). <c>MATEU_AUTH_LOGIN_ON_START</c> wins.</summary>
    public bool? LoginOnStart { get; set; }

    /// <summary>Where the browser goes to sign out of a session the host owns (cookies). Null = none.
    /// <c>MATEU_AUTH_LOGOUT_URL</c> wins.</summary>
    public string? LogoutUrl { get; set; }

    /// <summary>The remotes the server may resolve micro frontends against (<c>MicroFrontend.Resolve =
    /// Resolve.Server</c>, content slots), merged over the <see cref="IRemoteCatalogSupplier"/> services
    /// (a configured remote wins on the same id). Ignored when the app registers its own
    /// <see cref="IRemoteRegistry"/> service. Only urls under a registered remote are ever requested.
    /// EXPERIMENTAL. Java: <c>mateu.remotes</c>.</summary>
    public List<RemoteDescriptor> Remotes { get; set; } = [];

    /// <summary>The time budget of a server-resolved fragment whose micro frontend and remote name
    /// none, in ms (default 500). EXPERIMENTAL. Java: <c>mateu.microfrontends.default-timeout-ms</c>.</summary>
    public int DefaultTimeoutMs { get; set; } = 500;

    /// <summary>The most a response waits for its server-resolved fragments, in ms (default 2000): the
    /// budget is the largest of their timeouts, capped by this. EXPERIMENTAL. Java:
    /// <c>mateu.microfrontends.max-budget-ms</c>.</summary>
    public int MaxBudgetMs { get; set; } = 2000;

    /// <summary>The id of the registered remote content slots are resolved against (default
    /// <c>content</c>). EXPERIMENTAL. Java: <c>mateu.content-slots.remote</c>.</summary>
    public string ContentRemoteId { get; set; } = "content";

    /// <summary>The route of a content slot on the content remote; <c>{key}</c> is replaced by the
    /// slot's key (default <c>/content-slots/{key}</c>). EXPERIMENTAL. Java: <c>mateu.content-slots.route</c>.</summary>
    public string ContentRoute { get; set; } = "/content-slots/{key}";

    /// <summary>This server's own base url (an origin, e.g. <c>https://app.example.com</c>), where a
    /// remote registered as a PATH on this server (<c>/_content-hub</c>) is called. Null (the
    /// default): the local socket the request arrived on — never a request header. EXPERIMENTAL.
    /// Java: <c>mateu.self-base-url</c>.</summary>
    public string? SelfBaseUrl { get; set; }

    /// <summary>Serve the reserved action <c>__content_slots__</c>, which answers the application's
    /// content slot descriptor for the content service. Off by default (it describes the
    /// application's screens; refused with 403). EXPERIMENTAL. Java:
    /// <c>mateu.content-slots.descriptor.enabled</c>.</summary>
    public bool ContentSlotsDescriptorEnabled { get; set; }

    /// <summary>How long a long-running task runs on once nobody follows its stream (a reload, a
    /// closed tab) before it is cancelled — a reloaded client resumes it in the meantime
    /// (<c>_progress-tasks</c> / <c>_progress-resume</c>); also how long a finished task's end is
    /// kept for such a client. Null (the default): <c>MATEU_PROGRESS_REATTACH_GRACE_SECONDS</c>,
    /// else 60. 0: closing the stream cancels the task at once. (Java's
    /// mateu.progress.reattach-grace-seconds.) EXPERIMENTAL.</summary>
    public int? ProgressReattachGraceSeconds { get; set; }

    /// <summary>The secret upload tickets are signed with (<c>[FileUpload]</c> fields of a registered
    /// <see cref="IFileStorage"/>). Null (the default) reads <c>MATEU_UPLOADS_SECRET</c>; none → a random
    /// secret per process, fine for ONE instance — a deployment of several instances must set it, or a
    /// ticket one instance issued is refused by the others. EXPERIMENTAL. Java: <c>mateu.uploads.secret</c>.</summary>
    public string? UploadsSecret { get; set; }

    /// <summary>The HMAC secret step-up proofs ([StepUp]) are signed with (env
    /// <c>MATEU_STEP_UP_SECRET</c>); unset → random per process, fine for one instance — every
    /// instance behind a load balancer must share one.</summary>
    public string? StepUpSecret { get; set; }

    /// <summary>The languages of the multilingual fields that declare none (<c>[Multilingual]</c>), a
    /// comma list with the main one first — an <see cref="Mateu.Uidl.ILanguagesSupplier"/> service
    /// wins. Null (the default) reads <c>MATEU_LANGUAGES</c>; none → English. EXPERIMENTAL. Java:
    /// <c>mateu.languages</c>.</summary>
    public string? Languages { get; set; }

    /// <summary>The client proxied REST fetches use (null → a shared client with a 60 s timeout that
    /// does not follow redirects). A client of your own should not follow them either
    /// (<c>AllowAutoRedirect = false</c>): a redirect would carry the source's headers, secrets
    /// included, to wherever it points. A 3xx that reaches Mateu is a failed call.</summary>
    public HttpClient? HttpClient { get; set; }

    /// <summary>The deployment environment whose <c>type: Environment</c> file is overlaid on the REST
    /// source catalogue (re-pointing base urls / urls / headers / proxy without editing
    /// sources.yaml). Null (the default) reads MATEU_ENVIRONMENT; none → the catalogue as authored.
    /// Never put a secret in an environment file — use <c>${secret.X}</c>.</summary>
    public string? Environment { get; set; }

    /// <summary>SAMPLE mode: REST sources that carry sample data (<c>sample:</c> / <c>sampleFile:</c>
    /// in sources.yaml) answer with it instead of being called, on the proxied leg and — told by the
    /// app metadata — the browser's direct one. Null (the default) reads the environment variable
    /// <c>MATEU_SOURCES_MOCK</c> (<c>true</c>/<c>1</c>). Never switch it on in production.</summary>
    public bool? MockSources { get; set; }

    /// <summary>Remote push over Expo's push service (the Mateu phone app's tokens are Expo push
    /// tokens): Mateu's own IPushSender, used only when the app registers none. Null (the default)
    /// reads <c>MATEU_PUSH_EXPO_ENABLED</c> (<c>true</c>/<c>1</c>); otherwise OFF, as on Java
    /// (<c>mateu.push.expo.enabled</c>). EXPERIMENTAL.</summary>
    public bool? ExpoPush { get; set; }

    /// <summary>The Expo access token sent as a bearer token (Expo's "enhanced security"). Null (the
    /// default) reads <c>MATEU_PUSH_EXPO_ACCESS_TOKEN</c>. EXPERIMENTAL.</summary>
    public string? ExpoPushAccessToken { get; set; }

    /// <summary>Expo's push endpoint (tests point it at a fake). Null = Expo's.</summary>
    public string? ExpoPushUrl { get; set; }

    /// <summary>Real User Monitoring (design/rum.md): what users actually wait for, measured in the
    /// browser — Web Vitals, per-action latency, long tasks — recorded on the <c>Mateu</c> Meter and
    /// linked to the server's traces. OFF by default. Each unset value reads the app configuration's
    /// <c>Mateu:Rum:*</c> keys, then the <c>MATEU_RUM_*</c> environment variables. Java:
    /// <c>mateu.rum.*</c>.</summary>
    public RumOptions Rum { get; set; } = new();

    internal bool ExpoPushEffective => ExpoPush
        ?? System.Environment.GetEnvironmentVariable("MATEU_PUSH_EXPO_ENABLED")?.Trim().ToLowerInvariant() is "true" or "1" or "yes";

    /// <summary>Serve the native MCP endpoint <c>POST /mateu/mcp</c>. Null (the default) reads the
    /// environment variable <c>MATEU_MCP_ENABLED</c> (<c>true</c>/<c>1</c>); otherwise it is OFF, as
    /// on Java (<c>mateu.mcp.enabled</c>): it gives any caller a programmatic way to drive every
    /// screen, which the application has to decide to expose.</summary>
    public bool? Mcp { get; set; }

    /// <summary>Whether <c>MATEU_MCP_ENABLED</c> turns the MCP endpoint on (true/1/yes).</summary>
    public static bool McpEnabledByEnvironment() =>
        System.Environment.GetEnvironmentVariable("MATEU_MCP_ENABLED")?.Trim().ToLowerInvariant() is "true" or "1" or "yes";

    /// <summary>Live UI push (phase C): the MCP tools that send UI to a UI that is OPEN in a browser
    /// tab or an app window (mateu_list_sessions, mateu_pair_session, mateu_push_ui, mateu_navigate,
    /// mateu_dispatch_event) and the UI's agent channel. Effective only when the MCP endpoint is on
    /// (<see cref="Mcp"/>). Null (the default) reads <c>MATEU_MCP_PUSH_ENABLED</c>; otherwise OFF, as
    /// on Java (<c>mateu.mcp.push.enabled</c>).</summary>
    public bool? McpPush { get; set; }

    /// <summary>Messages an agent may send to one UI session per rolling minute. Null (the default)
    /// reads <c>MATEU_MCP_PUSH_RATE_PER_MINUTE</c>, else 30.</summary>
    public int? McpPushRatePerMinute { get; set; }

    /// <summary>The most live UI sessions held at once. Null (the default) reads
    /// <c>MATEU_MCP_PUSH_MAX_SESSIONS</c>, else 1000.</summary>
    public int? McpPushMaxSessions { get; set; }

    /// <summary>The most live UI sessions one signed-in user (the UI's principal name) holds at once.
    /// Null (the default) reads <c>MATEU_MCP_PUSH_MAX_SESSIONS_PER_OWNER</c>, else 20.</summary>
    public int? McpPushMaxSessionsPerOwner { get; set; }

    /// <summary>The most ANONYMOUS live UI sessions one client address holds at once. The address is
    /// <c>HttpContext.Connection.RemoteIpAddress</c> — the socket peer, unless the app runs ASP.NET's
    /// <c>ForwardedHeaders</c> middleware with its known proxies — so behind a reverse proxy without it
    /// every anonymous UI shares the proxy's address. Null (the default) reads
    /// <c>MATEU_MCP_PUSH_MAX_ANONYMOUS_SESSIONS_PER_ADDRESS</c>, else 200 (Java:
    /// <c>mateu.mcp.push.max-anonymous-sessions-per-address</c>).</summary>
    public int? McpPushMaxAnonymousSessionsPerAddress { get; set; }

    /// <summary>How long <c>mateu_get_session_screen</c> / <c>mateu_set_session_fields</c> /
    /// <c>mateu_run_session_action</c> wait for the tab's answer (<c>_agent-screen</c>), in
    /// milliseconds. Null (the default) reads <c>MATEU_MCP_PUSH_ANSWER_TIMEOUT_MS</c>, else 10000 (Java:
    /// <c>mateu.mcp.push.answer-timeout-ms</c>).</summary>
    public int? McpPushAnswerTimeoutMs { get; set; }

    /// <summary>Whether <c>MATEU_MCP_PUSH_ENABLED</c> turns live UI push on (true/1/yes).</summary>
    public static bool McpPushEnabledByEnvironment() =>
        System.Environment.GetEnvironmentVariable("MATEU_MCP_PUSH_ENABLED")?.Trim().ToLowerInvariant() is "true" or "1" or "yes";

    /// <summary>Whether this configuration turns live UI push on: the MCP endpoint AND its push switch.</summary>
    internal bool McpPushEffective =>
        (Mcp ?? McpEnabledByEnvironment()) && (McpPush ?? McpPushEnabledByEnvironment());

    internal int PushRatePerMinute => McpPushRatePerMinute ?? IntFromEnvironment("MATEU_MCP_PUSH_RATE_PER_MINUTE")
        ?? Mateu.Core.AgentPush.AgentSessions.DefaultRatePerMinute;

    internal int PushMaxSessions => McpPushMaxSessions ?? IntFromEnvironment("MATEU_MCP_PUSH_MAX_SESSIONS")
        ?? Mateu.Core.AgentPush.AgentSessions.DefaultMaxSessions;

    internal int PushMaxSessionsPerOwner => McpPushMaxSessionsPerOwner
        ?? IntFromEnvironment("MATEU_MCP_PUSH_MAX_SESSIONS_PER_OWNER")
        ?? Mateu.Core.AgentPush.AgentSessions.DefaultMaxSessionsPerOwner;

    internal int PushMaxAnonymousSessionsPerAddress => McpPushMaxAnonymousSessionsPerAddress
        ?? IntFromEnvironment("MATEU_MCP_PUSH_MAX_ANONYMOUS_SESSIONS_PER_ADDRESS")
        ?? Mateu.Core.AgentPush.AgentSessions.DefaultMaxAnonymousSessionsPerAddress;

    internal int PushAnswerTimeoutMs => McpPushAnswerTimeoutMs is > 0 ? McpPushAnswerTimeoutMs.Value
        : IntFromEnvironment("MATEU_MCP_PUSH_ANSWER_TIMEOUT_MS")
        ?? Mateu.Core.AgentPush.AgentSessions.DefaultAnswerTimeoutMs;

    private static int? IntFromEnvironment(string name) =>
        int.TryParse(System.Environment.GetEnvironmentVariable(name)?.Trim(), out var n) && n > 0 ? n : null;
}

/// <summary>Real User Monitoring settings (<see cref="MateuOptions.Rum"/>). A null value reads
/// <c>Mateu:Rum:&lt;Name&gt;</c> from the app configuration, then the environment variable named in its
/// comment, then the default.</summary>
public sealed class RumOptions
{
    /// <summary>Turns RUM on: every Mateu answer carries <c>X-Mateu-Rum</c> and
    /// <c>POST …/mateu/v3/client-metrics</c> records (404 while off). Env <c>MATEU_RUM_ENABLED</c>;
    /// default false.</summary>
    public bool? Enabled { get; set; }

    /// <summary>The fraction of browser tabs that report, clamped to [0, 1]. Env
    /// <c>MATEU_RUM_SAMPLE_RATE</c>; default 0.1.</summary>
    public double? SampleRate { get; set; }

    /// <summary>Sampled tabs send a W3C <c>traceparent</c> on every Mateu request, so one click is one
    /// trace. Env <c>MATEU_RUM_TRACE_PROPAGATION</c>; default true.</summary>
    public bool? TracePropagation { get; set; }

    /// <summary>Write a <c>mateu.rum &lt;action&gt; &lt;route&gt;</c> activity (kind Client, child of
    /// the browser span) per linked action. Env <c>MATEU_RUM_SPANS</c>; default true.</summary>
    public bool? Spans { get; set; }

    /// <summary>Measurements one client (the principal, else the remote address) may record per
    /// minute; past it they are dropped and the answer is 429. Env
    /// <c>MATEU_RUM_MAX_MEASUREMENTS_PER_MINUTE</c>; default 600.</summary>
    public int? MaxMeasurementsPerMinute { get; set; }

    /// <summary>The distinct (route template, action) pairs RUM may mint in this process; past it new
    /// pairs are measured as <c>_other</c>. Env <c>MATEU_RUM_MAX_SERIES</c>; default 500.</summary>
    public int? MaxSeries { get; set; }
}

/// <summary>The default claims → <see cref="Identity"/> mapping. Claim names vary by issuer, so
/// each dimension reads the usual spellings:
/// <list type="bullet">
/// <item>roles: <see cref="ClaimsIdentity.RoleClaimType"/> (what <c>IsInRole</c> reads),
/// <c>role</c>, <c>roles</c>;</item>
/// <item>groups: <c>groups</c>, <c>group</c>;</item>
/// <item>scopes: <c>scope</c> and <c>scp</c> — space-separated per OAuth 2.0 (RFC 8693), or one per
/// claim;</item>
/// <item>permissions: <c>permissions</c>, <c>permission</c>.</item>
/// </list>
/// A claim holding a JSON array (some issuers flatten lists that way) is split too.</summary>
public static class ClaimsIdentityMapper
{
    /// <summary>The identity of <c>ctx.User</c>, or null when no identity is authenticated.</summary>
    public static Identity? FromUser(HttpContext ctx) => From(ctx.User);

    /// <summary>The identity of <paramref name="user"/>, or null when it is not authenticated.</summary>
    public static Identity? From(ClaimsPrincipal? user)
    {
        if (user?.Identities.Any(i => i.IsAuthenticated) != true) return null;
        var roleTypes = user.Identities.Select(i => i.RoleClaimType).Append("role").Append("roles");
        return new Identity(
            Roles: Values(user, roleTypes),
            Groups: Values(user, ["groups", "group"]),
            Scopes: Values(user, ["scope", "scp"], spaceSeparated: true),
            Permissions: Values(user, ["permissions", "permission"]))
        {
            Name = string.IsNullOrWhiteSpace(user.Identity?.Name) ? null : user.Identity!.Name,
        };
    }

    private static IReadOnlyList<string> Values(ClaimsPrincipal user, IEnumerable<string> types, bool spaceSeparated = false)
    {
        var wanted = new HashSet<string>(types, StringComparer.OrdinalIgnoreCase);
        return user.Claims
            .Where(c => wanted.Contains(c.Type))
            .SelectMany(c => Split(c.Value, spaceSeparated))
            .Distinct(StringComparer.Ordinal)
            .ToList();
    }

    private static IEnumerable<string> Split(string value, bool spaceSeparated)
    {
        var v = value.Trim();
        if (v.StartsWith('[') && v.EndsWith(']'))
            return v[1..^1].Split(',').Select(s => s.Trim().Trim('"')).Where(s => s.Length > 0);
        return spaceSeparated ? v.Split(" ", StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries) : v.Length > 0 ? [v] : [];
    }
}
