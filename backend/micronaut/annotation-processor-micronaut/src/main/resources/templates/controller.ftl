package ${pkgName};

import io.mateu.MicronautHttpRequest;
import io.mateu.core.application.MateuService;
import io.mateu.core.infra.ClientErrorLog;
import io.mateu.core.infra.MateuController;
import io.mateu.core.infra.reflection.DefaultInstanceFactory;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.micronaut.context.annotation.Value;
import io.micronaut.http.HttpRequest;
import io.micronaut.http.HttpResponse;
import io.micronaut.http.MediaType;
import io.micronaut.http.annotation.Body;
import io.micronaut.http.annotation.Controller;
import io.micronaut.http.annotation.PathVariable;
import io.micronaut.http.annotation.Post;
import io.micronaut.http.annotation.Produces;
import io.micronaut.scheduling.TaskExecutors;
import io.micronaut.scheduling.annotation.ExecuteOn;
import jakarta.annotation.Nullable;
import jakarta.inject.Inject;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

// No @CrossOrigin: cross-origin access is the opt-in mateu.cors.allowed-origins allow-list
// (io.mateu.MateuCorsServerFilter), the same in every adapter.
@Controller("${mappedPath}/mateu")
public class ${simpleClassName}MateuController implements MateuController {

    private final MateuService service;

    @Value("${r"${mateu.client-log.enabled:true}"}")
    boolean clientLogEnabled;

    // DefaultInstanceFactory is injected (and unused) so the bean — whose constructor initializes
    // the static MateuInstanceFactory facade — exists before the first request needs it.
    @Inject
    public ${simpleClassName}MateuController(MateuService service, DefaultInstanceFactory defaultInstanceFactory) {
        this.service = service;
    }

    private final String uiId = "${className}";

    private final String baseUrl = "${path}";

    @Override
    public String getBaseUrl() {
        return baseUrl;
    }

    // The Mateu mobile app's manifest (io.mateu.core.infra.MobileManifest): public, cacheable JSON
    // with the name, icon and identity provider the app shows for this UI.
    // produces ALL: a browser that asks for HTML still gets the JSON (never a 406, never the index).
    @io.micronaut.http.annotation.Get(value = "v3/manifest", produces = MediaType.ALL)
    public HttpResponse<String> mobileManifest() {
        var response = HttpResponse.ok(io.mateu.core.infra.MobileManifest.json(uiId));
        io.mateu.core.infra.MobileManifest.HEADERS.forEach((name, value) -> response.header(name, value));
        return response.contentType(MediaType.APPLICATION_JSON_TYPE);
    }

    // The installable app (io.mateu.core.infra.Pwa): web app manifest, service worker, its
    // registration script and the default icons, under v3/pwa/.
    @io.micronaut.http.annotation.Get(value = "v3/pwa/{file}", produces = MediaType.ALL)
    public HttpResponse<byte[]> pwa(@PathVariable("file") String file,
            @io.micronaut.http.annotation.Header("X-Forwarded-Prefix") @io.micronaut.core.annotation.Nullable String forwardedPrefix<#if mappedPath != path>, io.micronaut.http.HttpRequest<?> request</#if>) {
<#if mappedPath != path>
        var baseUrl = baseOf(request);
</#if>
        // the manifest's scope and the worker's allowed scope are the PUBLIC ones
        var asset = io.mateu.core.infra.Pwa.asset(file, uiId, io.mateu.core.infra.PublicBase.of(io.mateu.core.infra.PublicBase.configuredContextPath(), forwardedPrefix) + baseUrl);
        if (asset == null) {
            return HttpResponse.notFound();
        }
        var response = HttpResponse.ok(asset.body());
        asset.headers().forEach((name, value) -> response.header(name, value));
        return response.contentType(asset.contentType());
    }

    // consumes ALL + the body as text (io.mateu.MicronautBodies): an application/*+json body is as
    // JSON as application/json (JsonBodyGuard has refused anything else already)
    // the action runs on the blocking executor (virtual threads where available): CrudStore,
    // load() and action methods are synchronous app code — on the Netty event loop one slow store
    // stalled every request (GA review java-core #6)
    @Post(value = "v3/sync{/ignored:.*}", consumes = MediaType.ALL)
    @ExecuteOn(TaskExecutors.BLOCKING)
    public Mono<UIIncrementDto> runStepSync(
        @PathVariable("ignored") @Nullable String ignored,
        @Body @Nullable String body,
        HttpRequest<?> serverHttpRequest) throws Throwable {
        var rq = io.mateu.MicronautBodies.runActionRq(body);
<#if mappedPath != path>
        var baseUrl = baseOf(serverHttpRequest);
</#if>
        var httpRequest = new MicronautHttpRequest(serverHttpRequest).storeRunActionRqDto(rq);
        httpRequest.setAttribute("uiId", uiId);
        httpRequest.setAttribute("baseUrl", baseUrl);
        return service.runAction(uiId, rq, baseUrl, httpRequest).next();
    }

    // Streamed actions (LongTask, Action.sse): one text/event-stream "data:" event per increment.
    @Produces(MediaType.TEXT_EVENT_STREAM)
    @Post(value = "v3/sse/{/ignored:.*}", consumes = MediaType.ALL)
    @ExecuteOn(TaskExecutors.BLOCKING)
    public Mono<HttpResponse<?>> runStepSse(
        @PathVariable("ignored") @Nullable String ignored,
        @Body @Nullable String body,
        HttpRequest<?> serverHttpRequest) throws Throwable {
        var rq = io.mateu.MicronautBodies.runActionRq(body);
<#if mappedPath != path>
        var baseUrl = baseOf(serverHttpRequest);
</#if>
        var httpRequest = new MicronautHttpRequest(serverHttpRequest).storeRunActionRqDto(rq);
        httpRequest.setAttribute("uiId", uiId);
        httpRequest.setAttribute("baseUrl", baseUrl);
        // a refusal answers 403 (io.mateu.MicronautSse): thrown from a text/event-stream route it was a 500
        return io.mateu.MicronautSse.stream(() -> service.runAction(uiId, rq, baseUrl, httpRequest));
    }

    // The renderer's error reports (io.mateu.core.infra.ClientErrorLog): one log line per report.
    @Post(value = "v3/client-log", consumes = MediaType.ALL)
    @ExecuteOn(TaskExecutors.BLOCKING)
    public HttpResponse<?> clientLog(@Body byte[] body, HttpRequest<?> request) {
        if (!clientLogEnabled) {
            return HttpResponse.status(io.micronaut.http.HttpStatus.NOT_FOUND);
        }
        String user = request.getUserPrincipal().map(java.security.Principal::getName).orElse(null);
        // rate-limited per user, else per client address: the endpoint is open to anonymous callers
        var remote = request.getRemoteAddress();
        return HttpResponse.status(
                io.micronaut.http.HttpStatus.valueOf(ClientErrorLog.handle(
                        body, user, remote == null ? null : remote.getHostString())));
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
