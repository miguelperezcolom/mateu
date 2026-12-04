package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.intellij.ui.components.JBCheckBox
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBTextArea
import com.intellij.ui.components.JBTextField
import io.mateu.ijp.api.text
import io.mateu.ijp.state.AppContext
import java.awt.BorderLayout
import java.awt.Component
import java.awt.Dimension
import java.awt.FlowLayout
import java.util.Locale
import java.util.WeakHashMap
import javax.swing.BoxLayout
import javax.swing.JButton
import javax.swing.JComponent
import javax.swing.JPanel
import javax.swing.JToggleButton
import javax.swing.SwingUtilities
import javax.swing.event.DocumentEvent
import javax.swing.event.DocumentListener
import javax.swing.text.JTextComponent

/**
 * A text written in several languages (`@Multilingual`, stereotype `multilingual`; EXPERIMENTAL):
 * the value is an object language → text. The rules are libs/mateu `multilingual.ts`' (same names,
 * same cases in MultilingualTest): the UI's language first; a translation lands on a language only
 * while it still holds what it held when it was asked; "auto" fills the empty or machine-filled
 * languages, never one a person wrote. The translation is the field's `translateActionId`, run
 * silently; its answer is the data `_translations`, taken by a field-data handler (the lookups' way).
 */
object Multilingual {

    data class Config(
        val languages: List<String>,
        val multiline: Boolean,
        val translatable: Boolean,
        val autoTranslate: Boolean,
        val translateActionId: String?,
    )

    data class Merge(val texts: Map<String, String>, val machine: Set<String>, val changed: Boolean)

    private fun attribute(metadata: JsonNode, key: String): String? {
        val attrs = metadata.path("attributes")
        if (attrs.isArray) {
            return attrs.firstOrNull { it.text("key") == key }?.let { a -> a.path("value").takeUnless { it.isNull || it.isMissingNode }?.asText() }
        }
        if (attrs.isObject && attrs.has(key) && !attrs.path(key).isNull) return attrs.path(key).asText()
        return null
    }

    fun parseLanguages(raw: String?): List<String> =
        (raw ?: "").split(',').map { it.trim() }.filter { it.isNotEmpty() }.distinct()

    fun configOf(metadata: JsonNode): Config {
        val languages = parseLanguages(attribute(metadata, "languages"))
        return Config(
            languages = languages.ifEmpty { listOf("en") },
            multiline = attribute(metadata, "multiline") == "true",
            translatable = attribute(metadata, "translatable") != "false",
            autoTranslate = attribute(metadata, "autoTranslate") == "true",
            translateActionId = attribute(metadata, "translateActionId")?.trim()?.ifEmpty { null },
        )
    }

    fun textsOf(value: JsonNode?): Map<String, String> {
        if (value == null || !value.isObject) return emptyMap()
        val out = LinkedHashMap<String, String>()
        value.fields().forEach { (language, text) -> if (!text.isNull) out[language] = text.asText() }
        return out
    }

    fun isWritten(text: String?): Boolean = text != null && text.isNotBlank()

    private fun primaryOf(tag: String) = tag.split('-', '_')[0].lowercase()

    fun initialLanguage(languages: List<String>, uiLocale: String?): String {
        val wanted = uiLocale?.trim().orEmpty()
        if (wanted.isNotEmpty()) {
            if (wanted in languages) return wanted
            languages.firstOrNull { primaryOf(it) == primaryOf(wanted) }?.let { return it }
        }
        return languages.firstOrNull() ?: "en"
    }

    fun preferredText(texts: Map<String, String>, language: String?): String {
        if (language != null && isWritten(texts[language])) return texts.getValue(language)
        if (language != null) {
            texts.entries.firstOrNull { primaryOf(it.key) == primaryOf(language) && isWritten(it.value) }?.let { return it.value }
        }
        return texts.values.firstOrNull { isWritten(it) } ?: ""
    }

    fun withText(texts: Map<String, String>, language: String, text: String): Map<String, String> {
        val out = LinkedHashMap(texts)
        if (text.isEmpty()) out.remove(language) else out[language] = text
        return out
    }

    fun translationTargets(config: Config, source: String, texts: Map<String, String>, machine: Set<String>, explicit: Boolean): List<String> {
        val others = config.languages.filter { it != source }
        val open = others.filter { !isWritten(texts[it]) || it in machine }
        return if (open.isNotEmpty() || !explicit) open else others
    }

    fun snapshotOf(texts: Map<String, String>, targets: List<String>): Map<String, String> =
        targets.associateWith { texts[it] ?: "" }

    fun mergeTranslations(texts: Map<String, String>, machine: Set<String>, translations: Map<String, String>, asked: Map<String, String>): Merge {
        val out = LinkedHashMap(texts)
        val marks = LinkedHashSet(machine)
        var changed = false
        for ((language, translated) in translations) {
            if (language !in asked) continue
            if ((texts[language] ?: "") != asked[language]) continue
            if (!isWritten(translated) || out[language] == translated) continue
            out[language] = translated
            marks.add(language)
            changed = true
        }
        return Merge(out, marks, changed)
    }

    fun languageName(code: String, ui: Locale): String {
        val name = Locale.forLanguageTag(code).getDisplayName(ui)
        return if (name.isBlank() || name == code) code else name.replaceFirstChar { it.titlecase(ui) }
    }

    /** What a read-only multilingual value reads as: the UI's language, else the first written text. */
    fun readOnlyText(value: JsonNode?, ui: Locale = MoneyValues.uiLocale()): String =
        preferredText(textsOf(value), ui.toLanguageTag())

    // ── per screen: the language on screen, the machine marks (a re-render keeps them) ──────────

    private class FieldState(var language: String? = null, var showAll: Boolean = false, var auto: Boolean? = null,
                             val machine: MutableSet<String> = LinkedHashSet())

    private val states = WeakHashMap<AppContext, MutableMap<String, FieldState>>()
    private val busy = WeakHashMap<AppContext, Boolean>()

    private fun stateOf(ctx: AppContext, fieldId: String): FieldState =
        states.getOrPut(ctx) { HashMap() }.getOrPut(fieldId) { FieldState() }

    /** The language the field shows now (sent with its @FieldAction presses as `_language`). */
    fun currentLanguage(ctx: AppContext, fieldId: String): String? = states[ctx]?.get(fieldId)?.language

    // ── chrome words (the web's chromeTexts multilingual* keys) ─────────────────────────────────

    private val WORDS: Map<String, Map<String, String>> = mapOf(
        "en" to mapOf("language" to "Language", "showAll" to "Show all languages", "showOne" to "Show one language",
            "translate" to "Translate", "translateFrom" to "Translate from {language}", "auto" to "Translate automatically",
            "machine" to "Machine translation", "missing" to "Not written yet", "translating" to "Translating…",
            "failed" to "The translation could not be done"),
        "es" to mapOf("language" to "Idioma", "showAll" to "Ver todos los idiomas", "showOne" to "Ver un idioma",
            "translate" to "Traducir", "translateFrom" to "Traducir desde {language}", "auto" to "Traducir automáticamente",
            "machine" to "Traducción automática", "missing" to "Aún sin escribir", "translating" to "Traduciendo…",
            "failed" to "No se ha podido traducir"),
        "fr" to mapOf("language" to "Langue", "showAll" to "Afficher toutes les langues", "showOne" to "Afficher une langue",
            "translate" to "Traduire", "translateFrom" to "Traduire depuis {language}", "auto" to "Traduire automatiquement",
            "machine" to "Traduction automatique", "missing" to "Pas encore écrit", "translating" to "Traduction…",
            "failed" to "La traduction a échoué"),
        "de" to mapOf("language" to "Sprache", "showAll" to "Alle Sprachen anzeigen", "showOne" to "Eine Sprache anzeigen",
            "translate" to "Übersetzen", "translateFrom" to "Aus {language} übersetzen", "auto" to "Automatisch übersetzen",
            "machine" to "Maschinelle Übersetzung", "missing" to "Noch nicht geschrieben", "translating" to "Wird übersetzt…",
            "failed" to "Die Übersetzung ist fehlgeschlagen"),
        "pt" to mapOf("language" to "Idioma", "showAll" to "Mostrar todos os idiomas", "showOne" to "Mostrar um idioma",
            "translate" to "Traduzir", "translateFrom" to "Traduzir de {language}", "auto" to "Traduzir automaticamente",
            "machine" to "Tradução automática", "missing" to "Ainda não escrito", "translating" to "A traduzir…",
            "failed" to "Não foi possível traduzir"),
        "it" to mapOf("language" to "Lingua", "showAll" to "Mostra tutte le lingue", "showOne" to "Mostra una lingua",
            "translate" to "Traduci", "translateFrom" to "Traduci da {language}", "auto" to "Traduci automaticamente",
            "machine" to "Traduzione automatica", "missing" to "Non ancora scritto", "translating" to "Traduzione…",
            "failed" to "Impossibile tradurre"),
    )

    fun word(key: String, locale: Locale = MoneyValues.uiLocale()): String =
        ChromeLanguage.pick(locale, WORDS)[key] ?: WORDS.getValue("en").getValue(key)

    // ── the widget ──────────────────────────────────────────────────────────────────────────────

    internal fun field(ctx: AppContext, fieldId: String, metadata: JsonNode, rawValue: JsonNode, enabled: Boolean, label: String): JComponent =
        MultilingualPanel(ctx, fieldId, configOf(metadata), textsOf(rawValue), enabled, label)

    private class MultilingualPanel(
        val ctx: AppContext, val fieldId: String, val config: Config, initial: Map<String, String>,
        val enabled: Boolean, val label: String,
    ) : JPanel() {
        val loc: Locale = MoneyValues.uiLocale()
        val st = stateOf(ctx, fieldId)
        var texts: Map<String, String> = initial
        var translating = false
        var failed = false
        val canTranslate = enabled && config.translateActionId != null && config.translatable && config.languages.size > 1

        init {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            alignmentX = Component.LEFT_ALIGNMENT
            if (st.language == null || st.language !in config.languages) st.language = initialLanguage(config.languages, loc.toLanguageTag())
            draw()
        }

        val current get() = st.language ?: config.languages.first()
        val autoOn get() = st.auto ?: config.autoTranslate

        override fun getMaximumSize(): Dimension = Dimension(Int.MAX_VALUE, preferredSize.height)

        fun draw() {
            removeAll()
            val several = config.languages.size > 1
            if (several || canTranslate) {
                val bar = JPanel(FlowLayout(FlowLayout.LEFT, 4, 0)).apply { isOpaque = false; alignmentX = Component.LEFT_ALIGNMENT }
                if (several && !st.showAll) {
                    for (language in config.languages) {
                        val tab = JToggleButton(plain(language.uppercase() + if (language in st.machine) "*" else ""), language == current)
                        tab.toolTipText = plainTip(languageName(language, loc))
                        tab.accessibleName("${word("language", loc)}: ${languageName(language, loc)}")
                        tab.addActionListener { st.language = language; redraw() }
                        bar.add(tab)
                    }
                }
                if (several) {
                    bar.add(JButton(plain(word(if (st.showAll) "showOne" else "showAll", loc))).apply {
                        addActionListener { st.showAll = !st.showAll; redraw() }
                    })
                }
                if (canTranslate) {
                    bar.add(JButton(plain(word(if (translating) "translating" else "translate", loc))).apply {
                        isEnabled = !translating && isWritten(texts[current])
                        toolTipText = plainTip(word("translateFrom", loc).replace("{language}", languageName(current, loc)))
                        addActionListener { translate(current, explicit = true) }
                    })
                    bar.add(JBCheckBox(plain(word("auto", loc)), autoOn).apply { addActionListener { st.auto = isSelected } })
                }
                add(bar)
            }
            if (!enabled) {
                val shown = if (st.showAll) config.languages.joinToString("\n") { "${languageName(it, loc)}: ${texts[it] ?: "—"}" }
                    else preferredText(texts, current).ifBlank { "—" }
                add(JBLabel(plain(shown)).apply { alignmentX = Component.LEFT_ALIGNMENT })
            } else {
                for (language in if (st.showAll) config.languages else listOf(current)) add(row(language))
            }
            if (failed) add(JBLabel(plain(word("failed", loc))).apply { foreground = ToneColors.secondaryText(); alignmentX = Component.LEFT_ALIGNMENT })
        }

        fun redraw() { draw(); revalidate(); repaint() }

        fun row(language: String): JComponent {
            val row = JPanel(BorderLayout(6, 0)).apply { isOpaque = false; alignmentX = Component.LEFT_ALIGNMENT }
            if (st.showAll) row.add(JBLabel(plain(languageName(language, loc))).apply { preferredSize = Dimension(110, preferredSize.height) }, BorderLayout.WEST)
            val input: JTextComponent = if (config.multiline) JBTextArea(texts[language] ?: "", 3, 40).apply { lineWrap = true; wrapStyleWord = true }
                else JBTextField(texts[language] ?: "")
            (input as? JBTextField)?.emptyText?.text = word("missing", loc)
            input.accessibleName(if (label.isNotBlank()) "$label (${languageName(language, loc)})" else languageName(language, loc))
            input.putClientProperty("mateu.fieldId", fieldId)
            input.document.addDocumentListener(object : DocumentListener {
                fun changed() {
                    st.machine.remove(language)
                    texts = withText(texts, language, input.text)
                    ctx.putState(fieldId, LinkedHashMap(texts))
                }
                override fun insertUpdate(e: DocumentEvent) = changed()
                override fun removeUpdate(e: DocumentEvent) = changed()
                override fun changedUpdate(e: DocumentEvent) = changed()
            })
            input.addFocusListener(object : java.awt.event.FocusAdapter() {
                override fun focusLost(e: java.awt.event.FocusEvent) {
                    if (autoOn && canTranslate && language !in st.machine) translate(language, explicit = false)
                }
            })
            row.add(if (config.multiline) TextAreaScrollPane(input) else input, BorderLayout.CENTER)
            if (language in st.machine) row.add(JBLabel(plain("auto")).apply { toolTipText = plainTip(word("machine", loc)); foreground = ToneColors.secondaryText() }, BorderLayout.EAST)
            return row
        }

        fun translate(source: String, explicit: Boolean) {
            val action = config.translateActionId ?: return
            if (!canTranslate || translating || !isWritten(texts[source]) || busy[ctx] == true) return
            val targets = translationTargets(config, source, texts, st.machine, explicit)
            if (targets.isEmpty()) return
            val asked = snapshotOf(texts, targets)
            translating = true
            failed = false
            busy[ctx] = true
            redraw()
            var answered = false
            // an answer resets the screen's live state before its data lands (AppContext.runAction);
            // a data-only answer redraws nothing, so what the user typed elsewhere is put back
            val saved = HashMap(ctx.currentComponentState)
            ctx.registerFieldDataHandler("_translations") { data ->
                answered = true
                for ((k, v) in saved) if (!ctx.currentComponentState.containsKey(k)) ctx.currentComponentState[k] = v
                val translations = textsOf(data)
                SwingUtilities.invokeLater {
                    val merged = mergeTranslations(texts, st.machine, translations, asked)
                    st.machine.clear(); st.machine.addAll(merged.machine)
                    if (merged.changed) { texts = merged.texts; ctx.putState(fieldId, LinkedHashMap(texts)) }
                    redraw()
                }
            }
            ctx.runAction(action, mapOf("_text" to texts[source], "_from" to source, "_targets" to targets), silent = true) { ok ->
                SwingUtilities.invokeLater {
                    ctx.unregisterFieldDataHandler("_translations")
                    busy.remove(ctx)
                    translating = false
                    if (!ok || !answered) failed = !ok
                    redraw()
                }
            }
        }
    }
}
