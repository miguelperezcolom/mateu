import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFilesPort, dataUriBytes, isLocalFile, keepFilesLocally, localFileValue, parseLocalFile, type FileBytes } from './localFiles.ts';

const folder = (): FileBytes & { files: Map<string, Uint8Array> } => {
  const files = new Map<string, Uint8Array>();
  return { files, write: async (id, b) => void files.set(id, b), read: async (id) => files.get(id)!, remove: async (id) => void files.delete(id) };
};

test('a local reference round-trips and never names a path', () => {
  const v = localFileValue({ id: 'f-1', name: 'photo 1.jpg', type: 'image/jpeg', size: 42 });
  assert.ok(isLocalFile(v));
  assert.deepEqual(parseLocalFile(v), { id: 'f-1', name: 'photo 1.jpg', type: 'image/jpeg', size: 42 });
  assert.equal(parseLocalFile('mateu-local-file:..%2F..%2Fetc?name=x'), null);
  assert.equal(parseLocalFile('mateu-file:abc'), null);
});

test('data URIs: base64 and plain', () => {
  assert.deepEqual([...dataUriBytes('data:image/png;base64,AAEC')!.bytes], [0, 1, 2]);
  assert.equal(dataUriBytes('data:text/plain,hi%21')!.type, 'text/plain');
  assert.equal(new TextDecoder().decode(dataUriBytes('data:text/plain,hi%21')!.bytes), 'hi!');
  assert.equal(dataUriBytes('https://x'), null);
});

test('a file chosen offline goes to the folder; the record keeps its reference', async () => {
  const f = folder();
  const out = await keepFilesLocally({ id: 'i', photo: 'data:image/jpeg;base64,AAECAw==', notes: 'data:x' }, ['photo'], f, () => 'abc');
  const ref = parseLocalFile(out['photo'])!;
  assert.deepEqual(ref, { id: 'abc', name: 'photo.jpg', type: 'image/jpeg', size: 4 });
  assert.deepEqual([...f.files.get('abc')!], [0, 1, 2, 3]);
  assert.equal(out['notes'], 'data:x'); // not a file field
});

test('the files port uploads against the ticket and releases the local copy', async () => {
  const f = folder();
  f.files.set('abc', new Uint8Array([9]));
  const sent: { url: string; headers: Record<string, string> }[] = [];
  const port = createFilesPort(f, async (url, init) => {
    sent.push({ url, headers: init.headers });
    return { ok: true, status: 200, json: async () => ({ value: 'mateu-file:s1?name=photo.jpg' }) };
  });
  const ref = localFileValue({ id: 'abc', name: 'photo.jpg', type: 'image/jpeg', size: 1 });
  assert.equal(await port.upload(ref, { uploadUrl: 'http://h/mateu/v3/upload', ticket: 't' }), 'mateu-file:s1?name=photo.jpg');
  assert.deepEqual(sent[0].headers, { 'X-Mateu-Upload-Ticket': 't', 'X-Mateu-File-Name': 'photo.jpg', 'Content-Type': 'image/jpeg' });
  await port.release(ref);
  assert.equal(f.files.size, 0);
  const refused = createFilesPort(f, async () => ({ ok: false, status: 413, json: async () => ({}) }));
  f.files.set('abc', new Uint8Array([9]));
  await assert.rejects(refused.upload(ref, { uploadUrl: 'u', ticket: 't' }), /413/);
});
