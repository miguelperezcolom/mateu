/**
 * `${state.x}` / `${data.x}` in the props of the components drawn from their metadata: the web's own
 * table and walk (libs/mateu componentTextProps.ts), resolved with this core's evaluator.
 */
import { componentWithTexts } from '../shared/mateuLib.ts';
import { interpolate } from './expressions.ts';

type Ctx = Record<string, unknown>;

/**
 * `component` with its texts resolved. `resolvedAgain` names the types whose drawer interpolates
 * what it is given: for those a value that holds `${…}` is escaped, so it is never evaluated.
 */
export function resolvedComponent<C extends object>(component: C, ctx: Ctx, resolvedAgain: ReadonlySet<string>): C {
  return componentWithTexts(component, (template: string, type: string) => {
    const out = interpolate(template, ctx);
    return !resolvedAgain.has(type) || !out.includes('${') ? out : out.replace(/\\/g, '\\\\').replace(/\$\{/g, '\\${');
  });
}

const DIALOG_TEXTS = ['header', 'confirmText', 'rejectText', 'cancelText'];

/** A `ConfirmDialog`'s own words with their `${…}` resolved. */
export function dialogTexts<M extends Ctx>(metadata: M, ctx: Ctx): M {
  const out: Ctx = { ...metadata };
  for (const key of DIALOG_TEXTS) {
    const v = out[key];
    if (typeof v === 'string' && v.includes('${')) out[key] = interpolate(v, ctx);
  }
  return out as M;
}
