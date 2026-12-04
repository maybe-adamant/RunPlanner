import {
  createAcquisitionRoleAddress,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createIncomingRewardAddress,
  createTraitOfferAddress,
  createRoomActionAddress,
  createRoomFeatureAddress,
  createAllTogetherSetAddress,
  createEchoLastRunBoonAddress,
  createNaturalSelectionResultAddress,
  createEncounterPhaseAddress,
  createNemesisRandomEventAddress,
  semanticAddressKey,
  type SemanticAddress,
} from '@run-planner/engine/authored-project';
import type { SemanticFinding } from '@run-planner/engine/simulation';
import { expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import { catalogFindingLabels, presentFinding } from '@planner/projections/evaluationProjection';
import type { WorkspaceInspectorDestination } from '@planner/projections/structured-workspace/contracts/navigation';
import {
  echoLastRunOptionControl,
  findingControlKey,
  findingRepairTarget,
  indexFindingsByRepairTarget,
  indexTraitDialogFindings,
} from '@planner/projections/structured-workspace/navigation/finding-highlights';
import { rewardExcludedAnomaly } from '@planner-test/support/anomaly-door';

it('groups exact, redirected child, and per-slot findings by the same completed destination used for navigation', () => {
  const biome = createBiomeAddress('Underworld', 'F');
  const id = createOccurrenceId('feedback-room');
  const reward = createIncomingRewardAddress(biome, id);
  const child = createTraitOfferAddress(reward, 'source');
  const action = createRoomActionAddress(biome, id, 'pickup');
  const wellSlot = createRoomFeatureAddress(createOccurrenceAddress(biome, id), {
    kind: 'stygianWellOffer',
    generationKey: 'initial:secondRight',
  });
  const findings: readonly SemanticFinding[] = [
    {
      code: 'rewardMissing',
      origin: reward,
      evidence: {},
      phase: 'rewardGeneration',
    },
    {
      code: 'rewardAcquisitionUnavailable',
      origin: child,
      evidence: {},
      phase: 'rewardGeneration',
    },
    {
      code: 'rewardAcquisitionUnavailable',
      origin: action,
      evidence: {},
      phase: 'rewardGeneration',
    },
    {
      code: 'stygianWellDuplicate',
      origin: wellSlot,
      evidence: {},
      phase: 'rewardGeneration',
    },
  ];
  const destinations = new Map<string, WorkspaceInspectorDestination>(
    findings.map((finding) => {
      const focusAddress = finding.origin === child ? action : finding.origin;
      return [
        semanticAddressKey(finding.origin),
        {
          biomeKey: 'F',
          routeKey: 'Underworld',
          ownerAddress: finding.origin,
          focusAddress,
          focusKey: semanticAddressKey(focusAddress),
          region: 'structure',
          nodeKey: 'room',
          inspectorSubject: { kind: 'node', nodeKey: 'room' },
        },
      ];
    }),
  );
  const index = indexFindingsByRepairTarget(findings, destinations);
  expect(index.get(semanticAddressKey(reward))).toEqual([findings[0]]);
  expect(index.get(semanticAddressKey(action))).toEqual([findings[1], findings[2]]);
  expect(index.has(semanticAddressKey(child))).toBe(false);
  expect(index.get(semanticAddressKey(wellSlot))).toEqual([findings[3]]);
  expect(Object.isFrozen(index.get(semanticAddressKey(action)))).toBe(true);
  expect(
    indexFindingsByRepairTarget(findings.slice(2), destinations).get(semanticAddressKey(action)),
  ).toEqual([findings[2]]);
});

it('groups a finding at its marked control when that differs from its navigation focus', () => {
  const biome = createBiomeAddress('Underworld', 'F');
  const id = createOccurrenceId('marked-room');
  const trait = createTraitOfferAddress(createIncomingRewardAddress(biome, id), 'self');
  const action = createRoomActionAddress(biome, id, 'pickup');
  const finding: SemanticFinding = {
    code: 'traitOfferMissing',
    origin: trait,
    evidence: {},
    phase: 'rewardGeneration',
  };
  const index = indexFindingsByRepairTarget(
    [finding],
    new Map([
      [
        semanticAddressKey(trait),
        {
          biomeKey: 'F',
          routeKey: 'Underworld',
          ownerAddress: trait,
          focusAddress: action,
          focusKey: semanticAddressKey(action),
          markAddress: trait,
          region: 'structure',
          nodeKey: 'room',
          inspectorSubject: { kind: 'node', nodeKey: 'room' },
        },
      ],
    ]),
  );
  expect(index.get(semanticAddressKey(trait))).toEqual([finding]);
  expect(index.has(semanticAddressKey(action))).toBe(false);
});

it('marks grouped trait outcome and Boon Boon Boon findings on the row control that repairs them', () => {
  const biome = createBiomeAddress('Underworld', 'F');
  const trait = createTraitOfferAddress(
    createIncomingRewardAddress(biome, createOccurrenceId('outcome-room')),
    'source',
  );
  const natural = createNaturalSelectionResultAddress(trait, 'option1');
  const fire = createAllTogetherSetAddress(trait, 'option1', 'fire');
  const echo = createEchoLastRunBoonAddress(trait, 'option1');
  const finding = (
    code: SemanticFinding['code'],
    origin: SemanticAddress,
    evidence: SemanticFinding['evidence'] = {},
  ): SemanticFinding => ({ code, origin, evidence, phase: 'rewardGeneration' });
  const destinations = new Map<string, WorkspaceInspectorDestination>(
    [natural, fire, echo].map((address) => [
      semanticAddressKey(address),
      {
        biomeKey: 'F',
        routeKey: 'Underworld',
        ownerAddress: address,
        focusAddress: address,
        focusKey: semanticAddressKey(address),
        region: 'structure',
        nodeKey: 'room',
        inspectorSubject: { kind: 'node', nodeKey: 'room' },
      },
    ]),
  );
  const target = (entry: SemanticFinding) => findingRepairTarget(entry, destinations);
  // Natural Selection names no position, so its first first-pass row carries the mark.
  expect(target(finding('naturalSelectionResultUnavailable', natural))).toBe(
    findingControlKey(natural, 'outcomeFirstRow'),
  );
  // All Together already names the set whose picker repairs it.
  expect(target(finding('allTogetherResultUnavailable', fire))).toBe(semanticAddressKey(fire));
  expect(
    target(
      finding('echoLastRunBoonOptionUnavailable', echo, {
        detail: 'Hera:BoonDecayBoon:Heroic',
      }),
    ),
  ).toBe(
    findingControlKey(
      echo,
      echoLastRunOptionControl({ giverKey: 'Hera', traitKey: 'BoonDecayBoon', rarity: 'Heroic' }),
    ),
  );
  expect(target(finding('targetedAcquisitionTargetMissing', echo))).toBe(
    findingControlKey(echo, 'echoLastRunTarget'),
  );
  expect(target(finding('allTogetherResultMissing', echo))).toBe(
    findingControlKey(echo, 'outcomeFirstRow'),
  );
  // A missing choice is repaired by the Boon Boon Boon launcher itself.
  expect(target(finding('echoLastRunBoonMissing', echo))).toBe(semanticAddressKey(echo));
  // A child marked at its trait launcher keeps the launcher's own mark.
  const launcher = new Map([
    [
      semanticAddressKey(natural),
      { ...destinations.get(semanticAddressKey(natural))!, markAddress: trait },
    ],
  ]);
  expect(findingRepairTarget(finding('naturalSelectionResultMissing', natural), launcher)).toBe(
    semanticAddressKey(trait),
  );
});

it('marks each trait dialog finding on its own owner control, excluding other offers', () => {
  const biome = createBiomeAddress('Underworld', 'F');
  const offer = (id: string) =>
    createTraitOfferAddress(createIncomingRewardAddress(biome, createOccurrenceId(id)), 'source');
  const trait = offer('dialog-room');
  const echo = createEchoLastRunBoonAddress(trait, 'option1');
  const natural = createNaturalSelectionResultAddress(trait, 'option1');
  const finding = (
    code: string,
    origin: SemanticAddress,
    evidence: SemanticFinding['evidence'] = {},
  ): SemanticFinding => ({ code, origin, evidence, phase: 'rewardGeneration' }) as SemanticFinding;
  const unavailable = finding('echoLastRunBoonOptionUnavailable', echo, {
    detail: 'Zeus:ZeusWeaponBoon:Common',
  });
  const incomplete = finding('naturalSelectionResultMissing', natural);
  const elsewhere = finding('traitOfferMissing', offer('other-room'));
  expect(indexTraitDialogFindings([unavailable, incomplete, elsewhere], trait)).toEqual(
    new Map([
      [
        findingControlKey(
          echo,
          echoLastRunOptionControl({
            giverKey: 'Zeus',
            traitKey: 'ZeusWeaponBoon',
            rarity: 'Common',
          }),
        ),
        [unavailable],
      ],
      // The nested choice view's launcher also carries its row's finding.
      [findingControlKey(echo), [unavailable]],
      [findingControlKey(natural, 'outcomeFirstRow'), [incomplete]],
    ]),
  );
});

it('marks a Path of Stars screen finding on its launcher, apart from the row pickup controls', () => {
  const biome = createBiomeAddress('Surface', 'P');
  const id = createOccurrenceId('path-room');
  const role = createAcquisitionRoleAddress(createIncomingRewardAddress(biome, id), 'self');
  const action = createRoomActionAddress(biome, id, 'pickup');
  const destinations = new Map<string, WorkspaceInspectorDestination>([
    [
      semanticAddressKey(role),
      {
        biomeKey: 'P',
        routeKey: 'Surface',
        ownerAddress: role,
        focusAddress: action,
        focusKey: semanticAddressKey(action),
        markAddress: role,
        markControl: 'pickupOutcome',
        region: 'structure',
        nodeKey: 'room',
        inspectorSubject: { kind: 'node', nodeKey: 'room' },
      },
    ],
  ]);
  const finding = (code: SemanticFinding['code']): SemanticFinding => ({
    code,
    origin: role,
    evidence: {},
    phase: 'rewardGeneration',
  });
  for (const code of ['hexActivationMissing', 'hexActivationUnavailable'] as const)
    expect(findingRepairTarget(finding(code), destinations)).toBe(
      findingControlKey(role, 'hexActivation'),
    );
  expect(findingRepairTarget(finding('rewardAcquisitionUnavailable'), destinations)).toBe(
    findingControlKey(role, 'pickupOutcome'),
  );
});

it('marks a refused Nemesis family at its type picker, and her row by its move control', () => {
  const biome = createBiomeAddress('Underworld', 'F');
  const id = createOccurrenceId('nemesis-room');
  const event = createNemesisRandomEventAddress(
    createEncounterPhaseAddress(biome, { kind: 'occurrence', occurrenceId: id }, 'Encounter'),
  );
  const row = createRoomActionAddress(biome, id, 'interact-nemesis');
  const evidence = {
    kind: 'damageTrade',
    reason: 'heldTrait',
    traitKey: 'ReserveManaHitShieldBoon',
  };
  const entry: SemanticFinding = {
    code: 'nemesisEventUnavailable',
    origin: event,
    evidence,
    phase: 'rewardGeneration',
  };
  const interaction: SemanticFinding = { ...entry, origin: row };
  const destinations = new Map<string, WorkspaceInspectorDestination>(
    [event, row].map((address) => [
      semanticAddressKey(address),
      {
        biomeKey: 'F',
        routeKey: 'Underworld',
        ownerAddress: address,
        focusAddress: address,
        focusKey: semanticAddressKey(address),
        region: 'structure',
        nodeKey: 'room',
        inspectorSubject: { kind: 'node', nodeKey: 'room' },
      },
    ]),
  );
  expect(findingRepairTarget(entry, destinations)).toBe(findingControlKey(event));
  expect(findingRepairTarget(interaction, destinations)).toBe(findingControlKey(row, 'move'));
  const labels = catalogFindingLabels(catalog);
  expect(presentFinding(interaction, labels)).toEqual({
    title: `Talk to Nemesis before taking ${catalog.traits.byKey.ReserveManaHitShieldBoon!.label}`,
  });
  expect(presentFinding(entry, labels).title).toBe('Nemesis cannot offer this event type here');
});

it('marks an Anomaly its door cannot hold on Restore, keeping its navigation at the Anomaly room', () => {
  const { finding, room } = rewardExcludedAnomaly('SpellDrop');
  const destination: WorkspaceInspectorDestination = {
    focusAddress: room,
    focusKey: semanticAddressKey(room),
    nodeKey: 'anomaly-room',
    ownerAddress: room,
    region: 'structure',
  };
  expect(findingRepairTarget(finding, new Map([[semanticAddressKey(room), destination]]))).toBe(
    findingControlKey(room, 'revertAnomaly'),
  );
});
