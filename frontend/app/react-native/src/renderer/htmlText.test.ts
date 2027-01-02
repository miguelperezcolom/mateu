import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlToMarkdown, stripHtml } from './htmlText.ts';
import { inlineSpans } from './markdownInline.ts';

test('tags are removed until none is left, even when removing one splices another', () => {
  assert.equal(stripHtml('<scr<b>ipt>alert(1)</scr</b>ipt>'), 'alert(1)');
  assert.equal(stripHtml('a <<b>i>b'), 'a b');
});

test('block tags become line breaks and entities are decoded once', () => {
  assert.equal(stripHtml('<p>one</p><p>two &amp;lt; three</p>'), 'one\ntwo &lt; three');
  assert.equal(stripHtml('x &lt;tag&gt; y'), 'x <tag> y');
  assert.equal(stripHtml('<ul><li>a</li><li>b</li></ul>'), '• a\n• b');
});

test('HTML as the Markdown that draws its structure; no tag survives', () => {
  assert.equal(htmlToMarkdown('<h2>Rooms</h2><p>Sea <strong>view</strong>, <em>quiet</em>.</p><ul><li>Wi-Fi</li><li>Pool</li></ul>'), '## Rooms\n\nSea **view**, *quiet*.\n\n- Wi-Fi\n- Pool');
  assert.equal(htmlToMarkdown('<p>See <a href="https://mateu.io">the docs</a><br>now</p>'), 'See [the docs](https://mateu.io)  \nnow');
  assert.equal(htmlToMarkdown('<blockquote>Quiet</blockquote>'), '> Quiet');
  assert.equal(htmlToMarkdown('<scr<b>ipt>alert(1)</script>x'), 'alert(1)x');
});

test('what only looks like a tag in a text is shown', () => {
  assert.equal(stripHtml('<p>a List<String> here</p>'), 'a List<String> here');
  assert.equal(htmlToMarkdown('<b>Map<K></b>'), '**Map<K>**');
});

test("the signs of Markdown in an HTML text stay as written", () => {
  assert.equal(htmlToMarkdown('<p>2 * 3 * 4 and [1] and snake_case_name</p>'), '2 \\* 3 \\* 4 and \\[1\\] and snake\\_case\\_name');
  assert.deepEqual(inlineSpans(htmlToMarkdown('<p>2 * 3 * 4</p>')), [{ kind: 'text', text: '2 * 3 * 4' }]);
  assert.equal(htmlToMarkdown('<code>a_b*c</code>'), '`a_b*c`');
});

test('spaces inside bold go outside it, and scripts and styles say nothing', () => {
  assert.equal(htmlToMarkdown('<p><b>Total: </b>3<script>x()</script><style>p{}</style></p>'), '**Total:** 3');
});

test('links: only what a phone may open, or a route of the app', () => {
  const spans = inlineSpans(htmlToMarkdown('<a href="javascript:alert(1)">x</a> <a href="https://mateu.io/a_(b)">y</a> <a href="/rooms">z</a>'), true);
  assert.deepEqual(spans.filter((s) => s.kind !== 'text'), [{ kind: 'link', text: 'y', url: 'https://mateu.io/a_%28b%29' }, { kind: 'route', text: 'z', route: '/rooms' }]);
  assert.ok(spans.every((s) => !('url' in s) || !s.url.startsWith('javascript')));
});

test('numbered and named entities are drawn', () => {
  assert.equal(stripHtml('<p>&quot;caf&#233;&#x21;&quot;</p>'), '"café!"');
});
