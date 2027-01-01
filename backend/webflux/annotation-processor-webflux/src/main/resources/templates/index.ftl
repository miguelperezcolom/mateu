package ${pkgName};

import io.mateu.core.infra.IndexPage;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController("${pkgName}.${simpleClassName}Controller")
<#if mappedPath != path>
// The conditions always hold: they only put this page before the {s1} of a UI at the path above.
</#if>
@RequestMapping(<#if mappedPath != path>value = "${mappedPath?replace("}", ":\" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + \"}")}", params = {<#list mappedPath?split("{")[1..] as p>"!_mateu${p?index}"<#sep>, </#sep></#list>}<#else>"<#if path?has_content>${path}<#else>/</#if>"</#if>)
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
    private boolean debug;

    // Any route under the UI (up to 8 segments without a dot) answers the index — the SPA fallback.
    @GetMapping(value = {"{s1}", "{s1:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s2:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}", "{s1:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s2:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s3:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}", "{s1:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s2:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s3:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s4:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}", "{s1:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s2:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s3:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s4:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s5:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}", "{s1:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s2:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s3:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s4:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s5:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s6:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}", "{s1:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s2:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s3:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s4:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s5:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s6:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s7:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}", "{s1:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s2:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s3:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s4:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s5:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s6:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s7:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}/{s8:" + io.mateu.core.infra.SpaFallback.NOT_AN_ASSET + "}"}, produces = MediaType.TEXT_HTML_VALUE)
    public String getIndexAlways(
            @org.springframework.web.bind.annotation.RequestHeader(value = "Accept", required = false) String accept,
            org.springframework.http.server.reactive.ServerHttpRequest request) {
        // Only a NAVIGATION gets the index: a data fetch (Accept without text/html — a REST source
        // whose endpoint does not exist yet) must not be answered a 200 of HTML.
        if (!io.mateu.core.infra.SpaFallback.acceptsHtml(accept)) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND);
        }
        return getIndex(request);
    }

    @GetMapping(value = "", produces = MediaType.TEXT_HTML_VALUE)
    public String getIndex(org.springframework.http.server.reactive.ServerHttpRequest request) {
        // under spring.webflux.base-path / a prefix-stripping proxy the page's URLs carry it
        return IndexPage.render(getClass(), "${indexHtmlPath}", SPEC.withDebug(debug)<#if mappedPath != path>.withPath(baseOf(request))</#if>
                .withPublicBase(io.mateu.core.infra.PublicBase.of(request.getPath().contextPath().value(), request.getHeaders().getFirst(io.mateu.core.infra.PublicBase.FORWARDED_PREFIX_HEADER))));
    }
<#if mappedPath != path>

    // The address this request was sent to (/orders/7 for /orders/:id): the base url of its page.
    private static String baseOf(org.springframework.http.server.reactive.ServerHttpRequest request) {
        var base = io.mateu.core.infra.MountAddress.of("${path?j_string}", request.getPath().value(), request.getPath().contextPath().value());
        if (base == null) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND);
        }
        return base;
    }
</#if>

}
