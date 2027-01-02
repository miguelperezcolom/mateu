import React, { useContext } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';
import { notePlace, placeToRestore, restored } from '../core/pagePlace';

/** Which screen of the stack is being drawn ('' outside a stack). */
export const ScreenPlace = React.createContext('');

/** What a page's ScrollView takes so that Back finds it where it was left. */
export function usePagePlace(ref: React.RefObject<ScrollView | null>) {
  const key = useContext(ScreenPlace);
  return {
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { if (key) notePlace(key, e.nativeEvent.contentOffset.y); },
    onScrollBeginDrag: () => restored(key),
    // the content arrives after the screen does: the place is given once there is room for it
    onContentSizeChange: (_w: number, height: number) => {
      const y = placeToRestore(key);
      if (y > 0 && height > y) {
        ref.current?.scrollTo({ y, animated: false });
        restored(key);
      }
    },
  };
}
