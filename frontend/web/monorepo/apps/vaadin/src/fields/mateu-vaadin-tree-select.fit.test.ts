// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { shiftIntoView } from './mateu-vaadin-tree-select'

describe('the popup of a tree select', () => {
    it('stays where it is when it fits', () => expect(shiftIntoView(16, 300, 390)).toBe(0))
    it('moves left as much as it would pass the screen', () => expect(shiftIntoView(200, 270, 390)).toBe(-88))
    it('never past the start of the screen', () => expect(shiftIntoView(20, 500, 390)).toBe(-12))
})
