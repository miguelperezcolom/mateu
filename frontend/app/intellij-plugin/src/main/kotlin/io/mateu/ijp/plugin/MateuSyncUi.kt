package io.mateu.ijp.plugin

import com.fasterxml.jackson.databind.ObjectMapper
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.DialogWrapper
import com.intellij.openapi.ui.Messages
import com.intellij.openapi.wm.StatusBar
import com.intellij.openapi.wm.StatusBarWidget
import com.intellij.openapi.wm.StatusBarWidgetFactory
import com.intellij.openapi.wm.ToolWindow
import com.intellij.openapi.wm.ToolWindowFactory
import com.intellij.openapi.wm.ToolWindowManager
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBScrollPane
import com.intellij.ui.content.ContentFactory
import com.intellij.util.ui.JBUI
import com.intellij.util.ui.UIUtil
import io.mateu.ijp.offline.LogEntry
import io.mateu.ijp.offline.OfflineSession
import io.mateu.ijp.offline.OfflineTexts
import io.mateu.ijp.state.AppContext
import io.mateu.ijp.state.AppSession
import io.mateu.ijp.ui.accessibleDescription
import io.mateu.ijp.ui.accessibleName
import io.mateu.ijp.ui.plain
import java.awt.BorderLayout
import java.awt.FlowLayout
import java.awt.Font
import java.awt.event.MouseEvent
import javax.swing.BoxLayout
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JPanel
import javax.swing.Timer

/**
 * What the sync indicator says (offline-sync.md §7) — pure, shared by the status bar widget and the
 * "Mateu Sync" tool window: syncing · offline (with the age of the data) · N need attention · N pending
 * · synced; null when the open UI does not work offline.
 */
object SyncIndicator {
    fun text(status: OfflineSession.Status, online: Boolean, offlineLine: String?, t: OfflineTexts): String? {
        if (!status.active) return null
        return when {
            status.syncing -> t["syncing"]
            !online -> offlineLine ?: t["offlineSince"]
            status.attention > 0 -> t.count("attention", status.attention)
            status.pending > 0 -> t.count("pending", status.pending)
            else -> t["synced"]
        }
    }

    /** The open UI's offline operation of this project (null: no UI / not offline-capable yet). */
    fun offlineOf(project: Project): io.mateu.ijp.offline.DesktopOffline? =
        project.getUserData(MATEU_SESSION)?.offline?.current

    fun texts() = OfflineTexts(io.mateu.ijp.ui.MoneyValues.uiLocale())
}

/** The status bar's sync indicator; a click opens the "Mateu Sync" tool window. */
class MateuSyncStatusWidgetFactory : StatusBarWidgetFactory {
    override fun getId() = MateuSyncStatusWidget.ID
    override fun getDisplayName() = "Mateu sync"
    override fun createWidget(project: Project): StatusBarWidget = MateuSyncStatusWidget(project)
}

class MateuSyncStatusWidget(private val project: Project) : StatusBarWidget, StatusBarWidget.TextPresentation {
    companion object { const val ID = "MateuSyncStatus" }

    private var statusBar: StatusBar? = null
    private var last: String? = null
    private val timer = Timer(1500) {
        val now = currentText()
        if (now != last) { last = now; statusBar?.updateWidget(ID) }
    }

    private fun currentText(): String {
        val offline = SyncIndicator.offlineOf(project) ?: return ""
        val t = SyncIndicator.texts()
        return SyncIndicator.text(offline.session.status, offline.connectivity.online, offline.session.offlineLine(), t).orEmpty()
    }

    override fun ID() = ID
    override fun install(statusBar: StatusBar) { this.statusBar = statusBar; timer.start() }
    override fun dispose() { timer.stop() }
    override fun getPresentation(): StatusBarWidget.WidgetPresentation = this
    override fun getText(): String = currentText()
    override fun getAlignment(): Float = 0f
    override fun getTooltipText(): String? = currentText().ifBlank { null }?.let { SyncIndicator.texts().text("indicatorLabel", it) }
    override fun getClickConsumer(): com.intellij.util.Consumer<MouseEvent> =
        com.intellij.util.Consumer { ToolWindowManager.getInstance(project).getToolWindow(MateuSyncToolWindow.ID)?.activate(null) }
}

/** The "Mateu Sync" tool window (offline-sync.md §7): what waits, what needs the user, the data here. */
class MateuSyncToolWindowFactory : ToolWindowFactory {
    override fun createToolWindowContent(project: Project, toolWindow: ToolWindow) {
        val panel = MateuSyncPanel(project)
        val content = ContentFactory.getInstance().createContent(panel.root, "", false)
        content.setDisposer(panel::dispose)
        toolWindow.contentManager.addContent(content)
    }
}

object MateuSyncToolWindow { const val ID = "Mateu Sync" }

class MateuSyncPanel(private val project: Project) {
    val root = JPanel(BorderLayout())
    private val body = JPanel().apply { layout = BoxLayout(this, BoxLayout.Y_AXIS); border = JBUI.Borders.empty(8) }
    private var signature: String? = null
    private val timer = Timer(1500) { refresh() }

    init {
        root.add(JBScrollPane(body), BorderLayout.CENTER)
        root.accessibleName("Mateu sync")
        timer.start()
        refresh()
    }

    fun dispose() = timer.stop()

    private fun refresh() {
        ApplicationManager.getApplication().executeOnPooledThread {
            // of whoever is signed in now, not of whoever made the last request
            val gate = project.getUserData(MATEU_SESSION)?.offline
            val offline = runCatching { gate?.refresh() }.getOrNull()
            val nobodys = runCatching {
                gate?.nobodys?.takeIf { it.count() > 0 && io.mateu.ijp.auth.MateuAuthService.getInstance(project).isSignedIn() }
            }.getOrNull()
            val orphans = nobodys?.count() ?: 0
            val entries = runCatching { offline?.session?.entries() }.getOrNull().orEmpty()
            val sig = (offline?.let { "${it.session.status}|${it.connectivity.online}|${entries.map { e -> e.changeId + e.status }}" } ?: "none") + "|$orphans|${gate?.nameless}"
            ApplicationManager.getApplication().invokeLater {
                if (sig == signature) return@invokeLater
                signature = sig
                rebuild(offline, entries, nobodys, orphans, gate?.nameless == true)
            }
        }
    }

    private fun heading(text: String) = JBLabel(plain(text)).apply {
        font = font.deriveFont(Font.BOLD)
        border = JBUI.Borders.empty(10, 0, 4, 0)
        alignmentX = 0f
    }

    private fun line(text: String, muted: Boolean = false) = JBLabel(plain(text)).apply {
        if (muted) foreground = UIUtil.getContextHelpForeground()
        alignmentX = 0f
    }

    private fun row(vararg parts: JComponent) = JPanel(FlowLayout(FlowLayout.LEFT, JBUI.scale(6), 0)).apply {
        isOpaque = false
        alignmentX = 0f
        parts.forEach(::add)
    }

    private fun button(text: String, describe: String? = null, run: () -> Unit) = JButton(plain(text)).apply {
        accessibleName(describe?.let { "$text: $it" } ?: text)
        addActionListener { ApplicationManager.getApplication().executeOnPooledThread { run(); ApplicationManager.getApplication().invokeLater { signature = null; refresh() } } }
    }

    private fun confirmed(question: String, t: OfflineTexts): Boolean {
        var ok = false
        ApplicationManager.getApplication().invokeAndWait {
            ok = Messages.showYesNoDialog(project, question, t["discard"], Messages.getQuestionIcon()) == Messages.YES
        }
        return ok
    }

    private fun describe(e: LogEntry, t: OfflineTexts): String = when (e.kind) {
        "action" -> "${t["action"]} · ${e.action?.get("label") ?: e.action?.get("actionId") ?: ""}"
        else -> "${when (e.op) { "create" -> t["opCreate"]; "delete" -> t["opDelete"]; else -> t["opUpdate"] }} · ${e.dataset} · ${e.key}"
    }

    private fun rebuild(offline: io.mateu.ijp.offline.DesktopOffline?, entries: List<LogEntry>, nobodys: io.mateu.ijp.offline.NobodysChanges?, orphans: Int, nameless: Boolean) {
        body.removeAll()
        val t = SyncIndicator.texts()
        val session = offline?.session
        if (session == null || !session.active) {
            body.add(line(if (offline == null) t[if (nameless) "nameless" else "notOpen"] else if (session?.status?.storageProblem == true) t["storageProblem"] else t["noOfflineUi"], muted = true))
        } else {
            val status = session.status
            val indicator = SyncIndicator.text(status, offline.connectivity.online, session.offlineLine(), t).orEmpty()
            val sync = button(t["syncNow"]) { session.sync() }
            sync.isEnabled = !status.syncing
            body.add(row(JBLabel(plain(indicator)).apply { accessibleName(t.text("indicatorLabel", indicator)) }, sync))
            status.lastRunAt?.let { body.add(line(t.text("lastRun", t.ago(it)), muted = true)) }
            if (!offline.connectivity.online) body.add(line(t["workingOffline"], muted = true))

            val waiting = entries.filter { it.status == "pending" || it.status == "sending" }
            val attention = entries.filter { it.status == "rejected" || it.status == "conflict" || it.status == "blocked" }
            body.add(heading(t["attentionHeading"]))
            if (attention.isEmpty()) body.add(line("—", muted = true))
            for (e in attention) {
                val what = describe(e, t)
                val why = when (e.status) {
                    "conflict" -> t["conflict"]
                    "blocked" -> t["blocked"]
                    else -> t.text("rejected", t.localizedRefusal(e.error?.get("message")?.toString()) +
                        (e.error?.get("fieldErrors") as? Map<*, *>)?.entries?.joinToString(prefix = " ", separator = "; ") { "${it.key}: ${t.localizedRefusal(it.value?.toString())}" }.orEmpty())
                }
                body.add(line(what).apply { accessibleDescription(why) })
                body.add(line(why, muted = true))
                val actions = ArrayList<JComponent>()
                if (e.status == "conflict") actions += button(t["resolve"], what) { ApplicationManager.getApplication().invokeLater { openConflict(e) } }
                if (session.canRetry(e)) actions += button(t["tryAgain"], what) { session.retry(e.changeId) }
                actions += button(t["discard"], what) {
                    if (confirmed(t["discardConfirm"], t)) session.discard(e.changeId)
                }
                body.add(row(*actions.toTypedArray()))
            }

            body.add(heading(t["pendingHeading"]))
            if (waiting.isEmpty()) body.add(line(t["nothingPending"], muted = true))
            for (e in waiting) {
                body.add(line(describe(e, t)))
                body.add(line(t.text("waitingSince", t.ago(e.madeAt)), muted = true))
            }

            body.add(heading(t["datasetsHeading"]))
            for (d in status.datasets) {
                val state = when {
                    d.skipped == "wifiOnly" && d.lastSyncedAt == null -> t["downloadWifi"]
                    d.skipped == "onDemand" && d.lastSyncedAt == null -> t["notDownloaded"]
                    d.lastSyncedAt != null -> t.count("readyForOffline", d.records) + " · " + t.text("lastSynced", t.ago(d.lastSyncedAt))
                    d.direction.lowercase() == "up" -> t.text("records", d.records.toString())
                    else -> t["firstUse"]
                }
                val parts = arrayListOf<JComponent>(JBLabel(plain(d.name)).apply { font = font.deriveFont(Font.BOLD) }, line(state, muted = true))
                if (d.skipped != null) parts += button(t["downloadOnDemand"], d.name) { session.download(d.name) }
                body.add(row(*parts.toTypedArray()))
            }
        }
        // changes nobody can be tied to: only how many, and a way to be rid of them
        if (nobodys != null) {
            val what = t.count("nobodys", orphans)
            body.add(heading(what))
            body.add(row(button(t["discard"], what) { if (confirmed(t.count("nobodysConfirm", orphans), t)) nobodys.discard() }))
        }
        body.revalidate()
        body.repaint()
    }

    /** A conflict opens as the existing RecordMerge screen; its button sends `_offline-resolve`, answered on this computer. */
    private fun openConflict(e: LogEntry) {
        val s: AppSession = project.getUserData(MATEU_SESSION) ?: return
        val offline = s.offline?.current ?: return
        val metadata = offline.session.conflictView(e.changeId) ?: return
        val node = ObjectMapper().valueToTree<com.fasterxml.jackson.databind.JsonNode>(metadata)
        val dialog = object : DialogWrapper(project, false) {
            init { title = SyncIndicator.texts()["resolve"]; init() }
            override fun createCenterPanel(): JComponent {
                val holder = JPanel(BorderLayout())
                val ctx = AppContext(s)
                ctx.contentPane = holder
                holder.add(io.mateu.ijp.ui.renderRecordMerge(ctx, node), BorderLayout.CENTER)
                holder.preferredSize = JBUI.size(640, 360)
                // once resolved (the entry is no longer a conflict) the dialog closes itself
                val watch = Timer(500, null)
                watch.addActionListener {
                    // (or whoever it belongs to signed out)
                    if (s.offline?.current !== offline || offline.session.entries().none { it.changeId == e.changeId && it.status == "conflict" }) { watch.stop(); close(OK_EXIT_CODE) }
                }
                watch.start()
                return holder
            }
            override fun createActions() = arrayOf(cancelAction)
        }
        dialog.show()
    }
}
