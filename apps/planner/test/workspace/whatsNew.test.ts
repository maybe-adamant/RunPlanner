import { describe, expect, it } from 'vitest';

import {
  openWhatsNew,
  whatsNewEntries,
  type WhatsNewSeen,
  type WhatsNewSeenPreference,
} from '@planner/workspace/whatsNew';

const files = {
  '../../whats-new/0.26.9.md': '- Older.\n',
  '../../whats-new/0.27.0.md': '- Current.\n',
  '../../whats-new/0.26.10.md': '- Skipped.\n',
  '../../whats-new/0.28.0.md': '- Future.\n',
  '../../whats-new/UNRELEASED.md': '- Coming.\n',
  '../../whats-new/notes.md': '- Not a version.\n',
};

function preference(seen: WhatsNewSeen) {
  const written: string[] = [];
  const value: WhatsNewSeenPreference = {
    read: () => seen,
    write: (version) => written.push(version),
  };
  return { value, written };
}

const versions = (entries: readonly { readonly version?: string }[]) =>
  entries.map((entry) => entry.version ?? 'unreleased');

describe("What's new entries", () => {
  it('orders released versions newest first and leads with unreleased notes only when asked', () => {
    expect(versions(whatsNewEntries(files, { includeUnreleased: false }))).toEqual([
      '0.28.0',
      '0.27.0',
      '0.26.10',
      '0.26.9',
    ]);
    expect(versions(whatsNewEntries(files, { includeUnreleased: true }))[0]).toBe('unreleased');
    expect(
      whatsNewEntries({ '../../whats-new/UNRELEASED.md': '\n' }, { includeUnreleased: true }),
    ).toEqual([]);
  });
});

describe("What's new release dates", () => {
  it('reads a stamped release date off the notes and leaves undated releases and unreleased notes without one', () => {
    const entries = whatsNewEntries(
      {
        '../../whats-new/0.27.0.md': '<!-- released: 2026-11-26 -->\n\n## Maps\n\n- Zoom.\n',
        '../../whats-new/0.26.4.md': '- Undated.\n',
        '../../whats-new/0.26.3.md': '<!-- released: 2026-10-01 -->\n\n',
        '../../whats-new/UNRELEASED.md': '- Coming.\n',
      },
      { includeUnreleased: true },
    );
    expect(entries).toEqual([
      { markdown: '- Coming.' },
      { version: '0.27.0', released: '2026-11-26', markdown: '## Maps\n\n- Zoom.' },
      { version: '0.26.4', markdown: '- Undated.' },
    ]);
  });
});

describe("What's new at launch", () => {
  const entries = whatsNewEntries(files, { includeUnreleased: false });

  it('shows nothing on a first install and records the current version', () => {
    const { value, written } = preference({ kind: 'unrecorded', earlierUse: false });
    const whatsNew = openWhatsNew({ version: '0.27.0', entries, preference: value });
    expect(whatsNew.unseen).toEqual([]);
    expect(whatsNew.entries).toBe(entries);
    expect(written).toEqual(['0.27.0']);
  });

  it('shows every version after the last one seen up to the current one, newest first', () => {
    const { value, written } = preference({ kind: 'seen', version: '0.26.9' });
    const whatsNew = openWhatsNew({ version: '0.27.0', entries, preference: value });
    expect(versions(whatsNew.unseen)).toEqual(['0.27.0', '0.26.10']);
    expect(written).toEqual(['0.27.0']);
  });

  it('shows nothing once the current version was seen', () => {
    const { value } = preference({ kind: 'seen', version: '0.27.0' });
    expect(openWhatsNew({ version: '0.27.0', entries, preference: value }).unseen).toEqual([]);
  });

  it('shows the current notes to an app that ran before it recorded a seen version', () => {
    const { value } = preference({ kind: 'unrecorded', earlierUse: true });
    expect(
      versions(openWhatsNew({ version: '0.27.0', entries, preference: value }).unseen),
    ).toEqual(['0.27.0']);
  });

  it('neither shows nor records in a build without a release version', () => {
    const { value, written } = preference({ kind: 'seen', version: '0.26.9' });
    const whatsNew = openWhatsNew({ version: 'Development', entries, preference: value });
    expect(whatsNew.unseen).toEqual([]);
    expect(whatsNew.entries).toBe(entries);
    expect(written).toEqual([]);
  });
});
