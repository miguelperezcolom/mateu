import { describe, expect, it } from 'vitest'
import { classifyRequestFailure } from '../http/requestPolicy'
import { recordLocalChange } from './localChanges'
import {
    FILE_NOT_ACCEPTED, FILE_TOO_LARGE, FILES_NOT_SUPPORTED, entryWithUploads, isLocalFileRef, localFileRef, localRefsOf,
    parseLocalFileRef, pendingFileCount, withStoredFiles, type OfflineFiles, type UploadTicket,
} from './offlineFiles'
import { InMemoryOfflineStore } from './offlineStore'
import { runSync, type SyncPorts, type SyncTransport } from './syncEngine'
import type { LogEntry, OfflineDataset, PullPage, PushResult, WireChange } from './types'
import { createWireTransport } from './wireTransport'

const classify = (e: unknown) => classifyRequestFailure(e, { online: true })
const status = (s: number) => Object.assign(new Error(`status ${s}`), { response: { status: s } })

const PHOTO = localFileRef({ id: 'p-1', name: 'leak 1.jpg', type: 'image/jpeg', size: 3 })
const PHOTO2 = localFileRef({ id: 'p-2', name: 'leak2.jpg', type: 'image/jpeg', size: 4 })

describe('offlineFiles — local references', () => {
    it('round-trips a local reference', () => {
        expect(PHOTO).toBe('mateu-local-file:p-1?name=leak%201.jpg&type=image%2Fjpeg&size=3')
        expect(parseLocalFileRef(PHOTO)).toEqual({ id: 'p-1', name: 'leak 1.jpg', type: 'image/jpeg', size: 3 })
        expect(parseLocalFileRef('mateu-local-file:x')).toEqual({ id: 'x' })
        expect(parseLocalFileRef('mateu-local-file:x?junk&size=&name=a')).toEqual({ id: 'x', name: 'a' })
        expect(parseLocalFileRef('mateu-file:x')).toBeNull()
        expect(isLocalFileRef(42)).toBe(false)
        expect(localFileRef({ id: 'only' })).toBe('mateu-local-file:only')
    })

    it('finds the references of the file fields only, in lists too, once each', () => {
        const entry = {
            kind: 'change', op: 'update', record: { photo: PHOTO, other: PHOTO2, gallery: [PHOTO2, 'mateu-file:a'] },
            changedFields: { photo: PHOTO }, dataset: 'i', key: 'k', changeId: 'c', seq: 1, madeAt: 0, status: 'pending',
        } as LogEntry
        expect(localRefsOf(entry, ['photo', 'gallery'])).toEqual([{ field: 'photo', ref: PHOTO }, { field: 'gallery', ref: PHOTO2 }])
        expect(localRefsOf({ ...entry, op: 'delete' }, ['photo'])).toEqual([])
        expect(localRefsOf(entry, undefined)).toEqual([])
        const uploaded = entryWithUploads(entry, ['photo', 'gallery'], { [PHOTO]: 'mateu-file:1', [PHOTO2]: 'mateu-file:2' })
        expect(uploaded.record).toEqual({ photo: 'mateu-file:1', other: PHOTO2, gallery: ['mateu-file:2', 'mateu-file:a'] })
        expect(uploaded.changedFields).toEqual({ photo: 'mateu-file:1' })
        expect(withStoredFiles(null, ['photo'], {})).toBeNull()
        const row = { photo: 'mateu-file:x' }
        expect(withStoredFiles(row, ['photo', 'missing'], { [PHOTO]: 'y' })).toBe(row)
        expect(pendingFileCount([entry, { ...uploaded, changeId: 'd' }, { ...entry, status: 'blocked' }], 'i', 'gallery')).toBe(1)
    })
})

/** A server for an UP inspections dataset that accepts any push, recording the bodies. */
class FilesServer implements SyncTransport {
    pushes: WireChange[] = []
    tickets: { dataset: string; field: string; count: number }[] = []
    ticketFail: (() => unknown) | null = null
    async push(_dataset: string, change: WireChange): Promise<PushResult> {
        this.pushes.push(change)
        const photo = change.record?.['photo']
        if (typeof photo === 'string' && photo.startsWith('mateu-local-file:')) {
            return { result: 'rejected', message: 'There are validation errors', fieldErrors: { photo: 'This file has not been uploaded.' } }
        }
        return { result: 'accepted', newVersion: null, stored: change.record }
    }
    async pull(): Promise<PullPage> {
        return { upserts: [], deletedKeys: [], more: false }
    }
    async uploadTicket(dataset: string, field: string, count: number): Promise<UploadTicket> {
        this.tickets.push({ dataset, field, count })
        if (this.ticketFail) throw this.ticketFail()
        return { uploadUrl: '/mateu/v3/upload', ticket: `t-${field}`, maxBytes: 100, accept: 'image/*', direct: false }
    }
}

class FakeFiles implements OfflineFiles {
    uploads: { ref: string; ticket: string }[] = []
    released: string[] = []
    failNext: (() => unknown)[] = []
    async upload(ref: string, ticket: UploadTicket): Promise<string> {
        const fail = this.failNext.shift()
        if (fail) throw fail()
        this.uploads.push({ ref, ticket: ticket.ticket })
        return `mateu-file:${parseLocalFileRef(ref)?.id}?name=x`
    }
    async release(ref: string) {
        this.released.push(ref)
    }
}

const inspections: OfflineDataset = { name: 'inspections', direction: 'up', key: 'id', fileFields: ['photo'] }

const setup = (dataset: Partial<OfflineDataset> = {}, extra: Partial<SyncPorts> = {}) => {
    const store = new InMemoryOfflineStore()
    const server = new FilesServer()
    const files = new FakeFiles()
    let n = 0
    let t = 1_000_000
    const def = { ...inspections, ...dataset }
    const ports: SyncPorts = { store, transport: server, datasets: [def], classify, files, clock: { now: () => t++ }, newId: () => `c${++n}`, ...extra }
    const local = { store, newId: () => `c${++n}`, clock: { now: () => t++ } }
    return { store, server, files, ports, def, local }
}

describe('syncEngine — files', () => {
    it('uploads every local file with ONE ticket per field and run, pushes the stored value, releases after accepted', async () => {
        const { store, server, files, ports, def, local } = setup()
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: { notes: 'A', photo: PHOTO } })
        await recordLocalChange(local, def, { op: 'create', key: 'b', record: { notes: 'B', photo: PHOTO2 } })
        await recordLocalChange(local, def, { op: 'create', key: 'c', record: { notes: 'no photo', photo: null } })
        const result = await runSync(ports)
        expect(result.outcome).toBe('synced')
        expect(result.pushed).toBe(3)
        expect(server.tickets).toEqual([{ dataset: 'inspections', field: 'photo', count: 2 }])
        expect(files.uploads).toEqual([{ ref: PHOTO, ticket: 't-photo' }, { ref: PHOTO2, ticket: 't-photo' }])
        expect(server.pushes.map((p) => p.record?.['photo'])).toEqual(['mateu-file:p-1?name=x', 'mateu-file:p-2?name=x', null])
        expect(files.released).toEqual([PHOTO, PHOTO2])
        expect(await store.readLog()).toEqual([])
    })

    it('a dataset that keeps its records after the push keeps the files too', async () => {
        const { store, files, ports, def, local } = setup({ keepAfterPush: true })
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: { photo: PHOTO } })
        expect((await runSync(ports)).outcome).toBe('synced')
        expect(files.released).toEqual([])
        expect((await store.getRecord('inspections', 'a'))?.record['photo']).toBe('mateu-file:p-1?name=x')
    })

    it('an upload that fails as a request waits; the retry does not upload the files already uploaded', async () => {
        const { store, server, files, ports, def, local } = setup({ fileFields: ['photo', 'sketch'] })
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: { photo: PHOTO, sketch: PHOTO2 } })
        const original = files.upload.bind(files)
        let calls = 0
        files.upload = async (ref, ticket) => {
            calls++
            if (calls === 2) throw status(503)
            return original(ref, ticket)
        }
        const first = await runSync(ports)
        expect(first.outcome).toBe('waiting')
        expect(server.pushes).toEqual([])
        const [entry] = await store.readLog()
        expect(entry.status).toBe('pending')
        expect(entry.uploaded).toEqual({ [PHOTO]: 'mateu-file:p-1?name=x' })
        expect(entry.record?.['photo']).toBe('mateu-file:p-1?name=x')
        expect((await store.getRecord('inspections', 'a'))?.record['photo']).toBe('mateu-file:p-1?name=x')
        const second = await runSync(ports)
        expect(second.outcome).toBe('synced')
        expect(files.uploads.map((u) => u.ref)).toEqual([PHOTO, PHOTO2])
        expect(server.pushes[0].record).toMatchObject({ photo: 'mateu-file:p-1?name=x', sketch: 'mateu-file:p-2?name=x' })
        // the ticket was asked again in the second run: tickets are never kept across runs
        expect(server.tickets.map((t) => t.field)).toEqual(['photo', 'sketch', 'sketch'])
    })

    it('a coalesced edit that still names an uploaded reference reuses the stored value', async () => {
        const { server, files, ports, def, local, store } = setup()
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: { notes: 'x', photo: PHOTO } })
        const [entry] = await store.readLog()
        await store.writeLog([entryWithUploads(entry, ['photo'], { [PHOTO]: 'mateu-file:done' })])
        await recordLocalChange(local, def, { op: 'update', key: 'a', record: { notes: 'y', photo: PHOTO }, changedFields: { notes: 'y' } })
        expect((await runSync(ports)).outcome).toBe('synced')
        expect(files.uploads).toEqual([])
        expect(server.tickets).toEqual([])
        expect(server.pushes[0].record).toMatchObject({ notes: 'y', photo: 'mateu-file:done' })
        expect(files.released).toEqual([PHOTO])
    })

    it.each([
        [413, FILE_TOO_LARGE],
        [415, FILE_NOT_ACCEPTED],
    ])('an upload refused with %s rejects the change with a field error', async (code, text) => {
        const { store, files, server, ports, def, local } = setup()
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: { photo: PHOTO } })
        files.failNext = [() => status(code)]
        const result = await runSync(ports)
        expect(result.outcome).toBe('stopped')
        expect(result.stoppedAt?.error).toEqual({ message: text, fieldErrors: { photo: text } })
        expect(server.pushes).toEqual([])
        expect((await store.getRecord('inspections', 'a'))?.localStatus).toBe('rejected')
    })

    it('a refused ticket rejects the change and never wipes the dataset', async () => {
        const { store, server, ports, def, local } = setup({ direction: 'both' })
        await store.putRecord({ dataset: 'inspections', key: 'kept', record: { id: 'kept' }, base: { id: 'kept' }, localStatus: 'clean' })
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: { photo: PHOTO } })
        server.ticketFail = () => Object.assign(status(404), { fileRefusal: 'Files cannot be uploaded here.' })
        const result = await runSync(ports)
        expect(result.outcome).toBe('stopped')
        expect(result.stoppedAt?.error?.fieldErrors).toEqual({ photo: 'Files cannot be uploaded here.' })
        expect(result.notices).toEqual([])
        server.ticketFail = () => status(403)
        await store.writeLog((await store.readLog()).map((e) => ({ ...e, status: 'pending' })))
        const again = await runSync(ports)
        expect(again.outcome).toBe('stopped')
        expect(again.notices).toEqual([])
        expect(await store.getRecord('inspections', 'kept')).toBeTruthy()
    })

    it('an expired sign-in while asking for a ticket waits for the sign-in', async () => {
        const { server, ports, def, local } = setup()
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: { photo: PHOTO } })
        server.ticketFail = () => status(401)
        expect((await runSync(ports)).outcome).toBe('signInNeeded')
    })

    it('without a files port a change holding a local file is rejected, never pushed', async () => {
        const { server, ports, def, local } = setup({}, { files: undefined })
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: { photo: PHOTO } })
        const result = await runSync(ports)
        expect(result.outcome).toBe('stopped')
        expect(result.stoppedAt?.error?.fieldErrors).toEqual({ photo: FILES_NOT_SUPPORTED })
        expect(server.pushes).toEqual([])
    })

    it('a release that fails does not fail the sync', async () => {
        const { files, ports, def, local } = setup()
        files.release = async () => {
            throw new Error('disk')
        }
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: { photo: PHOTO } })
        expect((await runSync(ports)).outcome).toBe('synced')
    })
})

describe('wireTransport — upload tickets', () => {
    const answer = (data: unknown) => ({ fragments: [{ data: { _offline_upload_ticket: data } }] })
    it('asks _offline-upload-ticket and reads the ticket', async () => {
        const calls: unknown[] = []
        const transport = createWireTransport(async (actionId, parameters) => {
            calls.push([actionId, parameters])
            return answer({ uploadUrl: '/mateu/v3/upload', ticket: 't', maxBytes: 5, accept: '', direct: false })
        })
        expect(await transport.uploadTicket?.('inspections', 'photo', 2)).toMatchObject({ ticket: 't' })
        expect(calls).toEqual([['_offline-upload-ticket', { dataset: 'inspections', field: 'photo', count: 2 }]])
    })
    it('an error message is a refusal of the file (404 with its text); a busy server waits', async () => {
        const refused = createWireTransport(async () => ({ messages: [{ variant: 'error', text: 'Files cannot be uploaded here.' }] }))
        await expect(refused.uploadTicket?.('i', 'photo', 1)).rejects.toMatchObject({ response: { status: 404 }, fileRefusal: 'Files cannot be uploaded here.' })
        const busy = createWireTransport(async () => ({ messages: [{ variant: 'error', title: 'Too many pending requests' }] }))
        await expect(busy.uploadTicket?.('i', 'photo', 1)).rejects.toMatchObject({ response: { status: 503 } })
        const nothing = createWireTransport(async () => ({ fragments: [] }))
        await expect(nothing.uploadTicket?.('i', 'photo', 1)).rejects.toMatchObject({ response: { status: 502 } })
    })
})
