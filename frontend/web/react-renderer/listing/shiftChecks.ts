/**
 * Shift on a row's box checks (or unchecks) every row between it and the one used before (the web
 * renderers' rowPicking.ts). Done on the boxes themselves, so it holds for every listing layout and
 * for a table that keeps the selection itself: the rows in between are pressed as a person would.
 */
import { pickedWith } from '../../monorepo/libs/mateu/src/mateu/ui/infra/ui/rowPicking.ts'

/** The boxes to press once `box` was pressed with Shift, `on` being what it ended up as. */
export function boxesToPress<T>(boxes: readonly T[], checked: (box: T) => boolean, box: T, from: T): T[] {
  // what was checked before that press: pickedWith reads the new state from it
  const before = boxes.filter((b) => (b === box ? !checked(box) : checked(b)))
  const after = pickedWith(boxes, before, box, from)
  return boxes.filter((b) => b !== box && checked(b) !== after.includes(b))
}
