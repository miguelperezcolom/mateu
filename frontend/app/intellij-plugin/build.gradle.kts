import java.security.MessageDigest
import java.nio.file.FileVisitResult
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.SimpleFileVisitor
import java.nio.file.attribute.BasicFileAttributes

/**
 * Deletes a file tree WITHOUT following symbolic links: a link is removed as a link, never entered.
 *
 * NEVER use Kotlin's File.deleteRecursively() in this build. It walks with File.isDirectory(), which
 * follows links, so it deletes what a link points to. The macOS dmg stage holds a link
 * `dmg/Applications -> /Applications` (the drag-to-install target), and cleaning that stage with
 * deleteRecursively() deleted the contents of the developer's /Applications (2026-11-01).
 */
fun deleteTree(root: File) {
    val path = root.toPath()
    if (!Files.exists(path, LinkOption.NOFOLLOW_LINKS)) return
    if (Files.isSymbolicLink(path)) { Files.delete(path); return }
    // walkFileTree without FOLLOW_LINKS visits a link as a file: visitFile deletes the link itself
    Files.walkFileTree(path, object : SimpleFileVisitor<Path>() {
        override fun visitFile(file: Path, attrs: BasicFileAttributes): FileVisitResult {
            Files.delete(file); return FileVisitResult.CONTINUE
        }
        override fun visitFileFailed(file: Path, exc: java.io.IOException): FileVisitResult {
            Files.deleteIfExists(file); return FileVisitResult.CONTINUE
        }
        override fun postVisitDirectory(dir: Path, exc: java.io.IOException?): FileVisitResult {
            Files.delete(dir); return FileVisitResult.CONTINUE
        }
    })
}

plugins {
    kotlin("jvm") version "2.2.21"
    id("org.jetbrains.intellij.platform") version "2.20.1"
    // Line coverage of the plugin's own code (`koverLog` / `koverXmlReport`, verified by `koverVerify`).
    id("org.jetbrains.kotlinx.kover") version "0.9.11"
}

group = "io.mateu"
version = "0.1.1"

repositories {
    mavenCentral()
    intellijPlatform {
        defaultRepositories()
    }
}

// Platform to build/run against. By default we download IntelliJ IDEA **Community** — it has no
// remote-dev backend (rdserver), so JBPopupFactory & friends resolve to their normal *local*
// variants (pure local mode). Override with -Pmateu.idePath=/path to reuse a LOCAL install instead
// (faster, no download — but Ultimate boots in a remote-dev-aware mode).
val idePath = findProperty("mateu.idePath") as String?
// 2025.2.6.4 (never 2025.2.5: its macOS-aarch64 distribution fails bundled-plugin resolution,
// "Could not find bundled plugin with ID: 'com.intellij.java'"). The plugin COMPILES against it
// (sinceBuild 252, open-ended), so the Marketplace plugin keeps working on 2025.2 IDEs; the desktop
// app is no longer packaged on it (see desktopIdeVersion).
val ideVersion = (findProperty("mateu.ideVersion") as String?) ?: "2025.2.6.4"
// The IntelliJ build the DESKTOP APP is packaged on: IntelliJ IDEA Open Source (Apache-2.0, the
// open-source IntelliJ IDEA that replaced Community from 2025.3 on), from the installers JetBrains
// attaches to the `idea/<version>` GitHub Release of JetBrains/intellij-community. Each download is
// checked against the sha256 pinned below (= the `digest` the release API lists for the asset). See
// design/desktop-base-strategy.md. The plugin compiled against 2025.2 loads on it unchanged (the
// desktop workflow's smoke test launches the packaged app and checks it).
// The value is baked into the app (`mateu.desktop.ideVersion`) and into the update feed, so CHANGING
// it asks installed apps to reinstall once (UpdateCheck.ReinstallNeeded). Bump it on the line's patch
// releases (2026.3.x), together with the digests, and batch bumps with Mateu releases.
// -Pinstaller.ideVersion=<v> packages another release (its digests are then read from the release API);
// with -Pinstaller.ideArchive=<file> it names the version of that local archive.
val pinnedDesktopIdeVersion = "2026.3"
val desktopIdeVersion = (findProperty("installer.ideVersion") as String?)?.trim()?.ifBlank { null } ?: pinnedDesktopIdeVersion
// sha256 of the release assets of pinnedDesktopIdeVersion
// (gh api repos/JetBrains/intellij-community/releases/tags/idea/<v> --jq '.assets[] | "\(.name) \(.digest)"').
val pinnedDesktopIdeDigests = mapOf(
    "idea-2026.3-aarch64.dmg" to "35c22051280542990eacfa00104f5b84569bd383eb60533b2c943bfdd18ee255",
    "idea-2026.3.dmg" to "7cb030be01b1e26c1ea8827c2018ae538b227aeaf64f1bfe533ef3d8c245e97a",
    "idea-2026.3.tar.gz" to "c9eb3aacbe1467f2bfaf5de85c3f340dd68ba967931cb200dc98cdc1be824fe3",
    "idea-2026.3.win.zip" to "79b1eb3216269e90de8c319367f0bc6ae66436dcd53dce953b733761e80e69f7",
)

/** The asset of `idea/<v>` for one installer: macOS `.dmg` (x64 / `-aarch64`), linux `.tar.gz`, windows `.win.zip`. */
fun desktopIdeAsset(v: String, kind: String): String {
    // Up to 2025.2 JetBrains named them ideaIC-<v>…; from 2025.3 (IntelliJ IDEA Open Source) idea-<v>….
    val (major, minor) = v.split('.').let { (it.getOrNull(0)?.toIntOrNull() ?: 0) to (it.getOrNull(1)?.toIntOrNull() ?: 0) }
    val prefix = if (major < 2025 || (major == 2025 && minor <= 2)) "ideaIC" else "idea"
    return when (kind) {
        "macos-aarch64" -> "$prefix-$v-aarch64.dmg"
        "macos-intel" -> "$prefix-$v.dmg"
        "linux" -> "$prefix-$v.tar.gz"
        "windows" -> "$prefix-$v.win.zip"
        else -> error("unknown installer $kind")
    }
}

fun sha256Of(f: File): String {
    val md = MessageDigest.getInstance("SHA-256")
    f.inputStream().use { input ->
        val buf = ByteArray(1 shl 20)
        while (true) { val n = input.read(buf); if (n < 0) break; md.update(buf, 0, n) }
    }
    return md.digest().joinToString("") { "%02x".format(it) }
}

dependencies {
    intellijPlatform {
        // Either way this gives the full product-modules layout (modules/module-descriptors.dat) the
        // loose Maven jars lacked — the whole platform Application boots, so all services are available.
        if (idePath != null) {
            local(idePath)
        } else {
            intellijIdeaCommunity(ideVersion)
        }
        // Java PSI (to resolve a YAML page's ModelView class + its fields/methods) and YAML PSI (to
        // read the page file) — both bundled in IDEA Community. Powers the visual-builder binding
        // validation (a FormField id / Button actionId must exist on the ModelView).
        bundledPlugin("com.intellij.java")
        bundledPlugin("org.jetbrains.plugins.yaml")
        // JSON Schema API (JsonSchemaProviderFactory) — to apply the Mateu authoring schema to
        // specs/ui YAMLs in the text editor. The class lives in the bundled intellij.json module.
        bundledModule("intellij.json.backend")
        // Headless test fixtures for the annotator test: the Java one carries
        // LightJavaCodeInsightFixtureTestCase (Java PSI in tests).
        testFramework(org.jetbrains.intellij.platform.gradle.TestFrameworkType.Platform)
        testFramework(org.jetbrains.intellij.platform.gradle.TestFrameworkType.Plugin.Java)
    }
    // QR codes the desktop hub reads (from the screen, the clipboard or an image file) — Apache-2.0, pure Java
    implementation("com.google.zxing:core:3.6.0")
    // SVG images (an Image / avatar / card media whose src is an .svg) — MIT, pure Java. Bundled in
    // the plugin rather than reaching into the platform's own SVG code, which is internal API the
    // plugin verifier refuses (and whose jsvg copy is a JetBrains fork, `-jb.N`).
    implementation("com.github.weisj:jsvg:2.2.0")
    // Jackson (JsonNode/ObjectMapper: the whole wire model) — BUNDLED. 2025.2 exposed the platform's
    // copy to every plugin (lib-client.jar); from 2026.x it is the content module
    // intellij.libraries.jackson.databind, NOT embedded in the core classloader, so a plugin that does
    // not declare it gets NoClassDefFoundError: com/fasterxml/jackson/databind/ObjectMapper (the
    // 3.0-beta.64 desktop app on its 2026.3 base). Declaring that module would break the 2025.2 floor
    // (no such module there), so the plugin carries its own: databind + core + annotations, nothing
    // else, all from our jar — the platform never sees our Jackson objects.
    implementation("com.fasterxml.jackson.core:jackson-databind:2.23.1")
    // Offline operation (io.mateu.ijp.offline): SQLite for the datasets a UI keeps on this computer.
    // Apache-2.0; ships its native libraries inside the jar and loads them through ITS classloader (the
    // plugin's). slf4j is left out: the driver falls back to java.util.logging without it, and the
    // platform carries its own slf4j (two copies across classloaders is a LinkageError waiting to happen).
    implementation("org.xerial:sqlite-jdbc:3.55.0.0") {
        exclude(group = "org.slf4j")
    }
    testImplementation("junit:junit:4.13.2")
}

intellijPlatform {
    pluginConfiguration {
        name = "Mateu"
        ideaVersion {
            sinceBuild = "252"
            // OPEN-ENDED: a cap (it was "253.*") made the Marketplace mark every release incompatible
            // with each new IDE line the day it shipped (2026.1/.2/.3 = builds 261–263). The plugin uses
            // no internal API, and verifyPlugin (below, run by CI on every PR) checks the floor and every
            // line since — add the next line to that list when it ships.
            untilBuild = provider { null }
        }
    }
    // `./gradlew verifyPlugin` runs the JetBrains Plugin Verifier (compatibility, internal/deprecated
    // API usage, descriptor problems). With no untilBuild, recommended() would pick only the floor and
    // the newest release, so the IDEs are named: the sinceBuild floor (Community 252, also the desktop
    // app's base) and each IntelliJ IDEA line since (2026.x ships as one unified distribution).
    pluginVerification {
        ides {
            create(org.jetbrains.intellij.platform.gradle.IntelliJPlatformType.IntellijIdeaCommunity, ideVersion)
            create(org.jetbrains.intellij.platform.gradle.IntelliJPlatformType.IntellijIdeaUltimate, "2025.3.6.2")
            create(org.jetbrains.intellij.platform.gradle.IntelliJPlatformType.IntellijIdea, "2026.1.5.1")
            create(org.jetbrains.intellij.platform.gradle.IntelliJPlatformType.IntellijIdea, "2026.2.4")
            create(org.jetbrains.intellij.platform.gradle.IntelliJPlatformType.IntellijIdea, "2026.3")
        }
    }
    // `./gradlew publishPlugin` uploads to the JetBrains Marketplace (CI: publish-plugins.yml, called by the release after e2e).
    // The token comes from the environment so it is never committed; get one at
    // https://plugins.jetbrains.com/author/me/tokens. Optional signing is configured only when the
    // certificate env vars are present, so a normal (unsigned) local build never needs them.
    publishing {
        token = providers.environmentVariable("PUBLISH_TOKEN")
    }
    signing {
        certificateChain = providers.environmentVariable("CERTIFICATE_CHAIN")
        privateKey = providers.environmentVariable("PRIVATE_KEY")
        password = providers.environmentVariable("PRIVATE_KEY_PASSWORD")
    }
}

kotlin {
    jvmToolchain(21)
    compilerOptions {
        // Kotlin ≥ 2.2 generates bridges for interface default methods in every implementing class
        // by default; for the platform's ToolWindowFactory those bridges "override" members it marks
        // @ApiStatus.Internal (getAnchor/getIcon), and the Plugin Verifier refuses the plugin
        // (INTERNAL_API_USAGES). No bridges: the defaults stay the platform's.
        jvmDefault.set(org.jetbrains.kotlin.gradle.dsl.JvmDefaultMode.NO_COMPATIBILITY)
    }
}

// Keep the embedded web bundle (`resources/visual-editor`) from going stale: rebuild + copy the shared
// visual-editor web app before it is packaged into resources. Up-to-date aware (Gradle skips it when the
// web source is unchanged), and skipped WITH A WARNING when the web workspace isn't installed — so a
// plugin-only build (no Node set up) is never blocked, it just uses the committed bundle.
val visualEditorWebApp = projectDir.resolve("../../web/monorepo/apps/visual-editor")
val copyVisualEditor = tasks.register<Exec>("copyVisualEditor") {
    description = "Build the shared visual-editor web app and copy it into resources/visual-editor."
    group = "build"
    workingDir = visualEditorWebApp
    val npm = if (System.getProperty("os.name").lowercase().contains("win")) "npm.cmd" else "npm"
    commandLine(npm, "run", "copy") // = vite build + copy dist/* into this plugin's resources/visual-editor
    inputs.dir(visualEditorWebApp.resolve("src"))
    inputs.file(visualEditorWebApp.resolve("package.json"))
    outputs.dir(projectDir.resolve("src/main/resources/visual-editor"))
    onlyIf {
        val installed = visualEditorWebApp.resolve("../../node_modules").exists()
        if (!installed) {
            logger.warn(
                "copyVisualEditor: the web workspace (frontend/web/monorepo) is not installed — using the " +
                    "committed bundle. Run `npm install` there then `npm run copy` in apps/visual-editor to refresh.",
            )
        }
        installed
    }
}
tasks.named("processResources") { dependsOn(copyVisualEditor) }

// Emit the plugin version as a plain classpath resource so AppRegistry can read it WITHOUT the plugin
// manager — both PluginManagerCore.getPlugin and PluginManager.findEnabledPlugin are @ApiStatus.Internal.
val versionResourceDir = layout.buildDirectory.dir("generated/version")
val generatePluginVersion = tasks.register("generatePluginVersion") {
    val dir = versionResourceDir
    val v = version.toString()
    inputs.property("version", v)
    outputs.dir(dir)
    doLast {
        dir.get().file("mateu-plugin-version.txt").asFile.apply { parentFile.mkdirs(); writeText(v) }
    }
}
sourceSets.main.get().resources.srcDir(versionResourceDir)
tasks.named("processResources") { dependsOn(generatePluginVersion) }

// The bundled authoring schema is the GENERATED backend/shared/uidl/specs-schema.json, copied at build
// time (never a committed duplicate that drifts): it drives the specs/ui YAML validation and the
// New | Mateu skeleton test.
val specsSchema = projectDir.resolve("../../../backend/shared/uidl/specs-schema.json")
val schemaResourceDir = layout.buildDirectory.dir("generated/schema")
val copySpecsSchema = tasks.register<Copy>("copySpecsSchema") {
    description = "Copy the generated Mateu specs schema into the plugin resources."
    from(specsSchema)
    into(schemaResourceDir.map { it.dir("schema") })
    doFirst { check(specsSchema.exists()) { "missing $specsSchema" } }
}
sourceSets.main.get().resources.srcDir(schemaResourceDir)
tasks.named("processResources") { dependsOn(copySpecsSchema) }

// New Project wizard: the repository's starters (the templates, compiled and booted by CI) and the
// generator's data (starters/generator), copied at build time — never a committed duplicate — plus an
// index.txt listing them, since a jar's resources cannot be listed.
val startersDir = projectDir.resolve("../../../starters")
val startersResourceDir = layout.buildDirectory.dir("generated/starters")
val startersExcluded = setOf("target", "node_modules", "dist", "bin", "obj", "__pycache__", ".pytest_cache", ".venv", ".idea", ".DS_Store")
val copyStarters = tasks.register("copyStarters") {
    description = "Copy the Mateu starters (New Project templates) into the plugin resources."
    val source = startersDir
    val excluded = startersExcluded
    val target = startersResourceDir
    inputs.files(fileTree(source) { exclude("**/target/**", "**/node_modules/**", "**/dist/**", "**/bin/**", "**/obj/**", "**/__pycache__/**", "**/.venv/**") })
    outputs.dir(target)
    doLast {
        check(source.resolve("generator/new-project.json").exists()) { "missing $source/generator/new-project.json" }
        val out = target.get().dir("mateu/starters").asFile
        deleteTree(out)
        val files = source.walkTopDown()
            .onEnter { it == source || it.name !in excluded }
            .filter { it.isFile && it.name !in excluded }
            .map { it.relativeTo(source).invariantSeparatorsPath }
            .sorted().toList()
        // Gradle's resource processing drops `.gitignore` files (Ant's default excludes), so they are
        // stored under a neutral name; MateuProjectGenerator.resourceName maps the path back.
        for (rel in files) source.resolve(rel).copyTo(out.resolve(rel.replace(Regex("(^|/)\\.gitignore$"), "$1_dot_gitignore")), overwrite = true)
        out.resolve("index.txt").writeText(files.joinToString("\n", postfix = "\n"))
    }
}
sourceSets.main.get().resources.srcDir(startersResourceDir)
tasks.named("processResources") { dependsOn(copyStarters) }

// Import from Figma…: the driver (design/figma/import), the converter it calls (design/figma/to-yaml/src),
// the contract and the authoring schema, laid out as the driver expects under mateu/figma-import/ with an
// index.txt (FigmaImportRunner extracts them and runs import/figma-import.mjs with node). Copied at build
// time — the sources of truth stay where they are authored.
val figmaDir = projectDir.resolve("../../../design/figma")
val uidlSchema = projectDir.resolve("../../../backend/shared/uidl/uidl-schema.json")
val figmaResourceDir = layout.buildDirectory.dir("generated/figma-import")
val copyFigmaImport = tasks.register("copyFigmaImport") {
    description = "Copy the Figma → YAML converter into the plugin resources."
    val sources = mapOf(
        "import/figma-import.mjs" to figmaDir.resolve("import/figma-import.mjs"),
        "contract.json" to figmaDir.resolve("contract.json"),
        "uidl-schema.json" to uidlSchema,
    )
    val converter = figmaDir.resolve("to-yaml/src")
    val target = figmaResourceDir
    inputs.files(sources.values)
    inputs.dir(converter)
    outputs.dir(target)
    doLast {
        val out = target.get().dir("mateu/figma-import").asFile
        deleteTree(out)
        val files = sources.toMutableMap()
        converter.listFiles { f -> f.isFile && f.name.endsWith(".mjs") }!!.forEach { files["to-yaml/src/${it.name}"] = it }
        for ((rel, src) in files) {
            check(src.isFile) { "missing $src" }
            src.copyTo(out.resolve(rel), overwrite = true)
        }
        out.resolve("index.txt").writeText(files.keys.sorted().joinToString("\n", postfix = "\n"))
    }
}
sourceSets.main.get().resources.srcDir(figmaResourceDir)
tasks.named("processResources") { dependsOn(copyFigmaImport) }

// `./gradlew runIde` launches the IDE (from the configured platform) with the Mateu plugin — open
// the "Mateu" tool window (View ▸ Tool Windows ▸ Mateu, or the Mateu menu). The consent flag just
// skips the data-sharing prompt on a fresh dev sandbox.
tasks.runIde {
    // Skip the data-sharing consent + trust-project prompts on a fresh dev sandbox, and disable the
    // IDE "internal error" notification balloon (a product shouldn't surface IntelliJ stack traces).
    jvmArgs(
        "-Djb.consents.confirmation.enabled=false",
        "-Didea.trust.all.projects=true",
        "-Didea.fatal.error.notification=disabled",
    )

    // The plugin boots per-project, so a project must be open — open a throwaway project directly
    // instead of landing on the Welcome/"select project" screen. The directory name becomes the
    // project name, so name it after the product (not "workspace") to keep the standalone look.
    // Override with -Pmateu.productName=…; gitignored under run/.
    val productName = (findProperty("mateu.productName") as String?)?.ifBlank { null } ?: "Mateu"
    val workspace = layout.projectDirectory.dir("run/$productName").asFile
    doFirst {
        workspace.mkdirs()
        File(workspace, "README.txt").writeText(
            "$productName — opened automatically by ./gradlew runIde.\n" +
                "Open specs/ui/playground.yaml to try the Visual Editor (palette + canvas + Layers).\n"
        )
        // Seed a sample screen so the Visual Editor has something to open out of the box. A file under
        // `specs/ui/` is what MateuVisualEditorProvider claims. Seed only when absent, so it never
        // overwrites edits made in a previous runIde session (the editor saves back into this file).
        val sample = File(workspace, "specs/ui/playground.yaml")
        if (!sample.exists()) {
            sample.parentFile.mkdirs()
            sample.writeText(
                """
                # Playground screen — a plain layout page to try the Visual Editor (palette + canvas + Layers).
                # It has no view model, so it renders as a bare layout: perfect for exercising the Layers tree,
                # drag-drop and the properties panel without a backend behind it.
                ${'$'}schema: https://raw.githubusercontent.com/miguelperezcolom/mateu/master/backend/shared/uidl/uidl-schema.json
                type: VerticalLayout
                spacing: true
                padding: true
                content:
                  - type: Text
                    text: "Character profile"
                    container: h2
                  - type: Text
                    text: "A sample screen to play with in the visual editor."
                    size: s
                  - type: FormLayout
                    content:
                      - type: FormField
                        id: name
                        label: "Name"
                        dataType: string
                      - type: FormField
                        id: homeworld
                        label: "Homeworld"
                        dataType: string
                      - type: FormField
                        id: birthYear
                        label: "Birth year"
                        dataType: string
                      - type: FormField
                        id: gender
                        label: "Gender"
                        dataType: string
                        stereotype: multiSelect
                        options:
                          - value: male
                            label: Male
                          - value: female
                            label: Female
                          - value: "n/a"
                            label: "Droid (n/a)"
                      - type: FormField
                        id: bio
                        label: "Biography"
                        dataType: string
                        stereotype: textarea
                  - type: HorizontalLayout
                    spacing: true
                    content:
                      - type: Button
                        label: "Save"
                        actionId: save
                        buttonStyle: primary
                      - type: Button
                        label: "Cancel"
                        actionId: cancel
                        buttonStyle: secondary
                """.trimIndent() + "\n"
            )
        }
    }
    systemProperty("mateu.productName", productName)
    // Forward the mateu.* connection properties from the gradle invocation to the IDE JVM —
    // `./gradlew runIde -Dmateu.baseUrl=…` sets them on the GRADLE process, not on the IDE,
    // so without this hop the plugin silently falls back to the bundled defaults.
    listOf("mateu.baseUrl", "mateu.route", "mateu.config", "mateu.focused", "mateu.variant",
           "mateu.registryUrl", "mateu.appId").forEach { key ->
        (System.getProperty(key) ?: (findProperty(key) as String?))?.let { systemProperty(key, it) }
    }
    args(workspace.absolutePath)
}

// ── Installer: the "Mateu desktop" app = IntelliJ IDEA Open Source + the Mateu plugin ──────────
// ./gradlew buildInstaller [-Pinstaller.platform=linux|windows|macos] [-Pinstaller.arch=aarch64|intel]
//                          [-Pmateu.variant=hub|fixed] [-Pmateu.productName=…]
//                          [-Pmateu.baseUrl=… | -Pmateu.registryUrl=… -Pmateu.appId=…]   (fixed)
//                          [-Pmateu.updateUrl=…|none] [-Pmateu.bundleId=…]
//                          [-Pmateu.icon.macos=….icns] [-Pmateu.icon.windows=….ico] [-Pmateu.icon.linux=….png]
//                          [-Pinstaller.ideArchive=<local IDE archive>]
//                          [-Pinstaller.ideVersion=<another IntelliJ IDEA Open Source release>]
//
// The base is downloaded from JetBrains/intellij-community's `idea/<desktopIdeVersion>` GitHub Release
// and sha256-verified (see desktopIdeVersion). -Pinstaller.ideArchive takes JetBrains' release archives (macOS .dmg, linux .tar.gz, windows .win.zip)
// and also what an intellij-community source build writes (macOS .sit/.zip of the .app; a win.zip
// with or without a top-level folder). See .github/workflows/desktop-base.yml. NEVER run this task on
// a developer machine: installers are built on CI only (CLAUDE.md, #1000).
//
// Variants: `hub` (the default) = the app keeps a list of UIs the user adds (and owns mateu:// links);
// `fixed` = bound to ONE UI — a base URL or app-registry coordinates, required — and claims no links.
// Without -Pmateu.variant, passing a base URL or registry coordinates means `fixed`.
//
// linux   → build/installer/<slug>-desktop-<version>-linux.tar.gz: portable (config/system/log in
//           data/), `mateu.sh` launcher, `install.sh` (per-user install + menu entry + mateu://).
// windows → …-windows.zip (portable, `mateu.bat`) and, with makensis on the PATH, …-windows-setup.exe
//           (per-user NSIS installer: %LOCALAPPDATA%\Programs\<product>, shortcuts, mateu://).
// macos   → build/installer/<product>.app (+ …-macos-<arch>.zip and .dmg): the IntelliJ .app rebranded,
//           plugin preinstalled by its launcher wrapper, re-signed (ad-hoc, or Developer ID + notarized).
//
// Every launcher applies a staged plugin update before the IDE starts (installer/apply-update.sh|.cmd,
// staged by io.mateu.ijp.update) — the app updates itself; IntelliJ's own updates are switched off.
//
// Coverage ratchet (`koverVerify`, run in CI after the tests): line coverage of the plugin's own
// code may only stay or grow. Measured 69.3% (2026-10-18, 459 tests; 65.8% on 2026-10-17) —
// raise the bound as suites grow, never lower it. The whole module counts: IDE glue that cannot run headless (dialogs, tool
// window factories, project service) is deliberately NOT excluded, so it shows as the gap it is.
kover {
    reports {
        verify {
            rule("plugin line coverage") {
                minBound(69)
            }
        }
    }
}

/** What a desktop build is: product name, variant, the UI a `fixed` build is bound to, the feed. */
data class DesktopOptions(
    val product: String,
    val slug: String,
    val variant: String,
    val baseUrl: String?,
    val registryUrl: String?,
    val appId: String?,
    val updateUrl: String?,
) {
    val hub: Boolean get() = variant == "hub"
}

fun desktopOptions(): DesktopOptions {
    fun prop(key: String) = (findProperty(key) as String?)?.trim()?.ifBlank { null }
    val product = prop("mateu.productName") ?: "Mateu"
    val slug = product.lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-').ifBlank { "mateu" }
    val baseUrl = prop("mateu.baseUrl")
    val registryUrl = prop("mateu.registryUrl")
    val appId = prop("mateu.appId")
    val boundToOneUi = baseUrl != null || (registryUrl != null && appId != null)
    val variant = prop("mateu.variant") ?: if (boundToOneUi) "fixed" else "hub"
    require(variant == "hub" || variant == "fixed") { "mateu.variant must be hub or fixed (got '$variant')" }
    require(variant != "fixed" || boundToOneUi) {
        "a fixed build is bound to one UI: pass -Pmateu.baseUrl=… or -Pmateu.registryUrl=… -Pmateu.appId=…"
    }
    // `findProperty` keeps an explicitly EMPTY -Pmateu.updateUrl= (= updates off) apart from absent
    val updateUrl = (findProperty("mateu.updateUrl") as String?)?.trim()
    return DesktopOptions(product, slug, variant, baseUrl, registryUrl, appId, updateUrl)
}

/**
 * A white-label build's icon: `-Pmateu.icon.<platform>=<file>` (absolute, or relative to this
 * project), else Mateu's own under branding/. The file must exist and carry the platform's format —
 * macOS `.icns`, Windows `.ico`, Linux `.png` (a square image, 512 px or more reads well).
 */
fun brandingIcon(platform: String, default: String, extension: String): File {
    val given = (findProperty("mateu.icon.$platform") as String?)?.trim()?.ifBlank { null }
        ?: return layout.projectDirectory.file("branding/$default").asFile
    val icon = file(given)
    require(icon.isFile) { "-Pmateu.icon.$platform=$given: no such file" }
    require(icon.name.endsWith(".$extension", ignoreCase = true)) {
        "-Pmateu.icon.$platform=$given: a $platform icon is a .$extension file"
    }
    return icon
}

/** The VM options every desktop build bakes in (the launcher's `.vmoptions`). */
fun desktopVmOptions(o: DesktopOptions, installerKey: String): List<String> = listOfNotNull(
    "-Djb.consents.confirmation.enabled=false",
    // The 2026.3 base opens JetBrains' user agreement as a MODAL dialog on a fresh profile, before any
    // plugin starts — the app's first screen would be IntelliJ's legal text, not the hub. The highest
    // version marks it as already accepted (what JetBrains' own ide-starter does); data sharing stays
    // off (the line above). Owner decision 2026-11-14: the app skips it.
    "-Djb.privacy.policy.text=<!--999.999-->",
    "-Didea.trust.all.projects=true",
    "-Dmateu.productName=${o.product}",
    // The desktop app IS the standalone shell — focused mode on (OFF by default in the plugin, so the
    // Marketplace plugin doesn't rewire a developer's IDE).
    "-Dmateu.focused=true",
    "-Dmateu.variant=${o.variant}",
    o.baseUrl?.takeIf { !o.hub }?.let { "-Dmateu.baseUrl=$it" },
    o.registryUrl?.let { "-Dmateu.registryUrl=$it" },
    o.appId?.let { "-Dmateu.appId=$it" },
    o.updateUrl?.let { "-Dmateu.updateUrl=$it" },
    // What the updater compares the feed with (and which installer of the feed fits this app).
    "-Dmateu.desktop.platform=$installerKey",
    "-Dmateu.desktop.ideVersion=$desktopIdeVersion",
    // Never offer to update to IntelliJ IDEA: the platform's ExternalUpdateManager reads this property
    // (any value = "updates managed by <value>") and switches its own platform update off. The value is
    // the name the Settings page shows.
    "-Dide.no.platform.update=${o.product}",
    // 2026.x tracks where each plugin was installed from and, for one it cannot tell (ours: the
    // launcher copies it into the plugins dir), shows a sticky "Cannot update plugin — Unable to identify
    // where Mateu was installed from" on EVERY installed copy. The app updates Mateu itself
    // (io.mateu.ijp.update) and IntelliJ's plugin updates are off (updates.xml), so the feature has
    // nothing to do here: its registry switch, overridden as a system property (unknown key on 2025.2).
    "-Dplatform.enable.plugin.update.source.feature=false",
    // On Windows the platform checks Microsoft Defender at start and shows a sticky "may affect IDE
    // performance — exclude the IDE and the project folders" balloon: advice for a developer's build
    // folders, alarming in an app (it names the install folder). Its registry key, as a property.
    "-Dide.check.windows.defender.rules=false",
)

/** Release asset names, shared by the installers and the update feed (keys = installerKey). */
fun installerFileName(slug: String, version: String, key: String): String = when (key) {
    "macos-aarch64", "macos-intel" -> "$slug-desktop-$version-$key.dmg"
    "linux" -> "$slug-desktop-$version-linux.tar.gz"
    "windows" -> "$slug-desktop-$version-windows-setup.exe"
    else -> error("unknown installer key $key")
}

val installerSources = layout.projectDirectory.dir("installer")

tasks.register("buildInstaller") {
    group = "distribution"
    description = "Builds the Mateu desktop app (IntelliJ IDEA Open Source + the Mateu plugin) for one OS"
    dependsOn(tasks.buildPlugin)
    doLast {
        val platform = (findProperty("installer.platform") as String?) ?: "linux"
        require(platform in setOf("linux", "windows", "macos")) {
            "installer.platform must be linux, windows or macos"
        }
        val o = desktopOptions()
        val version = project.version.toString()
        val src = installerSources.asFile
        fun template(path: String, vararg values: Pair<String, String>): String =
            values.fold(File(src, path).readText()) { text, (k, v) -> text.replace("@$k@", v) }
        fun run(vararg cmd: String, dir: File) {
            val p = ProcessBuilder(*cmd).directory(dir).redirectErrorStream(true).start()
            val out = p.inputStream.readBytes().decodeToString()
            val rc = p.waitFor()
            // > 128 = killed by a signal (137 = the OOM killer), which prints nothing of its own
            check(rc == 0) { "command failed (exit $rc): ${cmd.joinToString(" ")}\n${out.takeLast(8000)}" }
        }
        fun capture(vararg cmd: String, dir: File): String {
            val p = ProcessBuilder(*cmd).directory(dir).redirectErrorStream(true).start()
            val out = p.inputStream.readBytes().decodeToString()
            check(p.waitFor() == 0) { "command failed: ${cmd.joinToString(" ")}\n$out" }
            return out
        }
        // notarytool submit --wait dies with the runner's network ("The Internet connection appears to
        // be offline", 3.0-beta.66 dry runs: twice in a row on the aarch64 runner, after the upload),
        // although Apple goes on with the submission. So submit once, then WAIT on its id — a failed
        // wait is retried, never re-submitted — and require status Accepted at the end.
        fun notarize(file: File, profile: String, dir: File) {
            val submitted = capture("xcrun", "notarytool", "submit", file.absolutePath, "--keychain-profile", profile,
                "--output-format", "json", dir = dir)
            val id = Regex("\"id\"\\s*:\\s*\"([^\"]+)\"").find(submitted)?.groupValues?.get(1)
                ?: error("notarytool submit gave no submission id:\n$submitted")
            logger.lifecycle("  submission $id")
            var last = ""
            for (attempt in 1..6) {
                val p = ProcessBuilder("xcrun", "notarytool", "wait", id, "--keychain-profile", profile,
                    "--timeout", "40m", "--output-format", "json").directory(dir).redirectErrorStream(true).start()
                last = p.inputStream.readBytes().decodeToString()
                if (p.waitFor() == 0) break
                logger.lifecycle("  waiting on $id failed (attempt $attempt), retrying: ${last.takeLast(300)}")
                Thread.sleep(30_000L * attempt)
            }
            val info = capture("xcrun", "notarytool", "info", id, "--keychain-profile", profile, "--output-format", "json", dir = dir)
            if (!Regex("\"status\"\\s*:\\s*\"Accepted\"").containsMatchIn(info)) {
                val log = runCatching { capture("xcrun", "notarytool", "log", id, "--keychain-profile", profile, dir = dir) }.getOrDefault("")
                error("notarization of ${file.name} not accepted:\n$info\n$last\n${log.takeLast(6000)}")
            }
        }
        fun onPath(tool: String): Boolean =
            System.getenv("PATH").orEmpty().split(File.pathSeparator).any { File(it, tool).canExecute() }
        val installerDir = layout.buildDirectory.dir("installer").get().asFile
        val downloads = File(installerDir, "downloads").apply { mkdirs() }
        // The IDE archive: -Pinstaller.ideArchive=<file> (a CI cache, a source build), else JetBrains'
        // release asset of desktopIdeVersion, downloaded once into build/installer/downloads/, checked
        // against its sha256 (pinned, else the release API's digest) and reused while it still matches.
        fun ideArchive(kind: String): File {
            (findProperty("installer.ideArchive") as String?)?.let { return File(it).also { f -> check(f.isFile) { "missing $f" } } }
            val name = desktopIdeAsset(desktopIdeVersion, kind)
            val tag = "idea/$desktopIdeVersion"
            val want = (if (desktopIdeVersion == pinnedDesktopIdeVersion) pinnedDesktopIdeDigests[name] else null) ?: run {
                logger.lifecycle("Reading the sha256 of $name from the $tag release…")
                val api = "https://api.github.com/repos/JetBrains/intellij-community/releases/tags/$tag"
                val token = System.getenv("GH_TOKEN") ?: System.getenv("GITHUB_TOKEN")
                val cmd = mutableListOf("curl", "-fsSL", "-H", "Accept: application/vnd.github+json")
                if (!token.isNullOrBlank()) cmd += listOf("-H", "Authorization: Bearer $token")
                cmd += api
                @Suppress("UNCHECKED_CAST")
                val release = groovy.json.JsonSlurper().parseText(capture(*cmd.toTypedArray(), dir = downloads)) as Map<String, Any?>
                val asset = (release["assets"] as List<Map<String, Any?>>).firstOrNull { it["name"] == name }
                    ?: error("the $tag release of JetBrains/intellij-community has no $name")
                (asset["digest"] as String?)?.removePrefix("sha256:") ?: error("the $tag release lists no digest for $name")
            }
            val file = File(downloads, name)
            if (file.exists() && sha256Of(file) != want) {
                logger.lifecycle("Cached $name does not match its sha256: downloading it again")
                file.delete()
            }
            if (!file.exists()) {
                val url = "https://github.com/JetBrains/intellij-community/releases/download/$tag/$name"
                logger.lifecycle("Downloading $url …")
                val part = File(downloads, "$name.part")
                run("curl", "-fL", "--retry", "3", "-o", part.absolutePath, url, dir = downloads)
                val got = sha256Of(part)
                if (got != want) { part.delete(); error("$name: sha256 $got, expected $want — refusing to package it") }
                check(part.renameTo(file)) { "could not move $part" }
            }
            logger.lifecycle("IDE base: $name (sha256 $want, verified)")
            return file
        }
        // A file of the IDE layout we append to. It must already exist: appending to a file a newer
        // base renamed would create one the IDE never reads, so the app would lose its settings silently.
        fun layoutFile(f: File): File = f.also { check(it.isFile) { "unexpected IDE layout: missing ${it.path}" } }
        val pluginZip = tasks.buildPlugin.get().outputs.files.singleFile
        logger.lifecycle("Desktop app: ${o.product} — ${o.variant} variant, plugin $version, IntelliJ $desktopIdeVersion")

        // ── macOS: build "<product>.app" from the IntelliJ IDEA Open Source .dmg (branded, plugin preinstalled) ──
        if (platform == "macos") {
            val arch = (findProperty("installer.arch") as String?) ?: "aarch64"
            require(arch == "aarch64" || arch == "intel") { "installer.arch must be aarch64 or intel" }
            val key = "macos-$arch"
            val dmg = ideArchive(key)
            val work = File(installerDir, "work/macos").apply { deleteTree(this); mkdirs() }
            val mnt = File(work, "mnt").apply { mkdirs() }
            val appName = "${o.product}.app"
            val app = File(work, appName)
            if (dmg.name.endsWith(".dmg")) {
                logger.lifecycle("Mounting the IDE image…")
                run("hdiutil", "attach", dmg.absolutePath, "-nobrowse", "-readonly", "-mountpoint", mnt.absolutePath, dir = work)
                try {
                    val srcApp = mnt.listFiles()!!.first { it.name.endsWith(".app") }
                    logger.lifecycle("Copying ${srcApp.name} → $appName…")
                    run("cp", "-R", srcApp.absolutePath, app.absolutePath, dir = work)
                } finally {
                    run("hdiutil", "detach", mnt.absolutePath, "-quiet", dir = work)
                }
            } else {
                // A source build's .sit is a zip of the .app (so is a .zip). ditto keeps the
                // permissions, symlinks and extended attributes a bundle needs.
                logger.lifecycle("Unpacking ${dmg.name}…")
                val unpacked = File(work, "unpacked").apply { mkdirs() }
                run("ditto", "-x", "-k", dmg.absolutePath, unpacked.absolutePath, dir = work)
                val srcApp = unpacked.walkTopDown().maxDepth(2).first { it.isDirectory && it.name.endsWith(".app") }
                logger.lifecycle("Moving ${srcApp.name} → $appName…")
                run("mv", srcApp.absolutePath, app.absolutePath, dir = work)
            }

            val contents = File(app, "Contents")
            val plist = File(contents, "Info.plist")
            fun plistSet(key: String, value: String) {
                // Set updates an existing key; keys that don't exist yet (e.g. CFBundleDisplayName) need Add.
                val updated = runCatching {
                    run("/usr/libexec/PlistBuddy", "-c", "Set :$key $value", plist.absolutePath, dir = work)
                }.isSuccess
                if (!updated) run("/usr/libexec/PlistBuddy", "-c", "Add :$key string $value", plist.absolutePath, dir = work)
            }

            // Branding: app name + icon, and an identity of its own — sharing IntelliJ's bundle id would
            // make macOS treat both apps as one (Launch Services, URL schemes).
            plistSet("CFBundleName", o.product)
            plistSet("CFBundleDisplayName", o.product)
            val bundleId = (findProperty("mateu.bundleId") as String?)
                ?: if (o.slug == "mateu") "io.mateu.desktop" else "io.mateu.desktop.${o.slug}"
            plistSet("CFBundleIdentifier", bundleId)
            val icns = brandingIcon("macos", "mateu.icns", "icns")
            check(icns.exists()) { "missing ${icns.path} — build it first" }
            icns.copyTo(File(contents, "Resources/mateu.icns"), overwrite = true)
            plistSet("CFBundleIconFile", "mateu.icns")
            // The hub claims mateu:// links (macOS hands the OpenURL event to the IDE, which routes it
            // to the plugin's protocol handler). A fixed app must not: it would steal the hub's links.
            if (o.hub) {
                val pb = "/usr/libexec/PlistBuddy"
                val hasTypes = runCatching { capture(pb, "-c", "Print :CFBundleURLTypes", plist.absolutePath, dir = work) }.isSuccess
                if (!hasTypes) run(pb, "-c", "Add :CFBundleURLTypes array", plist.absolutePath, dir = work)
                val count = capture(pb, "-c", "Print :CFBundleURLTypes", plist.absolutePath, dir = work)
                    .lines().count { it.trim() == "Dict {" }
                run(pb, "-c", "Add :CFBundleURLTypes:$count dict", plist.absolutePath, dir = work)
                run(pb, "-c", "Add :CFBundleURLTypes:$count:CFBundleURLName string Mateu UI link", plist.absolutePath, dir = work)
                run(pb, "-c", "Add :CFBundleURLTypes:$count:CFBundleURLSchemes array", plist.absolutePath, dir = work)
                run(pb, "-c", "Add :CFBundleURLTypes:$count:CFBundleURLSchemes:0 string mateu", plist.absolutePath, dir = work)
            }

            // Stage the plugin INSIDE the bundle (not Contents/plugins — that dir only loads the
            // manifest-declared bundled plugins, so an added folder there is ignored). The launcher
            // wrapper copies it to the custom plugins dir (idea.plugins.path), where it loads as a
            // custom plugin — on first run, and again when a reinstalled app brings another version.
            logger.lifecycle("Staging the Mateu plugin…")
            val resources = File(contents, "Resources")
            val pluginStage = File(resources, "mateu-plugin").apply { deleteTree(this); mkdirs() }
            run("unzip", "-q", "-o", pluginZip.absolutePath, "-d", pluginStage.absolutePath, dir = work)
            File(resources, "mateu-plugin-version.txt").writeText(version + "\n")
            File(src, "apply-update.sh").copyTo(File(resources, "apply-update.sh"), overwrite = true)
            File(src, "updates.xml").copyTo(File(resources, "updates.xml"), overwrite = true)

            // Data dirs per product, skip first-boot prompts, error balloon off.
            layoutFile(File(contents, "bin/idea.properties")).appendText(
                "\n# ── ${o.product} ──\n" +
                    "idea.config.path=\${user.home}/Library/Application Support/${o.product}/config\n" +
                    "idea.system.path=\${user.home}/Library/Caches/${o.product}/system\n" +
                    "idea.plugins.path=\${user.home}/Library/Application Support/${o.product}/plugins\n" +
                    "idea.log.path=\${user.home}/Library/Logs/${o.product}\n" +
                    "idea.fatal.error.notification=disabled\n",
            )
            layoutFile(File(contents, "bin/idea.vmoptions")).appendText(desktopVmOptions(o, key).joinToString("\n", prefix = "\n", postfix = "\n"))

            // Bundled workspace + launcher wrapper: double-clicking the app opens Mateu directly
            // (the plugin boots per-project) instead of the Welcome / "open project" screen.
            val workspace = File(resources, "workspace").apply { mkdirs() }
            File(workspace, "README.txt").writeText("${o.product} — opened automatically by the app.\n")
            val macos = File(contents, "MacOS")
            val execName = capture("/usr/libexec/PlistBuddy", "-c", "Print :CFBundleExecutable", plist.absolutePath, dir = work).trim()
            run("mv", File(macos, execName).absolutePath, File(macos, "$execName-original").absolutePath, dir = work)
            File(macos, execName).apply {
                writeText(template("macos/launcher.sh", "PRODUCT" to o.product, "EXEC" to execName))
                setExecutable(true)
            }

            // Modifying the bundle invalidates the original signature — re-sign. With a Developer ID
            // (-Pmacos.sign.identity="Developer ID Application: Name (TEAMID)") sign with the hardened
            // runtime + a secure timestamp (both required for notarization); otherwise ad-hoc, which
            // at least launches locally (first launch needs right-click ▸ Open).
            // INSIDE-OUT, every Mach-O with our identity and its own JetBrains entitlements kept —
            // never `codesign --deep`: it skips Contents/jbr (and the JCEF helpers) and drops the
            // launcher's entitlements, so 3.0-beta.64's hardened launcher refused the JetBrains-signed
            // libjli.dylib ("different Team IDs") and the app did not start. See installer/macos/sign-app.sh.
            val signId = (findProperty("macos.sign.identity") as String?)?.ifBlank { null }
            val notaryProfile = (findProperty("macos.notarize.profile") as String?)?.ifBlank { null }
            logger.lifecycle(if (signId != null) "Signing with Developer ID (hardened runtime), inside-out…" else "Re-signing (ad-hoc), inside-out…")
            run("bash", File(src, "macos/sign-app.sh").absolutePath, app.absolutePath, signId ?: "-", dir = work)

            val notarized = signId != null && notaryProfile != null
            if (!notarized && notaryProfile != null)
                logger.lifecycle("Skipping notarization: -Pmacos.sign.identity is required (an ad-hoc signature can't be notarized).")

            // Notarize and staple the .app BEFORE it goes into the .dmg: a .dmg is a snapshot, so an app
            // stapled after hdiutil create stays unstapled inside it (3.0-beta.66: the published dmg's app
            // had no ticket and only passed Gatekeeper online). Then the .dmg is notarized + stapled too,
            // so both the double-clicked .dmg and the dragged-out .app pass offline. Needs a Developer ID
            // signature and a notarytool keychain profile (-Pmacos.notarize.profile=<profile>, created
            // once via `xcrun notarytool store-credentials`).
            if (notarized) {
                val appZip = File(work, "notarize-app.zip").apply { delete() }
                run("ditto", "-c", "-k", "--keepParent", app.absolutePath, appZip.absolutePath, dir = work)
                logger.lifecycle("Notarizing the .app (submitting to Apple — can take a few minutes)…")
                notarize(appZip, notaryProfile!!, work)
                run("xcrun", "stapler", "staple", app.absolutePath, dir = work)
                appZip.delete()
            }

            // Double-click .dmg: the .app beside a drag-to-/Applications shortcut. Move (not copy) the
            // work .app into the staging dir — same filesystem, so it's free.
            logger.lifecycle("Creating .dmg…")
            val dmgStage = File(work, "dmg").apply { deleteTree(this); mkdirs() }
            val stagedApp = File(dmgStage, appName)
            run("mv", app.absolutePath, stagedApp.absolutePath, dir = work)
            run("ln", "-s", "/Applications", File(dmgStage, "Applications").absolutePath, dir = work)
            val dmgOut = File(installerDir, installerFileName(o.slug, version, key))
            dmgOut.delete()
            run("hdiutil", "create", "-volname", o.product, "-srcfolder", dmgStage.absolutePath, "-ov", "-format", "UDZO", dmgOut.absolutePath, dir = work)

            if (notarized) {
                logger.lifecycle("Notarizing the .dmg…")
                notarize(dmgOut, notaryProfile!!, work)
                run("xcrun", "stapler", "staple", dmgOut.absolutePath, dir = work)
            }

            // Ship the .app and a zip of it — from the staged (possibly stapled) copy.
            val out = File(installerDir, appName)
            deleteTree(out)
            run("cp", "-R", stagedApp.absolutePath, out.absolutePath, dir = work)
            val zip = File(installerDir, "${o.slug}-desktop-$version-$key.zip")
            zip.delete()
            run("ditto", "-c", "-k", "--keepParent", out.absolutePath, zip.absolutePath, dir = work)

            logger.lifecycle("Installer ready: $out")
            logger.lifecycle("  $zip (${zip.length() / (1024 * 1024)} MB)")
            logger.lifecycle("  $dmgOut (${dmgOut.length() / (1024 * 1024)} MB)")
            if (notarized) logger.lifecycle("Signed + notarized — launches with a normal double-click.")
            else logger.lifecycle("Unsigned/ad-hoc — first launch: right-click ▸ Open (or xattr -dr com.apple.quarantine).")
            return@doLast
        }

        val linux = platform == "linux"
        val archive = ideArchive(platform)
        val work = File(installerDir, "work/$platform")
        deleteTree(work)
        work.mkdirs()
        val bundleName = "${o.slug}-desktop-$version"
        val root = File(work, bundleName)

        logger.lifecycle("Unpacking the IDE…")
        if (linux) {
            run("tar", "-xzf", archive.absolutePath, dir = work)
            val ideDir = work.listFiles()!!.single { it.isDirectory }
            check(ideDir.renameTo(root)) { "could not rename ${ideDir.name}" }
        } else {
            root.mkdirs()
            run("unzip", "-q", archive.absolutePath, dir = root) // JetBrains' win zip has no top-level dir
            // A source build's zip may have one: hoist it so bin/ sits at the bundle root either way.
            val entries = root.listFiles()!!
            if (!File(root, "bin").isDirectory && entries.size == 1 && entries[0].isDirectory) {
                val top = entries[0]
                top.listFiles()!!.forEach { check(it.renameTo(File(root, it.name))) { "could not move ${it.name}" } }
                check(top.delete()) { "could not remove ${top.name}" }
            }
        }

        // Install into the CUSTOM plugins dir (data/plugins = idea.plugins.path below), NOT the
        // bundled `plugins` dir — a folder added there is ignored (only manifest-declared bundled
        // plugins load), so a third-party plugin must live on idea.plugins.path to load.
        logger.lifecycle("Installing the Mateu plugin…")
        val pluginsDir = File(root, "data/plugins").apply { mkdirs() } // unzip -d won't create nested parents
        run("unzip", "-q", "-o", pluginZip.absolutePath, "-d", pluginsDir.absolutePath, dir = root)

        // Portable mode: config/system/log live INSIDE the bundle, isolated from any installed IDE.
        layoutFile(File(root, "bin/idea.properties")).appendText(
            """

            # ── ${o.product} portable bundle ──
            idea.config.path=${'$'}{idea.home.path}/data/config
            idea.system.path=${'$'}{idea.home.path}/data/system
            idea.plugins.path=${'$'}{idea.home.path}/data/plugins
            idea.log.path=${'$'}{idea.home.path}/data/log
            idea.fatal.error.notification=disabled
            """.trimIndent() + "\n",
        )
        // IntelliJ's own update checks off from the first run (the app updates itself).
        File(root, "data/config/options").mkdirs()
        File(src, "updates.xml").copyTo(File(root, "data/config/options/updates.xml"), overwrite = true)

        // Skip first-boot prompts, focused mode, variant, updater coordinates.
        val key = if (linux) "linux" else "windows"
        layoutFile(File(root, if (linux) "bin/idea64.vmoptions" else "bin/idea64.exe.vmoptions"))
            .appendText(desktopVmOptions(o, key).joinToString("\n", prefix = "\n", postfix = "\n"))

        // Bundled workspace the launcher opens (the plugin boots per-project, so a project must open).
        File(root, "workspace").mkdirs()
        File(root, "workspace/README.txt").writeText("${o.product} desktop workspace — opened automatically by the launcher.\n")

        if (linux) {
            fun script(name: String, text: String) = File(root, name).apply { writeText(text); setExecutable(true) }
            script("apply-update.sh", File(src, "apply-update.sh").readText())
            script("mateu.sh", File(src, "linux/mateu.sh").readText())
            val values = arrayOf("PRODUCT" to o.product, "SLUG" to o.slug, "HUB" to o.hub.toString())
            script("install.sh", template("linux/install.sh", *values))
            File(root, "${o.slug}.desktop").writeText(
                template("linux/mateu.desktop", *values)
                    .replace("@MIME@\n", if (o.hub) "MimeType=x-scheme-handler/mateu;\n" else ""),
            )
            brandingIcon("linux", "mateu-1024.png", "png").copyTo(File(root, "${o.slug}.png"), overwrite = true)
        } else {
            // cmd.exe wants CRLF
            fun crlf(name: String, from: String) = File(root, name).writeText(File(src, from).readText().replace("\r\n", "\n").replace("\n", "\r\n"))
            crlf("apply-update.cmd", "apply-update.cmd")
            crlf("mateu.bat", "windows/mateu.bat")
            brandingIcon("windows", "mateu.ico", "ico").copyTo(File(root, "${o.slug}.ico"), overwrite = true)
        }

        logger.lifecycle("Packing the bundle…")
        val out = File(installerDir, "$bundleName-$platform." + if (linux) "tar.gz" else "zip")
        out.delete()
        if (linux) {
            run("tar", "-czf", out.absolutePath, bundleName, dir = work)
        } else {
            run("zip", "-qr", out.absolutePath, bundleName, dir = work)
        }
        logger.lifecycle("Installer ready: $out (${out.length() / (1024 * 1024)} MB)")

        if (!linux) {
            val setup = File(installerDir, installerFileName(o.slug, version, "windows"))
            if (!onPath("makensis")) {
                logger.lifecycle("makensis not found — only the portable zip was built. For the setup .exe install NSIS " +
                    "(`sudo apt-get install nsis`, `brew install makensis`, or nsis.sourceforge.io) and run again.")
                return@doLast
            }
            // What an upgrade replaces: every top-level entry of the bundle but data/ and the workspace,
            // plus the plugin, staged updates and caches under data/ (data/config is the user's).
            val clean = File(work, "clean.nsh")
            clean.writeText(
                (root.listFiles()!!.sortedBy { it.name }.filter { it.name != "data" && it.name != "workspace" }.map {
                    if (it.isDirectory) "RMDir /r \"\$INSTDIR\\${it.name}\"" else "Delete \"\$INSTDIR\\${it.name}\""
                } + listOf("plugins", "mateu-update", "system").map { "RMDir /r \"\$INSTDIR\\data\\$it\"" })
                    .joinToString("\n", postfix = "\n"),
            )
            logger.lifecycle("Building the NSIS installer (this compresses ~1 GB, give it a few minutes)…")
            setup.delete()
            run(
                "makensis", "-V3",
                "-DPRODUCT=${o.product}", "-DSLUG=${o.slug}", "-DVERSION=$version",
                "-DSRC_DIR=${root.absolutePath}", "-DOUT_FILE=${setup.absolutePath}",
                "-DHUB=${o.hub}", "-DCLEAN_NSH=${clean.absolutePath}",
                File(src, "windows/mateu.nsi").absolutePath,
                dir = work,
            )
            logger.lifecycle("Installer ready: $setup (${setup.length() / (1024 * 1024)} MB)")
        }
    }
}

// The update feed of a release (`mateu-desktop-update.json`, see io.mateu.ijp.update.UpdateFeed):
// ./gradlew desktopUpdateFeed -Pfeed.downloadBase=https://github.com/<owner>/<repo>/releases/download/<tag>
//                             [-Pfeed.notes=…]
// The plugin zip's sha256 is computed here, from the zip `buildPlugin` just built — publish THAT zip.
tasks.register("desktopUpdateFeed") {
    group = "distribution"
    description = "Writes build/installer/mateu-desktop-update.json for a release of the desktop app"
    dependsOn(tasks.buildPlugin)
    doLast {
        val base = (findProperty("feed.downloadBase") as String?)?.trimEnd('/')
            ?: error("pass -Pfeed.downloadBase=<the release's download URL>")
        val o = desktopOptions()
        val version = project.version.toString()
        val zip = tasks.buildPlugin.get().outputs.files.singleFile
        val sha = sha256Of(zip)
        val keys = listOf("macos-aarch64", "macos-intel", "linux", "windows")
        val feed = mapOf(
            "version" to version,
            "plugin" to mapOf("url" to "$base/${zip.name}", "sha256" to sha),
            "platform" to mapOf(
                "ideVersion" to desktopIdeVersion,
                "installers" to keys.associateWith { "$base/${installerFileName(o.slug, version, it)}" },
            ),
            "notes" to ((findProperty("feed.notes") as String?) ?: "${o.product} $version"),
        )
        val out = layout.buildDirectory.file("installer/mateu-desktop-update.json").get().asFile
        out.parentFile.mkdirs()
        out.writeText(groovy.json.JsonOutput.prettyPrint(groovy.json.JsonOutput.toJson(feed)) + "\n")
        logger.lifecycle("Update feed: $out (plugin ${zip.name}, sha256 $sha)")
    }
}

// Dev-only probes (render/registry) live in their OWN source set: they are compiled against the
// plugin + platform for the probe tasks, but never packaged into the plugin jar.
val probes: SourceSet = sourceSets.create("probes") {
    compileClasspath += sourceSets.main.get().output + sourceSets.main.get().compileClasspath
    runtimeClasspath += output + compileClasspath
}

// Dev-only: exercise the app-registry client (entry URL, fetch/parse, version gate) headlessly.
tasks.register<JavaExec>("registryProbe") {
    classpath = probes.output + probes.compileClasspath
    mainClass.set("io.mateu.ijp.debug.RegistryProbeKt")
}

// Dev-only: render a captured UIIncrement JSON through the real pipeline without booting an IDE —
// prints the resulting Swing tree and writes a PNG. See io.mateu.ijp.debug.RenderProbe.
tasks.register<JavaExec>("renderProbe") {
    // The intellij-platform plugin wires the IDE jars into compileClasspath only, so compose the
    // exec classpath from output + compileClasspath (runtimeClasspath lacks the platform).
    classpath = probes.output + probes.compileClasspath
    mainClass.set("io.mateu.ijp.debug.RenderProbeKt")
    (findProperty("probe.json") as String?)?.let { systemProperty("probe.json", it) }
    (findProperty("probe.png") as String?)?.let { systemProperty("probe.png", it) }
    (findProperty("probe.nativeToolbar") as String?)?.let { systemProperty("probe.nativeToolbar", it) }
    (findProperty("probe.followUp") as String?)?.let { systemProperty("probe.followUp", it) }
    (findProperty("probe.waitMs") as String?)?.let { systemProperty("probe.waitMs", it) }
    // Without this the nested loads (a routed component inside an app shell) go to the default
    // backend and silently render nothing — the probe then reports an app shell with no content.
    (findProperty("probe.baseUrl") as String?)?.let { systemProperty("probe.baseUrl", it) }
    jvmArgs(
        "--add-exports=java.desktop/sun.swing=ALL-UNNAMED",
        "--add-opens=java.desktop/sun.awt=ALL-UNNAMED",
        "--add-opens=java.desktop/sun.font=ALL-UNNAMED",
        "--add-opens=java.desktop/sun.java2d=ALL-UNNAMED",
        "--add-opens=java.desktop/sun.swing=ALL-UNNAMED",
        "--add-opens=java.desktop/java.awt=ALL-UNNAMED",
        "--add-opens=java.desktop/javax.swing=ALL-UNNAMED",
        "--add-opens=java.base/java.lang=ALL-UNNAMED",
        "--add-opens=java.base/java.util=ALL-UNNAMED",
        "--add-opens=java.desktop/javax.swing.plaf.basic=ALL-UNNAMED",
        "--add-opens=java.desktop/com.apple.laf=ALL-UNNAMED",
    )
    // JBScrollPane's macOS scroll bars load JNA, whose native dispatch library ships in the IDE's
    // lib/jna/<arch> folder (not inside the jna jar) — point JNA at it or every scrollable screen dies
    // with UnsatisfiedLinkError on a Mac.
    doFirst {
        val ideLib = classpath.files.firstOrNull { it.name == "app-client.jar" }?.parentFile
        val jnaDir = ideLib?.resolve("jna")?.listFiles()?.firstOrNull { it.isDirectory }
        if (jnaDir != null) jvmArgs("-Djna.boot.library.path=${jnaDir.absolutePath}", "-Djna.nosys=true")
    }
}

// The suite runs HEADLESS everywhere, as it does in CI: with a display (a developer's Mac) Swing
// picks the platform look-and-feel, headless it falls back to Metal, whose composites carry extra
// buttons (a combo box's arrow, a scroll bar's arrows). A11y assertions that passed on a Mac failed
// on the Linux runner; one environment for both removes that class of "works on my machine".
tasks.test {
    jvmArgs("-Djava.awt.headless=true")
    // Opt-in LIVE probes against a running backend (AgentPushLiveProbeTest): -Pmateu.live.baseUrl=…
    // … and OidcLiveProbeTest against a real OIDC provider: -Pmateu.live.oidc=<issuer>|<backend>,…
    for (key in listOf("mateu.live.baseUrl", "mateu.live.route", "mateu.live.oidc", "mateu.live.oidc.handoff", "mateu.schema.fastTypeCompletion")) {
        (findProperty(key) as String?)?.let { systemProperty(key, it) }
    }
    // a live run must not be answered from the cache of a run without (or against another) backend
    inputs.property("mateuLiveBaseUrl", (findProperty("mateu.live.baseUrl") as String?) ?: "")
    inputs.property("mateuLiveOidc", (findProperty("mateu.live.oidc") as String?) ?: "")
    // ConformanceCorpusRenderTest reads the repo's corpus at run time: declare it, or a cached test
    // result outlives a change to the cases.
    inputs.dir(rootProject.file("../../../conformance/cases"))
        .withPropertyName("conformanceCorpus").withPathSensitivity(PathSensitivity.RELATIVE)
}

/** The IDE this plugin is built against, and its version: e2e/run.sh starts that same one (or, off Linux, its Linux build). */
tasks.register("idePath") {
    val path = provider { intellijPlatform.platformPath.toString() }
    val ideVersionOf = provider { intellijPlatform.productInfo.version }
    doLast {
        println("ide=" + path.get())
        println("version=" + ideVersionOf.get())
    }
}
