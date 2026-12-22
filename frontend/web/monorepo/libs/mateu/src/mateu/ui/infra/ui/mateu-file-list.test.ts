import { describe, expect, it } from 'vitest'
import { fileIcon } from './mateu-file-list'

describe('the icon of a file', () => {
    it.each([
        ['pdf', 'vaadin:file-text-o'],
        ['application/pdf', 'vaadin:file-text-o'],
        ['image/png', 'vaadin:file-picture'],
        ['image/svg+xml', 'vaadin:file-picture'],
        ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'vaadin:file-table'],
        ['application/vnd.ms-excel', 'vaadin:file-table'],
        ['spreadsheet', 'vaadin:file-table'],
        ['text/csv', 'vaadin:file-table'],
        ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'vaadin:file-text-o'],
        ['application/zip', 'vaadin:file-zip'],
        ['application/x-zip-compressed', 'vaadin:file-zip'],
        ['video/mp4', 'vaadin:file-movie'],
        ['audio/mpeg', 'vaadin:file-sound'],
        ['application/json', 'vaadin:file-code'],
        ['text/plain; charset=utf-8', 'vaadin:file-text-o'],
        ['Application/PDF', 'vaadin:file-text-o'],
        ['application/octet-stream', 'vaadin:file-o'],
        ['', 'vaadin:file-o'],
        [undefined, 'vaadin:file-o'],
    ])('%s → %s', (type, icon) => {
        expect(fileIcon(type)).toBe(icon)
    })
})
