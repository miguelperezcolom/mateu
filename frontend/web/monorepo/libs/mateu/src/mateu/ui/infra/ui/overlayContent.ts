/**
 * What a drawer or a dialog says to the page it holds: it is the frame already, so sections draw no
 * border, a page with no title of its own keeps no room for one, and the form's buttons end the line
 * as the overlay's own footer does.
 */
export const OVERLAY_CONTENT_STYLE = '--mateu-section-border: none; --mateu-empty-header-space: 0;'
    + ' --mateu-form-buttons-justify: flex-end; display: block; width: 100%;'
