import { describe, expect, it } from 'vitest';

import { parseWhatsNewMarkdown } from '@planner/projections/whatsNewMarkdown';

describe("What's new Markdown", () => {
  it('reads headings, bullets with continuation lines, paragraphs and inline emphasis', () => {
    expect(
      parseWhatsNewMarkdown(
        '## Maps\n\n- Zoom to **400%**\n  on every map.\n* Doors give *way*.\n\nA `plain` note.',
      ),
    ).toEqual([
      { kind: 'heading', content: [{ kind: 'text', text: 'Maps' }] },
      {
        kind: 'list',
        items: [
          [
            { kind: 'text', text: 'Zoom to ' },
            { kind: 'strong', text: '400%' },
            { kind: 'text', text: ' ' },
            { kind: 'text', text: 'on every map.' },
          ],
          [
            { kind: 'text', text: 'Doors give ' },
            { kind: 'emphasis', text: 'way' },
            { kind: 'text', text: '.' },
          ],
        ],
      },
      {
        kind: 'paragraph',
        content: [
          { kind: 'text', text: 'A ' },
          { kind: 'code', text: 'plain' },
          { kind: 'text', text: ' note.' },
        ],
      },
    ]);
  });

  it('keeps raw HTML as text', () => {
    expect(parseWhatsNewMarkdown('<img src=x onerror=alert(1)>')).toEqual([
      { kind: 'paragraph', content: [{ kind: 'text', text: '<img src=x onerror=alert(1)>' }] },
    ]);
  });
});
