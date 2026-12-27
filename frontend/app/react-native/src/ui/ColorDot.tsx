import React from 'react';
import { View } from 'react-native';
import { solidColor } from '../theme';

/** An author's colour as a small round dot beside a title; decoration only, so hidden from screen
 *  readers. Nothing without a readable colour. */
export function ColorDot({ color }: { color?: string | null }) {
  const fill = solidColor(color);
  if (!fill) return null;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: fill }} />
  );
}
