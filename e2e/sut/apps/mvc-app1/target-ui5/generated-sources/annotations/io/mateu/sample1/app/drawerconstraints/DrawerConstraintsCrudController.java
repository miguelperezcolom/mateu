package io.mateu.sample1.app.drawerconstraints;

import io.mateu.core.infra.IndexPage;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController("io.mateu.sample1.app.drawerconstraints.DrawerConstraintsCrudController")
@RequestMapping("/drawer-constraints")
public class DrawerConstraintsCrudController {

    // The page itself is built by io.mateu.core.infra.IndexPage — ONE implementation for every
    // adapter (title, favicon, @Meta/@Link/@Script, the deferred-boot replayer that
    // starts a Visual Builder (redwood) page, and its fallback when the Oracle runtime cannot load).
    private static final IndexPage.Spec SPEC = new IndexPage.Spec(
            "/drawer-constraints",
            "Drawer constraints crud",
            "",
            java.util.List.of(),
            "",
            false,
            "io.mateu.sample1.app.drawerconstraints.DrawerConstraintsCrud");

    @Value("${mateu.debug:false}")
    private boolean debug;

    // Deep links (/orders/42 on a reload or a shared link) are forwarded here by SpaRedirectFilter.
    @GetMapping(value = "", produces = MediaType.TEXT_HTML_VALUE)
    public String getIndex(jakarta.servlet.http.HttpServletRequest request) {
        // under a servlet context path / a prefix-stripping proxy the page's URLs carry it
        return IndexPage.render(getClass(), "/static/_index.html", SPEC.withDebug(debug)
                .withPublicBase(io.mateu.core.infra.PublicBase.of(request.getContextPath(), request.getHeader(io.mateu.core.infra.PublicBase.FORWARDED_PREFIX_HEADER))));
    }

}

