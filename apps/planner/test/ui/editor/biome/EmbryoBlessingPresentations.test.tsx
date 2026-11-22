// @vitest-environment jsdom

import {
  createBiomeAddress,
  createKeepsakeEquipResultAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createPostbossKeepsakeSelectionAddress,
  createRouteStartKeepsakeSelectionAddress,
  createTranscendentEmbryoOutcomeAddress,
  semanticAddressKey,
  type SemanticAddress,
} from '@run-planner/engine/authored-project';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApplication } from '@planner/composition/createApplication';
import type { MomentControl } from '@planner/projections/momentControls';
import { declaredChoicesPicker } from '@planner/projections/contextual/contextualPicker';
import type {
  WorkspaceInteractionCatalog,
  WorkspaceKeepsakeSelectionInteraction,
  WorkspaceRoomSummary,
  WorkspaceTranscendentEmbryoEquipResultInteraction,
  WorkspaceTranscendentEmbryoInteraction,
} from '@planner/projections/structured-workspace';
import type { ControlPresentation } from '@planner/ui/editor/controlPresentation';
import { EchoKeepsakeReplayControl } from '@planner/ui/editor/biome/BiomeInspectorControls';
import { MomentControlView } from '@planner/ui/editor/biome/MomentControlView';
import {
  embryoBlessingPick,
  embryoLauncher,
  revelation,
} from '@planner-test/support/transcendent-embryo';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const occurrence = createOccurrenceAddress(
  createBiomeAddress('Underworld', 'F'),
  createOccurrenceId('landing'),
);
const maturedAddress = createTranscendentEmbryoOutcomeAddress(
  occurrence,
  createRouteStartKeepsakeSelectionAddress('Underworld'),
);
const rackAddress = createPostbossKeepsakeSelectionAddress(occurrence);
const rackResultAddress = createKeepsakeEquipResultAddress(rackAddress, 'transcendentEmbryo');

function marker(address: SemanticAddress) {
  return { address, assessment: 'assessed' as const, findingCount: 0, focusKey: 'embryo' };
}

const intent = (value: unknown) => ({ command: { kind: 'Fake', value } }) as never;

const matured: WorkspaceTranscendentEmbryoInteraction = {
  key: semanticAddressKey(maturedAddress),
  owner: maturedAddress,
  value: revelation,
  intentFor: intent,
  load: (value = revelation) => embryoBlessingPick(value),
  launcher: embryoLauncher(revelation.blessingKey),
};

const rackResult: WorkspaceTranscendentEmbryoEquipResultInteraction = {
  key: semanticAddressKey(rackResultAddress),
  owner: rackResultAddress,
  value: revelation,
  load: (value = revelation) => ({
    picker: { sections: [] },
    selectedFindings: [],
    blessing: embryoBlessingPick(value),
  }),
  selectedLabel: 'Revelation',
  blessing: (value = revelation) => embryoBlessingPick(value),
  launcher: embryoLauncher(revelation.blessingKey),
  intentFor: intent,
};

const rack: WorkspaceKeepsakeSelectionInteraction = {
  key: semanticAddressKey(rackAddress),
  owner: rackAddress,
  load: () =>
    declaredChoicesPicker(
      [
        {
          key: 'RandomBlessingKeepsake',
          value: 'RandomBlessingKeepsake',
          label: 'Transcendent Embryo',
        },
      ],
      'RandomBlessingKeepsake',
    ),
  selectedLabel: 'Transcendent Embryo',
  selectedKeepsakeKey: 'RandomBlessingKeepsake',
  replaceIntent: intent,
  draftOutcomeFor: () => rackResult,
};

const interactions = {
  transcendentEmbryo: new Map([[matured.key, matured]]),
  keepsakeSelections: new Map([[rack.key, rack]]),
  keepsakeEquipResults: new Map([[rackResult.key, rackResult]]),
} as unknown as WorkspaceInteractionCatalog;

const controls: readonly { readonly name: string; readonly control: MomentControl }[] = [
  {
    name: 'matured Embryo',
    control: {
      kind: 'transcendentEmbryo',
      key: matured.key,
      control: {
        address: maturedAddress,
        marker: marker(maturedAddress),
        phaseKey: 'Encounter',
        rarity: 'Epic',
        value: revelation,
      },
    },
  },
  {
    name: 'rack equip result',
    control: {
      kind: 'keepsakeEquipResult',
      key: rackResult.key,
      selection: {
        address: rackAddress,
        equipResult: { address: rackResultAddress, marker: marker(rackResultAddress) },
        marker: marker(rackAddress),
        selectedKeepsakeKey: 'RandomBlessingKeepsake',
      },
    },
  },
];

/** Opens the launcher naming the blessing and returns the popup it opens. */
async function openBlessing(dialogName: string): Promise<HTMLElement> {
  await userEvent
    .setup()
    .click(screen.getByRole('button', { name: 'Edit Transcendent Embryo · Revelation' }));
  return screen.getByRole('dialog', { name: dialogName });
}

describe('every presentation of an Embryo blessing reaches its values', () => {
  for (const { name, control } of controls)
    for (const presentation of ['row', 'mark', 'chip'] as const satisfies ControlPresentation[])
      it(`${name} as a ${presentation}`, async () => {
        const application = createApplication();
        render(
          <Provider store={application.store}>
            <MomentControlView
              control={control}
              interactions={interactions}
              presentation={presentation}
              room={{} as WorkspaceRoomSummary}
            />
          </Provider>,
        );
        const dialog = await openBlessing(
          control.kind === 'keepsakeEquipResult' ? 'Choose Keepsake' : 'Transcendent Embryo',
        );
        expect((within(dialog).getByLabelText('Property speed') as HTMLInputElement).value).toBe(
          '0.76',
        );
        expect((within(dialog).getByLabelText('Weapon speed') as HTMLInputElement).value).toBe(
          '0.79',
        );
        // The keepsake screen opens on the result it was reopened for.
        if (control.kind === 'keepsakeEquipResult')
          expect(document.activeElement).toBe(
            within(dialog).getByRole('button', { name: 'Blessing' }),
          );
        application.dispose();
      });

  it('Echo replay', async () => {
    const application = createApplication();
    render(
      <Provider store={application.store}>
        <EchoKeepsakeReplayControl
          biome={{ echoKeepsakeReplay: { address: rackResultAddress } }}
          interactions={interactions}
        />
      </Provider>,
    );
    const dialog = await openBlessing('Transcendent Embryo');
    expect((within(dialog).getByLabelText('Property speed') as HTMLInputElement).value).toBe(
      '0.76',
    );
    application.dispose();
  });
});
