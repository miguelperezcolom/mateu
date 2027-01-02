// `/upload`, the endpoint a `file` field and a conversation's attachments post to (multipart/form-data,
// part `file`; the answer is the stored file's id as text). At the backend's root, never under a mount.
import { resolveUploadUrl } from './fileUploads.ts';
import type { MateuApiClient } from '../api/MateuApiClient.ts';

/** The id `/upload` answers, or undefined when it did not take the file. */
export async function uploadedId(api: Pick<MateuApiClient, 'postUpload' | 'baseUrl'>,
                                 file: { name: string; body: unknown }): Promise<string | undefined> {
  const form = new FormData();
  // React Native's part is `{uri, name, type}`: it takes no file name as a third argument
  if (typeof Blob !== 'undefined' && file.body instanceof Blob) form.append('file', file.body, file.name);
  else form.append('file', file.body as never);
  return api.postUpload(resolveUploadUrl(api.baseUrl, '/upload'), form).catch(() => undefined);
}
