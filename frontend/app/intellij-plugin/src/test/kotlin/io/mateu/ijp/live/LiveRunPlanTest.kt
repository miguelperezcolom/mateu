package io.mateu.ijp.live

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files

class LiveRunPlanTest {

    private val springPom = """
        <project><parent><artifactId>spring-boot-starter-parent</artifactId></parent>
        <build><plugins><plugin><artifactId>spring-boot-maven-plugin</artifactId></plugin></plugins></build>
        </project>
    """.trimIndent()

    @Test
    fun `the framework comes from the build file`() {
        assertEquals(Framework.SPRING_BOOT, frameworkOf(springPom))
        assertEquals(Framework.QUARKUS, frameworkOf("<artifactId>quarkus-maven-plugin</artifactId>"))
        assertEquals(Framework.MICRONAUT, frameworkOf("id(\"io.micronaut.application\")"))
        assertEquals(Framework.HELIDON, frameworkOf("<groupId>io.helidon.applications</groupId>"))
        assertEquals(Framework.UNKNOWN, frameworkOf("<project/>"))
    }

    @Test
    fun `a Spring Boot maven app runs spring-boot run with the debug agent and dev mode`() {
        val specs = File("/work/app/src/main/resources/specs/ui")
        val plan = liveRunPlan(File("/work/app"), BuildTool.MAVEN, springPom, "server.port=8093\n",
            listOf(specs), isWindows = false)
        assertEquals("mvn", plan.command[0])
        assertEquals("spring-boot:run", plan.command[1])
        val jvm = plan.command[2]
        assertTrue(jvm, jvm.startsWith("-Dspring-boot.run.jvmArguments="))
        assertTrue(jvm, "-agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=127.0.0.1:5005" in jvm)
        assertTrue(jvm, "-Dmateu.dev=true" in jvm)
        // a path in `jvmArguments` is split on its spaces: it travels in the environment
        assertFalse(jvm, "specs-dir" in jvm)
        assertEquals("true", plan.environment["MATEU_DEV"])
        assertEquals(specs.absolutePath, plan.environment["MATEU_DEV_SPECS_DIR"])
        assertEquals("http://localhost:8093", plan.appUrl)
        assertEquals(5005, plan.debugPort)
    }

    @Test
    fun `gradle plus micronaut does not put the agent in every jvm`() {
        val plan = liveRunPlan(File("."), BuildTool.GRADLE, "id(\"io.micronaut.application\")", "", emptyList(), isWindows = false)
        assertFalse(plan.environment.containsKey("JAVA_TOOL_OPTIONS"))
        assertEquals(null, plan.debugPort)
    }

    @Test
    fun `the debugger never listens beyond this machine, whatever the launch`() {
        for (lan in listOf(false, true)) {
            for (framework in listOf("spring-boot", "helidon")) {
                val plan = liveRunPlan(File("."), BuildTool.MAVEN, framework, "", emptyList(), isWindows = false, lan = lan)
                assertFalse(plan.command.joinToString(" "), plan.command.any { "address=*" in it })
            }
        }
    }

    @Test
    fun `quarkus runs quarkus dev, micronaut mn run, gradle bootRun with the debug jvm`() {
        val quarkus = liveRunPlan(File("."), BuildTool.MAVEN, "quarkus-maven-plugin", "quarkus.http.port=9000",
            emptyList(), isWindows = false)
        assertEquals(listOf("mvn", "quarkus:dev", "-Dmateu.dev=true"), quarkus.command)
        assertEquals("http://localhost:9000", quarkus.appUrl)
        assertFalse(quarkus.environment.containsKey("MATEU_DEV_SPECS_DIR"))

        val micronaut = liveRunPlan(File("."), BuildTool.MAVEN, "micronaut-maven-plugin", "", emptyList(),
            isWindows = false)
        assertEquals("mn:run", micronaut.command[1])
        assertTrue(micronaut.command.contains("-Dmn.debug=true"))

        val gradle = liveRunPlan(File("."), BuildTool.GRADLE, "id(\"org.springframework.boot\")", "", emptyList(),
            isWindows = false)
        assertEquals(listOf("./gradlew", "bootRun"), gradle.command)
        assertEquals(null, gradle.debugPort) // --debug-jvm would suspend it until a debugger attaches, and the IDE attaches once it answers
        assertEquals("true", gradle.environment["MATEU_DEV"])
    }

    @Test
    fun `the app module is the one that declares a runnable app, and specs dirs are found`() {
        val root = Files.createTempDirectory("mateu-live").toFile()
        try {
            File(root, "pom.xml").writeText("<project><modules><module>ui</module><module>app</module></modules></project>")
            File(root, "ui").mkdirs()
            File(root, "ui/pom.xml").writeText("<project><dependency>org.springframework.boot</dependency></project>")
            File(root, "ui/src/main/resources/specs/ui").mkdirs()
            File(root, "app").mkdirs()
            File(root, "app/pom.xml").writeText(springPom)
            assertEquals(File(root, "app").canonicalPath, appModuleOf(root).canonicalPath)
            val dirs = specsDirsOf(root).map { it.canonicalPath }
            assertEquals(listOf(File(root, "ui/src/main/resources/specs/ui").canonicalPath), dirs)
            val plan = liveRunPlanOf(File(root, "app"), root)!!
            assertEquals(Framework.SPRING_BOOT, plan.framework)
            assertTrue(plan.environment["MATEU_DEV_SPECS_DIR"]!!.endsWith("ui/src/main/resources/specs/ui"))
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun `the reload endpoint lives at the server root`() {
        assertEquals("http://localhost:8080/mateu/dev/reload", MateuDevClient.reloadUrl("http://localhost:8080/console"))
        assertEquals("http://localhost:8080/mateu/dev/reload?scope=app",
            MateuDevClient.reloadUrl("http://localhost:8080", "app"))
        assertFalse(MateuDevClient.reload("http://localhost:1"))
    }

    private val bundlePom = """
        <project><build><plugins><plugin><groupId>io.mateu</groupId>
        <artifactId>mateu-bundle-maven-plugin</artifactId></plugin></plugins></build></project>
    """.trimIndent()

    @Test
    fun `a static bundle project runs mateu-bundle dev, with nothing to attach a debugger to`() {
        assertEquals(Framework.STATIC_BUNDLE, frameworkOf(bundlePom))
        val plan = liveRunPlan(File("/work/ui"), BuildTool.MAVEN, bundlePom, "", emptyList(), isWindows = false)
        assertEquals(listOf("mvn", "mateu-bundle:dev", "-Dmateu.dev.port=3000", "-Dmateu.dev.qr=false"), plan.command)
        assertEquals("http://localhost:3000", plan.appUrl)
        assertEquals(null, plan.debugPort)
    }

    @Test
    fun `the URL a static bundle really serves on is read from its log line`() {
        val line = "[INFO] mateu-dev: serving http://localhost:3001/ (live reload on), watching [...]\n"
        assertEquals("http://localhost:3001", BUNDLE_SERVING_LINE.find(line)?.groupValues?.get(1))
    }

    @Test
    fun `a LAN launch makes the app listen on every interface`() {
        val quarkus = liveRunPlan(File("."), BuildTool.MAVEN, "quarkus-maven-plugin", "", emptyList(),
            isWindows = false, lan = true)
        assertTrue(quarkus.command.contains("-Dquarkus.http.host=0.0.0.0"))
        val bundle = liveRunPlan(File("."), BuildTool.MAVEN, bundlePom, "", emptyList(), isWindows = false, lan = true)
        assertTrue(bundle.command.contains("-Dmateu.dev.host=0.0.0.0"))
        val spring = liveRunPlan(File("."), BuildTool.MAVEN, springPom, "", emptyList(), isWindows = false, lan = true)
        assertFalse(spring.command.any { "0.0.0.0" in it })
        // Spring Boot listens on every interface anyway; Quarkus only when launched for the network
        assertTrue(reachableFromLan(spring))
        assertTrue(reachableFromLan(quarkus))
        assertFalse(reachableFromLan(liveRunPlan(File("."), BuildTool.MAVEN, "quarkus-maven-plugin", "", emptyList(),
            isWindows = false)))
    }

    @Test
    fun `the app module is a runnable app first, else a static bundle`() {
        val root = Files.createTempDirectory("proj").toFile()
        File(root, "pom.xml").writeText("<project><modules/></project>")
        File(root, "ui").mkdirs(); File(root, "ui/pom.xml").writeText(bundlePom)
        assertEquals(File(root, "ui"), appModuleOf(root))
        File(root, "app").mkdirs(); File(root, "app/pom.xml").writeText(springPom)
        assertEquals(File(root, "app"), appModuleOf(root))
    }

    fun testMavenIsTheWrapperThenThePathThenTheIdes() {
        val root = kotlin.io.path.createTempDirectory("mvn").toFile()
        try {
            val app = File(root, "app").apply { mkdirs() }
            val onPath = File("/usr/bin/mvn")
            val bundled = File(root, "bundled-mvn").apply { writeText("") }
            val run = listOf("mvn", "spring-boot:run")
            assertEquals(listOf("/usr/bin/mvn", "spring-boot:run"), withMaven(run, app, root, onPath, bundled, false))
            assertEquals(listOf(bundled.path, "spring-boot:run"), withMaven(run, app, root, null, bundled, false))
            assertNull(withMaven(run, app, root, null, File(root, "none"), false))
            val wrapper = File(root, "mvnw").apply { writeText("") }
            assertEquals("not executable: cannot be run", "/usr/bin/mvn", withMaven(run, app, root, onPath, bundled, false)!![0])
            wrapper.setExecutable(true)
            assertEquals(wrapper.absolutePath, withMaven(run, app, root, onPath, bundled, false)!![0])
            assertEquals(listOf("./gradlew", "bootRun"), withMaven(listOf("./gradlew", "bootRun"), app, root, onPath, bundled, false))
        } finally {
            root.deleteRecursively()
        }
    }
}
