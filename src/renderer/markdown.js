/* Lightweight, XSS-safe Markdown renderer for the floating AI explainer card.
 * Supports: fenced code blocks, inline code, bold, italic, bullet & numbered lists,
 * blockquotes, and paragraphs. All raw HTML is escaped before formatting.
 */
(function (root) {
  'use strict';

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderInline(text) {
    const codeSpans = [];
    // Protect inline code spans first so markdown symbols inside them aren't formatted.
    let processed = text.replace(/`([^`\n]+)`/g, function (_, code) {
      const idx = codeSpans.length;
      codeSpans.push('<code>' + escapeHtml(code) + '</code>');
      return '\u0000CODE' + idx + '\u0000';
    });

    processed = escapeHtml(processed);

    // Bold (**text** or __text__)
    processed = processed.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
    processed = processed.replace(/__([^_\n]+?)__/g, '<strong>$1</strong>');

    // Italic (*text* or _text_) — avoid matching snake_case identifiers
    processed = processed.replace(/(^|[^\w*])\*([^*\n]+?)\*(?!\w)/g, '$1<em>$2</em>');
    processed = processed.replace(/(^|[^\w_])_([^_\n]+?)_(?!\w)/g, '$1<em>$2</em>');

    // Restore inline code spans
    processed = processed.replace(/\u0000CODE(\d+)\u0000/g, function (_, idx) {
      return codeSpans[Number(idx)] || '';
    });

    return processed;
  }

  function renderMarkdown(input) {
    if (!input) return '';

    const normalized = String(input).replace(/\r\n?/g, '\n');
    const lines = normalized.split('\n');
    const out = [];

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];

      // Fenced code block (```lang ... ```)
      const fenceMatch = line.match(/^\s*```(.*)$/);
      if (fenceMatch) {
        const rawInfo = fenceMatch[1].trim();
        const langMatch = rawInfo.match(/^([a-zA-Z0-9_+-]+)/);
        const lang = langMatch ? escapeHtml(langMatch[1]) : '';
        const codeLines = [];
        i += 1;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i += 1;
        }
        // Skip closing fence if present
        if (i < lines.length && /^\s*```\s*$/.test(lines[i])) {
          i += 1;
        }
        const langAttr = lang ? ' data-lang="' + lang + '"' : '';
        out.push(
          '<pre class="md-pre"' +
            langAttr +
            '><code>' +
            escapeHtml(codeLines.join('\n')) +
            '</code></pre>'
        );
        continue;
      }

      // Blank line
      if (/^\s*$/.test(line)) {
        i += 1;
        continue;
      }

      // Heading (# .. ###) -> rendered as clean subheading without oversized display jump
      const headingMatch = line.match(/^\s{0,3}(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        out.push('<p class="md-heading">' + renderInline(headingMatch[2].trim()) + '</p>');
        i += 1;
        continue;
      }

      // Unordered list (- item or * item)
      if (/^\s*[-*•]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
          items.push('<li>' + renderInline(lines[i].replace(/^\s*[-*•]\s+/, '').trim()) + '</li>');
          i += 1;
        }
        out.push('<ul class="md-list">' + items.join('') + '</ul>');
        continue;
      }

      // Ordered list (1. item)
      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push('<li>' + renderInline(lines[i].replace(/^\s*\d+\.\s+/, '').trim()) + '</li>');
          i += 1;
        }
        out.push('<ol class="md-list md-list--ordered">' + items.join('') + '</ol>');
        continue;
      }

      // Blockquote (> quote)
      if (/^\s*>\s?/.test(line)) {
        const quoteLines = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quoteLines.push(renderInline(lines[i].replace(/^\s*>\s?/, '')));
          i += 1;
        }
        out.push('<blockquote class="md-quote">' + quoteLines.join('<br>') + '</blockquote>');
        continue;
      }

      // Paragraph: collect contiguous plain lines
      const paraLines = [];
      while (
        i < lines.length &&
        !/^\s*$/.test(lines[i]) &&
        !/^\s*```/.test(lines[i]) &&
        !/^\s{0,3}#{1,3}\s+/.test(lines[i]) &&
        !/^\s*[-*•]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i]) &&
        !/^\s*>\s?/.test(lines[i])
      ) {
        paraLines.push(renderInline(lines[i]));
        i += 1;
      }
      if (paraLines.length > 0) {
        out.push('<p>' + paraLines.join('<br>') + '</p>');
      } else {
        i += 1;
      }
    }

    return out.join('');
  }

  const api = {
    render: renderMarkdown,
    escapeHtml: escapeHtml
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MarkdownRenderer = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
