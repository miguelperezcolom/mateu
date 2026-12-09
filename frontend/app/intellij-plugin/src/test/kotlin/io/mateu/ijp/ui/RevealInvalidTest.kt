package io.mateu.ijp.ui

import javax.swing.JPanel
import javax.swing.JTabbedPane
import javax.swing.JTextField
import junit.framework.TestCase

class RevealInvalidTest : TestCase() {

    fun testSelectsEveryTabOnTheWayOutermostFirst() {
        val field = JTextField()
        val inner = JTabbedPane()
        inner.addTab("Prices", JPanel())
        inner.addTab("Offers", JPanel().apply { add(field) })
        val outer = JTabbedPane()
        outer.addTab("General", JPanel())
        outer.addTab("Conditions", JPanel().apply { add(inner) })
        val root = JPanel().apply { add(outer) }

        val selections = ArrayList<String>()
        outer.addChangeListener { selections += "outer=${outer.selectedIndex}" }
        inner.addChangeListener { selections += "inner=${inner.selectedIndex}" }

        RevealInvalid.reveal(field)

        assertEquals(1, outer.selectedIndex)
        assertEquals(1, inner.selectedIndex)
        assertEquals(listOf("outer=1", "inner=1"), selections)
        assertEquals(root, RevealInvalid.pathTo(field).first())
    }

    fun testOpensACollapsedPanel() {
        val field = JTextField()
        val body = JPanel().apply { add(field); isVisible = false }
        body.putClientProperty(RevealInvalid.REVEAL, Runnable { body.isVisible = true })
        JPanel().apply { add(body) }

        RevealInvalid.reveal(field)

        assertTrue(body.isVisible)
    }

    fun testLeavesAnAlreadySelectedTabAlone() {
        val field = JTextField()
        val tabs = JTabbedPane()
        tabs.addTab("A", JPanel().apply { add(field) })
        tabs.addTab("B", JPanel())
        var changes = 0
        tabs.addChangeListener { changes++ }

        RevealInvalid.reveal(field)

        assertEquals(0, tabs.selectedIndex)
        assertEquals(0, changes)
    }
}
