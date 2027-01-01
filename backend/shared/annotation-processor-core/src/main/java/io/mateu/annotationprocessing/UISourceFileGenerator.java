package io.mateu.annotationprocessing;

import com.google.common.base.Strings;
import freemarker.template.TemplateException;
import io.mateu.uidl.annotations.Link;
import io.mateu.uidl.annotations.Meta;
import io.mateu.uidl.annotations.Script;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.RouteValue;
import java.io.IOException;
import java.io.PrintWriter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import javax.annotation.processing.Filer;
import javax.lang.model.element.Element;
import javax.tools.JavaFileObject;

class UISourceFileGenerator {

  /**
   * Turns a route pattern into the regex the pre-compiled route resolvers bake in ({@code :param}
   * segments become {@code [^/]+}). Only {@code @UI} feeds this now — inner routes are data.
   */
  static String toRegex(String route) {
    if (route == null) return "";
    return Arrays.stream(route.split("/"))
        .map(token -> token.startsWith(":") ? "[^/]+" : token)
        .collect(Collectors.joining("/"));
  }

  /** The names the templates give to their own path variables: one path cannot repeat a name. */
  private static final java.util.regex.Pattern TEMPLATE_VARIABLES =
      java.util.regex.Pattern.compile("path|file|ignored|[sp][0-9]+");

  /**
   * {@code path} as the web frameworks map it: {@code /orders/{id}} for {@code /orders/:id}. The
   * name only matters for reading the generated code, so one a framework could refuse is replaced
   * by its position. A path without parameters is returned as it is.
   */
  static String mappedPath(String path) {
    var used = new java.util.HashSet<String>();
    var segments = path.split("/", -1);
    for (int i = 0; i < segments.length; i++) {
      if (segments[i].startsWith(":")) {
        var name = segments[i].substring(1);
        if (!name.matches("[A-Za-z][A-Za-z0-9]*")
            || TEMPLATE_VARIABLES.matcher(name).matches()
            || !used.add(name)) {
          name = "p" + i;
        }
        segments[i] = "{" + name + "}";
      }
    }
    return String.join("/", segments);
  }

  /** Generates the {@code <Class>UIRouteResolver} (a {@code RoutedClassProvider}) for a mount. */
  static void createRouteHandler(
      String generatedFullClassName,
      String pkgName,
      String className,
      String simpleClassName,
      Element e,
      String generatedClassName,
      String caption,
      List<RouteValue> paths,
      Filer filer)
      throws IOException {
    createRouteHandlerFromModel(
        generatedFullClassName,
        pkgName,
        className,
        simpleClassName,
        generatedClassName,
        caption,
        paths,
        filer);
  }

  /**
   * Same as {@link #createRouteHandler} for indexed mounts, where no source {@code Element} exists.
   */
  static void createRouteHandlerFromModel(
      String generatedFullClassName,
      String pkgName,
      String className,
      String simpleClassName,
      String generatedClassName,
      String caption,
      List<RouteValue> paths,
      Filer filer)
      throws IOException {
    JavaFileObject builderFile = filer.createSourceFile(generatedFullClassName);
    try (PrintWriter out = new PrintWriter(builderFile.openWriter())) {
      Formatter formatter =
          new Formatter(
              "route.ftl",
              Map.of(
                  "pkgName", pkgName,
                  "className", className,
                  "simpleClassName", simpleClassName,
                  "generatedClassName", generatedClassName,
                  "generatedFullClassName", generatedFullClassName,
                  "label", caption,
                  "routes", paths));
      print(out, formatter);
    }
  }

  static void createIndexController(
      String generatedFullClassName,
      String pkgName,
      String className,
      String simpleClassName,
      Element e,
      String generatedClassName,
      String caption,
      String path,
      Filer filer)
      throws IOException {
    JavaFileObject builderFile = filer.createSourceFile(generatedFullClassName);
    try (PrintWriter out = new PrintWriter(builderFile.openWriter())) {
      String[] externalScripts = new String[0];
      // Defaults MUST match @UI's annotation defaults (indexHtmlPath = "/static/_index.html",
      // frontendComponentPath = "/assets/mateu.js"): a routed class with only @App(route) (no @UI,
      // coherence-plan #5) skips the @UI override below and would otherwise serve a nonexistent
      // "/index/index.html", so its SPA never boots. For @UI classes these are always overridden
      // (the annotation defaults are non-blank), so this only changes the @App-only case.
      String indexHtmlPath = "/static/_index.html";
      String frontendPath = path + "/assets/mateu.js";
      if (e.getAnnotation(UI.class) != null) {
        if (!Strings.isNullOrEmpty(e.getAnnotation(UI.class).indexHtmlPath())) {
          indexHtmlPath = e.getAnnotation(UI.class).indexHtmlPath();
        }
        if (!Strings.isNullOrEmpty(e.getAnnotation(UI.class).frontendComponentPath())) {
          frontendPath = e.getAnnotation(UI.class).frontendComponentPath();
          if (!frontendPath.startsWith("http:") && !frontendPath.startsWith("https:")) {
            frontendPath = path + frontendPath;
          }
        }
      }
      System.out.println("Using " + indexHtmlPath + " for index.html");
      System.out.println("Using " + frontendPath + " for frontend component");

      Map<String, Object> model =
          new HashMap<>(
              Map.of(
                  "pkgName", pkgName,
                  "className", className,
                  "simpleClassName", simpleClassName,
                  "generatedClassName", generatedClassName,
                  "generatedFullClassName", generatedFullClassName,
                  "pageTitle", caption,
                  "path", path,
                  "externalScripts", externalScripts,
                  "frontendPath", frontendPath,
                  "indexHtmlPath", indexHtmlPath));
      model.put("mappedPath", mappedPath(path));
      model.put("favicon", "");
      model.put("scripts", extractScripts(e));
      model.put("links", extractLinks(e));
      model.put("metas", extractMetas(e));

      Formatter formatter = new Formatter("index.ftl", model);
      print(out, formatter);
    }
  }

  static void createIndexControllerFromIndex(
      String generatedFullClassName,
      String pkgName,
      String className,
      String simpleClassName,
      String generatedClassName,
      String caption,
      String path,
      String indexHtmlPath,
      String frontendComponentPath,
      List<Map<String, Object>> scripts,
      List<Map<String, Object>> links,
      List<Map<String, Object>> metas,
      Filer filer)
      throws IOException {
    JavaFileObject builderFile = filer.createSourceFile(generatedFullClassName);
    try (PrintWriter out = new PrintWriter(builderFile.openWriter())) {
      String frontendPath = frontendComponentPath;
      if (!frontendPath.startsWith("http:") && !frontendPath.startsWith("https:")) {
        frontendPath = path + frontendPath;
      }
      Map<String, Object> model =
          new HashMap<>(
              Map.of(
                  "pkgName", pkgName,
                  "className", className,
                  "simpleClassName", simpleClassName,
                  "generatedClassName", generatedClassName,
                  "generatedFullClassName", generatedFullClassName,
                  "pageTitle", caption,
                  "path", path,
                  "externalScripts", new String[0],
                  "frontendPath", frontendPath,
                  "indexHtmlPath", indexHtmlPath));
      model.put("mappedPath", mappedPath(path));
      model.put("favicon", "");
      model.put("scripts", scripts);
      model.put("links", links);
      model.put("metas", metas);
      Formatter formatter = new Formatter("index.ftl", model);
      print(out, formatter);
    }
  }

  static void createController(
      String generatedFullClassName,
      String pkgName,
      String className,
      String simpleClassName,
      String generatedClassName,
      String caption,
      String path,
      Filer filer)
      throws IOException {
    JavaFileObject builderFile = filer.createSourceFile(generatedFullClassName);
    try (PrintWriter out = new PrintWriter(builderFile.openWriter())) {
      Formatter formatter =
          new Formatter(
              "controller.ftl",
              Map.of(
                  "mappedPath", mappedPath(path),
                  "pkgName", pkgName,
                  "className", className,
                  "simpleClassName", simpleClassName,
                  "generatedClassName", generatedClassName,
                  "generatedFullClassName", generatedFullClassName,
                  "pageTitle", caption,
                  "path", path));
      print(out, formatter);
    }
  }

  static void createConfig(
      String generatedFullClassName,
      String pkgName,
      String className,
      String simpleClassName,
      String generatedClassName,
      String caption,
      String path,
      Filer filer)
      throws IOException {
    JavaFileObject builderFile = filer.createSourceFile(generatedFullClassName);
    try (PrintWriter out = new PrintWriter(builderFile.openWriter())) {
      Formatter formatter =
          new Formatter(
              "config.ftl",
              Map.of(
                  "pkgName", pkgName,
                  "className", className,
                  "simpleClassName", simpleClassName,
                  "generatedClassName", generatedClassName,
                  "generatedFullClassName", generatedFullClassName,
                  "pageTitle", caption,
                  "path", path));
      print(out, formatter);
    }
  }

  static List<Map<String, Object>> extractScripts(Element e) {
    List<Map<String, Object>> list = new ArrayList<>();
    for (Script s : e.getAnnotationsByType(Script.class)) {
      Map<String, Object> m = new HashMap<>();
      m.put("src", s.src());
      m.put("type", s.type());
      m.put("crossorigin", s.crossorigin());
      m.put("defer", s.defer());
      m.put("async", s.async());
      list.add(m);
    }
    return list;
  }

  static List<Map<String, Object>> extractLinks(Element e) {
    List<Map<String, Object>> list = new ArrayList<>();
    for (Link l : e.getAnnotationsByType(Link.class)) {
      Map<String, Object> m = new HashMap<>();
      m.put("rel", l.rel());
      m.put("href", l.href());
      m.put("type", l.type());
      m.put("as", l.as());
      m.put("crossorigin", l.crossorigin());
      list.add(m);
    }
    return list;
  }

  static List<Map<String, Object>> extractMetas(Element e) {
    List<Map<String, Object>> list = new ArrayList<>();
    for (Meta mt : e.getAnnotationsByType(Meta.class)) {
      Map<String, Object> m = new HashMap<>();
      m.put("name", mt.name());
      m.put("content", mt.content());
      m.put("httpEquiv", mt.httpEquiv());
      m.put("charset", mt.charset());
      list.add(m);
    }
    return list;
  }

  private UISourceFileGenerator() {}

  /** Writes what the template renders; a template error is printed, as it always was. */
  private static void print(PrintWriter out, Formatter formatter) throws IOException {
    try {
      out.println(formatter.apply());
    } catch (TemplateException ex) {
      ex.printStackTrace();
    }
  }
}
