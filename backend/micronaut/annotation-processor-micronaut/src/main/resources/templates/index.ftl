package ${pkgName};

import io.mateu.core.infra.IndexPage;
import io.micronaut.context.annotation.Value;
import io.micronaut.http.MediaType;
import io.micronaut.http.annotation.Controller;
import io.micronaut.http.annotation.Get;

@Controller("<#if path?has_content>${mappedPath}<#else>/</#if>")
public class ${simpleClassName}Controller {

<#assign extraHead><#list metas as m><meta<#if m.name?has_content> name="${m.name}"</#if><#if m.httpEquiv?has_content> http-equiv="${m.httpEquiv}"</#if><#if m.charset?has_content> charset="${m.charset}"</#if> content="${m.content}"></#list><#list links as l><link rel="${l.rel}" href="${l.href}"<#if l.type?has_content> type="${l.type}"</#if><#if l.as?has_content> as="${l.as}"</#if><#if l.crossorigin> crossorigin</#if>></#list><#list scripts as s><script<#if s.type?has_content> type="${s.type}"</#if> src="${s.src}"<#if s.crossorigin> crossorigin</#if><#if s.defer> defer</#if><#if s.async> async</#if>></script></#list></#assign>
    // The page itself is built by io.mateu.core.infra.IndexPage — ONE implementation for every
    // adapter (title, favicon, @Meta/@Link/@Script, the deferred-boot replayer that
    // starts a Visual Builder (redwood) page, and its fallback when the Oracle runtime cannot load).
    private static final IndexPage.Spec SPEC = new IndexPage.Spec(
            "${path?j_string}",
            "${pageTitle?j_string}",
            "${favicon?j_string}",
            java.util.List.of(<#list externalScripts as x>"${x?j_string}"<#sep>, </#sep></#list>),
            "${extraHead?j_string}",
            false,
            "${className?j_string}");

    @Value("${r"${mateu.debug:false}"}")
    boolean debug;

    // Any route under the UI, however deep, answers the index — the SPA fallback. Except the
    // mobile app's manifest (any UI's <base>/mateu/v3/manifest), which is JSON even when a browser
    // asks for HTML.
    // Any character but a dot (a dot is a static asset): a record id with a space, an accent, a `+`,
    // `~`, `:` or `@` (/stays/Jos%C3%A9) is a deep link like any other — it used to be a 404 here only.
    @Get(value = "/{+path:(?!.*mateu/v3/manifest$)" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}", produces = MediaType.TEXT_HTML)
    public String getIndexAlways(String path,
            @io.micronaut.http.annotation.Header("Accept") @io.micronaut.core.annotation.Nullable String accept,
            @io.micronaut.http.annotation.Header("X-Forwarded-Prefix") @io.micronaut.core.annotation.Nullable String forwardedPrefix<#if mappedPath != path>, io.micronaut.http.HttpRequest<?> request</#if>) {
        // Only a NAVIGATION gets the index: a data fetch (Accept without text/html — a REST source
        // whose endpoint does not exist yet) must not be answered a 200 of HTML.
        if (!io.mateu.core.infra.SpaFallback.acceptsHtml(accept)) {
            throw new io.micronaut.http.exceptions.HttpStatusException(io.micronaut.http.HttpStatus.NOT_FOUND, "Not found");
        }
        // a deep link into a YAML mount (type: UI) served next to this UI opens THAT mount: this
        // catch-all and the YAML one would otherwise be equally specific
        var yaml = io.mateu.core.infra.YamlMounts.deepLinkIndex(<#if mappedPath != path>baseOf(request) + "/"<#else>"${path?j_string}/"</#if> + path, io.mateu.core.infra.PublicBase.of(io.mateu.core.infra.PublicBase.configuredContextPath(), forwardedPrefix));
        if (yaml != null) {
            return yaml;
        }
        return getIndex(forwardedPrefix<#if mappedPath != path>, request</#if>);
    }

    @Get(produces = MediaType.TEXT_HTML)
    public String getIndex(@io.micronaut.http.annotation.Header("X-Forwarded-Prefix") @io.micronaut.core.annotation.Nullable String forwardedPrefix<#if mappedPath != path>, io.micronaut.http.HttpRequest<?> request</#if>) {
        // under micronaut.server.context-path / a prefix-stripping proxy the page's URLs carry it
        return IndexPage.render(getClass(), "${indexHtmlPath}", SPEC.withDebug(debug)<#if mappedPath != path>.withPath(baseOf(request))</#if>
                .withPublicBase(io.mateu.core.infra.PublicBase.of(io.mateu.core.infra.PublicBase.configuredContextPath(), forwardedPrefix)));
    }
<#if mappedPath != path>

    // The address this request was sent to (/orders/7 for /orders/:id): the base url of its page.
    private static String baseOf(io.micronaut.http.HttpRequest<?> request) {
        var base = io.mateu.core.infra.MountAddress.of("${path?j_string}", request.getUri().getRawPath(), io.mateu.core.infra.PublicBase.configuredContextPath());
        if (base == null) {
            throw new io.micronaut.http.exceptions.HttpStatusException(io.micronaut.http.HttpStatus.NOT_FOUND, "Not found");
        }
        return base;
    }
</#if>

}
