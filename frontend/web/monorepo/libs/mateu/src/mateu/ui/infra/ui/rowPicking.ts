/**
 * What is checked after using `item`'s box: that row, checked or not; with Shift (`from`: the row used
 * before), every row between both takes the state this one gets.
 */
export const pickedWith = <T>(rows: readonly T[], picked: readonly T[], item: T, from?: T): T[] => {
    const on = !picked.includes(item)
    const start = from === undefined ? -1 : rows.indexOf(from)
    const end = rows.indexOf(item)
    const touched = start < 0 || end < 0 ? [item] : rows.slice(Math.min(start, end), Math.max(start, end) + 1)
    return on ? [...picked, ...touched.filter(row => !picked.includes(row))] : picked.filter(row => !touched.includes(row))
}
