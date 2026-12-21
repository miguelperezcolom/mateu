import { css } from 'lit'

/**
 * The tones of a page banner, for the strips drawn by `mateu-page` and `mateu-form-banners`: the
 * theme's semantic tint under the theme's own text colour, so they follow dark mode like the rest
 * of the page (they used to be fixed light pastels, glaring on a dark page). Themeable through `--mateu-banner-*`;
 * the last fallbacks are for a page with no Lumo theme loaded.
 */
export const bannerStyles = css`
    .page-banner {
        box-sizing: border-box;
        width: 100%;
        padding: var(--lumo-space-m, 1rem);
        border-radius: var(--lumo-border-radius-l, 12px);
        color: var(--mateu-banner-ink, var(--lumo-body-text-color, #1a1a1a));
    }
    .page-banner p { margin: 0; color: inherit; }
    .banner-close {
        flex-shrink: 0;
        padding: .25rem .4rem;
        border: none;
        background: transparent;
        color: inherit;
        cursor: pointer;
        font-size: var(--lumo-font-size-s, .875rem);
        line-height: 1;
    }
    .page-banner--info { background: var(--mateu-banner-info-bg, var(--lumo-primary-color-10pct, #e8f4fd)); }
    .page-banner--success { background: var(--mateu-banner-success-bg, var(--lumo-success-color-10pct, #eafaf1)); }
    .page-banner--warning { background: var(--mateu-banner-warning-bg, var(--lumo-warning-color-10pct, #fef9e7)); }
    .page-banner--danger { background: var(--mateu-banner-danger-bg, var(--lumo-error-color-10pct, #fdf2f2)); }
`
