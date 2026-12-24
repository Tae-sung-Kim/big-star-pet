// Tiny markdown for answers (SPEC 5-6): ```code blocks```, `inline code`, **bold**. Everything else is escaped text.

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (t: string): string => t.replace(/[&<>"']/g, (c) => ESC[c] ?? c);

const COPY_BUTTON = '<button type="button" class="copy-code">복사</button>';

const inlineCode = (s: string): string => s.replace(/`([^`\n]+)`/g, '<code>$1</code>');

/** Returns safe HTML: every piece of input text is escaped before any tag is added. */
export function renderMarkdown(text: string): string {
  return text
    .split(/```(?:[\w+#.-]*\n)?/)
    .map((part, i) => {
      if (i % 2 === 1) return `<div class="code">${COPY_BUTTON}<pre>${escapeHtml(part.replace(/\n$/, ''))}</pre></div>`;
      // one pass, so ** inside `code` stays as typed
      return escapeHtml(part).replace(/`[^`\n]+`|\*\*([^*\n]+)\*\*/g, (m, bold?: string) =>
        bold ? `<b>${inlineCode(bold)}</b>` : inlineCode(m),
      );
    })
    .join('');
}
