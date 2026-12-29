// <explorer-code-view path="…" language="java">: a source file in colour, with a Copy button.
// The colours follow the theme it is drawn on: a light text around it means a dark page.
const HLJS = '/webjars/highlightjs/11.11.1/highlight.min.js';

let library;
const loadLibrary = () => (library ??= new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = HLJS;
  script.onload = () => resolve(window.hljs);
  script.onerror = () => { library = undefined; reject(new Error('highlight.js did not load')); };
  document.head.append(script);
}));

const STYLE = `
  :host { --c: #24292f; --bg: #f6f8fa; --line: #d0d7de; --comment: #57606a; --keyword: #cf222e; --string: #0a3069;
          --number: #0550ae; --title: #8250df; --meta: #953800; --type: #0550ae; color: var(--c); }
  :host([dark]) { --c: #e6edf3; --bg: #161b22; --line: #30363d; --comment: #9198a1; --keyword: #ff7b72; --string: #a5d6ff;
          --number: #79c0ff; --title: #d2a8ff; --meta: #ffa657; --type: #79c0ff; }
  figure { margin: 0; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); overflow: hidden; }
  figcaption { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .5rem 1rem;
          border-bottom: 1px solid var(--line); font: .8125rem/1.4 ui-monospace, Menlo, Consolas, monospace; color: var(--comment); }
  figcaption span { overflow-wrap: anywhere; }
  button { flex: none; white-space: nowrap; font: inherit; color: var(--c); background: none; border: 1px solid var(--line); border-radius: 6px;
          padding: .25rem .75rem; cursor: pointer; }
  button:focus-visible, pre:focus-visible { outline: 2px solid var(--number); outline-offset: -2px; }
  pre { margin: 0; padding: 1rem; overflow-x: auto; tab-size: 4;
          font: .8125rem/1.6 ui-monospace, Menlo, Consolas, monospace; }
  .hljs-comment, .hljs-quote { color: var(--comment); font-style: italic; }
  .hljs-keyword, .hljs-literal, .hljs-variable.language_ { color: var(--keyword); }
  .hljs-string, .hljs-regexp { color: var(--string); }
  .hljs-number, .hljs-attr, .hljs-symbol, .hljs-bullet { color: var(--number); }
  .hljs-title, .hljs-section { color: var(--title); }
  .hljs-meta, .hljs-decorator { color: var(--meta); }
  .hljs-type, .hljs-built_in, .hljs-title.class_ { color: var(--type); }
  .hljs-meta .hljs-string { color: var(--string); }
`;

class ExplorerCodeView extends HTMLElement {
  static observedAttributes = ['path', 'source', 'language'];

  connectedCallback() {
    // Mateu 3.8: a drawer that pushes the page pads <mateu-ui>, 100% wide, which made it wider than the window
    const root = document.querySelector('mateu-ui');
    if (root) root.style.boxSizing = 'border-box';
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.themeWatch = new MutationObserver(() => this.followTheme());
    this.themeWatch.observe(document.documentElement, { attributes: true });
    this.followTheme();
    this.draw();
  }

  disconnectedCallback() { this.themeWatch?.disconnect(); }

  attributeChangedCallback(name, before, now) { if (before !== now && this.shadowRoot) this.draw(); }

  followTheme() {
    const [r, g, b] = (getComputedStyle(this.parentElement ?? document.body).color.match(/[\d.]+/g) ?? [0, 0, 0]).map(Number);
    this.toggleAttribute('dark', 0.299 * r + 0.587 * g + 0.114 * b > 140);
  }

  async draw() {
    const path = this.getAttribute('path');
    const language = this.getAttribute('language');
    const source = this.getAttribute('source') || path; // `path` is what is shown
    if (!path) return;
    let text;
    try {
      const answer = await fetch('/explorer-api/source?path=' + encodeURIComponent(source));
      if (!answer.ok) throw new Error(String(answer.status));
      text = (await answer.text()).trimEnd();
    } catch {
      text = `// ${path} could not be read`;
    }
    const hljs = await loadLibrary().catch(() => null);
    if (source !== (this.getAttribute('source') || this.getAttribute('path'))) return; // another file was asked for meanwhile

    const style = document.createElement('style');
    style.textContent = STYLE;
    const figure = document.createElement('figure');
    const caption = document.createElement('figcaption');
    const name = document.createElement('span');
    name.textContent = path;
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = 'Copy';
    copy.setAttribute('aria-live', 'polite');
    copy.onclick = async () => {
      const done = await navigator.clipboard.writeText(text).then(() => true, () => false);
      copy.textContent = done ? 'Copied' : 'Could not copy';
      setTimeout(() => { copy.textContent = 'Copy'; }, 2000);
    };
    caption.append(name, copy);
    const pre = document.createElement('pre');
    pre.tabIndex = 0; // a long line scrolls with the keyboard too
    const code = document.createElement('code');
    if (hljs?.getLanguage(language)) code.innerHTML = hljs.highlight(text, { language }).value; // escaped by the library
    else code.textContent = text;
    pre.append(code);
    figure.append(caption, pre);
    this.shadowRoot.replaceChildren(style, figure);
  }
}

if (!customElements.get('explorer-code-view')) customElements.define('explorer-code-view', ExplorerCodeView);
