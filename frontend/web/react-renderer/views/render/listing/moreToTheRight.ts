/** Whether a box scrolled to `left` has more to show on its right. */
export const moreToTheRight = (left: number, width: number, content: number): boolean => content - width - Math.abs(left) > 1
