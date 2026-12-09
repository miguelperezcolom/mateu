package io.mateu.maven.bundle;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import io.mateu.core.application.export.BundleManifest;
import io.mateu.uidl.data.ProjectRenderer;
import java.io.FileOutputStream;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.jar.JarEntry;
import java.util.jar.JarOutputStream;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/**
 * The bundle ships the PROJECT's renderer: its static app is found in the renderer jar on the app
 * classpath (not only in a directory), and a Redwood bundle carries the whole Visual Builder app.
 */
public class BundleWriterTest {

  @Rule public TemporaryFolder tmp = new TemporaryFolder();

  private static final String INDEX =
      "<html><head><title>AQUIELTITULODELAPAGINA</title></head><body><!-- AQUIUI --><!--"
          + " HASTAAQUIUI --></body></html>";

  private Path jar(String name, Map<String, String> entries) throws Exception {
    var file = tmp.getRoot().toPath().resolve(name);
    try (var out = new JarOutputStream(new FileOutputStream(file.toFile()))) {
      for (var e : entries.entrySet()) {
        out.putNextEntry(new JarEntry(e.getKey()));
        out.write(e.getValue().getBytes(StandardCharsets.UTF_8));
        out.closeEntry();
      }
    }
    return file;
  }

  private Path dir(String name, Map<String, String> files) throws Exception {
    var root = tmp.newFolder(name).toPath();
    for (var e : files.entrySet()) {
      var f = root.resolve(e.getKey());
      Files.createDirectories(f.getParent());
      Files.writeString(f, e.getValue());
    }
    return root;
  }

  private ClassLoader loader(Path... roots) throws Exception {
    var urls = new URL[roots.length];
    for (int i = 0; i < roots.length; i++) {
      urls[i] = roots[i].toUri().toURL();
    }
    return new URLClassLoader(urls, null);
  }

  private Path vaadinJar() throws Exception {
    return jar(
        "vaadin-lit.jar",
        Map.of("static/_index.html", INDEX, "static/assets/index.js", "/* vaadin */"));
  }

  private Path redwoodJar() throws Exception {
    return jar(
        "redwood.jar",
        Map.of(
            "static/_index.html",
            INDEX,
            "static/_redwood/app-flow.json",
            "{}",
            "static/_redwood/resources/js/mateu-bridge.js",
            "/* bridge */"));
  }

  private Path primerJar() throws Exception {
    return jar(
        "primer.jar",
        Map.of(
            "static/_index.html",
            INDEX,
            "static/assets/mateu-primer.js",
            "/* primer */",
            "static/assets/mateu-primer.css",
            "/* css */"));
  }

  @Test
  public void aPrimerBundleTakesThePrimerJarAmongTheOthers() throws Exception {
    var out = tmp.newFolder("out").toPath();
    BundleWriter.write(
        out,
        manifest(),
        null,
        loader(vaadinJar(), redwoodJar(), primerJar()),
        "",
        "Shop",
        ProjectRenderer.primer);
    assertTrue(Files.isRegularFile(out.resolve("assets/mateu-primer.js")));
    assertFalse("never another renderer's files", Files.exists(out.resolve("assets/index.js")));
    assertFalse(Files.exists(out.resolve("_redwood")));
  }

  private Path sldsJar() throws Exception {
    return jar(
        "slds.jar",
        Map.of(
            "static/_index.html",
            INDEX,
            "static/assets/mateu-slds.js",
            "/* slds */",
            "static/assets/mateu-slds.css",
            "/* css */"));
  }

  @Test
  public void anSldsBundleTakesTheSldsJarAmongTheOthers() throws Exception {
    var out = tmp.newFolder("out").toPath();
    BundleWriter.write(
        out,
        manifest(),
        null,
        loader(vaadinJar(), primerJar(), sldsJar()),
        "",
        "Shop",
        ProjectRenderer.slds);
    assertTrue(Files.isRegularFile(out.resolve("assets/mateu-slds.js")));
    assertFalse(Files.exists(out.resolve("assets/mateu-primer.js")));
    assertFalse("never another renderer's files", Files.exists(out.resolve("assets/index.js")));
  }

  private Path auraJar() throws Exception {
    return jar(
        "vaadin-aura.jar",
        Map.of("static/_index.html", INDEX, "static/assets/mateu-vaadin-aura.js", "/* aura */"));
  }

  @Test
  public void anAuraBundleTakesTheAuraJarAndAVaadinOneTheLumoJar() throws Exception {
    var aura = tmp.newFolder("aura").toPath();
    BundleWriter.write(
        aura, manifest(), null, loader(vaadinJar(), auraJar()), "", "Shop", ProjectRenderer.aura);
    assertTrue(Files.isRegularFile(aura.resolve("assets/mateu-vaadin-aura.js")));
    assertFalse("never another renderer's files", Files.exists(aura.resolve("assets/index.js")));

    var lumo = tmp.newFolder("lumo").toPath();
    BundleWriter.write(
        lumo, manifest(), null, loader(auraJar(), vaadinJar()), "", "Shop", ProjectRenderer.vaadin);
    assertTrue(Files.isRegularFile(lumo.resolve("assets/index.js")));
    assertFalse(Files.exists(lumo.resolve("assets/mateu-vaadin-aura.js")));
  }

  @Test
  public void aVaadinBundleIsNotTakenFromThePrimerJar() throws Exception {
    var out = tmp.newFolder("out").toPath();
    BundleWriter.write(
        out,
        manifest(),
        null,
        loader(primerJar(), vaadinJar()),
        "",
        "Shop",
        ProjectRenderer.vaadin);
    assertTrue(Files.isRegularFile(out.resolve("assets/index.js")));
    assertFalse(Files.exists(out.resolve("assets/mateu-primer.js")));
  }

  private static BundleManifest manifest() {
    return new BundleManifest("", "now", true, List.of());
  }

  @Test
  public void aRedwoodBundleCopiesTheVisualBuilderAppOutOfTheJar() throws Exception {
    var out = tmp.newFolder("out").toPath();
    BundleWriter.write(
        out,
        manifest(),
        null,
        loader(vaadinJar(), redwoodJar()),
        "",
        "Shop",
        ProjectRenderer.redwood);
    assertTrue(Files.isRegularFile(out.resolve("_redwood/app-flow.json")));
    assertTrue(Files.isRegularFile(out.resolve("_redwood/resources/js/mateu-bridge.js")));
    assertFalse("never the other renderer's files", Files.exists(out.resolve("assets")));
    var index = Files.readString(out.resolve("index.html"));
    assertTrue(index.contains("bundleUrl=\"/manifest.json\""));
    assertTrue(index.contains("<title>Shop</title>"));
    assertTrue(Files.isRegularFile(out.resolve("manifest.json")));
  }

  @Test
  public void aVaadinBundleTakesTheVaadinJarEvenWhenRedwoodIsAlsoThere() throws Exception {
    var out = tmp.newFolder("out").toPath();
    BundleWriter.write(
        out,
        manifest(),
        null,
        loader(redwoodJar(), vaadinJar()),
        "",
        "Shop",
        ProjectRenderer.vaadin);
    assertTrue(Files.isRegularFile(out.resolve("assets/index.js")));
    assertFalse(Files.exists(out.resolve("_redwood")));
  }

  @Test
  public void aMissingRendererJarFailsNamingTheArtifact() throws Exception {
    var out = tmp.newFolder("out").toPath();
    try {
      BundleWriter.write(
          out, manifest(), null, loader(vaadinJar()), "", "Shop", ProjectRenderer.redwood);
      throw new AssertionError("expected a failure");
    } catch (java.io.IOException e) {
      assertTrue(e.getMessage(), e.getMessage().contains("io.mateu:mateu-redwood"));
    }
  }

  @Test
  public void aStaticDirectoryOnTheClasspathStillWorks() throws Exception {
    var classes = dir("classes", Map.of("static/_index.html", INDEX, "static/assets/a.js", ""));
    var out = tmp.newFolder("out").toPath();
    BundleWriter.write(out, manifest(), null, loader(classes), "", "T");
    assertTrue(Files.isRegularFile(out.resolve("assets/a.js")));
    assertTrue(Files.isRegularFile(out.resolve("index.html")));
  }

  @Test
  public void thePageCarriesTheSignInProvidersDeclaredAtBuildTime() throws Exception {
    var classes = dir("classes", Map.of("static/_index.html", INDEX, "static/assets/a.js", ""));
    var out = tmp.newFolder("out").toPath();
    System.setProperty("mateu.auth.providers", "keycloak");
    System.setProperty("mateu.auth.providers.keycloak.issuer", "https://sso.example.com/realms/a");
    System.setProperty("mateu.auth.providers.keycloak.client-id", "shop");
    try {
      BundleWriter.write(out, manifest(), null, loader(classes), "", "T");
    } finally {
      System.clearProperty("mateu.auth.providers");
      System.clearProperty("mateu.auth.providers.keycloak.issuer");
      System.clearProperty("mateu.auth.providers.keycloak.client-id");
    }
    var page = Files.readString(out.resolve("index.html"));
    assertTrue(page, page.contains("<meta name=\"mateu-auth\""));
    assertTrue(page, page.contains("https://sso.example.com/realms/a"));
  }

  @Test
  public void theRendererIsTheProjectsUnlessNamed() throws Exception {
    var project =
        dir("project", Map.of("specs/ui/project.yaml", "type: Project\nrenderer: redwood\n"));
    var cl = loader(project, vaadinJar());
    assertEquals(ProjectRenderer.redwood, BundleMojo.chooseRenderer(null, cl));
    assertEquals(ProjectRenderer.vaadin, BundleMojo.chooseRenderer("vaadin", cl));
    // no descriptor: whatever the classpath serves
    assertEquals(ProjectRenderer.redwood, BundleMojo.chooseRenderer(null, loader(redwoodJar())));
    assertEquals(ProjectRenderer.vaadin, BundleMojo.chooseRenderer(null, loader(vaadinJar())));
  }

  @Test
  public void theBundleIsAnInstallableApp() throws Exception {
    var out = tmp.newFolder("out").toPath();
    var shell = new io.mateu.core.infra.MobileManifest.Source("Shop", null, null, "#1f6feb", null);
    BundleWriter.write(
        out,
        manifest(),
        null,
        loader(vaadinJar()),
        "/app",
        "Shop",
        ProjectRenderer.vaadin,
        new BundleWriter.PwaOptions(true, shell));
    var webManifest = Files.readString(out.resolve("pwa/manifest.webmanifest"));
    assertTrue(
        webManifest,
        webManifest.startsWith(
            "{\"id\":\"/app/\",\"name\":\"Shop\",\"short_name\":\"Shop\",\"start_url\":\"/app/\","
                + "\"scope\":\"/app/\",\"display\":\"standalone\",\"background_color\":\"#ffffff\","
                + "\"theme_color\":\"#1f6feb\""));
    for (var file :
        List.of(
            "pwa/register.js",
            "pwa/icon-192.png",
            "pwa/icon-512.png",
            "pwa/icon-maskable-512.png")) {
      assertTrue(file, Files.isRegularFile(out.resolve(file)));
    }
    assertTrue(Files.readString(out.resolve("mateu-sw.js")).contains("networkFirst"));
    var index = Files.readString(out.resolve("index.html"));
    assertTrue(
        index, index.contains("<link rel=\"manifest\" href=\"/app/pwa/manifest.webmanifest\""));
    assertTrue(index, index.contains("<meta name=\"theme-color\" content=\"#1f6feb\">"));
    assertTrue(index, index.contains("data-sw=\"/app/mateu-sw.js?v="));
    // the bundle's own data file is cached for an offline start
    assertTrue(index, index.contains("&amp;p=%2Fapp%2Fmanifest.json\" data-scope=\"/app/\""));
  }

  @Test
  public void switchedOffTheBundleShipsTheWorkerThatUnregisters() throws Exception {
    var out = tmp.newFolder("out").toPath();
    BundleWriter.write(
        out,
        manifest(),
        null,
        loader(vaadinJar()),
        "",
        "Shop",
        ProjectRenderer.vaadin,
        new BundleWriter.PwaOptions(false, null));
    assertTrue(Files.readString(out.resolve("mateu-sw.js")).contains("unregister()"));
    assertFalse(Files.exists(out.resolve("pwa")));
    assertFalse(Files.readString(out.resolve("index.html")).contains("manifest.webmanifest"));
  }

  @Test
  public void textFilesGetAGzipSiblingForHostsThatServePrecompressedFiles() throws Exception {
    var out = tmp.newFolder("gz").toPath();
    var js = "console.log('mateu');\n".repeat(200);
    Files.createDirectories(out.resolve("assets"));
    Files.writeString(out.resolve("assets/app.js"), js);
    Files.writeString(out.resolve("index.html"), "<html>" + "<p>x</p>".repeat(300) + "</html>");
    Files.writeString(out.resolve("tiny.css"), "a{}"); // below the threshold
    Files.write(out.resolve("logo.png"), new byte[4096]); // not text
    Files.writeString(out.resolve("_redirects"), "/*    /index.html    200\n".repeat(100));
    Files.writeString(out.resolve("tiny.css.gz"), "stale"); // left by an earlier build

    var result = BundleWriter.precompress(out);

    assertEquals(2, result.files());
    assertTrue(result.gzipBytes() < result.rawBytes() / 4);
    var gz = out.resolve("assets/app.js.gz");
    try (var in = new java.util.zip.GZIPInputStream(Files.newInputStream(gz))) {
      assertEquals(js, new String(in.readAllBytes(), StandardCharsets.UTF_8));
    }
    // nginx gzip_static answers with the .gz's validators: they match the original's
    assertEquals(
        Files.getLastModifiedTime(out.resolve("assets/app.js")), Files.getLastModifiedTime(gz));
    assertTrue(Files.exists(out.resolve("index.html.gz")));
    assertFalse(Files.exists(out.resolve("tiny.css.gz")));
    assertFalse(Files.exists(out.resolve("logo.png.gz")));
    assertFalse(Files.exists(out.resolve("_redirects.gz")));
    // a second run is idempotent: no .gz of a .gz
    assertEquals(2, BundleWriter.precompress(out).files());
    assertFalse(Files.exists(out.resolve("assets/app.js.gz.gz")));
  }

  @Test
  public void theBasePathOfABundle() {
    assertEquals("", BundleWriter.basePathOf(""));
    assertEquals("", BundleWriter.basePathOf(null));
    assertEquals("/app", BundleWriter.basePathOf("/app/"));
    assertEquals("/app", BundleWriter.basePathOf("https://cdn.example.com/app/"));
    assertEquals("", BundleWriter.basePathOf("https://cdn.example.com"));
  }
}
