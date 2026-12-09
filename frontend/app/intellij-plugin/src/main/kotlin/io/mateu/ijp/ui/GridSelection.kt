package io.mateu.ijp.ui

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper

/**
 * The rows a grid field has selected, as the state carries them under `<fieldId>_selected_items`
 * (the web grid's key): the selected model rows in order, each a plain map. Side-effect-free.
 */
object GridSelection {
    fun rows(modelIndexes: List<Int>, rows: List<JsonNode>, mapper: ObjectMapper): List<Map<String, Any?>> =
        modelIndexes.sorted().mapNotNull { rows.getOrNull(it) }.map {
            @Suppress("UNCHECKED_CAST")
            mapper.convertValue(it, Map::class.java) as Map<String, Any?>
        }
}
