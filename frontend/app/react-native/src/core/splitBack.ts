/**
 * The way back of a `@SplitCrud` on a phone, which shows one pane at a time: a record (a deep link,
 * or a row opened in place) has a button to its list. A record opened as a screen pushed over the
 * list already has the app's Back, which returns to the same place of it.
 */
import { splitListOf } from '../../../../web/monorepo/libs/mateu/src/mateu/ui/infra/ui/splitRecord.ts';

export function splitBackOf(
  lists: ReadonlyMap<string, { serverSideType: string }>,
  route: string,
  hasBack: boolean,
): { route: string; serverSideType: string } | null {
  if (hasBack) return null;
  const split = splitListOf(lists, route);
  return split?.record ? { route: split.route, serverSideType: split.list.serverSideType } : null;
}
