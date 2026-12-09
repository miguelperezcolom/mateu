using System.Reflection;
using System.Text;
using System.Text.Json;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>The UI manifest, <c>GET {base}/mateu/v3/manifest</c>: what the generic Mateu mobile app
/// reads to list a UI (name, short name, icon, theme colour), to know whether it can open it (wire
/// and minimum app version) and where to log in (an OIDC issuer + client id, when declared). Public
/// and cacheable — it carries no secret. Mateu never validates a token: <c>auth</c> only tells the
/// client which identity provider the host app trusts.
///
/// <para>Each member resolves from its environment variable first (values that vary per
/// environment), then <see cref="MobileAppAttribute"/>, then the app itself ([App] title, [Title],
/// the humanized class name). Same members, order and JSON as Java's MobileManifest and Python's
/// mobile_manifest. EXPERIMENTAL (mobile app, 3.0 beta).</para></summary>
internal static class MobileManifest
{
    /// <summary>The endpoint under every mount's base path.</summary>
    public const string Path = "/mateu/v3/manifest";

    /// <summary>The wire version this server speaks: the SAME value every response envelope carries
    /// (<see cref="Mateu.Dtos.UIIncrementDto.CurrentWireVersion"/>, "3.0"). It used to be "3"; a
    /// reader compares the major only, so both spellings are the same wire to it.</summary>
    public const string WireVersion = Mateu.Dtos.UIIncrementDto.CurrentWireVersion;

    /// <summary>The minimum app version when none is declared.</summary>
    public const string DefaultMinAppVersion = "1.0.0";

    /// <summary>The scopes requested when none are declared.</summary>
    public static readonly IReadOnlyList<string> DefaultScopes = ["openid", "profile"];

    /// <summary>The response headers: JSON, publicly cacheable for five minutes, never sniffed.</summary>
    public static readonly IReadOnlyDictionary<string, string> Headers = new Dictionary<string, string>
    {
        ["Content-Type"] = "application/json",
        ["Cache-Control"] = "public, max-age=300",
        ["X-Content-Type-Options"] = "nosniff",
    };

    /// <summary>The app mounted at <paramref name="baseUrl"/>: the class routed there, else the
    /// registry's [App] class (null = none).</summary>
    public static Type? AppTypeOf(MateuRegistry registry, string? baseUrl) =>
        registry.Resolve(null, baseUrl ?? "") ?? registry.AppType;

    /// <summary>The manifest of the app mounted at <paramref name="baseUrl"/>: the class routed
    /// there, else the registry's [App] class.</summary>
    public static string ForMount(MateuRegistry registry, string? baseUrl) => Json(AppTypeOf(registry, baseUrl));

    /// <summary>As <see cref="ForMount(MateuRegistry, string?)"/>, for a mount whose app may be a
    /// <c>type: AppShell</c> definition (<paramref name="shell"/>, null = none): a mount with no app
    /// class is presented by its shell — <c>title:</c>, else <c>pageTitle:</c>; <c>logo:</c> /
    /// <c>favicon:</c>; <c>accentColor:</c> (Java's MobileManifest.sourceOf(AppShell)).</summary>
    public static string ForMount(MateuRegistry registry, string? baseUrl, IDictionary<object, object>? shell) =>
        Json(AppTypeOf(registry, baseUrl), RunningMateuVersion(), shell);

    /// <summary>As <see cref="ForMount(MateuRegistry, string?, IDictionary{object, object}?)"/>, with
    /// the sign-in providers the app declares in code (<c>MateuOptions.SignIn</c>).</summary>
    internal static string ForMount(MateuRegistry registry, string? baseUrl, IDictionary<object, object>? shell, SignInDeclared? signIn) =>
        Json(AppTypeOf(registry, baseUrl), RunningMateuVersion(), shell, signIn);

    /// <summary>The members that describe the app itself — what the web app manifest of the PWA
    /// (<see cref="Pwa"/>) is derived from too, so a rename reaches both.</summary>
    internal sealed record Derived(string Name, string ShortName, string? Icon, string? ThemeColor);

    /// <summary>The name, short name, icon and theme colour of <paramref name="appType"/> (null = an
    /// anonymous "Mateu" app), each from its environment variable, else [MobileApp], else the app.</summary>
    /// <remarks>With no app class, a YAML app shell (<paramref name="shell"/>) presents the mount:
    /// its title, else its pageTitle, its logo else favicon, its accent colour — each still below
    /// its environment variable.</remarks>
    internal static Derived Derive(Type? appType, IDictionary<object, object>? shell = null)
    {
        var mobile = appType?.GetCustomAttribute<MobileAppAttribute>();
        var app = appType?.GetCustomAttribute<AppAttribute>();
        var fromShell = appType is null ? shell : null;
        var name = Setting("MATEU_MOBILE_NAME")
                   ?? Blank(mobile?.Name)
                   ?? Blank(app?.Title)
                   ?? Blank(appType?.GetCustomAttribute<TitleAttribute>()?.Value)
                   ?? (fromShell is null ? null : YamlAppShell.NameOf(fromShell))
                   ?? (appType is null ? "Mateu" : Naming.Humanize(appType.Name));
        var shortName = Setting("MATEU_MOBILE_SHORT_NAME") ?? Blank(mobile?.ShortName) ?? name;
        // like Java's MobileManifest: the app's own presentation when nothing else names them —
        // [Logo] else [FavIcon] for the icon, [App(AccentColor)] for the theme colour
        var icon = Setting("MATEU_MOBILE_ICON") ?? Blank(mobile?.Icon)
                   ?? Blank(appType?.Find<LogoAttribute>()?.Value)
                   ?? Blank(appType?.Find<FavIconAttribute>()?.Value)
                   ?? (fromShell is null ? null : YamlAppShell.IconOf(fromShell));
        var themeColor = Setting("MATEU_MOBILE_THEME_COLOR") ?? Blank(mobile?.ThemeColor)
                         ?? Blank(app?.AccentColor)
                         ?? (fromShell is null ? null : YamlAppShell.AccentOf(fromShell));
        return new Derived(name, shortName, icon, themeColor);
    }

    /// <summary>The manifest of <paramref name="appType"/> (null = an anonymous "Mateu" app).</summary>
    public static string Json(Type? appType) => Json(appType, RunningMateuVersion());

    /// <summary>
    /// As <see cref="Json(Type?)"/>, with the running Mateu version given: it travels as
    /// <c>mateuVersion</c> when it names a release, so a hub app can tell whether it predates this UI.
    /// </summary>
    /// <remarks>With no app class, the mount's YAML app shell <paramref name="shell"/> presents it
    /// (see <see cref="Derive"/>).</remarks>
    public static string Json(Type? appType, string? mateuVersion, IDictionary<object, object>? shell = null) =>
        Json(appType, mateuVersion, shell, null);

    internal static string Json(Type? appType, string? mateuVersion, IDictionary<object, object>? shell, SignInDeclared? signIn)
    {
        var mobile = appType?.GetCustomAttribute<MobileAppAttribute>();
        var (name, shortName, icon, themeColor) = Derive(appType, shell);
        var minAppVersion = Setting("MATEU_MOBILE_MIN_APP_VERSION") ?? Blank(mobile?.MinAppVersion)
                            ?? DefaultMinAppVersion;
        // the ways to sign in (SignInProviders): its first oidc provider offered on mobile also fills
        // the auth.type/issuer/clientId/scopes the published app reads
        var auth = SignInProviders.AuthBlock(signIn, mobile);

        using var buffer = new MemoryStream();
        using (var w = new Utf8JsonWriter(buffer, new JsonWriterOptions
               {
                   Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
               }))
        {
            w.WriteStartObject();
            w.WriteString("name", name);
            w.WriteString("shortName", shortName);
            if (icon is not null) w.WriteString("icon", icon);
            if (themeColor is not null) w.WriteString("themeColor", themeColor);
            w.WriteString("wireVersion", WireVersion);
            w.WriteString("minAppVersion", minAppVersion);
            var release = ReleaseVersion(mateuVersion);
            if (release is not null) w.WriteString("mateuVersion", release);
            // development mode: where the live-reload events are (the native renderers subscribe)
            if (DevSpecs.Enabled) w.WriteString("devEvents", DevSpecs.EventsPath);
            if (auth is not null)
            {
                w.WritePropertyName("auth");
                auth.WriteTo(w);
            }
            w.WriteEndObject();
        }
        return Encoding.UTF8.GetString(buffer.ToArray());
    }

    private static readonly System.Text.RegularExpressions.Regex Release =
        new(@"^\d+\.\d+(\.\d+)?([-.]?(alpha|beta|rc|a|b)\.?\d+)?$");

    /// <summary>
    /// The version when it names a release (<c>3.0.0-beta.33</c>, <c>3.1.0</c>), null for a
    /// development build (<c>3.0.0-dev</c>, <c>0.0.1-MATEU</c>) or none. Build metadata
    /// (<c>+sha</c>) is dropped first. Same rule as Java's and Python's manifests.
    /// </summary>
    public static string? ReleaseVersion(string? version)
    {
        if (string.IsNullOrWhiteSpace(version)) return null;
        var v = version.Trim();
        var plus = v.IndexOf('+');
        if (plus >= 0) v = v[..plus];
        if (v.StartsWith("0.", StringComparison.Ordinal)) return null;
        return Release.IsMatch(v) ? v : null;
    }

    internal static string? RunningMateuVersion() =>
        typeof(MobileManifest).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;

    private static string? Setting(string env) => Blank(Environment.GetEnvironmentVariable(env));

    private static string? Blank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
