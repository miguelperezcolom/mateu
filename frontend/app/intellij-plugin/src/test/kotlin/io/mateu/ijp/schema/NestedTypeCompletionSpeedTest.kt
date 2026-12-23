package io.mateu.ijp.schema

import com.intellij.testFramework.fixtures.BasePlatformTestCase

/**
 * What a user waits for: the completion list of a component's `type:` nested in a large real page (a copy of the
 * conformance gallery's form-field.yaml, 30 KB, ~90 components), with the schema already loaded as it is in a running
 * IDE. It used to take 24 s on a fast laptop (and time out at 100 s on the CI VMs): IntelliJ's JSON-schema engine
 * resolved the position through the 125-branch `oneOf` of Component at every level. The limit is far above what it
 * takes now and far below what it took then, so the regression fails on any machine.
 */
class NestedTypeCompletionSpeedTest : BasePlatformTestCase() {

  private fun page(): String =
    javaClass.getResourceAsStream("/schema/large-page.yaml")!!.bufferedReader().readText()

  /** The large page with a new component started inside its last nested `content:` list (before `buttons:`). */
  private fun pageWithNewNestedComponent(): String {
    val text = page()
    val at = text.indexOf("\nbuttons:")
    check(at > 0) { "large-page.yaml changed: no top-level buttons:" }
    return text.substring(0, at) + "\n      - type: <caret>" + text.substring(at)
  }

  private fun timedCompletion(): Pair<Long, List<String>> {
    val start = System.nanoTime()
    myFixture.completeBasic()
    val ms = (System.nanoTime() - start) / 1_000_000
    return ms to (myFixture.lookupElementStrings ?: emptyList())
  }

  /**
   * -Pmateu.schema.fastTypeCompletion=false measures the platform's own completion (the "before"): no limit then. The
   * platform's test timeout (100 s, a constant) still applies.
   */
  private val measuringThePlatform = System.getProperty("mateu.schema.fastTypeCompletion") == "false"

  fun testNestedComponentTypeCompletesFastOnALargePage() {
    // warm up as a running IDE is: the schema read and the YAML/JSON machinery loaded, on another file
    myFixture.configureByText("warm.yaml", "x")
    val warm = myFixture.addFileToProject("specs/ui/warm.yaml", "type: <caret>\n".replace("<caret>", ""))
    myFixture.configureFromExistingVirtualFile(warm.virtualFile)
    myFixture.editor.caretModel.moveToOffset("type: ".length)
    myFixture.completeBasic()

    val file = myFixture.addFileToProject("specs/ui/gallery/form-field.yaml", pageWithNewNestedComponent().replace("<caret>", ""))
    myFixture.configureFromExistingVirtualFile(file.virtualFile)
    myFixture.editor.caretModel.moveToOffset(pageWithNewNestedComponent().indexOf("<caret>"))
    val (ms, offered) = timedCompletion()
    println("nested type: completion on the large page: $ms ms, ${offered.size} items")
    for (e in listOf("Button", "FormField", "Listing", "VerticalLayout")) assertTrue("'$e' not offered; got $offered", e in offered)
    if (!measuringThePlatform) assertTrue("nested type: completion took $ms ms on a 30 KB page (limit $LIMIT_MS ms)", ms < LIMIT_MS)
  }

  /** Nested `type:` positions of other shapes: a single component under `content:`, an actionable of a Button. */
  fun testSmallNestedCases() {
    for ((case, text) in SMALL_CASES) {
      val file = myFixture.addFileToProject("specs/ui/$case.yaml", text.replace("<caret>", ""))
      myFixture.configureFromExistingVirtualFile(file.virtualFile)
      myFixture.editor.caretModel.moveToOffset(text.indexOf("<caret>"))
      val (ms, offered) = timedCompletion()
      println("$case: $ms ms, ${offered.size} items")
      if (!measuringThePlatform) assertTrue("$case: $ms ms (limit $LIMIT_MS ms)", ms < LIMIT_MS)
    }
  }

  companion object {
    val SMALL_CASES = linkedMapOf(
      "nested-component" to "type: VerticalLayout\ncontent:\n  - type: <caret>\n",
      "actionable" to "type: VerticalLayout\ncontent:\n  - type: Button\n    actionable:\n      type: <caret>\n",
      "single-content" to "type: TabLayout\ntabs:\n  - type: Tab\n    content:\n      type: <caret>\n",
    )

    /** Seconds on a slow shared CI VM after the fix; it was 24 s on a laptop before it. */
    const val LIMIT_MS = 5_000L
  }
}
