package io.mateu.explorer;

import io.mateu.core.infra.IndexPage;
import io.mateu.core.infra.PublicBase;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.MethodParameter;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice;

/** The Explorer and the matrix gallery switch renderers. Example mounts retain their own head and assets. */
@ControllerAdvice(assignableTypes = {ExplorerShellController.class, GalleryController.class})
public class RendererSelector implements ResponseBodyAdvice<String> {
  private static final List<String> RENDERERS =
      List.of("vaadin-lit", "vaadin-aura", "primer", "ui5", "slds", "redwood");

  @Value("${mateu.debug:false}")
  private boolean debug;

  @Override
  public boolean supports(MethodParameter method, Class<? extends HttpMessageConverter<?>> converter) {
    return method.getParameterType() == String.class;
  }

  @Override
  public String beforeBodyWrite(
      String html, MethodParameter method, MediaType type,
      Class<? extends HttpMessageConverter<?>> converter,
      ServerHttpRequest request, ServerHttpResponse response) {
    boolean gallery = method.getContainingClass() == GalleryController.class;
    var servlet = ((ServletServerHttpRequest) request).getServletRequest();
    var base = PublicBase.of(servlet.getContextPath(), servlet.getHeader(PublicBase.FORWARDED_PREFIX_HEADER));
    String selected = servlet.getParameter("renderer");
    if (selected == null && servlet.getCookies() != null) {
      for (var cookie : servlet.getCookies()) {
        if (cookie.getName().equals("explorerRenderer")) selected = cookie.getValue();
      }
    }
    response.getHeaders().setCacheControl("private, no-store");
    if (selected == null || !RENDERERS.contains(selected)) selected = "default";
    if (!selected.equals("default")) {
      var folder = "/explorer/renderers/" + selected;
      var template = new ClassPathResource("static" + folder + "/_index.html");
      if (template.exists()) {
        try {
          var source = template.getContentAsString(StandardCharsets.UTF_8)
              .replace("\"/assets/", "\"" + folder + "/assets/");
          html = IndexPage.render(source, new IndexPage.Spec(
              gallery ? "/gallery" : "", gallery ? "Component gallery" : "Mateu Explorer",
              "", List.of(), "", debug, gallery ? Gallery.class.getName() : ExplorerShell.class.getName(), base));
        } catch (IOException e) {
          throw new UncheckedIOException(e);
        }
      } else {
        selected = "default";
      }
    }
    var selector = "<script defer src=\"" + base + "/explorer/renderer.js\" data-renderer=\""
        + selected + "\"></script>";
    return html.replace("</head>", selector + "</head>");
  }
}
