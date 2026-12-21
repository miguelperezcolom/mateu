import { chromeText } from './i18n.mjs'
// APP-WIDE DENSITY (back-office wave 1 §1; corpus conformance/client/density.json — libs/mateu
// density.ts is the reference): `AppDto.density` ("compact" or absent) and `AppDto.densityToggle`
// (the user's "Compact view" switch). The density applied = the user's stored choice
// (localStorage['mateu-density'], SHARED with every web renderer of the origin) when the app offers
// the switch, else the app's; without the switch a stored value is ignored.
//
// `compact` puts data-mateu-density="compact" on the document root; app.css maps it to the SAME
// Redwood tokens a @Compact page uses (.mateu-density-compact: sm buttons, 1x form rows, 1x list
// cells) — JET's own density variables, never a Spectra page template's internals — and listings
// take JET's display="grid" table density (listing.mjs listingBaseOf reads appDensity()). Font
// sizes are untouched.
//
// `dense` (experimental, design/dense-mode.md) is the app's own third level: labels above short
// fields, 13px text, rows of about 24px. A narrow window or a coarse pointer takes `compact`
// instead (a finger needs the height). Decided when the app opens, not while the window is resized:
// the forms and grids on screen were projected for one of the two.
//
// Redwood is LIGHT ONLY (theme.mjs), so there is no theme toggle to sit next to: the switch is a
// header action (#mateuDensityToggle in shell-page.html, an icon oj-button with aria-pressed), shown
// only with densityToggle; its click is heard here by delegation (no VB chain).

export const DENSITY_STORAGE_KEY = 'mateu-density'
export const DENSITY_ATTRIBUTE = 'data-mateu-density'

/** 'compact' / 'default', else undefined (an unknown value is no choice). */
export function densityOf(value) {
  return value === 'compact' || value === 'default' ? value : undefined
}

/** The density to apply (density.json). */
export function effectiveDensity(appDensity, densityToggle, stored) {
  if (densityToggle === true) {
    const choice = densityOf(stored)
    // the switch has two states: the app's own dense level answers to 'compact' too
    if (choice) return choice === 'compact' && appDensity === 'dense' ? 'dense' : choice
  }
  return appDensity === 'compact' || appDensity === 'dense' ? appDensity : 'default'
}

/** The media query under which a dense app is drawn compact. */
export const DENSE_NOT_HERE = '(max-width: 767px), (pointer: coarse)'

/** The density this window can take: dense only with the room and the pointer for it. */
export function densityHere(density, win = typeof window !== 'undefined' ? window : null) {
  return density === 'dense' && win && typeof win.matchMedia === 'function' && win.matchMedia(DENSE_NOT_HERE).matches ? 'compact' : density
}

/** What flipping the switch stores: the opposite of what is applied. */
export function afterDensityToggle(appDensity, stored) {
  return effectiveDensity(appDensity, true, stored) === 'default' ? 'compact' : 'default'
}

let densityShell = null
let appliedDensity = 'default'

/** The density applied now ('dense' | 'compact' | 'default') — the projections read it. */
export function appDensity() { return appliedDensity }

const densityStorage = () => {
  try { return typeof localStorage !== 'undefined' ? localStorage : null } catch (e) { return null }
}
const storedDensity = () => {
  const s = densityStorage()
  try { return s ? s.getItem(DENSITY_STORAGE_KEY) : null } catch (e) { return null }
}

/** Puts (compact) or removes (default) the root attribute, and re-densifies the listing on screen. */
export function applyDensity(density, doc = typeof document !== 'undefined' ? document : null) {
  appliedDensity = density === 'compact' || density === 'dense' ? densityHere(density, doc && doc.defaultView) : 'default'
  if (!doc || !doc.documentElement) return appliedDensity
  const root = doc.documentElement
  if (appliedDensity !== 'default') root.setAttribute(DENSITY_ATTRIBUTE, appliedDensity)
  else root.removeAttribute(DENSITY_ATTRIBUTE)
  paintDensityToggle(doc)
  return appliedDensity
}

/** The header switch's state: shown only with densityToggle, aria-pressed = compact applied. */
function paintDensityToggle(doc, frames = 30) {
  const button = doc.getElementById && doc.getElementById('mateuDensityToggle')
  if (!button) {
    // the shell header may not be stamped yet when the shell arrives: try again on the next frames
    if (frames > 0 && typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(() => paintDensityToggle(doc, frames - 1))
    return
  }
  const offered = !!(densityShell && densityShell.densityToggle === true)
  button.hidden = !offered
  button.setAttribute('aria-pressed', appliedDensity !== 'default' ? 'true' : 'false')
  button.classList.toggle('mateu-density-on', appliedDensity !== 'default')
  const label = chromeText('compactView')
  if (button.getAttribute('title') !== label) button.setAttribute('title', label)
}

/** The shell arrived (loadMateuShell → syncAppExtras): applies its density and shows the switch. */
export function syncDensity(shell, doc = typeof document !== 'undefined' ? document : null) {
  densityShell = shell || null
  installDensityToggle(doc)
  return applyDensity(effectiveDensity(shell && shell.density, shell && shell.densityToggle, storedDensity()), doc)
}

/** The user flipped the switch: stores the choice (shared by every web renderer) and applies it. */
export function toggleDensity(doc = typeof document !== 'undefined' ? document : null) {
  if (!densityShell || densityShell.densityToggle !== true) return appliedDensity
  // the opposite of what is APPLIED (equal to afterDensityToggle while storage works; in private mode
  // nothing is stored, and the switch must still go both ways)
  const next = appliedDensity === 'default' ? 'compact' : 'default'
  const s = densityStorage()
  try { if (s) s.setItem(DENSITY_STORAGE_KEY, next) } catch (e) { /* private mode: applied for this page only */ }
  applyDensity(effectiveDensity(densityShell.density, true, next), doc)
  // the table on screen takes the new density now (the next projection reads appDensity())
  if (doc && doc.querySelectorAll) {
    doc.querySelectorAll('#mateuTable').forEach((t) => {
      // the listing's own density (a @Compact or inline-editable listing is 'grid' anyway)
      const base = t.getAttribute('data-base-display') || 'list'
      try { t.display = next === 'compact' ? 'grid' : base } catch (e) { /* not upgraded yet */ }
    })
  }
  return next
}

function installDensityToggle(doc) {
  if (!doc || doc.__mateuDensity || !doc.addEventListener) return
  doc.__mateuDensity = true
  doc.addEventListener('ojAction', (e) => {
    const t = e.target
    if (t && t.closest && t.closest('#mateuDensityToggle')) toggleDensity(doc)
  }, true)
  // another tab of the origin flipped it: follow (only while this app offers the switch)
  const win = doc.defaultView
  if (win && win.addEventListener) {
    win.addEventListener('storage', (e) => {
      if (e.key === DENSITY_STORAGE_KEY && densityShell && densityShell.densityToggle === true) {
        applyDensity(effectiveDensity(densityShell.density, true, e.newValue), doc)
      }
    })
  }
}
