// What "About Mateu" shows (pure, tested by node's runner): which app this is and which Mateu release
// draws its screens.

export interface AboutInfo {
  /** the app's version (app.json `version`, the store's "1.0.0") */
  version: string;
  /** the native build number (Android versionCode / iOS buildNumber), when the platform reports it */
  build?: string | number | null;
  /** the Mateu release the renderer comes from (`extra.mateuVersion`) */
  mateuVersion?: string | null;
}

export interface AboutRow { label: string; value: string }

export function aboutRows(i: AboutInfo): AboutRow[] {
  const rows: AboutRow[] = [
    { label: 'App version', value: i.build != null && `${i.build}` !== '' ? `${i.version} (${i.build})` : i.version },
  ];
  if (i.mateuVersion) rows.push({ label: 'Mateu', value: i.mateuVersion });
  return rows;
}
