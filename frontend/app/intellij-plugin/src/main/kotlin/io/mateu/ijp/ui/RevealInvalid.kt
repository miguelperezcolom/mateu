package io.mateu.ijp.ui

import java.awt.Component
import java.awt.Container
import javax.swing.JComponent
import javax.swing.JTabbedPane

/**
 * A rejected save reveals its field (A3 — libs/mateu `infra/a11y/revealInvalid.ts`): when the first
 * invalid field sits in a tab that is not selected (at any depth) or in a collapsed panel, every tab
 * on the way is selected and every panel opened, OUTERMOST FIRST, before the field is focused — a
 * focus request on a component that is not showing goes nowhere.
 *
 * A collapsible panel opts in by putting a [Runnable] under [REVEAL] on the body it hides (the
 * accordion does); revealing runs it when the body is not visible.
 */
object RevealInvalid {

    /** Client property: a `Runnable` that shows this (collapsed) component. */
    const val REVEAL = "mateu.reveal"

    /**
     * Client property: a `List<Pair<JComponent, Runnable>>` on a container whose parts are NOT in
     * the component tree while folded (a folded foldout panel swaps its column for a strip): each
     * part with the [Runnable] that puts it back. [locate] searches them and unfolds the one holding
     * the field.
     */
    const val HIDDEN_PARTS = "mateu.hiddenParts"

    /**
     * Finds the component matching [matches] under [root] — in the tree, else inside a part a
     * container keeps out of it while folded ([HIDDEN_PARTS]), which is then unfolded (outermost
     * first) so the field is in the tree again — and returns it, or null.
     */
    fun locate(root: Container, matches: (JComponent) -> Boolean): JComponent? {
        find(root, matches)?.let { return it }
        return findHidden(root, matches)
    }

    private fun find(c: Container, matches: (JComponent) -> Boolean): JComponent? {
        for (child in c.components) {
            if (child is JComponent && matches(child)) return child
            if (child is Container) find(child, matches)?.let { return it }
        }
        return null
    }

    @Suppress("UNCHECKED_CAST")
    private fun findHidden(c: Container, matches: (JComponent) -> Boolean): JComponent? {
        if (c is JComponent) {
            (c.getClientProperty(HIDDEN_PARTS) as? List<Pair<JComponent, Runnable>>)?.forEach { (part, unfold) ->
                if (part.parent != null && part.isShowingWithin(c)) return@forEach
                val hit = (if (matches(part)) part else find(part, matches)) ?: findHidden(part, matches)
                if (hit != null) { unfold.run(); return hit }
            }
        }
        for (child in c.components) if (child is Container) findHidden(child, matches)?.let { return it }
        return null
    }

    /** Whether [this] hangs from [ancestor] in the component tree (a folded part does not). */
    private fun Component.isShowingWithin(ancestor: Container): Boolean {
        var p: Container? = parent
        while (p != null) { if (p === ancestor) return true; p = p.parent }
        return false
    }

    /** The containers from the field up to the root, outermost first (the field itself excluded). */
    fun pathTo(field: Component): List<Component> {
        val path = ArrayList<Component>()
        var c: Component? = field
        while (c != null) {
            path.add(c)
            c = c.parent
        }
        return path.asReversed()
    }

    /** Selects every tab and opens every panel on the way to [field], outermost first. */
    fun reveal(field: Component) {
        val path = pathTo(field)
        for (i in path.indices) {
            val c = path[i]
            if (c is JComponent && !c.isVisible) (c.getClientProperty(REVEAL) as? Runnable)?.run()
            if (c is JTabbedPane && i + 1 < path.size) {
                val index = c.indexOfComponent(path[i + 1])
                if (index >= 0 && c.selectedIndex != index) c.selectedIndex = index
            }
        }
    }
}
