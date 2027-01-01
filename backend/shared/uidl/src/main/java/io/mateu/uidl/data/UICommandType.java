package io.mateu.uidl.data;

public enum UICommandType {
  CloseModal,
  SetWindowTitle,
  SetFavicon,
  NavigateTo,
  RunAction,
  AddContentToHead,
  AddContentToBody,
  PushStateToHistory,
  DispatchEvent,
  /** Marks the component as having unsaved changes, triggering a navigation-away confirmation. */
  MarkAsDirty,
  /** Clears the dirty state (e.g. after a successful save), suppressing the confirmation dialog. */
  MarkAsClean,
  /** Triggers a file download in the browser; data must be a {@link FileDownload} instance. */
  DownloadFile,
  /**
   * Announces a text to assistive technology through the page's live region (the Redwood {@code
   * announcement} slot); data must be an {@link Announcement}.
   */
  Announce,
  /**
   * Prints the current page with the browser's print dialog; the renderers' print stylesheet hides
   * the app chrome (navigation, toolbars, overlays). No data.
   */
  Print,
  /**
   * Changes a live header value ({@link HeaderValue}) on the app shell — in this tab and in the
   * other tabs of the same browser; data must be a {@link HeaderValue} (id + value).
   */
  UpdateHeaderValue,
  /**
   * The cells of a {@link MatrixGrid}'s batch edits a save stored, so the page stops sending them;
   * built by {@link MatrixEdits#accepted(io.mateu.uidl.interfaces.HttpRequest, String)}.
   */
  MatrixEditsAccepted,
  Focus
}
