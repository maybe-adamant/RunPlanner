// @vitest-environment jsdom

import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { renderPlannerForInteraction } from '@planner-test/fixtures/renderPlanner';
import type { WhatsNewEntry } from '@planner/workspace/whatsNew';

const entries: readonly WhatsNewEntry[] = [
  { version: '0.27.0', released: '2026-11-26', markdown: '## Maps\n\n- Maps zoom to 400%.' },
  { version: '0.26.4', markdown: '- Shops show Charon.' },
];

describe("What's new", () => {
  afterEach(cleanup);

  it('opens at launch on the unseen notes and closes', async () => {
    const view = renderPlannerForInteraction({
      startWithProject: false,
      whatsNew: { entries, unseen: [entries[0]!] },
    });
    const dialog = await screen.findByRole('dialog', { name: "What's new" });
    const heading = within(dialog).getByRole('heading', { name: /^0\.27\.0 / });
    expect(heading.querySelector('time')?.getAttribute('dateTime')).toBe('2026-11-26');
    expect(within(dialog).getByText('Maps zoom to 400%.')).toBeTruthy();
    expect(within(dialog).queryByRole('heading', { name: '0.26.4' })).toBeNull();
    await view.user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: "What's new" })).toBeNull();
  });

  it('opens every release from About when nothing is unseen', async () => {
    const view = renderPlannerForInteraction({
      startWithProject: false,
      whatsNew: { entries, unseen: [] },
    });
    expect(screen.queryByRole('dialog', { name: "What's new" })).toBeNull();
    await view.user.click(screen.getByRole('button', { name: 'About' }));
    await view.user.click(await screen.findByRole('button', { name: "What's new" }));
    const dialog = await screen.findByRole('dialog', { name: "What's new" });
    expect(within(dialog).getByRole('heading', { name: /^0\.27\.0 / })).toBeTruthy();
    const undated = within(dialog).getByRole('heading', { name: '0.26.4' });
    expect(undated.querySelector('time')).toBeNull();
  });

  it('offers no link without notes', async () => {
    const view = renderPlannerForInteraction({
      startWithProject: false,
      whatsNew: { entries: [], unseen: [] },
    });
    await view.user.click(screen.getByRole('button', { name: 'About' }));
    await screen.findByLabelText('About Run Planner');
    expect(screen.queryByRole('button', { name: "What's new" })).toBeNull();
  });
});
