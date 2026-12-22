/**
 * The layers the user chose to see in each matrix grid (3.4) — the React Native counterpart of the
 * web's localStorage entry `mateu-matrix-layers`: one list of layer ids per grid id, persisted per UI
 * on the device (`PersistedScopes`: AsyncStorage, localStorage on the web build).
 */
import { PersistedScopes } from './persistedScopes.ts';

export class MatrixLayerPrefsStore extends PersistedScopes<string[]> {
  constructor() {
    super('mateu-matrix-layers');
  }

  /** The layer ids last chosen for a grid; undefined when the user never chose. */
  get(gridId: string): string[] | undefined {
    const v = this.read(gridId);
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : undefined;
  }

  /** Remembers the layers chosen for a grid. */
  set(gridId: string, ids: string[]): void {
    this.write(gridId, [...ids]);
  }
}

/** The process-wide store (the single-backend app), as for the column choices. */
export const sharedMatrixLayerPrefs = new MatrixLayerPrefsStore();
