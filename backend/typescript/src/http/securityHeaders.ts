// The browser security headers every Mateu response carries — the same policy as the Java
// backends' SecurityHeaders (mateu.security-headers.*). Configured with `securityHeaders` in the
// options or the MATEU_SECURITY_HEADERS_* environment variables (MATEU_SECURITY_HEADERS_SCRIPT_SRC,
// …); an empty value leaves a header out, MATEU_SECURITY_HEADERS_ENABLED=false turns them all off.
// A header the response already carries wins.

/** The keys, as in Java's `mateu.security-headers.<key>`. */
export type SecurityHeadersConfig = Partial<
  Record<
    | "enabled"
    | "content-security-policy"
    | "csp-report-only"
    | "strict-csp"
    | "script-src"
    | "style-src"
    | "connect-src"
    | "font-src"
    | "img-src"
    | "frame-src"
    | "frame-ancestors"
    | "permissions-policy"
    | "referrer-policy"
    | "content-type-options"
    | "cross-origin-opener-policy"
    | "cross-origin-resource-policy"
    | "frame-options",
    string
  >
>;

export const DEFAULT_PERMISSIONS_POLICY =
  "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()";

/** The default policy (Java's SecurityHeaders.BASELINE_CSP): restricts nothing a Mateu feature loads. */
export const BASELINE_CSP = "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors {frame-ancestors}";

const KEYS: (keyof SecurityHeadersConfig)[] = [
  "enabled", "strict-csp", "content-security-policy", "csp-report-only", "script-src", "style-src", "connect-src", "font-src",
  "img-src", "frame-src", "frame-ancestors", "permissions-policy", "referrer-policy", "content-type-options",
  "cross-origin-opener-policy", "cross-origin-resource-policy", "frame-options",
];

/** The configuration from MATEU_SECURITY_HEADERS_<KEY> variables (only the ones that are set). */
export function securityHeadersFromEnv(env: Record<string, string | undefined> = process.env): SecurityHeadersConfig {
  const config: SecurityHeadersConfig = {};
  for (const key of KEYS) {
    const value = env["MATEU_SECURITY_HEADERS_" + key.replace(/-/g, "_").toUpperCase()];
    if (value !== undefined) config[key] = value;
  }
  return config;
}

export function securityHeaders(config: SecurityHeadersConfig = {}): Record<string, string> {
  if ((config.enabled ?? "").trim().toLowerCase() === "false") return {};
  const extra = (key: keyof SecurityHeadersConfig): string => {
    const v = (config[key] ?? "").trim();
    return v ? " " + v.replace(/,/g, " ").replace(/\s+/g, " ") : "";
  };
  const or = (key: keyof SecurityHeadersConfig, fallback: string): string => config[key] ?? fallback;
  let csp = config["content-security-policy"];
  const frameAncestors = or("frame-ancestors", "'self'").trim() || "'none'";
  if (csp === undefined && (config["strict-csp"] ?? "").trim().toLowerCase() !== "true") {
    csp = BASELINE_CSP.replace("{frame-ancestors}", frameAncestors);
  }
  if (csp === undefined) {
    const frameSrc = extra("frame-src");
    csp =
      "default-src 'self'; script-src 'self'" + extra("script-src") +
      "; style-src 'self' 'unsafe-inline'" + extra("style-src") +
      "; img-src 'self' data: blob: https:" + extra("img-src") +
      "; font-src 'self' data:" + extra("font-src") +
      "; connect-src 'self'" + extra("connect-src") +
      (frameSrc ? "; frame-src 'self'" + frameSrc : "") +
      "; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors " +
      frameAncestors;
  }
  const reportOnly = (config["csp-report-only"] ?? "").trim().toLowerCase() === "true";
  const out: Record<string, string> = {};
  const put = (name: string, value: string | undefined) => {
    if (value !== undefined && value.trim()) out[name] = value.trim();
  };
  put(reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy", csp);
  put("Permissions-Policy", or("permissions-policy", DEFAULT_PERMISSIONS_POLICY));
  put("Referrer-Policy", or("referrer-policy", "strict-origin-when-cross-origin"));
  put("X-Content-Type-Options", or("content-type-options", "nosniff"));
  put("Cross-Origin-Opener-Policy", or("cross-origin-opener-policy", "same-origin-allow-popups"));
  put("Cross-Origin-Resource-Policy", or("cross-origin-resource-policy", ""));
  put("X-Frame-Options", or("frame-options", "")); // CSP frame-ancestors covers framing
  return out;
}

/** Adds each header the response does not already carry (names compared case-insensitively). */
export function applySecurityHeaders(headers: Record<string, string>, policy: Record<string, string>): void {
  const present = new Set(Object.keys(headers).map((k) => k.toLowerCase()));
  for (const [name, value] of Object.entries(policy)) {
    if (!present.has(name.toLowerCase())) headers[name] = value;
  }
}
