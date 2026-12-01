package io.mateu.ijp.plugin

import com.intellij.ide.util.PropertiesComponent
import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationActivationListener
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Disposer
import com.intellij.openapi.util.Key
import com.intellij.openapi.wm.IdeFrame
import io.mateu.ijp.offline.Connectivity
import io.mateu.ijp.offline.DesktopOffline
import io.mateu.ijp.offline.OfflineDatabases
import io.mateu.ijp.offline.OwnerBoundOffline
import io.mateu.ijp.state.AppSession
import java.io.File

/**
 * Sets offline operation up for a booted UI (design/offline/offline-sync.md §10.1, desktop): the
 * databases in the IDE's config dir (`mateu-offline/<hub entry or base url digest>/<owner>.db`), the
 * owner from this UI's own sign-in, the sync triggers — the connection coming back (Connectivity),
 * the IDE window gaining focus, the UI opening (activation), "Sync now" — and the notices.
 */
object MateuOffline {

    private val FOCUS_HOOK = Key.create<Disposable>("mateu.offline.focus")

    /** The owner is read per request: cached a few seconds (PasswordSafe / token claims). */
    private class OwnerCache(private val compute: () -> String?) {
        @Volatile private var at = 0L
        @Volatile private var value: String? = null
        fun get(): String? {
            val now = System.currentTimeMillis()
            if (now - at > 5_000) { value = runCatching(compute).getOrNull(); at = now }
            return value
        }
    }

    fun install(project: Project, s: AppSession, hubEntryId: String?, auth: io.mateu.ijp.auth.MateuAuthService): OwnerBoundOffline {
        val uiKey = OfflineDatabases.uiKeyOf(hubEntryId, s.baseUrl)
        val databases = OfflineDatabases(OfflineDatabases.ideRoot(), OfflineDatabases.PASSWORD_SAFE)
        val tokens = s.apiClient.tokenProvider
        val properties = PropertiesComponent.getInstance()
        val owner = OwnerCache {
            val scope = tokens.sessionScope()
            val rememberedKey = "mateu.offline.owner.$uiKey.${OfflineDatabases.digest(scope ?: "-")}"
            when {
                scope == null -> "anonymous"
                // signed out: nobody — the database stays locked until the same person signs in
                !auth.isSignedIn() -> null
                else -> {
                    // offline the token cannot be refreshed: the person last seen with this sign-in
                    val token = runCatching { tokens.accessToken() }.getOrNull()
                    val seen = DesktopOffline.ownerOf(token, scope)
                    if (seen != null) properties.setValue(rememberedKey, seen)
                    seen ?: properties.getValue(rememberedKey)
                }
            }
        }
        val notify: (String, String) -> Unit = { text, tone ->
            ApplicationManager.getApplication().invokeLater {
                if (!project.isDisposed) NotificationGroupManager.getInstance().getNotificationGroup(MessageGroups.groupFor(tone))
                    .createNotification("Mateu", io.mateu.ijp.ui.SafeHtml.escape(text), if (tone == "warning") NotificationType.WARNING else NotificationType.INFORMATION)
                    .notify(project)
            }
        }
        val offline = OwnerBoundOffline(
            owner = owner::get,
            make = { who, connectivity ->
                DesktopOffline(
                    s.apiClient, s.mapper, uiKey, who, owner::get, databases,
                    locale = { io.mateu.ijp.ui.MoneyValues.uiLocale() }, notify = notify,
                    filesDir = File(File(OfflineDatabases.ideRoot(), uiKey), OfflineDatabases.digest(who)),
                    connectivity = connectivity,
                )
            },
            connectivity = Connectivity(s.baseUrl),
        )
        // a YAML page's REST source calls meet offline operation too (protocol.md §7)
        s.apiClient.restInterceptor = offline::interceptRest
        // the UI opens: an earlier activation resumes now (offline too), off the EDT
        ApplicationManager.getApplication().executeOnPooledThread { offline.refresh() }
        // the IDE window gains focus: sync (the hook of the previous UI of this project goes)
        project.getUserData(FOCUS_HOOK)?.let(Disposer::dispose)
        val hook = Disposer.newDisposable("mateu-offline-focus")
        Disposer.register(project, hook)
        project.putUserData(FOCUS_HOOK, hook)
        ApplicationManager.getApplication().messageBus.connect(hook).subscribe(ApplicationActivationListener.TOPIC, object : ApplicationActivationListener {
            override fun applicationActivated(ideFrame: IdeFrame) {
                if (s.offline === offline) offline.current?.session?.syncLater()
            }
        })
        return offline
    }

    /** A UI removed from the hub: its offline databases (every person's), files and keys. */
    fun forgetUi(hubEntryId: String, baseUrl: String) {
        ApplicationManager.getApplication().executeOnPooledThread {
            runCatching {
                OfflineDatabases(OfflineDatabases.ideRoot(), OfflineDatabases.PASSWORD_SAFE).deleteUi(OfflineDatabases.uiKeyOf(hubEntryId, baseUrl))
            }.onFailure { println("[Mateu] offline: removing the UI's data failed (${it.javaClass.simpleName})") }
        }
    }
}
