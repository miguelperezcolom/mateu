/** A currency's symbol or its three-letter code. */
const isMoneyUnit = (unit: string): boolean => /\p{Sc}/u.test(unit) || /^[A-Z]{3}$/.test(unit.trim())

/**
 * A number already written, with its unit after it. Money keeps its two decimals; anything else only
 * those it needs: "53.00" pts → "53 pts", "12.50" GB → "12.5 GB". Without a unit it stays as written.
 */
export const withUnit = (number: string, unit?: string): string => {
    if (!unit) return number
    return `${isMoneyUnit(unit) ? number : number.replace(/[.,]00$|(?<=[.,]\d)0$/, '')} ${unit}`
}
