import { Share } from 'react-native';

/** Copies on the web; on a device with the core's clipboard, else through the share sheet. */
export async function copyText(text: string): Promise<boolean> {
  const web = (globalThis as { navigator?: { clipboard?: { writeText: (t: string) => Promise<void> } } }).navigator?.clipboard;
  if (web) return web.writeText(text).then(() => true, () => false);
  const core = (require('react-native') as { Clipboard?: { setString: (t: string) => void } }).Clipboard;
  if (core) { core.setString(text); return true; }
  await Share.share({ message: text });
  return false;
}
