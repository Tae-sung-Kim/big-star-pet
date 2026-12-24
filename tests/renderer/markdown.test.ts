import { describe, expect, it } from 'vitest';
import { escapeHtml, renderMarkdown } from '../../src/renderer/chat/markdown';

describe('escapeHtml', () => {
  it('escapes the five HTML characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});

describe('renderMarkdown', () => {
  it('neutralizes script tags and attributes', () => {
    const html = renderMarkdown('hi <script>alert(1)</script> <img src=x onerror=alert(1)>');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('renders code blocks with a copy button, escaped and without the language tag', () => {
    const html = renderMarkdown('before\n```ts\nconst a = 1 < 2;\n```\nafter');
    expect(html).toBe(
      'before\n<div class="code"><button type="button" class="copy-code">복사</button><pre>const a = 1 &lt; 2;</pre></div>after',
    );
  });

  it('keeps markdown inside code blocks literal', () => {
    expect(renderMarkdown('```\n**not bold** `x`\n```')).toContain('<pre>**not bold** `x`</pre>');
  });

  it('renders inline code and bold', () => {
    expect(renderMarkdown('use `pnpm test` **now**')).toBe('use <code>pnpm test</code> <b>now</b>');
  });

  it('keeps ** inside inline code, code inside bold, and drops names like c++', () => {
    expect(renderMarkdown('`{**a, **b}`')).toBe('<code>{**a, **b}</code>');
    expect(renderMarkdown('**use `x`**')).toBe('<b>use <code>x</code></b>');
    expect(renderMarkdown('```c++\nint a;\n```')).toContain('<pre>int a;</pre>');
  });

  it('escapes inside inline code and bold', () => {
    expect(renderMarkdown('`<b>` **<i>**')).toBe('<code>&lt;b&gt;</code> <b>&lt;i&gt;</b>');
  });

  it('leaves everything else as escaped text (newlines kept)', () => {
    expect(renderMarkdown('# title\n- item\n[a](b)')).toBe('# title\n- item\n[a](b)');
  });

  it('handles an unclosed code block', () => {
    expect(renderMarkdown('x\n```\ncode')).toBe(
      'x\n<div class="code"><button type="button" class="copy-code">복사</button><pre>code</pre></div>',
    );
  });
});
