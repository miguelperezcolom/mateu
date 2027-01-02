package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import junit.framework.TestCase

/**
 * The MatrixGrid client corpora (conformance/client/matrix-selection.json, matrix-editing.json) — the
 * same files libs/mateu (the reference), Redwood and React Native run: selection gestures, editor
 * acceptance, paste, edit bookkeeping, tone rules and the row filter.
 */
class MatrixModelConformanceTest : TestCase() {

    private val mapper = ObjectMapper()

    private fun corpus(name: String): JsonNode {
        var dir: File? = File("").absoluteFile
        while (dir != null) {
            val f = File(dir, "conformance/client/$name")
            if (f.isFile) return mapper.readTree(f)
            dir = dir.parentFile
        }
        error("conformance/client/$name not found above ${File("").absolutePath}")
    }

    private fun ref(pair: JsonNode) = MatrixModel.CellRef(pair[0].asText(), pair[1].asText())
    private fun nullableText(n: JsonNode?): String? = n?.takeUnless { it.isNull || it.isMissingNode }?.asText()
    private fun nullableDouble(n: JsonNode?): Double? = n?.takeUnless { it.isNull || it.isMissingNode }?.asDouble()

    private fun editor(n: JsonNode?): MatrixModel.Editor? = n?.takeIf { it.isObject }?.let {
        MatrixModel.Editor(nullableText(it.get("type")), nullableDouble(it.get("min")), nullableDouble(it.get("max")), nullableDouble(it.get("step")))
    }

    private fun edits(n: JsonNode): MatrixEdits = n.fields().asSequence().associate { (row, cols) ->
        row to cols.fields().asSequence().associate { (c, v) -> c to v.asText() }
    }

    private fun check(failures: MutableList<String>, name: String, expected: Any?, actual: Any?) {
        if (expected != actual) failures += "$name: expected $expected, got $actual"
    }

    fun testSelection() {
        val corpus = corpus("matrix-selection.json")
        val s = corpus.path("shape")
        val shape = MatrixModel.Shape(
            rows = s.path("rows").map { it.asText() },
            columns = s.path("columns").map { it.asText() },
            disabled = s.path("disabled").map { ref(it) }.toSet(),
        )
        val failures = ArrayList<String>()
        for (c in corpus.path("cases")) {
            val mode = c.path("mode").asText()
            var state = MatrixModel.EMPTY
            for (g in c.path("gestures")) {
                state = when (g.path("type").asText()) {
                    "click" -> MatrixModel.selectClick(shape, mode, state, ref(g.path("cell")))
                    "toggle" -> MatrixModel.selectToggle(shape, mode, state, ref(g.path("cell")))
                    "extend" -> MatrixModel.selectExtend(shape, mode, state, ref(g.path("cell")))
                    "drag" -> MatrixModel.selectDrag(shape, mode, state, ref(g.path("from")), ref(g.path("to")))
                    "clear" -> MatrixModel.EMPTY
                    else -> error("unknown gesture ${g.path("type")}")
                }
            }
            val expected = c.path("expected").map { e -> MatrixModel.SelectionEntry(e.path("rowId").asText(), e.path("columnIds").map { it.asText() }) }
            check(failures, c.path("name").asText(), expected, MatrixModel.selectionEntries(shape, state))
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    fun testEditing() {
        val corpus = corpus("matrix-editing.json")
        val failures = ArrayList<String>()
        for (c in corpus.path("accept")) {
            check(
                failures, "accept: ${c.path("name").asText()}",
                MatrixModel.Accepted(c.path("ok").asBoolean(), c.path("value").asText()),
                MatrixModel.acceptValue(editor(c.get("editor")), c.path("input").asText()),
            )
        }
        val paste = corpus.path("paste")
        val rows = paste.path("rows").map { r ->
            MatrixModel.EditableRow(
                r.path("id").asText(), r.path("editable").asBoolean(), editor(r.get("editor")),
                r.path("cells").map { MatrixModel.CellFlags(it.path("disabled").asBoolean(), it.path("past").asBoolean()) },
            )
        }
        val columns = paste.path("columns").map { MatrixModel.EditableColumn(it.path("id").asText(), it.path("past").asBoolean(), editor(it.get("editor"))) }
        for (c in paste.path("cases")) {
            check(
                failures, "paste: ${c.path("name").asText()}", edits(c.path("expected")),
                MatrixModel.pasteEdits(rows, columns, ref(c.path("anchor")), c.path("text").asText(), edits(c.path("edits"))),
            )
        }
        for (c in corpus.path("anchor")) {
            val selected = c.path("selected").map { e -> MatrixModel.SelectionEntry(e.path("rowId").asText(), e.path("columnIds").map { it.asText() }) }
            check(
                failures, "anchor: ${c.path("name").asText()}", c.get("expected").takeUnless { it.isNull }?.let(::ref),
                MatrixModel.pasteAnchor(selected, c.get("focus").takeUnless { it.isNull }?.let(::ref)),
            )
        }
        for (c in corpus.path("edit")) {
            check(
                failures, "edit: ${c.path("name").asText()}", edits(c.path("expected")),
                MatrixModel.withEdit(edits(c.path("edits")), c.path("rowId").asText(), c.path("columnId").asText(), c.path("value").asText(), c.path("original").asText()),
            )
        }
        val rules = corpus.path("tones").path("rules").map { MatrixModel.ToneRule(it.path("when").asText(), it.path("tone").asText()) }
        for (c in corpus.path("tones").path("cases")) {
            check(
                failures, "tone: ${c.path("name").asText()}", c.path("expected").asText(),
                MatrixModel.toneByRules(rules, c.path("value").asText(), c.path("row").asText(), c.path("column").asText(), c.path("fallback").asText()),
            )
        }
        fun filterRow(n: JsonNode): MatrixModel.FilterableRow = MatrixModel.FilterableRow(
            n.path("id").asText(), nullableText(n.get("label")),
            n.path("attributes").fields().asSequence().associate { (k, v) -> k to nullableText(v) },
            n.path("children").map { filterRow(it) },
        )
        val filterRows = corpus.path("filter").path("rows").map { filterRow(it) }
        for (c in corpus.path("filter").path("cases")) {
            check(
                failures, "filter: ${c.path("name").asText()}", c.path("expected").map { it.asText() }.sorted(),
                MatrixModel.rowsMatchingFilter(filterRows, c.path("text").asText()).sorted(),
            )
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }
}
