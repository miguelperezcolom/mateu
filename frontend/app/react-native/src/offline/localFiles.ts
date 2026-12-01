/**
 * Files of offline records (protocol.md §6) on React Native. A file field (`@FileUpload`, a photo
 * capture) written OFFLINE keeps its bytes in the app's documents folder and the record holds the
 * engine's local reference (`localFileRef` → `mateu-local-file:<id>?name=&type=&size=`). At sync
 * the engine asks a ticket and calls this `OfflineFiles` port: the bytes go up exactly like an
 * online upload (core/fileUploader.ts — through Mateu with `X-Mateu-Upload-Ticket` +
 * `X-Mateu-File-Name`, or to the store's pre-signed target first when the ticket says `direct`),
 * the record then carries the server's `mateu-file:` value, and `release` deletes the local copy.
 *
 * Pure over a `FileBytes` port (fileBytes.ts: expo-file-system on a device), so it is tested here.
 */
import { parseLocalFileRef, safeFileId, type FileBytes, type OfflineFiles, type UploadTicket } from '../shared/offlineEngine.ts';
// the platform-neutral half (the data URI → local file step) is the shared lib's
export { dataUriBytes, keepFilesLocally, type FileBytes } from '../shared/offlineEngine.ts';
import { uploadFile, UploadError, type UploadApi, type UploadTransport } from '../core/fileUploader.ts';

/**
 * The engine's `files` port. An upload refusal is thrown with its status (`response.status`: 413 /
 * 415 become the engine's field errors) and the server's words (`fileRefusal`); a transport failure
 * is thrown as it came (the engine waits and tries again).
 */
export function createFilesPort(files: FileBytes, api: UploadApi, transport: UploadTransport): OfflineFiles {
  return {
    async upload(localRef: string, ticket: UploadTicket): Promise<string> {
      const ref = parseLocalFileRef(localRef);
      const id = safeFileId(ref?.id);
      if (!ref || !id) throw Object.assign(new Error('not a local file reference'), { fileRefusal: 'The file could not be uploaded.' });
      const bytes = await files.read(id);
      try {
        return await uploadFile(
          api,
          { uploadUrl: ticket.uploadUrl, uploadTicket: ticket.ticket, uploadDirect: !!ticket.direct, multiple: false },
          { name: ref.name ?? id, contentType: ref.type, size: ref.size ?? bytes.length, body: bytes },
          transport,
        );
      } catch (e) {
        if (e instanceof UploadError && e.status > 0) throw Object.assign(e, { response: { status: e.status }, fileRefusal: e.message });
        // never reached the server: a network failure (waits for the connection), not a refusal
        if (e instanceof UploadError) throw new TypeError('Network request failed');
        throw e;
      }
    },
    async release(localRef: string): Promise<void> {
      const id = safeFileId(parseLocalFileRef(localRef)?.id);
      if (id) await files.remove(id).catch(() => undefined);
    },
  };
}
