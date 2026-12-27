/**
 * The parts of a page (a MasterDetailView's `@DetailPart`s) travel as toolbar buttons that show one of
 * them: they are drawn as tabs under the title, the primary one being the part on view (there may be
 * none). The rest of the toolbar are the page's actions. Same rule as the web's isSectionButton.
 */
export const isSectionButton = (button: { actionId?: unknown } | null | undefined): boolean =>
  typeof button?.actionId === 'string' && button.actionId.startsWith('__md_pick:');

export function splitSections<T extends { actionId?: unknown; buttonStyle?: unknown }>(toolbar: readonly T[]): { sections: T[]; selected: number; rest: T[] } {
  const sections = toolbar.filter(isSectionButton);
  return { sections, selected: sections.findIndex((b) => b.buttonStyle === 'primary'), rest: toolbar.filter((b) => !isSectionButton(b)) };
}
