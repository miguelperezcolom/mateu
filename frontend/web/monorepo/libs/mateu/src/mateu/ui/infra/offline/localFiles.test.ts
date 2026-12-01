/// <reference types="node" />
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { dataUriBytes, keepFilesLocally, safeFileId, type FileBytes } from './localFiles.ts';
import { parseLocalFileRef } from './engine.ts';

const folder = (): FileBytes & { files: Map<string, Uint8Array> } => {
  const files = new Map<string, Uint8Array>();
  return { files, write: async (id, b) => void files.set(id, b), read: async (id) => files.get(id)!, remove: async (id) => void files.delete(id) };
};

test('data URIs: base64 and plain', () => {
  assert.deepEqual([...dataUriBytes('data:image/png;base64,AAEC')!.bytes], [0, 1, 2]);
  assert.equal(new TextDecoder().decode(dataUriBytes('data:text/plain,hi%21')!.bytes), 'hi!');
  assert.equal(dataUriBytes('data:;base64,AA==')!.type, 'application/octet-stream');
  assert.equal(dataUriBytes('https://x'), null);
  assert.equal(dataUriBytes(42), null);
});

test('a file chosen offline goes to the folder; the record keeps the engine\'s local reference', async () => {
  const f = folder();
  const ids = ['a/b:c', 'd2'];
  const out = await keepFilesLocally({ id: 'i', photo: 'data:image/jpeg;base64,AAECAw==', notes: 'data:x', doc: 'data:application/vnd.x+json,{}' }, ['photo', 'doc', 'missing'], f, () => ids.shift()!);
  assert.deepEqual(parseLocalFileRef(out['photo']), { id: 'abc', name: 'photo.jpg', type: 'image/jpeg', size: 4 });
  assert.deepEqual([...f.files.get('abc')!], [0, 1, 2, 3]);
  assert.equal(parseLocalFileRef(out['doc'])?.name, 'doc.vndx');
  assert.equal(out['notes'], 'data:x'); // not a file field
});

test('only an id of our own folder is a file id, never a path', () => {
  assert.equal(safeFileId('abc-1.jpg'), 'abc-1.jpg');
  assert.equal(safeFileId('../etc/passwd'), null);
  assert.equal(safeFileId(undefined), null);
});
