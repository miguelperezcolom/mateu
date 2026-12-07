import { useEffect, useMemo, useRef, useState } from 'react';
import type { CollectionMemory } from '../core/collectionMemory';
import { searchLevelSiblings, type PageFetchDeps } from '../core/collectionPages';
import {
  levelKeyOf, levelSwitcherEntries, switcherHasChoices, switchTarget,
  type LevelRecents, type SwitchLevel, type SwitcherEntry, type SwitcherOption,
} from '../core/levelSwitcher';

/** How long the typing has to pause before the collection's own search is asked. */
export const LEVEL_SEARCH_DELAY_MS = 300;

/**
 * The state of one trail level's switcher (navigation in depth §7, core/levelSwitcher), shared by
 * the phone's switcher and the React web renderers' (no react-native import here): the lines to show
 * — the server's siblings, the rows of the collection the level's record was reached from, the
 * level's recent records —, the text typed (filters at once; after a pause the collection's own
 * search is asked for it), and where a pick goes.
 */
export function useLevelSwitcher(p: {
  trail: SwitchLevel[];
  index: number;
  memory: CollectionMemory;
  recents: LevelRecents;
  /** The I/O of the collection's search (asked lazily: only when there is text to search). */
  deps: () => PageFetchDeps;
  open: boolean;
}): {
  entries: SwitcherEntry[];
  hasChoices: boolean;
  query: string;
  setQuery: (q: string) => void;
  /** Where picking `entry` goes (switchTarget), or null: it is the record on screen. */
  targetOf: (entry: SwitcherEntry) => string | null;
} {
  const level = p.trail[p.index];
  const levelRoute = level?.route ?? '';
  const [query, setQueryState] = useState('');
  const [searched, setSearched] = useState<SwitcherOption[] | null>(null);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // re-read when opened (a list shown meanwhile may have remembered more)
  const remembered = useMemo(() => (levelRoute ? p.memory.recordIn(levelRoute) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [levelRoute, p.memory, p.open]);
  const recents = useMemo(() => (level ? p.recents.of(levelKeyOf(p.trail, p.index)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [levelRoute, p.index, p.recents, p.open]);
  const searchable = !!remembered?.replay;

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!p.open) {
      clearTimeout(timer.current);
      seq.current++;
      setQueryState('');
      setSearched(null);
    }
  }, [p.open]);

  const setQuery = (q: string) => {
    setQueryState(q);
    setSearched(null);
    clearTimeout(timer.current);
    const text = q.trim();
    const at = remembered;
    if (!text || !at?.replay) return;
    const mine = ++seq.current;
    timer.current = setTimeout(() => {
      searchLevelSiblings(at, levelRoute, text, p.deps())
        .then((answer) => { if (mine === seq.current && answer) setSearched(answer); })
        .catch((err) => console.warn('mateu: the collection could not be searched for the switcher', err));
    }, LEVEL_SEARCH_DELAY_MS);
  };

  const entries = level
    ? levelSwitcherEntries({ trail: p.trail, index: p.index, page: remembered?.page, recents, query, searched })
    : [];
  return {
    entries,
    hasChoices: !!level && switcherHasChoices(entries, searchable),
    query,
    setQuery,
    targetOf: (entry) => (entry.current ? null : switchTarget(p.trail, p.index, entry.route)),
  };
}
