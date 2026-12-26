package io.mateu.ijp.plugin

import com.intellij.openapi.application.ApplicationManager
import com.intellij.testFramework.fixtures.BasePlatformTestCase
import java.util.concurrent.Callable
import java.util.concurrent.TimeUnit

/** The platform builds the service off the UI thread, where it must not build Swing: the IDE can freeze at start-up. */
class ProjectServiceThreadingTest : BasePlatformTestCase() {

    fun testTheServiceIsBuiltOffTheUiThreadWithoutTheAwtTreeLock() {
        // every Swing container takes this lock while it is built: held here, building one over there cannot finish
        synchronized(java.awt.Container().treeLock) {
            val built = ApplicationManager.getApplication().executeOnPooledThread(Callable { MateuProjectService(project) })
            built.get(10, TimeUnit.SECONDS)
        }
    }

    fun testTheNavigatorPanelIsBuiltOnFirstUseAndKept() {
        val service = MateuProjectService(project)
        assertSame(service.navigatorRoot, service.navigatorRoot)
    }
}
