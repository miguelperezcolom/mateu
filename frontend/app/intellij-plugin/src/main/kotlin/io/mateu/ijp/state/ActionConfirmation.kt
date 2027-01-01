package io.mateu.ijp.state

import com.fasterxml.jackson.databind.JsonNode
import io.mateu.ijp.ui.ChromeLanguage
import java.util.Locale

/**
 * What an action's confirmation asks (`@Action(confirmationRequired)` + `confirmationTexts`) — the
 * port of libs/mateu's `confirmationTexts.ts`, held to conformance/client/confirmation-texts.json: the
 * title says the action, the text the record (or how many), the confirm button carries the action's
 * verb and the other says Cancel; each text the app declares wins on its OWN. Pure.
 */
data class ConfirmationTexts(
    val header: String,
    val message: String,
    val confirmationText: String,
    val denialText: String,
    val destructive: Boolean,
)

/**
 * What the screen knows of the question: what the action is called on its button, whether it is
 * painted as an `error`, how many records it applies to and what the only one is called.
 */
data class ConfirmationAsked(
    val label: String? = null,
    val color: String? = null,
    val count: Int? = null,
    val name: String? = null,
)

object ActionConfirmation {
    /** The dialog's words; `{0}`: the record's name, or how many. */
    private class Words(
        val deleteOne: String, val deleteSelected: String, val deleteMany: String, val deleteUnknown: String,
        val applyOne: String, val applySelected: String, val applyMany: String, val applyUnknown: String,
        val delete: String, val ok: String, val cancel: String, val goBack: String,
    )

    private val WORDS = mapOf(
        "en" to Words(
            "“{0}” will be deleted. This cannot be undone.",
            "The selected record will be deleted. This cannot be undone.",
            "{0} records will be deleted. This cannot be undone.",
            "This cannot be undone.",
            "This applies to “{0}”.",
            "This applies to the selected record.",
            "This applies to {0} records.",
            "Do you want to continue?",
            "Delete",
            "OK",
            "Cancel",
            "Go back",
        ),
        "es" to Words(
            "Se eliminará «{0}». No se puede deshacer.",
            "Se eliminará el registro seleccionado. No se puede deshacer.",
            "Se eliminarán {0} registros. No se puede deshacer.",
            "No se puede deshacer.",
            "Se aplicará a «{0}».",
            "Se aplicará al registro seleccionado.",
            "Se aplicará a {0} registros.",
            "¿Quieres continuar?",
            "Eliminar",
            "Aceptar",
            "Cancelar",
            "Volver",
        ),
        "fr" to Words(
            "« {0} » sera supprimé. Cette action est irréversible.",
            "L'enregistrement sélectionné sera supprimé. Cette action est irréversible.",
            "{0} enregistrements seront supprimés. Cette action est irréversible.",
            "Cette action est irréversible.",
            "S'applique à « {0} ».",
            "S'applique à l'enregistrement sélectionné.",
            "S'applique à {0} enregistrements.",
            "Voulez-vous continuer ?",
            "Supprimer",
            "OK",
            "Annuler",
            "Revenir",
        ),
        "de" to Words(
            "„{0}“ wird gelöscht. Dies kann nicht rückgängig gemacht werden.",
            "Der ausgewählte Datensatz wird gelöscht. Dies kann nicht rückgängig gemacht werden.",
            "{0} Datensätze werden gelöscht. Dies kann nicht rückgängig gemacht werden.",
            "Dies kann nicht rückgängig gemacht werden.",
            "Dies gilt für „{0}“.",
            "Dies gilt für den ausgewählten Datensatz.",
            "Dies gilt für {0} Datensätze.",
            "Möchten Sie fortfahren?",
            "Löschen",
            "OK",
            "Abbrechen",
            "Zurück",
        ),
        "pt" to Words(
            "“{0}” será excluído. Esta ação não pode ser desfeita.",
            "O registro selecionado será excluído. Esta ação não pode ser desfeita.",
            "{0} registros serão excluídos. Esta ação não pode ser desfeita.",
            "Esta ação não pode ser desfeita.",
            "Aplica-se a “{0}”.",
            "Aplica-se ao registro selecionado.",
            "Aplica-se a {0} registros.",
            "Deseja continuar?",
            "Excluir",
            "OK",
            "Cancelar",
            "Voltar",
        ),
        "it" to Words(
            "«{0}» verrà eliminato. L'operazione non può essere annullata.",
            "Il record selezionato verrà eliminato. L'operazione non può essere annullata.",
            "{0} record verranno eliminati. L'operazione non può essere annullata.",
            "L'operazione non può essere annullata.",
            "Si applica a «{0}».",
            "Si applica al record selezionato.",
            "Si applica a {0} record.",
            "Vuoi continuare?",
            "Elimina",
            "OK",
            "Annulla",
            "Torna indietro",
        ),
    )

    private const val ROW_ACTION = "action-on-row-"
    private const val MAX_DEPTH = 40
    private val ACTION_COLUMNS = setOf("action", "actionGroup", "menu")

    fun isDeleteAction(actionId: String?): Boolean =
        actionId == "delete" || actionId == "action-on-row-delete" || actionId == "deleteSelected"

    private val NOT_LETTERS = Regex("[^\\p{L}]+")

    /**
     * Whether a text of the question already says "cancel" ("Cancel booking"): by the start of its
     * words, in the UI's language and in English (an app's own texts may be in another language).
     */
    private fun saysCancel(text: String?, cancel: String): Boolean {
        val stems = listOf(cancel.lowercase().take(5), "cance")
        return text.orEmpty().lowercase().split(NOT_LETTERS).any { word -> stems.any { word.startsWith(it) } }
    }

    /**
     * The button that turns the question down: Cancel, or Go back when the question itself talks
     * about cancelling ("Cancel" beside "Cancel booking" reads as two ways of doing the same thing).
     */
    fun declineText(said: List<String?>, locale: Locale? = null): String {
        val words = ChromeLanguage.pick(locale, WORDS)
        return if (said.any { saysCancel(it, words.cancel) }) words.goBack else words.cancel
    }

    /** The dialog texts when the action asks for confirmation, null when it runs straight away. */
    fun of(action: JsonNode?, asked: ConfirmationAsked = ConfirmationAsked(), locale: Locale? = null): ConfirmationTexts? =
        if (action == null || !action.path("confirmationRequired").asBoolean(false)) null else textsOf(action, asked, locale)

    /** The dialog of [action]: its declared texts over the framework's, worded from [asked]. */
    fun textsOf(action: JsonNode, asked: ConfirmationAsked, locale: Locale?): ConfirmationTexts {
        val words = ChromeLanguage.pick(locale, WORDS)
        val id = action.path("id").asText("")
        val isDelete = isDeleteAction(id)
        val texts = action.path("confirmationTexts")
        fun declared(key: String, fallback: String): String =
            texts.path(key).textValue()?.takeIf { it.isNotBlank() } ?: fallback
        val count = asked.count ?: 0
        val message = when {
            count > 1 -> (if (isDelete) words.deleteMany else words.applyMany).replace("{0}", count.toString())
            !asked.name.isNullOrBlank() -> (if (isDelete) words.deleteOne else words.applyOne).replace("{0}", asked.name)
            count == 1 -> if (isDelete) words.deleteSelected else words.applySelected
            else -> if (isDelete) words.deleteUnknown else words.applyUnknown
        }
        val verb = asked.label?.trim()?.ifEmpty { null } ?: if (isDelete) words.delete else idInWords(id).ifEmpty { words.ok }
        val confirm = declared("confirmationText", verb)
        val header = declared("title", action.path("modalTitle").textValue()?.takeIf { it.isNotBlank() } ?: verb)
        return ConfirmationTexts(
            header = header,
            message = declared("message", message),
            confirmationText = confirm,
            denialText = declared("denialText", declineText(listOf(header, confirm, texts.path("message").textValue()), locale)),
            destructive = isDelete || asked.color == "error",
        )
    }

    /**
     * What the screen knows of the question: what the action is called (its button in [tree], or in
     * the clicked row's menu) and which records it applies to — the clicked row, the selected ones
     * when the action works on the selection, or the record whose page this is.
     */
    fun askedOf(action: JsonNode?, actionId: String, tree: JsonNode?, state: JsonNode?, parameters: JsonNode?): ConfirmationAsked {
        val clicked = parameters?.path("_clickedRow")?.takeIf { it.isObject }
        val button = buttonOf(clicked, actionId) ?: buttonOf(tree, actionId)
        val onSelection = action?.path("rowsSelectedRequired")?.asBoolean(false) == true || isDeleteAction(actionId)
        val rows = if (clicked != null) listOf(clicked) else if (onSelection) selectionOf(state) else emptyList()
        val name = when {
            rows.size == 1 -> rows[0].takeIf { it.isObject }?.let { rowNameOf(it, tree) }
            rows.isEmpty() && (actionId.startsWith("action-on-view-") || isDeleteAction(actionId)) ->
                findIn(tree) { n -> if (n.path("type").asText("") in setOf("Page", "Form")) plainText(n.get("title")).ifEmpty { null } else null }
            else -> null
        }
        return ConfirmationAsked(
            label = button?.first,
            color = if (button?.second == "error") "error" else null,
            count = rows.size.takeIf { it > 0 },
            name = name?.ifEmpty { null },
        )
    }

    /** `crud_selected_items`, else the first `*_selected_items` (ActionTree.selectionOf's rule). */
    private fun selectionOf(state: JsonNode?): List<JsonNode> {
        if (state == null || !state.isObject) return emptyList()
        state.path("crud_selected_items").takeIf { it.isArray }?.let { return it.toList() }
        val key = state.fieldNames().asSequence().filter { it.endsWith("_selected_items") && state.path(it).isArray }.sorted().firstOrNull()
        return key?.let { state.path(it).toList() } ?: emptyList()
    }

    /** A text to show as it comes: blank, or a template only the renderer's scope can resolve, is none. */
    private fun plainText(v: JsonNode?): String = v?.textValue()?.takeIf { "\${" !in it }?.trim() ?: ""

    /** The nodes of a component tree, depth first, until [visit] answers something. */
    private fun <T : Any> findIn(root: JsonNode?, depth: Int = 0, visit: (JsonNode) -> T?): T? {
        if (root == null || !root.isContainerNode || depth > MAX_DEPTH) return null
        if (root.isObject) visit(root)?.let { return it }
        for (child in root) findIn(child, depth + 1, visit)?.let { return it }
        return null
    }

    /** The button (toolbar, menu item, row action, action column) that runs [actionId]: label and color. */
    private fun buttonOf(root: JsonNode?, actionId: String): Pair<String, String?>? = findIn(root) { node ->
        val metadata = node.path("metadata")
        if (metadata.path("dataType").asText("") == "action" &&
            ROW_ACTION + node.path("id").asText(metadata.path("id").asText("")) == actionId
        ) {
            return@findIn plainText(metadata.get("label")).ifEmpty { null }?.let { it to null }
        }
        val method = node.path("methodNameInCrud").asText("")
        val id = node.path("actionId").textValue() ?: if (method.isNotEmpty()) ROW_ACTION + method else null
        val label = plainText(node.get("label"))
        if (id != null && label.isNotEmpty() && (id == actionId || ROW_ACTION + id == actionId)) label to node.path("color").textValue() else null
    }

    private class NamingColumn(val id: String, val identifier: Boolean, val text: Boolean, val labels: JsonNode)

    /**
     * What a row is called: the text of its identifier column, else of the first column that has one —
     * followed by the next text column when that first one is only a key or a number («BK-7 · Ann»).
     * With no columns to go by, the row's name / title / label / description, else its id.
     */
    private fun rowNameOf(row: JsonNode, tree: JsonNode?): String {
        findIn(tree) { node -> node.path("columns").takeIf { it.isArray }?.let { nameByColumns(row, it) } }?.let { return it }
        for (field in listOf("name", "title", "label", "description", "id")) {
            val v = row.path(field)
            if (v.isNumber || (v.isTextual && v.asText().isNotBlank())) return v.asText().trim()
        }
        return ""
    }

    private fun nameByColumns(row: JsonNode, nodes: JsonNode): String? {
        val columns = nodes.filter { it.isObject }
            .map { it to (it.path("metadata").takeIf { m -> m.isObject } ?: it) }
            .filter { (_, m) -> m.path("dataType").asText("") !in ACTION_COLUMNS }
            .map { (c, m) -> NamingColumn(m.path("id").asText(c.path("id").asText("")), m.path("identifier").asBoolean(false), m.path("dataType").asText("") == "string", m.path("valueLabels")) }
            .filter { it.id.isNotEmpty() }
            .sortedBy { !it.identifier }
        fun textOf(c: NamingColumn): String {
            val v = row.path(c.id)
            if (v.isNumber) return v.asText()
            return if (v.isTextual) plainText(c.labels.get(v.asText())).ifEmpty { v.asText().trim() } else ""
        }
        val first = columns.indexOfFirst { textOf(it).isNotEmpty() }
        if (first < 0) return null
        val c = columns[first]
        if (!c.identifier && c.id != "id" && !row.path(c.id).isNumber) return textOf(c)
        val next = columns.drop(first + 1).firstOrNull { it.text && row.path(it.id).isTextual && textOf(it).isNotEmpty() }
        return if (next != null) textOf(c) + " · " + textOf(next) else textOf(c)
    }

    /** An action id in words, for the rare action with no button on screen: `action-on-row-checkIn` → «Check in». */
    private fun idInWords(actionId: String): String =
        actionId.replace(Regex("^action-on-(row|view)-"), "").replace(Regex("[_-]+"), " ")
            .replace(Regex("([a-z0-9])([A-Z])"), "$1 $2").trim().lowercase().replaceFirstChar { it.uppercase() }
}
