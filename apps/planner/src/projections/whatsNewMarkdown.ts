/** The What's new subset of Markdown: headings, bullets, paragraphs and inline emphasis. */
export type WhatsNewInline =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'strong'; readonly text: string }
  | { readonly kind: 'emphasis'; readonly text: string }
  | { readonly kind: 'code'; readonly text: string };

export type WhatsNewBlock =
  | { readonly kind: 'heading'; readonly content: readonly WhatsNewInline[] }
  | { readonly kind: 'list'; readonly items: readonly (readonly WhatsNewInline[])[] }
  | { readonly kind: 'paragraph'; readonly content: readonly WhatsNewInline[] };

const INLINE = /\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*|_(.+?)_|`(.+?)`/g;

export function parseWhatsNewInline(text: string): readonly WhatsNewInline[] {
  const parts: WhatsNewInline[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > last) parts.push({ kind: 'text', text: text.slice(last, match.index) });
    const [, strong, strongAlt, emphasis, emphasisAlt, code] = match;
    if (strong !== undefined || strongAlt !== undefined) {
      parts.push({ kind: 'strong', text: (strong ?? strongAlt)! });
    } else if (emphasis !== undefined || emphasisAlt !== undefined) {
      parts.push({ kind: 'emphasis', text: (emphasis ?? emphasisAlt)! });
    } else {
      parts.push({ kind: 'code', text: code! });
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) });
  return parts;
}

/** Text is kept as text: anything outside the subset reads as a paragraph. */
export function parseWhatsNewMarkdown(markdown: string): readonly WhatsNewBlock[] {
  const blocks: WhatsNewBlock[] = [];
  let items: (readonly WhatsNewInline[])[] | undefined;
  let paragraph: string[] | undefined;
  const flush = () => {
    if (items !== undefined) blocks.push({ kind: 'list', items });
    if (paragraph !== undefined)
      blocks.push({ kind: 'paragraph', content: parseWhatsNewInline(paragraph.join(' ')) });
    items = undefined;
    paragraph = undefined;
  };
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    const bullet = /^[-*+]\s+(.*)$/.exec(line);
    if (line === '') {
      flush();
    } else if (heading !== null) {
      flush();
      blocks.push({ kind: 'heading', content: parseWhatsNewInline(heading[1]!) });
    } else if (bullet !== null) {
      if (paragraph !== undefined) flush();
      (items ??= []).push(parseWhatsNewInline(bullet[1]!));
    } else if (items !== undefined && /^\s/.test(raw)) {
      // An indented line continues the bullet above it.
      const previous = items.pop()!;
      items.push([...previous, { kind: 'text', text: ' ' }, ...parseWhatsNewInline(line)]);
    } else {
      if (items !== undefined) flush();
      (paragraph ??= []).push(line);
    }
  }
  flush();
  return blocks;
}
