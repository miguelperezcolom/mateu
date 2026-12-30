using System.IO.Compression;

namespace Mateu.Core;

/// <summary>
/// Serving a web renderer's page from this server — the .NET twin of Java's <c>IndexPage</c> +
/// <c>SpaFallback</c> + <c>StaticAssetCaching</c> (<c>io.mateu.core.infra</c>).
/// </summary>
/// <remarks>
/// A Java app serves its UI itself: the <c>mateu-vaadin</c> / <c>mateu-vaadin-aura</c> / <c>mateu-redwood</c> / <c>mateu-primer</c> / <c>mateu-ui5</c> / <c>mateu-slds</c> jar on the
/// classpath brings the renderer's page (<c>static/_index.html</c>) and assets, and the generated
/// controller answers the mount and its deep links with that page aimed at the mount. This port
/// answered the sync API only, so a first-time user had nothing to open in a browser. Given a
/// RENDERER — the <c>static/</c> folder of one of those jars, or the jar itself — the adapter serves
/// the same page the same way: the index at the mount and at every deep link under it (a GET that
/// accepts HTML and names no file), the assets at the origin root (where the renderer's page
/// references them), and nothing under <c>/mateu</c> (an API miss stays a 404, never the page).
/// The renderer is not packaged with the NuGet: point <c>MapMateu(ui: …)</c> / <c>MATEU_UI</c> at the
/// jar downloaded from Maven Central (<c>io.mateu:mateu-vaadin</c>, <c>mateu-vaadin-aura</c>, <c>mateu-redwood</c>, <c>mateu-primer</c>, <c>mateu-ui5</c> or <c>mateu-slds</c>, the
/// version of the wire you target) or at its extracted <c>static/</c> folder.
/// </remarks>
internal static class UiPage
{
    /// <summary><paramref name="html"/> with the [Meta] elements of <paramref name="type"/> at the end of its
    /// head (Java's IndexPage extraHead), attribute values escaped.</summary>
    public static string WithMetas(string html, Type? type)
    {
        // reflection does not promise the order of repeated attributes; the metadata keeps the declared one
        var tags = string.Concat((type?.GetCustomAttributesData() ?? [])
            .Where(d => d.AttributeType == typeof(Mateu.Uidl.MetaAttribute))
            .Select(d =>
            {
                string Named(string name) => d.NamedArguments.FirstOrDefault(a => a.MemberName == name).TypedValue.Value as string ?? "";
                var attributes = new[]
                {
                    ("name", Named("Name")), ("http-equiv", Named("HttpEquiv")), ("charset", Named("Charset")),
                }.Where(a => a.Item2.Length > 0).Append(("content", d.ConstructorArguments[0].Value as string ?? ""));
                return "<meta " + string.Join(" ", attributes.Select(a => $"{a.Item1}=\"{System.Net.WebUtility.HtmlEncode(a.Item2)}\"")) + ">";
            }));
        var end = html.IndexOf("</head>", StringComparison.Ordinal);
        return tags.Length == 0 || end < 0 ? html : html.Insert(end, tags);
    }

    /// <summary>The renderer the server serves, when not passed to <c>MapMateu(ui: …)</c>.</summary>
    public const string EnvVar = "MATEU_UI";

    /// <summary>Where the renderer's page and assets sit inside a renderer jar.</summary>
    public const string JarPrefix = "static/";

    public const string Index = "_index.html";

    /// <summary>The renderer jars' page for a CDN / static host (scripts/static-site-page.mjs): a
    /// backend never serves it (Java <c>DeployablePage</c>, Python <c>ui_page.DEPLOYABLE_PAGE</c>).</summary>
    public const string DeployablePage = "index.html";

    public const string TitleMarker = "AQUIELTITULODELAPAGINA";
    public const string UiFrom = "<!-- AQUIUI -->";
    public const string UiTo = "<!-- HASTAAQUIUI -->";
    public const string FaviconMarker = "<!-- AQUIFAVICON -->";

    /// <summary>Java's <c>IndexPage.DEFAULT_FAVICON</c>, byte for byte: the favicon a renderer page
    /// carries (Mateu's icon, served by the renderer next to its assets), never the build tool's
    /// <c>/vite.svg</c>; the app's own favicon arrives with the shell (<c>SetFavicon</c>).</summary>
    public const string DefaultFavicon = "<link rel=\"icon\" type=\"image/svg+xml\" href=\"/assets/mateu-icon.svg\" />";

    /// <summary>Java's <c>IndexPage.MARKERS</c>: the template markers none of which is left in a served page.</summary>
    public static readonly string[] Markers =
    [
        "<!-- AQUIFAVICON -->", "<!-- AQUIKEYCLOAK -->", "<!-- AQUIJS -->", "<!-- HASTAAQUIJS -->",
        "<!-- AQUIUI -->", "<!-- HASTAAQUIUI -->",
    ];

    /// <summary>Java's <c>IndexPage.withoutMarkers</c>: <paramref name="html"/> without the template's
    /// marker comments (a served page showed them in view-source). Applied last.</summary>
    public static string WithoutMarkers(string html)
    {
        foreach (var marker in Markers) html = html.Replace(marker, "");
        return html;
    }

    /// <summary>Java's <c>IndexPage.DEFERRED_BOOT</c>, byte for byte: boots a page that parks its
    /// scripts as <c>type="text/mateu-deferred"</c> (the Redwood / Visual Builder page), in order,
    /// awaiting each, and explains itself instead of staying blank when one cannot be loaded. A
    /// no-op on the Vite-built Vaadin page, which has no deferred scripts.</summary>
    public const string DeferredBoot =
        "<script>(function(){var all=document.getElementsByTagName('script'),d=[];"
        + "for(var j=0;j<all.length;j++){if(all[j].type==='text/mateu-deferred')d.push(all[j]);}"
        + "if(!d.length)return;"
        + "function fail(u){console.log('mateu: deferred boot failed',u);"
        + "if(document.getElementById('mateu-boot-failed'))return;"
        + "var f=document.createElement('div');f.id='mateu-boot-failed';f.setAttribute('role','alert');"
        + "f.setAttribute('style','font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif;max-width:40rem;margin:15vh auto;padding:1.5rem;line-height:1.5;color:#1a1a1a;background:#fff;border:1px solid #ddd;border-radius:8px;');"
        + "f.innerHTML='<h1 style=\"font-size:1.4rem;margin:0 0 .5rem\">The application could not start</h1>'"
        + "+'<p>A script it needs could not be loaded:</p><p><code style=\"word-break:break-all\"></code></p>'"
        + "+'<p>Check your network connection, or whether a proxy or a content security policy blocks it.</p>'"
        + "+'<p><a href=\"\">Try again</a></p>';"
        + "f.querySelector('code').textContent=u;"
        + "f.querySelector('a').addEventListener('click',function(e){e.preventDefault();location.reload();});"
        + "document.body.appendChild(f);}"
        + "var i=0;(function n(){if(i>=d.length)return;var o=d[i++],s=document.createElement('script');"
        + "for(var k=0;k<o.attributes.length;k++){var a=o.attributes[k];"
        + "if(a.name==='type'||a.name==='data-src')continue;s.setAttribute(a.name,a.value);}"
        + "var u=o.getAttribute('data-src');"
        + "if(u){s.onload=n;s.onerror=function(){fail(u);};s.src=u;}else{s.text=o.textContent;}"
        + "o.parentNode.replaceChild(s,o);if(!u)n();})();})();</script>";

    /// <summary>Folders whose files the browser must revalidate on every load (their names carry no
    /// hash — Java's StaticAssetCaching.REVALIDATE_FOLDERS); a <c>/version_&lt;ts&gt;/</c> path is immutable.</summary>
    public static readonly string[] RevalidateFolders = ["assets", "js", "myassets", "_redwood"];
    public const string ImmutableCacheControl = "max-age=31536000, public, immutable";
    public const string RevalidateCacheControl = "no-cache";

    private static readonly Dictionary<string, string> ContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".js"] = "text/javascript", [".mjs"] = "text/javascript", [".css"] = "text/css",
        [".json"] = "application/json", [".map"] = "application/json", [".svg"] = "image/svg+xml",
        [".woff2"] = "font/woff2", [".woff"] = "font/woff", [".ttf"] = "font/ttf",
        [".html"] = "text/html; charset=utf-8", [".png"] = "image/png", [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg", [".gif"] = "image/gif", [".ico"] = "image/x-icon", [".txt"] = "text/plain",
        [".webp"] = "image/webp", [".wasm"] = "application/wasm",
    };

    private static string Attr(string value) => value.Replace("&", "&amp;").Replace("\"", "&quot;");

    /// <summary>Java's <c>IndexPage.mountUi</c>: the <c>&lt;!-- AQUIUI --&gt;…&lt;!-- HASTAAQUIUI --&gt;</c>
    /// region becomes a <c>&lt;mateu-ui&gt;</c> root aimed at the mount, followed by the deferred-boot
    /// replayer. A page without the markers is returned unchanged.</summary>
    /// Under a <paramref name="publicBase"/> (<see cref="PublicBase"/>) the root aims at the PUBLIC
    /// path of the mount and carries <c>publicBase</c>, as on Java.
    public static string MountUi(string html, string baseUrl, bool debug = false, string? publicBase = null)
    {
        var from = html.IndexOf(UiFrom, StringComparison.Ordinal);
        var to = html.IndexOf(UiTo, StringComparison.Ordinal);
        if (from < 0 || to < from) return html;
        var b = PublicBase.Normalize(publicBase);
        var mount = b + baseUrl;
        var root = "<mateu-ui baseUrl=\"" + Attr(mount) + "\" pathPrefix=\"" + Attr(mount) + "\""
                   + (b.Length == 0 ? "" : " publicBase=\"" + Attr(b) + "\"")
                   + (debug ? " debug=\"true\"" : "") + " style=\"width:100%;height:100vh;\"></mateu-ui>";
        return html[..from] + root + DeferredBoot + html[to..];
    }

    /// <summary>Whether <c>X-Forwarded-Prefix</c> is honoured, when <c>MateuOptions.ForwardedPrefixTrusted</c>
    /// is not set (Java: <c>mateu.forwarded-prefix.trusted</c>).</summary>
    public const string ForwardedPrefixTrustedEnvVar = "MATEU_FORWARDED_PREFIX_TRUSTED";

    /// <summary>The header a prefix-stripping proxy sets.</summary>
    public const string ForwardedPrefixHeader = "X-Forwarded-Prefix";

    private static readonly System.Text.RegularExpressions.Regex SafePrefix =
        new(@"^(/[A-Za-z0-9._~!$&'()*+,;=:@%-]+)+$");

    public static bool ForwardedPrefixTrustedByEnvironment() =>
        System.Environment.GetEnvironmentVariable(ForwardedPrefixTrustedEnvVar)?.Trim().ToLowerInvariant() == "true";

    /// <summary>Java's <c>ForwardedPrefix.normalize</c>: "" or <c>/a/b</c> — the first value of a list, a
    /// leading slash, no trailing one, and "" for anything that is not a plain path.</summary>
    public static string NormalizePrefix(string? prefix)
    {
        if (string.IsNullOrEmpty(prefix)) return "";
        var comma = prefix.IndexOf(',');
        var value = (comma >= 0 ? prefix[..comma] : prefix).Trim().TrimEnd('/');
        if (value.Length == 0) return "";
        if (!value.StartsWith('/')) value = "/" + value;
        return SafePrefix.IsMatch(value) && !value.Contains("/../", StringComparison.Ordinal)
                                         && !value.EndsWith("/..", StringComparison.Ordinal)
            ? value
            : "";
    }

    /// <summary>Java's <c>ForwardedPrefix.of</c>: the trusted <c>X-Forwarded-Prefix</c> when there is one,
    /// else the host's own path base (<c>HttpRequest.PathBase</c>, <c>UsePathBase</c>); "" for none.</summary>
    public static string RequestPrefix(string? pathBase, string? forwardedPrefix, bool trusted)
    {
        if (trusted)
        {
            var forwarded = NormalizePrefix(forwardedPrefix);
            if (forwarded.Length > 0) return forwarded;
        }
        return NormalizePrefix(pathBase);
    }

    /// <summary>The renderer's page aimed at <paramref name="baseUrl"/> (the mount, "" for the root) and titled.</summary>
    /// <remarks>Like Java's <c>IndexPage.render</c>: the favicon marker becomes
    /// <see cref="DefaultFavicon"/> and no template marker is left in the page. With
    /// <paramref name="oracleCdn"/> (an already validated mirror, see <see cref="ResolveOracleCdn"/>)
    /// Oracle's CDN URLs are re-pointed at it AFTER the markers are filled.</remarks>
    /// Under a <paramref name="publicBase"/> the template's root-relative URLs are rewritten first
    /// (<see cref="PublicBase.Rewrite"/>).
    public static string RenderIndex(string template, string baseUrl, string title, bool debug = false,
        string? oracleCdn = null, string? publicBase = null) =>
        RewriteOracleCdn(WithoutMarkers(MountUi(
            PublicBase.Rewrite(template.Replace(FaviconMarker, DefaultFavicon).Replace(TitleMarker, title), publicBase),
            baseUrl, debug, publicBase)), oracleCdn);

    /// <summary>The mirror of Oracle's CDN, when not set in <c>MateuOptions.OracleCdnUrl</c> (Java:
    /// <c>mateu.oracle-cdn.url</c> / <c>MATEU_ORACLE_CDN_URL</c>).</summary>
    public const string OracleCdnEnvVar = "MATEU_ORACLE_CDN_URL";

    /// <summary>What the Redwood page loads JET, Spectra (oj-sp), the Visual Builder runtime and the
    /// gallery images from. Mateu never bundles Oracle's files: an organisation that must not depend
    /// on Oracle's CDN at runtime hosts a mirror of this folder, and the page is re-pointed at it.</summary>
    public const string OracleCdn = "https://static.oracle.com/cdn";

    /// <summary>The preconnect hint the Redwood page carries for Oracle's CDN origin.</summary>
    public const string OracleCdnPreconnect = "href=\"https://static.oracle.com\"";

    /// <summary>The mirror to serve Oracle's CDN content from: <paramref name="configured"/> when not
    /// blank, else <c>MATEU_ORACLE_CDN_URL</c>; null (off — the page is unchanged) when neither is set
    /// or the value is not usable, in which case <paramref name="rejected"/> carries a message to log.
    /// Usable = an absolute http(s) URL with no quote, <c>&lt;</c>, <c>&gt;</c> or whitespace (it is
    /// written into HTML attributes and inline script); a trailing slash is dropped.</summary>
    public static string? ResolveOracleCdn(string? configured, out string? rejected)
    {
        rejected = null;
        var value = string.IsNullOrWhiteSpace(configured) ? Environment.GetEnvironmentVariable(OracleCdnEnvVar) : configured;
        if (string.IsNullOrWhiteSpace(value)) return null;
        var trimmed = value.Trim();
        var unsafeChar = trimmed.Any(c => c is '"' or '\'' or '<' or '>' or '`' || char.IsWhiteSpace(c) || char.IsControl(c));
        if (unsafeChar
            || !Uri.TryCreate(trimmed, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
            || string.IsNullOrEmpty(uri.Host))
        {
            rejected = "Ignoring the Oracle CDN mirror (MateuOptions.OracleCdnUrl / " + OracleCdnEnvVar + ") '"
                       + MateuLogging.Safe(trimmed) + "': it must be an absolute http(s) URL with no quotes, '<', '>' "
                       + "or whitespace. The Redwood page keeps loading from " + OracleCdn + ".";
            return null;
        }
        return trimmed.TrimEnd('/');
    }

    /// <summary>Java's <c>IndexPage.withOracleCdn</c>: every <see cref="OracleCdn"/> in
    /// <paramref name="html"/> becomes <paramref name="mirror"/>, and the preconnect to Oracle's origin
    /// becomes one to the mirror's origin. Nothing else changes; a null mirror leaves the page as is.</summary>
    public static string RewriteOracleCdn(string html, string? mirror)
    {
        if (string.IsNullOrEmpty(mirror)) return html;
        var origin = new Uri(mirror).GetLeftPart(UriPartial.Authority);
        return html.Replace(OracleCdn, mirror, StringComparison.Ordinal)
            .Replace(OracleCdnPreconnect, "href=\"" + origin + "\"", StringComparison.Ordinal);
    }

    /// <summary>Java's <c>SpaFallback.ASSET_EXTENSIONS</c>: a path whose last segment ends in one of
    /// them is a FILE; any other path — <c>/people/ana.perez</c>, <c>/versions/1.2</c> — is a route,
    /// dots and all (any dot used to make it a file, so a deep link to a dotted id was a 404).</summary>
    private static readonly System.Text.RegularExpressions.Regex Asset = new(
        @"\.(?:js|mjs|cjs|map|css|html?|json|webmanifest|xml|txt|csv|pdf|png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?|woff2?|ttf|otf|eot|mp4|webm|ogg|mp3|wav|m4a|wasm|zip|gz|br|ya?ml|md|bcmap)$",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.Compiled);

    /// <summary>Java's <c>SpaFallback.isAsset</c>: the last segment ends in an asset's extension.</summary>
    public static bool IsAsset(string? path)
    {
        if (string.IsNullOrEmpty(path)) return false;
        var query = path.IndexOf('?');
        var bare = query < 0 ? path : path[..query];
        return Asset.IsMatch(bare[(bare.LastIndexOf('/') + 1)..]);
    }

    /// <summary>Java's <c>SpaFallback.candidate</c>: a deep link the page may answer — not the root
    /// itself, not an asset (<see cref="IsAsset"/>), and never the API (<c>/mateu/…</c>).</summary>
    public static bool SpaCandidate(string? path) =>
        !string.IsNullOrEmpty(path) && path != "/" && !IsAsset(path) && !path.StartsWith("/mateu", StringComparison.Ordinal);

    /// <summary>Java's <c>SpaFallback.acceptsHtml</c>: a browser navigation (or no preference) — a data
    /// fetch asking for JSON (or <c>*/*</c>) is never answered with the page.</summary>
    public static bool AcceptsHtml(string? accept) =>
        string.IsNullOrWhiteSpace(accept) || accept.Contains("text/html", StringComparison.Ordinal);

    /// <summary>Whether <paramref name="path"/> is the mount or a deep link under it ("" = the root).</summary>
    public static bool UnderMount(string path, string baseUrl) =>
        baseUrl.Length == 0 || path == baseUrl || path.StartsWith(baseUrl + "/", StringComparison.Ordinal);

    /// <summary>Java's <c>StaticAssetCaching.cacheControlFor</c>.</summary>
    public static string? CacheControlFor(string path)
    {
        if (!path.StartsWith('/')) return null;
        if (path.StartsWith("/version_", StringComparison.Ordinal) && path.IndexOf('/', 1) > 0) return ImmutableCacheControl;
        foreach (var folder in RevalidateFolders)
            if (path.StartsWith("/" + folder + "/", StringComparison.Ordinal)) return RevalidateCacheControl;
        return null;
    }

    // ── gzip of the renderer's text files: Java's io.mateu.core.infra.AssetCompression ─────────────

    /// <summary>Smaller files are served as they are.</summary>
    public const int GzipMinBytes = 1024;

    private static readonly HashSet<string> Compressible = new(StringComparer.OrdinalIgnoreCase)
        { ".js", ".mjs", ".css", ".html", ".htm", ".json", ".map", ".svg", ".txt", ".md", ".xml", ".wasm" };

    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, byte[]> Gzips = new();

    /// <summary>Whether the path names a text format worth compressing (Java's <c>compressible</c>).</summary>
    public static bool IsCompressible(string path)
    {
        var query = path.IndexOf('?');
        return Compressible.Contains(Path.GetExtension(query < 0 ? path : path[..query]));
    }

    /// <summary>Whether an <c>Accept-Encoding</c> accepts gzip: named (or <c>*</c>) without <c>q=0</c>.</summary>
    public static bool AcceptsGzip(string? acceptEncoding)
    {
        if (string.IsNullOrWhiteSpace(acceptEncoding)) return false;
        bool? star = null;
        foreach (var part in acceptEncoding.Split(','))
        {
            var pieces = part.Trim().Split(';');
            var coding = pieces[0].Trim().ToLowerInvariant();
            var refused = false;
            foreach (var p in pieces.Skip(1))
            {
                var param = p.Trim().ToLowerInvariant().Replace(" ", "");
                if (param.StartsWith("q="))
                    refused = !double.TryParse(param[2..], System.Globalization.NumberStyles.Float,
                        System.Globalization.CultureInfo.InvariantCulture, out var q) || q <= 0;
            }
            if (coding is "gzip" or "x-gzip") return !refused;
            if (coding == "*") star = !refused;
        }
        return star == true;
    }

    /// <summary>At most this many compressed files are kept: the renderer ships a few dozen text
    /// files, so the bound is only ever reached by files replaced over and over (a dev rebuild).</summary>
    internal const int MaxGzipEntries = 256;

    /// <summary>How many compressed files are cached (tests).</summary>
    internal static int GzipCacheCount => Gzips.Count;

    /// <summary>The gzip bytes of a renderer file, compressed once per CONTENT: the cache is keyed
    /// by the bytes (their size and SHA-256), never by the request path — <c>/assets//x.js</c>,
    /// <c>/assets///x.js</c>… name one file and must not each take an entry (an unauthenticated
    /// request could grow the cache without bound) — and it is bounded: past
    /// <see cref="MaxGzipEntries"/> it starts over. A replaced file is compressed again.</summary>
    public static byte[] Gzipped(string path, byte[] raw)
    {
        var key = raw.Length + "|" + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(raw));
        if (!Gzips.ContainsKey(key) && Gzips.Count >= MaxGzipEntries) Gzips.Clear();
        return Gzips.GetOrAdd(key, _ =>
        {
            using var output = new MemoryStream(Math.Max(64, raw.Length / 3));
            using (var gz = new GZipStream(output, CompressionLevel.SmallestSize, leaveOpen: true)) gz.Write(raw);
            return output.ToArray();
        });
    }

    // ── validators of the renderer's files: Java's StaticAssetCaching.weakEtag + AssetCompression ──

    /// <summary>A weak ETag from a file's size and modification time (ms since the epoch) — the same
    /// text Java's <c>StaticAssetCaching.weakEtag</c> sends: cheap (no hashing of the bytes), and weak
    /// so that a compressing proxy in front does not make it wrong.</summary>
    public static string? WeakEtag(long size, long modifiedMs) =>
        size < 0 || modifiedMs <= 0 ? null : $"W/\"{size:x}-{modifiedMs:x}\"";

    /// <summary>The validator of the gzip variant: <c>W/"a-b"</c> → <c>W/"a-b-gzip"</c> (Java's
    /// <c>AssetCompression.gzipEtag</c>), so a cache never answers one encoding with the other's bytes.</summary>
    public static string? GzipEtag(string? etag) =>
        etag is null || !etag.EndsWith('"') ? etag : etag[..^1] + "-gzip\"";

    /// <summary>Whether a conditional GET can be answered 304: <c>If-None-Match</c> decides when present
    /// (weak comparison, <c>*</c> matches), else <c>If-Modified-Since</c> (second precision) — RFC 9110
    /// §13.2.2, what Spring's resource handler does on the Java side.</summary>
    public static bool NotModified(string? ifNoneMatch, string? ifModifiedSince, string? etag, long modifiedMs)
    {
        if (!string.IsNullOrWhiteSpace(ifNoneMatch))
        {
            if (etag is null) return false;
            if (ifNoneMatch.Trim() == "*") return true;
            static string Opaque(string tag)
            {
                tag = tag.Trim();
                return tag.StartsWith("W/", StringComparison.Ordinal) ? tag[2..] : tag;
            }
            var mine = Opaque(etag);
            return ifNoneMatch.Split(',').Any(tag => Opaque(tag) == mine);
        }
        if (!string.IsNullOrWhiteSpace(ifModifiedSince) && modifiedMs > 0
            && DateTimeOffset.TryParse(ifModifiedSince.Trim(), System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.AssumeUniversal, out var since))
            return modifiedMs / 1000 <= since.ToUnixTimeSeconds();
        return false;
    }

    public static string ContentTypeOf(string path) =>
        ContentTypes.TryGetValue(Path.GetExtension(path), out var type) ? type : "application/octet-stream";

    /// <summary>What a BROWSER gets at the mount of a server that serves no renderer: a short
    /// explanation instead of a bare 404 — the first thing a newcomer does with a running starter is
    /// open its URL. Answered with status 404 (there is no page here), only to a request that
    /// explicitly accepts HTML; identical in the Python port (<c>ui_page.api_hint_page</c>).</summary>
    public static string ApiHintPage(string baseUrl)
    {
        var mount = baseUrl.TrimEnd('/').Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;");
        return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">"
               + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
               + "<title>Mateu API</title></head>"
               + "<body style=\"font-family:system-ui,sans-serif;max-width:42rem;margin:3rem auto;padding:0 1rem;line-height:1.5\">"
               + "<h1>This server answers the Mateu API</h1>"
               + "<p>It serves the sync API at <code>POST " + mount + "/mateu/v3/sync/{route}</code>, which every Mateu "
               + "renderer (web, mobile, IDE) can render, but no web page.</p>"
               + "<p>To open the app in this browser, set <code>" + EnvVar + "</code> to the "
               + "<code>io.mateu:mateu-vaadin</code> (or <code>mateu-redwood</code>, <code>mateu-primer</code>, <code>mateu-ui5</code>, <code>mateu-slds</code>) jar, or to its "
               + "<code>static/</code> folder, and restart; or pass the same location as <code>ui</code> when "
               + "registering Mateu.</p></body></html>";
    }

    /// <summary>The renderer to serve: <paramref name="ui"/> when given, else <c>MATEU_UI</c>, else none (API only).</summary>
    public static RendererFiles? ConfiguredRenderer(string? ui)
    {
        var location = ui ?? Environment.GetEnvironmentVariable(EnvVar);
        return string.IsNullOrWhiteSpace(location) ? null : RendererFiles.At(location);
    }
}

/// <summary>A web renderer's files: a directory holding <c>_index.html</c> and its assets (a jar's
/// extracted <c>static/</c> folder, a renderer's <c>dist/</c>), or the jar/zip itself, read in place
/// (only its <c>static/</c> entries: never META-INF, never classes).</summary>
internal sealed class RendererFiles
{
    public string Location { get; }
    public bool IsArchive { get; }

    private RendererFiles(string location, bool isArchive)
    {
        Location = location;
        IsArchive = isArchive;
    }

    public static RendererFiles At(string location)
    {
        var full = Path.GetFullPath(location);
        if (!File.Exists(full) && !Directory.Exists(full))
            throw new FileNotFoundException($"Mateu UI renderer not found at {full}");
        var files = new RendererFiles(full, File.Exists(full));
        if (files.Read(UiPage.Index) is null)
            throw new FileNotFoundException(
                $"{full} is not a Mateu web renderer: no {UiPage.Index} (expected the static/ folder of "
                + "io.mateu:mateu-vaadin, mateu-redwood, mateu-primer, mateu-ui5 or mateu-slds, or the jar itself)");
        return files;
    }

    /// <summary>The bytes of <paramref name="relative"/> (<c>assets/mateu-vaadin.js</c>), or null when
    /// it is not a file of this renderer. Never escapes the renderer's root.</summary>
    public byte[]? Read(string relative)
    {
        relative = relative.TrimStart('/');
        if (relative.Length == 0 || relative.Split('/').Contains("..")) return null;
        if (IsArchive)
        {
            try
            {
                using var jar = ZipFile.OpenRead(Location);
                var entry = jar.GetEntry(UiPage.JarPrefix + relative);
                if (entry is null || entry.FullName.EndsWith('/')) return null;
                using var stream = entry.Open();
                using var buffer = new MemoryStream();
                stream.CopyTo(buffer);
                return buffer.ToArray();
            }
            catch (InvalidDataException)
            {
                return null;
            }
        }
        var file = Path.GetFullPath(Path.Combine(Location, relative));
        if (!file.StartsWith(Location + Path.DirectorySeparatorChar, StringComparison.Ordinal)) return null;
        return File.Exists(file) ? File.ReadAllBytes(file) : null;
    }

    /// <summary>(size, modification time in ms since the epoch) of <paramref name="relative"/>, or null
    /// when it is not a file of this renderer — what the asset's validators (ETag, Last-Modified) are
    /// made of.</summary>
    public (long Size, long ModifiedMs)? Stamp(string relative)
    {
        relative = relative.TrimStart('/');
        if (relative.Length == 0 || relative.Split('/').Contains("..")) return null;
        if (IsArchive)
        {
            try
            {
                using var jar = ZipFile.OpenRead(Location);
                var entry = jar.GetEntry(UiPage.JarPrefix + relative);
                if (entry is null || entry.FullName.EndsWith('/')) return null;
                return (entry.Length, entry.LastWriteTime.ToUnixTimeMilliseconds());
            }
            catch (InvalidDataException)
            {
                return null;
            }
        }
        var file = Path.GetFullPath(Path.Combine(Location, relative));
        if (!file.StartsWith(Location + Path.DirectorySeparatorChar, StringComparison.Ordinal)) return null;
        var info = new FileInfo(file);
        if (!info.Exists) return null;
        return (info.Length, new DateTimeOffset(info.LastWriteTimeUtc).ToUnixTimeMilliseconds());
    }

    public string IndexTemplate() =>
        System.Text.Encoding.UTF8.GetString(Read(UiPage.Index)
            ?? throw new FileNotFoundException($"{Location} has no {UiPage.Index}"));
}
