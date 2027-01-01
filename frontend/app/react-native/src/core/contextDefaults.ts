import { appContextDefaultsOf } from '../shared/mateuLib.ts';

type Selectors = Parameters<typeof appContextDefaultsOf>[0];

/** A context selector's default, taken while nothing is picked: every request from now on carries it. */
export function takeContextDefaults(appState: Record<string, unknown>, keys: Set<string>, selectors: Selectors): void {
  for (const d of appContextDefaultsOf(selectors, appState)) {
    appState[d.fieldName] = d.value;
    keys.add(d.fieldName);
  }
}
