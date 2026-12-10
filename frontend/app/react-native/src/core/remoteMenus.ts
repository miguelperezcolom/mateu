import { isActiveFor, mergeRemoteMenus, remoteMounts, withoutHidden, withPrefixesFromHome, type RemoteAnswer, type RemoteApp } from '../shared/mateuLib.ts';
import { navigationSession, type MateuSession } from './MateuSession.ts';

type Dict = Record<string, unknown>;
// libs/mateu's MenuOption, as the navigation tree reads it (the wire menu entry)
type MenuOption = NonNullable<Parameters<typeof remoteMounts>[0]>[number];

/** How long a remote has to answer with its menu before its section is shown unavailable (the web's). */
export const REMOTE_MENU_TIMEOUT_MS = 20_000;

/**
 * Fills in an app shell's REMOTE sections, as the web and Redwood shells do: each remote the menu
 * mounts (a `remote` entry, e.g. a `RemoteMenu`) is asked for its own app — a fresh load of its
 * route, against its backend — and its menu is merged into the shell's by libs/mateu's
 * `navTree.mergeRemoteMenus`, the one rule every shell follows (a declared label groups the
 * remote's entries under it; HAMBURGER_SECTIONS makes each top-level remote one section; a remote
 * that does not answer stays as a disabled entry). Without it a remote section was drawn as a bare
 * entry with no submenus. Shared by the phone app and the React web renderers (Primer, UI5, SLDS).
 *
 * The remotes are asked together and each answer is merged as it arrives (`onMenu` gets the whole
 * menu each time: `menu` = what is drawn, `navMenu` = the full tree with the hidden entries). A
 * hidden remote is asked only when the page is in it. Returns how to stop listening (the shell
 * changed): answers arriving after that are dropped.
 */
export function expandRemoteMenus(
  session: MateuSession,
  app: Dict,
  path: string,
  onMenu: (menu: { menu: unknown[]; navMenu: unknown[] }) => void,
): () => void {
  const homeBaseUrl = typeof app['homeBaseUrl'] === 'string' ? (app['homeBaseUrl'] as string) : undefined;
  const source = withPrefixesFromHome((app['menu'] as MenuOption[] | undefined) ?? [], homeBaseUrl, path);
  const mounts = remoteMounts(source).filter((m) => !!m.baseUrl && (m.visible !== false || isActiveFor(m, path) || (!!homeBaseUrl && m.baseUrl === homeBaseUrl)));
  if (mounts.length === 0) return () => {};
  let alive = true;
  const answers = new Map<MenuOption, RemoteAnswer>();
  const sections = app['variant'] === 'HAMBURGER_SECTIONS';
  const merge = () => {
    if (!alive) return;
    const navMenu = mergeRemoteMenus(source, answers, undefined, { sections });
    onMenu({ menu: withoutHidden(navMenu), navMenu });
  };
  for (const mount of mounts) {
    // the remote's session carries the user's credentials only because the menu named it (declareMenuRemotes)
    navigationSession(session, mount.baseUrl)
      .api.runAction({
        route: mount.route ?? '',
        consumedRoute: '_empty',
        actionId: '',
        serverSideType: null,
        initiatorComponentId: 'ux_main',
        componentState: {},
        appState: session.appState,
        parameters: (mount.params as Dict | undefined) ?? {},
        timeoutMillis: REMOTE_MENU_TIMEOUT_MS,
        background: true,
      })
      .then((increment) => {
        const remote = remoteAppOf(increment);
        if (!remote) throw new Error(`no app in the answer of ${mount.baseUrl}`);
        answers.set(mount, { app: remote });
      })
      .catch(() => answers.set(mount, { failed: true }))
      .finally(merge);
  }
  return () => {
    alive = false;
  };
}

/** The App a remote answered with (its menu, route and type), if its answer holds one. */
export function remoteAppOf(increment: unknown): RemoteApp | undefined {
  const root = appRootOf(increment) as Dict | null;
  const meta = (root?.['metadata'] as Dict | undefined) ?? undefined;
  if (!meta || meta['type'] !== 'App') return undefined;
  return {
    menu: (meta['menu'] as MenuOption[] | undefined) ?? [],
    route: typeof meta['route'] === 'string' ? (meta['route'] as string) : undefined,
    serverSideType: typeof meta['serverSideType'] === 'string' ? (meta['serverSideType'] as string) : undefined,
  };
}

/** The App shell of a load (a ServerSide whose first child is it, too), else its first component. */
export function appRootOf(result: unknown): unknown {
  const fragments = ((result as Dict)?.['fragments'] as Dict[] | undefined) ?? [];
  const typeOf = (c: unknown) => ((c as Dict | null)?.['metadata'] as Dict | undefined)?.['type'];
  const frag =
    fragments.find((f) => typeOf(f?.['component']) === 'App') ??
    fragments.find((f) => typeOf((((f?.['component'] as Dict | undefined)?.['children'] as unknown[] | undefined) ?? [])[0]) === 'App') ??
    fragments[0];
  const comp = (frag?.['component'] as Dict | undefined) ?? null;
  const child = ((comp?.['children'] as unknown[] | undefined) ?? [])[0];
  return typeOf(child) === 'App' ? child : comp;
}
