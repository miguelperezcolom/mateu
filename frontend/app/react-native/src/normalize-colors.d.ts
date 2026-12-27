// React Native's own colour parser ships no types.
declare module '@react-native/normalize-colors' {
  /** Any CSS colour → 0xRRGGBBAA; anything else → null. */
  const normalizeColor: (color: string) => number | null;
  export default normalizeColor;
}
