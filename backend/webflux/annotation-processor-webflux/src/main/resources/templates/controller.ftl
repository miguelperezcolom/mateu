package ${pkgName};

import io.mateu.SpringHttpRequest;
import io.mateu.core.application.MateuService;
import io.mateu.core.infra.MateuController;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

// No @CrossOrigin: cross-origin access is the opt-in mateu.cors.allowed-origins allow-list
// (io.mateu.MateuCorsWebFilter), the same in every adapter.
@RestController("${pkgName}.${simpleClassName}MateuController")
@RequestMapping("${mappedPath}/mateu")
public class ${simpleClassName}MateuController implements MateuController {

    private final MateuService service;

    public ${simpleClassName}MateuController(MateuService service) {
        this.service = service;
    }

    private final String uiId = "${className}";

    private final String baseUrl = "${path}";

    public String getBaseUrl() {
        return baseUrl;
    }

    // The Mateu mobile app's manifest (io.mateu.core.infra.MobileManifest): public, cacheable JSON
    // with the name, icon and identity provider the app shows for this UI.
    @org.springframework.web.bind.annotation.GetMapping("v3/manifest")
    public org.springframework.http.ResponseEntity<String> mobileManifest() {
        var response = org.springframework.http.ResponseEntity.ok();
        io.mateu.core.infra.MobileManifest.HEADERS.forEach((name, value) -> response.header(name, value));
        return response.body(io.mateu.core.infra.MobileManifest.json(uiId));
    }

    // The installable app (io.mateu.core.infra.Pwa): web app manifest, service worker, its
    // registration script and the default icons, under v3/pwa/.
    @org.springframework.web.bind.annotation.GetMapping("v3/pwa/{file}")
    public org.springframework.http.ResponseEntity<byte[]> pwa(
            @org.springframework.web.bind.annotation.PathVariable("file") String file,
            org.springframework.http.server.reactive.ServerHttpRequest request) {
<#if mappedPath != path>
        var baseUrl = baseOf(request);
</#if>
        // the manifest's scope and the worker's allowed scope are the PUBLIC ones
        var asset = io.mateu.core.infra.Pwa.asset(file, uiId, io.mateu.core.infra.PublicBase.of(request.getPath().contextPath().value(), request.getHeaders().getFirst(io.mateu.core.infra.PublicBase.FORWARDED_PREFIX_HEADER)) + baseUrl);
        if (asset == null) {
            return org.springframework.http.ResponseEntity.notFound().build();
        }
        var response = org.springframework.http.ResponseEntity.ok();
        asset.headers().forEach((name, value) -> response.header(name, value));
        return response.body(asset.body());
    }

    // Streamed actions (LongTask, Action.sse): one text/event-stream "data:" event per increment,
    // sent as soon as it is produced.
    @PostMapping("v3/sse/**")
    public Flux<ServerSentEvent<UIIncrementDto>> runSseAction(
            @RequestBody RunActionRqDto rq,
            ServerWebExchange exchange) throws Throwable {
<#if mappedPath != path>
        var baseUrl = baseOf(exchange.getRequest());
</#if>
        var springRequest = new SpringHttpRequest(exchange.getRequest());
        var httpRequest = springRequest.storeRunActionRqDto(rq);
        httpRequest.setAttribute("uiId", uiId);
        httpRequest.setAttribute("baseUrl", baseUrl);
        // the authenticated principal (Spring Security) is resolved reactively before running
        return SpringHttpRequest.withPrincipalOf(exchange, springRequest,
                        () -> service.runAction(uiId, rq, baseUrl, httpRequest))
                .map(increment -> ServerSentEvent.builder(increment).build());
    }

    // Every other action: POST v3/sync/{route} (disjoint from v3/sse/**).
    @PostMapping("v3/sync/**")
    public Mono<UIIncrementDto> runStep(
            @RequestBody RunActionRqDto rq,
            ServerWebExchange exchange) throws Throwable {
<#if mappedPath != path>
        var baseUrl = baseOf(exchange.getRequest());
</#if>
        var springRequest = new SpringHttpRequest(exchange.getRequest());
        var httpRequest = springRequest.storeRunActionRqDto(rq);
        httpRequest.setAttribute("uiId", uiId);
        httpRequest.setAttribute("baseUrl", baseUrl);
        return SpringHttpRequest.withPrincipalOf(exchange, springRequest,
                        () -> service.runAction(uiId, rq, baseUrl, httpRequest))
                .next();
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
