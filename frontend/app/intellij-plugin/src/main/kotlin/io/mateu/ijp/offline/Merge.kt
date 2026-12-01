package io.mateu.ijp.offline

import java.security.SecureRandom

/**
 * Three-way merge per field (offline-sync.md §6, MERGE_FIELDS) — port of `merge.ts`: a field only one
 * side changed takes that side; both changed to different values = a conflict (theirs kept).
 */
object Merge {

    /** Structural equality of JSON values (numbers by value, key order irrelevant, absent == null). */
    fun sameValue(a: Any?, b: Any?): Boolean {
        if (a == null || b == null) return a == null && b == null
        if (a is Number && b is Number) return a.toDouble() == b.toDouble()
        if (a is List<*> && b is List<*>) return a.size == b.size && a.indices.all { sameValue(a[it], b[it]) }
        if (a is Map<*, *> && b is Map<*, *>) return (a.keys + b.keys).all { sameValue(a[it], b[it]) }
        return a == b
    }

    data class Outcome(val merged: Row, val conflicts: List<String>, val fromMine: List<String>)

    fun merge3(base: Row?, mine: Row, theirs: Row, ignore: Collection<String> = emptyList()): Outcome {
        val merged = LinkedHashMap<String, Any?>()
        val conflicts = ArrayList<String>()
        val fromMine = ArrayList<String>()
        val keys = LinkedHashSet<String>().apply { addAll(theirs.keys); addAll(mine.keys); addAll(base.orEmpty().keys) }
        for (field in keys) {
            val b = base?.get(field)
            val m = mine[field]
            val t = theirs[field]
            if (field in ignore) { if (theirs.containsKey(field)) merged[field] = t; continue }
            when {
                sameValue(m, t) -> merged[field] = t
                base != null && sameValue(m, b) -> merged[field] = t
                base != null && sameValue(t, b) -> { merged[field] = m; fromMine += field }
                else -> { merged[field] = t; conflicts += field }
            }
        }
        return Outcome(merged, conflicts, fromMine)
    }

    fun changedFieldsBetween(before: Row?, after: Row, ignore: Collection<String> = emptyList()): Row {
        val changed = LinkedHashMap<String, Any?>()
        for ((field, value) in after) {
            if (field in ignore) continue
            if (before == null || !sameValue(before[field], value)) changed[field] = value
        }
        return changed
    }
}

/**
 * UUID version 7 (RFC 9562), MONOTONIC within one generator — port of `uuidv7.ts`: 48 bits of Unix
 * milliseconds, a 12-bit counter seeded at random each new millisecond (overflow moves the timestamp
 * on), the rest from [SecureRandom]. Change ids are idempotency keys: never a predictable source.
 */
class UuidV7(private val now: () -> Long = System::currentTimeMillis, private val random: (ByteArray) -> Unit = SECURE::nextBytes) {
    private var lastMs = -1L
    private var counter = 0

    @Synchronized
    fun next(): String {
        var ms = now()
        val bytes = ByteArray(16).also(random)
        if (ms > lastMs) {
            lastMs = ms
            counter = ((bytes[6].toInt() and 0x07) shl 8) or (bytes[7].toInt() and 0xff)
        } else {
            ms = lastMs
            counter++
            if (counter > 0xfff) { lastMs = ++ms; counter = 0 }
        }
        var t = ms
        for (i in 5 downTo 0) { bytes[i] = (t and 0xff).toByte(); t = t shr 8 }
        bytes[6] = (0x70 or (counter shr 8)).toByte()
        bytes[7] = (counter and 0xff).toByte()
        bytes[8] = (0x80 or (bytes[8].toInt() and 0x3f)).toByte()
        val h = bytes.joinToString("") { "%02x".format(it) }
        return "${h.substring(0, 8)}-${h.substring(8, 12)}-${h.substring(12, 16)}-${h.substring(16, 20)}-${h.substring(20)}"
    }

    companion object {
        private val SECURE = SecureRandom()
        val SHARED = UuidV7()
        private val PATTERN = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
        fun isUuidV7(value: Any?): Boolean = value is String && PATTERN.matches(value)
        fun timeOf(id: String): Long = id.replace("-", "").substring(0, 12).toLong(16)
    }
}
