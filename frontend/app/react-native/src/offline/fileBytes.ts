/**
 * Devices: the files of offline records in the app's documents folder (`mateu-offline-files/<id>`),
 * which the OS backs up with the app's data protection — never the cache (the OS may clear it while
 * a change still waits to be sent). The web build has none (fileBytes.web.ts): a file value stays
 * the data URI it came as.
 */
import { Directory, File, Paths } from 'expo-file-system';
import type { FileBytes } from './localFiles.ts';

const folder = (): Directory => {
  const dir = new Directory(Paths.document, 'mateu-offline-files');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
};

export const offlineFiles: FileBytes | undefined = {
  async write(id, bytes) {
    const file = new File(folder(), id);
    file.create({ overwrite: true });
    file.write(bytes);
  },
  async read(id) {
    return new File(folder(), id).bytes();
  },
  async remove(id) {
    const file = new File(folder(), id);
    if (file.exists) file.delete();
  },
};
