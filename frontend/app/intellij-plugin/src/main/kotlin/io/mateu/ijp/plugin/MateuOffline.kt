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
import io.mateu.ijp.offline.NobodysChanges
import io.mateu.ijp.offline.OwnerCache
import io.mateu.ijp.offline.SignedInOwner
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

    fun install(project: Project, s: AppSession, hubEntryId: String?, auth: io.mateu.ijp.auth.MateuAuthService): OwnerBoundOffline {
        val uiKey = OfflineDatabases.uiKeyOf(hubEntryId, s.baseUrl)
        val databases = OfflineDatabases(OfflineDatabases.ideRoot(), OfflineDatabases.PASSWORD_SAFE)
        val tokens = s.apiClient.tokenProvider
        val properties = PropertiesComponent.getInstance()
        val scope = tokens.sessionScope()
        val rememberedKey = "mateu.offline.owner.$uiKey.${OfflineDatabases.digest(scope ?: "-")}"
        val signedIn = scope?.let {
            SignedInOwner(tokens, it, auth::isSignedIn, { properties.getValue(rememberedKey) }, { who ->
                if (who == null) properties.unsetValue(rememberedKey) else properties.setValue(rememberedKey, who)
            })
        }
        val owner = if (signedIn == null) OwnerCache(held = { if (tokens.heldToken() == null) DesktopOffline.ANONYMOUS else null }) { null }
        else OwnerCache(signedIn::held, compute = signedIn::find)
        val filesDirOf = { who: String -> File(File(OfflineDatabases.ideRoot(), uiKey), OfflineDatabases.digest(who)) }
        // every way this UI has been signed in to: changes left under an earlier one are nobody's as well
        val scopesKey = "mateu.offline.scopes.$uiKey"
        val scopes = (properties.getValue(scopesKey).orEmpty().split('\n') + listOfNotNull(scope)).filter { it.isNotBlank() }.distinct()
        properties.setValue(scopesKey, scopes.joinToString("\n"))
        val nobodys = scope?.let { NobodysChanges(databases, uiKey, scopes, filesDirOf) }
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
                    filesDir = filesDirOf(who),
                    connectivity = connectivity,
                )
            },
            connectivity = Connectivity(s.baseUrl),
            forgetOwner = { properties.unsetValue(rememberedKey); owner.clear() },
            onNotWiped = { notify(SyncIndicator.texts()["notWiped"], "warning") },
            nobodys = nobodys,
            namesNobody = { scope != null && runCatching { tokens.heldToken() }.getOrNull()?.let { DesktopOffline.ownerOf(it, scope, tokens::personOf) == null } == true },
            onNameless = {
                // said once per way of signing in; the "Mateu Sync" tool window goes on saying it
                val saidKey = "mateu.offline.nameless.$uiKey.${OfflineDatabases.digest(scope ?: "-")}"
                if (!properties.getBoolean(saidKey)) {
                    properties.setValue(saidKey, true)
                    notify(SyncIndicator.texts()["nameless"], "warning")
                }
            },
            stillTheirs = {
                val token = auth.heldToken()
                val scopeNow = auth.sessionScope()
                when {
                    scopeNow != scope -> false // another way of signing in, or none
                    signedIn == null || signedIn.unused -> true
                    token != null -> signedIn.onlyOf(DesktopOffline.ownerOf(token, scopeNow, auth::personOf))
                    else -> auth.isSignedIn() && signedIn.onlyOf(signedIn.last())
                }
            },
        )
        // a YAML page's REST source calls meet offline operation too (protocol.md §7)
        s.apiClient.restInterceptor = offline::interceptRest
        // the UI opens: an earlier activation resumes now (offline too), off the EDT
        ApplicationManager.getApplication().executeOnPooledThread {
            offline.refresh()
            // said once per number; the "Mateu Sync" tool window has it, with a way to discard them
            val left = runCatching { nobodys?.count() }.getOrNull() ?: 0
            val toldKey = "mateu.offline.nobodys.$uiKey"
            if (left != properties.getInt(toldKey, 0)) {
                properties.setValue(toldKey, left, 0)
                if (left > 0) notify(SyncIndicator.texts().count("nobodys", left), "warning")
            }
        }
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
