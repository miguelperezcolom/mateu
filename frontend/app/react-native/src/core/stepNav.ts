/** The steps a guided process's Previous / Next go to; null for any other tab strip. */
export function stepNavOf(id: unknown, selected: number, count: number): { previous: number | null; next: number | null } | null {
  if (id !== 'guided-process' || count < 2) return null;
  return { previous: selected > 0 ? selected - 1 : null, next: selected < count - 1 ? selected + 1 : null };
}
