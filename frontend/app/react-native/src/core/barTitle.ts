/**
 * Who owns the screen's title (RN-22): the Material top app bar names the DESTINATION — the screen
 * on view — not the app. The app's own name stays where it identifies the app: the drawer's header,
 * and the bar while no screen has named itself yet (the first load, a screen with no title).
 *
 * Once the bar shows the screen's title, the page body does not repeat it: a page header whose title
 * IS the bar's drops its title line (its subtitle, toolbar and the rest stay). A body title that says
 * something else (a section, a record named differently) is left alone.
 */

/** The text the top app bar shows: the screen's title, else the app's, else the hub's name for it. */
export function barTitleOf(screenTitle: string | null | undefined, appTitle?: string | null, uiName?: string | null): string {
  const screen = (screenTitle ?? '').trim();
  if (screen) return screen;
  return (appTitle ?? '').trim() || (uiName ?? '').trim() || 'Mateu';
}

const normal = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** What the one line of a phone's bar holds before it cuts with an ellipsis (360–390 dp). */
const BAR_ROOM = 26;

/** Whether a page header's title only repeats what the bar already says. No bar → never, and never
 *  for a title the bar cuts: the page is then the one place that says it whole. */
export function bodyRepeatsBar(bodyTitle: string | null | undefined, barTitle: string | null | undefined): boolean {
  if (!bodyTitle || !barTitle || barTitle.trim().length > BAR_ROOM) return false;
  return normal(bodyTitle) === normal(barTitle);
}

/**
 * The title of a pushed screen's back bar: what the screen calls itself once it says (its window
 * title — a record's name), else the label it was opened with. That label is only a guess from the
 * route: for a record it is the record's KEY ("01a2…-da795"), which is no title to show.
 */
export function backBarTitleOf(screenTitle: string | null | undefined, openedAs: string | null | undefined): string {
  return (screenTitle ?? '').trim() || (openedAs ?? '').trim();
}
