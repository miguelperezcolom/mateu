namespace Mateu.Core;

/// <summary>The browser security headers every Mateu response carries — the same policy as the Java
/// backends' <c>SecurityHeaders</c> (<c>mateu.security-headers.*</c>), the TypeScript and Python
/// ports. Keys as in Java (<c>script-src</c>, <c>connect-src</c>, <c>frame-ancestors</c>,
/// <c>content-security-policy</c>, …), from <c>MateuOptions.SecurityHeaders</c> over the
/// <c>MATEU_SECURITY_HEADERS_&lt;KEY&gt;</c> environment variables. An empty value leaves a header
/// out; <c>enabled=false</c> turns them all off. A header the response already carries wins.</summary>
internal static class SecurityHeaders
{
    public const string DefaultPermissionsPolicy =
        "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()";

    /// <summary>The default policy (Java's <c>BASELINE_CSP</c>): restricts nothing a Mateu feature loads.</summary>
    public const string BaselineCsp = "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors {frame-ancestors}";

    public static readonly string[] Keys =
    [
        "enabled", "strict-csp", "content-security-policy", "csp-report-only", "script-src", "style-src", "connect-src",
        "font-src", "img-src", "frame-src", "frame-ancestors", "permissions-policy", "referrer-policy",
        "content-type-options", "cross-origin-opener-policy", "cross-origin-resource-policy", "frame-options",
    ];

    /// <summary>The configuration from <c>MATEU_SECURITY_HEADERS_&lt;KEY&gt;</c> (only the ones set),
    /// overlaid with <paramref name="overrides"/>.</summary>
    public static Dictionary<string, string> Config(IReadOnlyDictionary<string, string>? overrides,
        Func<string, string?>? env = null)
    {
        env ??= Environment.GetEnvironmentVariable;
        var config = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var key in Keys)
        {
            var value = env("MATEU_SECURITY_HEADERS_" + key.Replace('-', '_').ToUpperInvariant());
            if (value is not null) config[key] = value;
        }
        if (overrides is not null)
            foreach (var (key, value) in overrides) config[key] = value;
        return config;
    }

    /// <summary>Header name → value, in a stable order; empty when turned off.</summary>
    public static IReadOnlyList<KeyValuePair<string, string>> Build(IReadOnlyDictionary<string, string> config)
    {
        string? Get(string key) => config.TryGetValue(key, out var v) ? v : null;
        if (string.Equals(Get("enabled")?.Trim(), "false", StringComparison.OrdinalIgnoreCase)) return [];
        string Extra(string key)
        {
            var v = Get(key)?.Trim();
            if (string.IsNullOrEmpty(v)) return "";
            return " " + string.Join(' ', v.Replace(',', ' ').Split(' ', StringSplitOptions.RemoveEmptyEntries));
        }
        string Or(string key, string fallback) => Get(key) ?? fallback;
        var csp = Get("content-security-policy");
        var frameAncestors = Or("frame-ancestors", "'self'").Trim();
        if (frameAncestors.Length == 0) frameAncestors = "'none'";
        if (csp is null && !string.Equals(Get("strict-csp")?.Trim(), "true", StringComparison.OrdinalIgnoreCase))
            csp = BaselineCsp.Replace("{frame-ancestors}", frameAncestors);
        if (csp is null)
        {
            var frameSrc = Extra("frame-src");
            csp = "default-src 'self'; script-src 'self'" + Extra("script-src")
                + "; style-src 'self' 'unsafe-inline'" + Extra("style-src")
                + "; img-src 'self' data: blob: https:" + Extra("img-src")
                + "; font-src 'self' data:" + Extra("font-src")
                + "; connect-src 'self'" + Extra("connect-src")
                + (frameSrc.Length == 0 ? "" : "; frame-src 'self'" + frameSrc)
                + "; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self';"
                + " form-action 'self'; frame-ancestors " + frameAncestors;
        }
        var reportOnly = string.Equals(Get("csp-report-only")?.Trim(), "true", StringComparison.OrdinalIgnoreCase);
        var output = new List<KeyValuePair<string, string>>();
        void Put(string name, string? value)
        {
            if (!string.IsNullOrWhiteSpace(value)) output.Add(new(name, value.Trim()));
        }
        Put(reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy", csp);
        Put("Permissions-Policy", Or("permissions-policy", DefaultPermissionsPolicy));
        Put("Referrer-Policy", Or("referrer-policy", "strict-origin-when-cross-origin"));
        Put("X-Content-Type-Options", Or("content-type-options", "nosniff"));
        Put("Cross-Origin-Opener-Policy", Or("cross-origin-opener-policy", "same-origin-allow-popups"));
        Put("Cross-Origin-Resource-Policy", Or("cross-origin-resource-policy", ""));
        Put("X-Frame-Options", Or("frame-options", "")); // CSP frame-ancestors covers framing
        return output;
    }
}
