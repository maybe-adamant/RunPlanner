// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createOpenTestApplication,
  renderPlannerForInteraction,
} from '@planner-test/fixtures/renderPlanner';

afterEach(cleanup);
const toggle = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;

function open(routeKey: string) {
  const application = createOpenTestApplication(routeKey);
  const view = renderPlannerForInteraction({ application });
  const project = () => view.application.store.getState().projectWorkspace.history!.present;
  return { ...view, project };
}

describe('Previous runs authoring', () => {
  it("toggles the route's Story and tool flags from a collapsed group", () => {
    const view = open('Underworld');
    const group = screen.getByText('Previous runs').closest('details')!;
    expect(group.open).toBe(false);
    fireEvent.click(toggle('Arachne not met in the last 3 runs'));
    fireEvent.click(toggle('Erebus Shovel'));
    expect(view.project().route.previousRuns).toEqual({
      forcedStoryRooms: ['F_Story01'],
      forcedToolPoints: { F: ['Shovel'] },
    });
    expect(group.querySelector('summary')?.textContent).toBe('Previous runs · 2 on');
    expect(screen.getAllByRole('row').map((row) => row.textContent)).toEqual([
      'ShovelPickaxe',
      'Erebus',
      'Oceanus',
      'Fields',
      'Tartarus',
    ]);
    fireEvent.click(toggle('Arachne not met in the last 3 runs'));
    fireEvent.click(toggle('Erebus Shovel'));
    expect(view.project().route).not.toHaveProperty('previousRuns');
  });

  it('shows Surface only its own biomes and no Story flag', () => {
    open('Surface');
    expect(screen.queryByText(/not met in the last/)).toBeNull();
    expect(toggle('Ephyra Pickaxe').checked).toBe(false);
    expect(screen.queryByRole('checkbox', { name: 'Erebus Shovel' })).toBeNull();
  });

  it('is absent on a brand-new profile', () => {
    open('FreshFile');
    expect(screen.queryByText('Previous runs')).toBeNull();
  });
});
