import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFilesPort, dataUriBytes, keepFilesLocally, type FileBytes } from './localFiles.ts';
import { localFileRef, parseLocalFileRef } from '../shared/offlineEngine.ts';
import type { UploadRequest } from '../core/fileUploader.ts';

const folder = (): FileBytes & { files: Map<string, Uint8Array> } => {
  const files = new Map<string, Uint8Array>();
  return { files, write: async (id, b) => void files.set(id, b), read: async (id) => files.get(id)!, remove: async (id) => void files.delete(id) };
};
const api = { baseUrl: 'http://h', headers: async (extra: Record<string, string> = {}) => ({ Authorization: 'Bearer t', ...extra }) };

test('data URIs: base64 and plain', () => {
  assert.deepEqual([...dataUriBytes('data:image/png;base64,AAEC')!.bytes], [0, 1, 2]);
  assert.equal(new TextDecoder().decode(dataUriBytes('data:text/plain,hi%21')!.bytes), 'hi!');
  assert.equal(dataUriBytes('https://x'), null);
});

test('a file chosen offline goes to the folder; the record keeps the engine\'s local reference', async () => {
  const f = folder();
  const out = await keepFilesLocally({ id: 'i', photo: 'data:image/jpeg;base64,AAECAw==', notes: 'data:x' }, ['photo'], f, () => 'abc');
  assert.deepEqual(parseLocalFileRef(out['photo']), { id: 'abc', name: 'photo.jpg', type: 'image/jpeg', size: 4 });
  assert.deepEqual([...f.files.get('abc')!], [0, 1, 2, 3]);
  assert.equal(out['notes'], 'data:x'); // not a file field
});

test('the files port uploads like an online upload (ticket + file name), then releases the copy', async () => {
  const f = folder();
  f.files.set('abc', new Uint8Array([9]));
  const sent: UploadRequest[] = [];
  const port = createFilesPort(f, api, async (rq) => {
    sent.push(rq);
    return { status: 200, text: JSON.stringify({ value: 'mateu-file:s1?name=photo.jpg' }) };
  });
  const ref = localFileRef({ id: 'abc', name: 'photo.jpg', type: 'image/jpeg', size: 1 });
  assert.equal(await port.upload(ref, { uploadUrl: '/mateu/v3/upload', ticket: 't' }), 'mateu-file:s1?name=photo.jpg');
  assert.equal(sent[0].url, 'http://h/mateu/v3/upload');
  assert.equal(sent[0].headers['X-Mateu-Upload-Ticket'], 't');
  assert.ok(sent[0].headers['X-Mateu-File-Name']);
  await port.release(ref);
  assert.equal(f.files.size, 0);
});

test('a direct ticket asks the target first; refusals carry their status, network failures wait', async () => {
  const f = folder();
  f.files.set('abc', new Uint8Array([9]));
  const ref = localFileRef({ id: 'abc', name: 'p.jpg', type: 'image/jpeg', size: 1 });
  const urls: string[] = [];
  const direct = createFilesPort(f, api, async (rq) => {
    urls.push(rq.url);
    if (rq.url.endsWith('/target')) return { status: 200, text: JSON.stringify({ url: 'https://bucket/x', method: 'PUT', headers: {}, value: 'mateu-file:b1' }) };
    return { status: 200, text: '' };
  });
  assert.equal(await direct.upload(ref, { uploadUrl: 'http://h/up', ticket: 't', direct: true }), 'mateu-file:b1');
  assert.deepEqual(urls, ['http://h/up/target', 'https://bucket/x']);

  const tooLarge = createFilesPort(f, api, async () => ({ status: 413, text: '' }));
  await assert.rejects(tooLarge.upload(ref, { uploadUrl: 'http://h/up', ticket: 't' }), (e: { response?: { status?: number } }) => e.response?.status === 413);
  const down = createFilesPort(f, api, async () => { throw new Error('network'); });
  await assert.rejects(down.upload(ref, { uploadUrl: 'http://h/up', ticket: 't' }), TypeError);
});
