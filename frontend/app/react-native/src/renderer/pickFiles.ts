import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

/** A picked file: its name and the part a multipart form takes (the File on the web, `{uri, name, type}` on a device). */
export interface PickedFile { name: string; body: unknown }

/** The browser's file dialog on the web; on a device, the photo library (the app has no document picker). */
export async function pickFiles(): Promise<PickedFile[]> {
  if (Platform.OS === 'web') {
    const doc = (globalThis as { document?: { createElement: (t: string) => any } }).document;
    if (!doc) return [];
    return new Promise((resolve) => {
      const input = doc.createElement('input');
      input.type = 'file';
      input.multiple = true;
      input.onchange = () => resolve(Array.from(input.files ?? []).map((file: any) => ({ name: String(file.name), body: file })));
      input.oncancel = () => resolve([]);
      input.click();
    });
  }
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, quality: 0.8 });
  return (result.canceled ? [] : result.assets ?? []).map((asset, i) => {
    const name = asset.fileName ?? asset.uri.split('/').pop() ?? `file-${i + 1}`;
    return { name, body: { uri: asset.uri, name, type: asset.mimeType ?? 'application/octet-stream' } };
  });
}
