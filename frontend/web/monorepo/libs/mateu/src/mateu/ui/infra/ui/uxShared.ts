import { css } from "lit";
import { formatMoneyNumber } from "@infra/ui/moneyFormat.ts";

/**
 * Shared bits for the front-office UX components (EntityHeader, Meter, TaskQueue, …):
 * the badge-palette chip styles (normal | success | warning | error | contrast, Lumo vars
 * with fallbacks, dark-mode friendly) and the client-side money formatting helpers.
 */

/** Small pill chip following the badge palette. Apply class="chip <color>". */
export const chipStyles = css`
    .chip {
        display: inline-flex;
        align-items: center;
        padding: .1rem .5rem;
        border-radius: 999px;
        font-size: var(--lumo-font-size-xxs, .7rem);
        font-weight: 600;
        letter-spacing: .02em;
        line-height: 1.4;
        white-space: nowrap;
        color: var(--lumo-primary-text-color, #1a73e8);
        background: var(--lumo-primary-color-10pct, rgba(26, 115, 232, .12));
    }
    .chip.success {
        color: var(--lumo-success-text-color, #1a7f37);
        background: var(--lumo-success-color-10pct, rgba(18, 183, 106, .12));
    }
    .chip.warning {
        color: var(--lumo-warning-text-color, #b45309);
        background: var(--lumo-warning-color-10pct, rgba(245, 158, 11, .15));
    }
    .chip.error {
        /* a little of the heading ink in it: on a tinted row the error ink alone gives 4.3:1 */
        color: color-mix(in srgb, var(--lumo-error-text-color, #c5221f) 88%, var(--lumo-header-text-color, #1a1a1a));
        background: var(--lumo-error-color-10pct, rgba(225, 29, 72, .12));
    }
    .chip.contrast {
        color: var(--lumo-contrast-80pct, #333);
        background: var(--lumo-contrast-10pct, rgba(0, 0, 0, .08));
    }
`

/**
 * 1234.5 → "1,234.50" / "1.234,50": two decimals in the UI's locale (money stereotype convention,
 * see moneyFormat).
 *
 * A value that is not a number renders as nothing rather than as the literal "NaN": every
 * caller guards its own input today, and the day one stops, an empty figure is the honest
 * reading of an absent one — "NaN" tells a user only that something inside broke.
 */
export const formatNumber = (value: number): string =>
    formatMoneyNumber(value)

/** Currency symbol BEFORE the amount: (1540, '€') → "€ 1,540.00"; (-154, '€') → "-€ 154.00" (UI locale). */
export const formatMoney = (value: number, currency?: string): string => {
    const sign = value < 0 ? '-' : ''
    const formatted = formatNumber(Math.abs(value))
    return currency ? `${sign}${currency} ${formatted}` : `${sign}${formatted}`
}

/**
 * Unit AFTER the amount (Meter convention): (1240, '€') → "1.240,00 €". Money has its two decimals
 * always; anything else only those it needs: (53, 'pts') → "53 pts", (12.5, 'GB') → "12,5 GB".
 */
export const formatWithUnit = (value: number, unit?: string): string => {
    if (!unit) return formatNumber(value)
    const number = formatNumber(value)
    return `${isMoneyUnit(unit) ? number : number.replace(/[.,]00$|(?<=[.,]\d)0$/, '')} ${unit}`
}

/** A currency's symbol or its three-letter code. */
const isMoneyUnit = (unit: string): boolean => /\p{Sc}/u.test(unit) || /^[A-Z]{3}$/.test(unit.trim())
