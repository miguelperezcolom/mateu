import { moneyValueText, uiLocale } from './money.ts';
import { temporalText } from './temporalText.ts';

const MONEY = /^(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)(?:\s+([A-Z]{3}))?$/;
const LOCALE = /^[a-z]{2,3}(?:[-_][A-Za-z0-9]+)*$/;

/**
 * A page's key figure (`KPIDto`, its texts already interpolated) as the UI's locale writes it. The
 * text carries the plain value, an ISO date or a number with its currency ("1552.0 EUR"), and
 * `dataType` says which; anything else comes back unchanged. Port of libs/mateu keyFigure.ts, held
 * to the same cases (conformance/client/key-figures.json); Primer, UI5 and SLDS use this one.
 */
export function keyFigureText(
  figure: { text?: string | null; dataType?: unknown; locale?: string | null }, locale: string = uiLocale(),
): string {
  const text = figure.text ?? '';
  if (typeof figure.dataType !== 'string') return text;
  if (figure.dataType !== 'money') return String(temporalText(text, figure.dataType, locale));
  const amount = MONEY.exec(text.trim());
  if (!amount) return text;
  const own = figure.locale && LOCALE.test(figure.locale) ? figure.locale : undefined;
  return moneyValueText({ value: Number(amount[1]), currency: amount[2], locale: own }, locale);
}
