package ${pkgName};

import io.mateu.QuarkusHttpRequest;
import io.mateu.core.application.MateuService;
import io.mateu.core.infra.MateuController;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.smallrye.common.annotation.Blocking;
import io.smallrye.mutiny.Multi;
import io.vertx.core.http.HttpServerRequest;
import jakarta.inject.Inject;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import org.jboss.resteasy.reactive.RestStreamElementType;
import reactor.adapter.JdkFlowAdapter;

// Cross-origin access is the opt-in mateu.cors.allowed-origins allow-list (io.mateu.MateuQuarkusRoutes),
// the same in every adapter.
@Path("${mappedPath}/mateu")
public class ${simpleClassName}MateuController implements MateuController {

    private final MateuService service;

    @Inject
    public ${simpleClassName}MateuController(MateuService service) {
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
    @Path("v3/manifest")
    @jakarta.ws.rs.GET
    public jakarta.ws.rs.core.Response mobileManifest() {
        var response = jakarta.ws.rs.core.Response.ok(io.mateu.core.infra.MobileManifest.json(uiId));
        io.mateu.core.infra.MobileManifest.HEADERS.forEach((name, value) -> response.header(name, value));
        return response.build();
    }

    // The installable app (io.mateu.core.infra.Pwa): web app manifest, service worker, its
    // registration script and the default icons, under v3/pwa/.
    @Path("v3/pwa/{file}")
    @jakarta.ws.rs.GET
    public jakarta.ws.rs.core.Response pwa(@jakarta.ws.rs.PathParam("file") String file,
            @jakarta.ws.rs.HeaderParam("X-Forwarded-Prefix") String forwardedPrefix<#if mappedPath != path>, @jakarta.ws.rs.core.Context io.vertx.core.http.HttpServerRequest request</#if>) {
<#if mappedPath != path>
        var baseUrl = baseOf(request);
</#if>
        // the manifest's scope and the worker's allowed scope are the PUBLIC ones
        var asset = io.mateu.core.infra.Pwa.asset(file, uiId, io.mateu.core.infra.PublicBase.of(io.mateu.core.infra.PublicBase.configuredContextPath(), forwardedPrefix) + baseUrl);
        if (asset == null) {
            return jakarta.ws.rs.core.Response.status(404).build();
        }
        var response = jakarta.ws.rs.core.Response.ok(asset.body());
        asset.headers().forEach((name, value) -> response.header(name, value));
        return response.build();
    }

    @Path("v3/sync/{ignored:.*}")
    @POST
    public UIIncrementDto runStep(
        String ignored,
        RunActionRqDto rq,
        HttpServerRequest serverHttpRequest) throws Throwable {
<#if mappedPath != path>
        var baseUrl = baseOf(serverHttpRequest);
</#if>
        var httpRequest = new QuarkusHttpRequest(serverHttpRequest).storeRunActionRqDto(rq);
        httpRequest.setAttribute("uiId", uiId);
        httpRequest.setAttribute("baseUrl", baseUrl);
        return service.runAction(uiId, rq, baseUrl, httpRequest).blockFirst();
    }

    // Streamed actions (LongTask, Action.sse): one text/event-stream "data:" event per increment,
    // sent as soon as it is produced.
    @Path("v3/sse/{ignored:.*}")
    @POST
    @Produces(MediaType.SERVER_SENT_EVENTS)
    @RestStreamElementType(MediaType.APPLICATION_JSON)
    @Blocking
    public Multi<UIIncrementDto> runSseStep(
        String ignored,
        RunActionRqDto rq,
        HttpServerRequest serverHttpRequest) throws Throwable {
<#if mappedPath != path>
        var baseUrl = baseOf(serverHttpRequest);
</#if>
        var httpRequest = new QuarkusHttpRequest(serverHttpRequest).storeRunActionRqDto(rq);
        httpRequest.setAttribute("uiId", uiId);
        httpRequest.setAttribute("baseUrl", baseUrl);
        // the first signal before the stream is committed: a refusal answers 403 (io.mateu.QuarkusSse)
        return Multi.createFrom().publisher(JdkFlowAdapter.publisherToFlowPublisher(
                io.mateu.QuarkusSse.guarded(service.runAction(uiId, rq, baseUrl, httpRequest))));
    }
<#if mappedPath != path>

    // The address this request was sent to (/orders/7 for /orders/:id): the base url of its page.
    private static String baseOf(io.vertx.core.http.HttpServerRequest request) {
        var base = io.mateu.core.infra.MountAddress.of("${path?j_string}", request.path(), io.mateu.core.infra.PublicBase.configuredContextPath());
        if (base == null) {
            throw new jakarta.ws.rs.NotFoundException();
        }
        return base;
    }
</#if>

}
