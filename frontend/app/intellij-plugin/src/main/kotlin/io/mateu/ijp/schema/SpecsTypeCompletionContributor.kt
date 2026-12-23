package io.mateu.ijp.schema

import com.intellij.codeInsight.completion.CompletionContributor
import com.intellij.codeInsight.completion.CompletionParameters
import com.intellij.codeInsight.completion.CompletionResultSet
import com.intellij.codeInsight.lookup.LookupElementBuilder
import com.intellij.openapi.project.DumbAware
import com.intellij.psi.PsiElement
import com.intellij.psi.util.PsiTreeUtil
import org.jetbrains.yaml.psi.YAMLDocument
import org.jetbrains.yaml.psi.YAMLKeyValue
import org.jetbrains.yaml.psi.YAMLMapping
import org.jetbrains.yaml.psi.YAMLSequence
import org.jetbrains.yaml.psi.YAMLSequenceItem

/**
 * Completes the `type:` of a NESTED mapping in a specs/ui YAML (a component in a `content:` list, an `actionable:`, a
 * step…) from the authoring schema, picking each ancestor's branch by its own `type:` ([SpecsTypeValues]), and stops
 * the JSON-schema completion there: for that position IntelliJ's engine resolved the 125-branch `oneOf` of Component
 * by validating every branch at every level, 24 s on a laptop. Same values as it offered; the keys of the chosen type
 * still come from the schema (fast once `type:` is set). The document's own `type:` is left to the platform.
 */
class SpecsTypeCompletionContributor : CompletionContributor(), DumbAware {

    override fun fillCompletionVariants(parameters: CompletionParameters, result: CompletionResultSet) {
        if (System.getProperty("mateu.schema.fastTypeCompletion") == "false") return // escape hatch, and the "before" of the speed test
        val file = parameters.originalFile.virtualFile ?: return
        if (!SpecsUiFiles.isSpecsUi(file)) return
        val position = parameters.position
        val keyValue = PsiTreeUtil.getParentOfType(position, YAMLKeyValue::class.java) ?: return
        if (keyValue.keyText != "type") return
        val value = keyValue.value ?: return
        if (!PsiTreeUtil.isAncestor(value, position, false)) return
        val mapping = keyValue.parentMapping ?: return
        val path = pathTo(mapping) ?: return
        if (path.isEmpty()) return // the document's own type: — the platform is fast there
        val values = SpecsTypeValues.bundled?.at(path).orEmpty()
        if (values.isEmpty()) return
        for (v in values) result.addElement(LookupElementBuilder.create(v))
        result.stopHere()
    }

    companion object {
        /** The hops from the document's root mapping to [mapping]; null when the shape is not one we follow. */
        fun pathTo(mapping: YAMLMapping): List<SpecsTypeValues.Hop>? {
            val hops = ArrayDeque<SpecsTypeValues.Hop>()
            var node: PsiElement = mapping
            while (true) {
                when (val parent = node.parent) {
                    is YAMLKeyValue -> {
                        val owner = parent.parentMapping ?: return null
                        hops.addFirst(SpecsTypeValues.Hop.Key(parent.keyText, typeOf(owner)))
                        node = owner
                    }
                    is YAMLSequenceItem -> {
                        hops.addFirst(SpecsTypeValues.Hop.Item)
                        node = parent.parent as? YAMLSequence ?: return null
                    }
                    is YAMLDocument -> return hops.toList()
                    else -> return null
                }
            }
        }

        private fun typeOf(mapping: YAMLMapping): String? = mapping.getKeyValueByKey("type")?.valueText?.trim()?.ifEmpty { null }
    }
}

/** Which files carry the authoring schema: YAML under a specs/ui folder (as [MateuSchemaProviderFactory] maps them). */
object SpecsUiFiles {
    fun isSpecsUi(file: com.intellij.openapi.vfs.VirtualFile): Boolean {
        val name = file.name
        if (!name.endsWith(".yaml") && !name.endsWith(".yml")) return false
        return file.path.replace('\\', '/').contains("/specs/ui/")
    }
}
