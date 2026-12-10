'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadMarkdownInWindow() {
  const filePath = path.join(__dirname, '..', 'src', 'renderer', 'markdown.js');
  const source = fs.readFileSync(filePath, 'utf8');
  const windowObj = {};
  const sandbox = { window: windowObj, globalThis: windowObj };
  vm.runInNewContext(source, sandbox, { filename: filePath });
  return windowObj.MarkdownRenderer;
}

const md = loadMarkdownInWindow();

test('MarkdownRenderer exposes render and escapeHtml on window', () => {
  assert.equal(typeof md.render, 'function');
  assert.equal(typeof md.escapeHtml, 'function');
  assert.equal(md.render(''), '');
  assert.equal(md.render(null), '');
  assert.equal(md.render(undefined), '');
});

test('renders headings (#, ##, ###)', () => {
  const html = md.render('# Title\n## Subtitle\n### Section');
  assert.match(html, /<p class="md-heading">Title<\/p>/);
  assert.match(html, /<p class="md-heading">Subtitle<\/p>/);
  assert.match(html, /<p class="md-heading">Section<\/p>/);
});

test('renders bold and italic while preserving snake_case', () => {
  const html = md.render('Use **bold**, __also bold__, *italic*, _also italic_, and my_var_name.');
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<strong>also bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<em>also italic<\/em>/);
  assert.ok(html.includes('my_var_name'), 'should preserve snake_case identifiers');
  assert.ok(!html.includes('<em>var</em>'), 'should not italicize middle of snake_case');
});

test('renders inline code without formatting inner markdown', () => {
  const html = md.render('Call `foo(**bar**)` to run.');
  assert.match(html, /<code>foo\(\*\*bar\*\*\)<\/code>/);
  assert.ok(!html.includes('<strong>bar</strong>'));
});

test('renders fenced code blocks with optional language and escapes HTML inside', () => {
  const input = '```js\nconst el = "<script>alert(1)</script>";\n```';
  const html = md.render(input);
  assert.match(html, /<pre class="md-pre" data-lang="js"><code>/);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('<script>'));

  const plainFence = md.render('```\nhello & world\n```');
  assert.match(plainFence, /<pre class="md-pre"><code>hello &amp; world<\/code><\/pre>/);
});

test('renders unordered and ordered lists', () => {
  const ul = md.render('- First **item**\n* Second `item`\n• Third item');
  assert.match(ul, /<ul class="md-list">/);
  assert.match(ul, /<li>First <strong>item<\/strong><\/li>/);
  assert.match(ul, /<li>Second <code>item<\/code><\/li>/);
  assert.match(ul, /<li>Third item<\/li>/);

  const ol = md.render('1. Step one\n2. Step two');
  assert.match(ol, /<ol class="md-list md-list--ordered">/);
  assert.match(ol, /<li>Step one<\/li><li>Step two<\/li>/);
});

test('renders blockquotes', () => {
  const html = md.render('> First line\n> Second **line**');
  assert.equal(
    html,
    '<blockquote class="md-quote">First line<br>Second <strong>line</strong></blockquote>'
  );
});

test('escapes XSS payloads including script tags, HTML injection, and javascript: links', () => {
  const payloads = [
    '<script>alert("xss")</script>',
    '<img src=x onerror="alert(1)">',
    '[click me](javascript:alert(1))',
    '<a href="javascript:alert(1)">link</a>',
    '```html"><script>alert(1)</script>\n<b>hi</b>\n```',
  ];

  for (const payload of payloads) {
    const html = md.render(payload);
    assert.ok(!/<script\b/i.test(html), `raw <script> leaked for: ${payload}`);
    assert.ok(!/<img\b/i.test(html), `raw <img> leaked for: ${payload}`);
    assert.ok(!/<a\b[^>]*href=/i.test(html), `raw <a> link leaked for: ${payload}`);
    assert.ok(!/onerror=/i.test(html) || html.includes('&lt;img'), `unescaped onerror for: ${payload}`);
  }

  const escaped = md.escapeHtml(`& < > " '`);
  assert.equal(escaped, '&amp; &lt; &gt; &quot; &#39;');
});
