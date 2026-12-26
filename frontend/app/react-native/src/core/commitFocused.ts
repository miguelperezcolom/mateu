/**
 * Asks the control being typed in for what it holds. Most commit each key, but some (a date picker,
 * a step input, a money or matrix cell) hand their value over when they lose the focus: they lose it
 * and get it back, so whoever asks next — "is there anything unsaved?" — hears about it and the
 * user goes on typing where they were. In a browser only (`document`); elsewhere it does nothing.
 */
export async function commitFocused(): Promise<void> {
  if (typeof document === 'undefined') return;
  const focused = document.activeElement as HTMLElement | null;
  if (!focused || focused === document.body || !isEditor(focused)) return;
  focused.blur();
  // a web component commits a moment after losing the focus
  await new Promise((done) => setTimeout(done, 0));
  if (focused.isConnected) focused.focus({ preventScroll: true });
}

/** The control itself, or a web component drawing one (its focused input is in its shadow root). */
function isEditor(host: HTMLElement): boolean {
  let el: Element | null = host;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return !!el?.matches('input, textarea, select, [contenteditable="true"], [role="textbox"], [role="spinbutton"], [role="combobox"]');
}
