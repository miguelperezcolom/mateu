//! The browser security headers of every answer: the same policy as the other backends.

const PERMISSIONS: &str = "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()";

/// Each member is a header, or a part of the content policy. An empty text leaves the header out.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SecurityHeaders {
    pub enabled: bool,
    /// The whole policy, instead of the one made from the members below.
    pub content_security_policy: Option<String>,
    pub csp_report_only: bool,
    /// A policy that also limits where scripts, styles and images come from.
    pub strict_csp: bool,
    pub script_src: String,
    pub style_src: String,
    pub connect_src: String,
    pub font_src: String,
    pub img_src: String,
    pub frame_src: String,
    pub frame_ancestors: String,
    pub permissions_policy: String,
    pub referrer_policy: String,
    pub content_type_options: String,
    pub cross_origin_opener_policy: String,
    pub cross_origin_resource_policy: String,
    pub frame_options: String,
}

impl Default for SecurityHeaders {
    fn default() -> Self {
        Self {
            enabled: true,
            content_security_policy: None,
            csp_report_only: false,
            strict_csp: false,
            script_src: String::new(),
            style_src: String::new(),
            connect_src: String::new(),
            font_src: String::new(),
            img_src: String::new(),
            frame_src: String::new(),
            frame_ancestors: "'self'".into(),
            permissions_policy: PERMISSIONS.into(),
            referrer_policy: "strict-origin-when-cross-origin".into(),
            content_type_options: "nosniff".into(),
            cross_origin_opener_policy: "same-origin-allow-popups".into(),
            cross_origin_resource_policy: String::new(),
            frame_options: String::new(),
        }
    }
}

impl SecurityHeaders {
    /// From `MATEU_SECURITY_HEADERS_*`: `MATEU_SECURITY_HEADERS_SCRIPT_SRC`, …
    pub fn from_env() -> Self {
        Self::from(|name| std::env::var(format!("MATEU_SECURITY_HEADERS_{name}")).ok())
    }

    fn from(value: impl Fn(&str) -> Option<String>) -> Self {
        let mut out = Self::default();
        let is = |name: &str, expected: &str| value(name).is_some_and(|v| v.trim().eq_ignore_ascii_case(expected));
        out.enabled = !is("ENABLED", "false");
        out.csp_report_only = is("CSP_REPORT_ONLY", "true");
        out.strict_csp = is("STRICT_CSP", "true");
        out.content_security_policy = value("CONTENT_SECURITY_POLICY");
        for (name, member) in [
            ("SCRIPT_SRC", &mut out.script_src),
            ("STYLE_SRC", &mut out.style_src),
            ("CONNECT_SRC", &mut out.connect_src),
            ("FONT_SRC", &mut out.font_src),
            ("IMG_SRC", &mut out.img_src),
            ("FRAME_SRC", &mut out.frame_src),
            ("FRAME_ANCESTORS", &mut out.frame_ancestors),
            ("PERMISSIONS_POLICY", &mut out.permissions_policy),
            ("REFERRER_POLICY", &mut out.referrer_policy),
            ("CONTENT_TYPE_OPTIONS", &mut out.content_type_options),
            ("CROSS_ORIGIN_OPENER_POLICY", &mut out.cross_origin_opener_policy),
            ("CROSS_ORIGIN_RESOURCE_POLICY", &mut out.cross_origin_resource_policy),
            ("FRAME_OPTIONS", &mut out.frame_options),
        ] {
            if let Some(value) = value(name) {
                *member = value;
            }
        }
        out
    }

    fn policy(&self) -> String {
        let ancestors = if self.frame_ancestors.trim().is_empty() { "'none'" } else { self.frame_ancestors.trim() };
        let base = format!("object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors {ancestors}");
        if !self.strict_csp {
            return base;
        }
        let more = |sources: &str| sources.replace(',', " ").split_whitespace().map(|s| format!(" {s}")).collect::<String>();
        let frames = more(&self.frame_src);
        let frames = if frames.is_empty() { frames } else { format!("; frame-src 'self'{frames}") };
        format!(
            "default-src 'self'; script-src 'self'{}; style-src 'self' 'unsafe-inline'{}; img-src 'self' data: blob: https:{}; \
             font-src 'self' data:{}; connect-src 'self'{}{frames}; worker-src 'self' blob:; manifest-src 'self'; {base}",
            more(&self.script_src),
            more(&self.style_src),
            more(&self.img_src),
            more(&self.font_src),
            more(&self.connect_src),
        )
    }

    pub(super) fn headers(&self) -> Vec<(String, String)> {
        if !self.enabled {
            return vec![];
        }
        let policy = self.content_security_policy.clone().unwrap_or_else(|| self.policy());
        let policy_header = if self.csp_report_only { "Content-Security-Policy-Report-Only" } else { "Content-Security-Policy" };
        let all = [
            (policy_header, &policy),
            ("Permissions-Policy", &self.permissions_policy),
            ("Referrer-Policy", &self.referrer_policy),
            ("X-Content-Type-Options", &self.content_type_options),
            ("Cross-Origin-Opener-Policy", &self.cross_origin_opener_policy),
            ("Cross-Origin-Resource-Policy", &self.cross_origin_resource_policy),
            ("X-Frame-Options", &self.frame_options),
        ];
        // A line break would end the header, and start another one.
        let sound = all.iter().filter(|(_, v)| !v.trim().is_empty() && !v.contains(['\r', '\n']));
        sound.map(|(n, v)| (n.to_string(), v.trim().to_string())).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_policy_and_its_variables() {
        let headers = SecurityHeaders::default().headers();
        let of = |name: &str| headers.iter().find(|(n, _)| n == name).map(|(_, v)| v.as_str());
        assert_eq!(of("Content-Security-Policy"), Some("object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"));
        assert_eq!(of("X-Content-Type-Options"), Some("nosniff"));
        assert_eq!(of("X-Frame-Options"), None);
        let strict = SecurityHeaders::from(|name| match name {
            "STRICT_CSP" => Some("true".into()),
            "SCRIPT_SRC" => Some("https://a.example, https://b.example".into()),
            "REFERRER_POLICY" => Some(String::new()),
            _ => None,
        });
        assert!(strict.policy().contains("script-src 'self' https://a.example https://b.example;"));
        assert!(!strict.headers().iter().any(|(n, _)| n == "Referrer-Policy"));
        assert!(SecurityHeaders::from(|name| (name == "ENABLED").then(|| "false".into())).headers().is_empty());
    }
}
