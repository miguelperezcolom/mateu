/** An infinite listing on a phone: what an answer's page adds to the rows on screen, and when the end is reached. */
type Envelope = { page?: { content?: unknown[]; pageNumber?: number } } & Record<string, unknown>;

/** The listing's data after `next` answered: page 0 starts over; a later one goes under the rows. */
export function appendRowsPage(previous: unknown, next: unknown): unknown {
  const before = (previous as Envelope | null | undefined)?.page;
  const after = (next as Envelope | null | undefined)?.page;
  if (!before || !after) return next;
  const number = Number(after.pageNumber ?? 0);
  if (number === 0) return next;
  // a page already there (an answer that came twice)
  if (number <= Number(before.pageNumber ?? 0)) return previous;
  return { ...(next as Envelope), page: { ...after, content: [...(before.content ?? []), ...(after.content ?? [])] } };
}

export function isNearEnd(e: { layoutMeasurement: { height: number }; contentOffset: { y: number }; contentSize: { height: number } }): boolean {
  return e.contentSize.height - e.contentOffset.y - e.layoutMeasurement.height < 200;
}
