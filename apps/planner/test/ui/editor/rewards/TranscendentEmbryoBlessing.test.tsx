// @vitest-environment jsdom

import type { AuthoredTranscendentEmbryoOutcome } from '@run-planner/engine/authored-project';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApplication } from '@planner/composition/createApplication';
import { TranscendentEmbryoBlessingLauncher } from '@planner/ui/editor/rewards/TranscendentEmbryoBlessing';
import {
  embryoBlessingPick,
  embryoLauncher,
  revelation,
} from '@planner-test/support/transcendent-embryo';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderLauncher(value: AuthoredTranscendentEmbryoOutcome | undefined) {
  const application = createApplication();
  const onSave = vi.fn();
  const load = vi.fn(embryoBlessingPick);
  render(
    <Provider store={application.store}>
      <TranscendentEmbryoBlessingLauncher
        launcher={embryoLauncher(value?.blessingKey)}
        load={load}
        onSave={onSave}
        presentation="row"
        target={{
          id: 'embryo',
          'data-semantic-owner': 'embryo',
          'data-has-findings': false,
          'aria-description': undefined,
        }}
        value={value}
      />
    </Provider>,
  );
  return { application, load, onSave };
}

describe('TranscendentEmbryoBlessingLauncher', () => {
  it('drafts the blessing values in one popup and commits them once on Save', async () => {
    const { application, load, onSave } = renderLauncher(revelation);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Edit Transcendent Embryo · Revelation' }));
    const dialog = screen.getByRole('dialog', { name: 'Transcendent Embryo' });
    expect(within(dialog).getByText('Epic')).toBeTruthy();
    const slider = within(dialog).getByLabelText('Property speed');
    const loads = load.mock.calls.length;
    slider.focus();
    fireEvent.pointerDown(slider);
    for (const propertySpeed of [0.77, 0.78, 0.79]) {
      fireEvent.input(slider, { target: { value: String(propertySpeed) } });
      // A value change keeps the slider it drags and loads nothing.
      expect(within(dialog).getByLabelText('Property speed')).toBe(slider);
      expect(document.activeElement).toBe(slider);
    }
    fireEvent.pointerUp(slider);
    expect(load.mock.calls.length).toBe(loads);
    expect(onSave).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({
      blessingKey: 'ChaosExSpeedBlessing',
      blessingValues: { propertySpeed: 0.79, weaponSpeed: 0.79 },
    });
    application.dispose();
  });

  it('takes a newly chosen blessing at its defaults for the grant rarity', async () => {
    const { application, onSave } = renderLauncher(undefined);
    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', { name: 'Edit Transcendent Embryo · Pick blessing' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Transcendent Embryo' });
    expect(within(dialog).queryByRole('slider')).toBeNull();
    expect(
      (within(dialog).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    await user.click(within(dialog).getByRole('button', { name: 'Blessing' }));
    await user.click(await screen.findByRole('option', { name: /Strike/ }));
    expect((within(dialog).getByLabelText('Damage bonus') as HTMLInputElement).value).toBe('0.7');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({
      blessingKey: 'ChaosWeaponBlessing',
      blessingValues: { damageBonus: 0.7 },
    });
    application.dispose();
  });
});
