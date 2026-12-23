package io.mateu.ijp.schema

import com.fasterxml.jackson.databind.ObjectMapper
import io.mateu.ijp.schema.SpecsTypeValues.Hop
import junit.framework.TestCase

/** The nested `type:` values, resolved by discriminator over the bundled specs-schema.json (no IDE). */
class SpecsTypeValuesTest : TestCase() {

  private val schema = javaClass.getResourceAsStream("/schema/specs-schema.json")!!.use { ObjectMapper().readTree(it) }
  private val values = SpecsTypeValues(schema)

  /** The `type` consts of a family's branches (a `$defs` entry that is a `oneOf` of `$ref`s). */
  private fun family(name: String): List<String> =
    schema.path("\$defs").path(name).path("oneOf").map { it.get("\$ref").asText().substringAfterLast('/') }
      .map { schema.path("\$defs").path(it).path("properties").path("type").path("const").asText() }.sorted()

  fun testAComponentInAContentListGetsEveryComponentType() {
    val got = values.at(listOf(Hop.Key("content", "VerticalLayout"), Hop.Item))
    assertEquals(family("Component"), got)
    assertTrue(got.size >= 100)
    for (t in listOf("Button", "FormField", "Listing", "VerticalLayout")) assertTrue(t in got)
  }

  fun testDeeperDownTheSameComponentsFollowEachAncestorsOwnType() {
    val got = values.at(listOf(Hop.Key("content", "Form"), Hop.Item, Hop.Key("content", "FormLayout"), Hop.Item))
    assertEquals(family("Component"), got)
  }

  fun testASingleComponentUnderContent() {
    val got = values.at(listOf(Hop.Key("tabs", "TabLayout"), Hop.Item, Hop.Key("content", "Tab")))
    assertEquals(family("Component"), got)
  }

  fun testAButtonsActionableGetsTheActionables() {
    val got = values.at(listOf(Hop.Key("content", "VerticalLayout"), Hop.Item, Hop.Key("actionable", "Button")))
    assertEquals(family("Actionable"), got)
    assertFalse("not the components", "VerticalLayout" in got)
  }

  fun testAPathOutsideTheSchemaGivesNothingSoThePlatformAnswers() {
    assertEquals(emptyList<String>(), values.at(listOf(Hop.Key("noSuchKey", "VerticalLayout"), Hop.Item)))
  }
}
