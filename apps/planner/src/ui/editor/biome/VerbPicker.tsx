import * as Popover from '@radix-ui/react-popover';
import {
  cloneElement,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type SetStateAction,
} from 'react';

import type {
  AcquisitionRoleAddress,
  AuthoredNemesisRandomEventOutcome,
  LevelResolutionAddress,
  OccurrenceAddress,
  ProjectCommand,
  SemanticAddress,
  TraitOfferAddress,
} from '@run-planner/engine/authored-project';
import { createBiomeAddress, createOccurrenceAddress } from '@run-planner/engine/authored-project';
import type { RoomDeclaration } from '@run-planner/engine/catalog-schema';
import type { LiveStagedPicker } from '@run-planner/engine/simulation';
import {
  sameRewardOffer,
  type ResolvedRewardOffer,
  type ShopOptionSelection,
} from '@run-planner/engine/reward-kernel';

import {
  declaredChoicesPicker,
  type ContextualPickerModel,
} from '@planner/projections/contextual/contextualPicker';
import type { RewardPickerStep } from '@planner/projections/rewards/rewardPicker';
import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceCommandIntent,
  type WorkspaceInteractionCatalog,
  type WorkspaceLoadable,
  type StructuredWorkspaceProjection,
  type WorkspaceRewardOfferResolver,
  type WorkspaceStagedEdit,
  type WorkspaceVerbMenuEntry,
  type WorkspaceVerbMenus,
} from '@planner/projections/structured-workspace';
import {
  semanticOwnerFocused,
  stagedEditOpened,
  type StagedEdit,
} from '@planner/state/editorSessionSlice';
import { useAppDispatch } from '@planner/state/store';
import { ArtworkIcon, type ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { offerIcon, rewardIcon, shopItemIcon } from '@planner/ui/artwork/rewardIcon';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { wellArtwork } from '@planner/ui/artwork/well/wellArtwork';
import {
  ContextualPickerList,
  type ContextualPickerTrail,
} from '@planner/ui/controls/ContextualPicker';
import { useCommandsIntent } from '@planner/ui/controls/useCommandIntent';
import {
  sharedWorkspaceInteraction,
  useOptionalWorkspaceInteraction,
  useWorkspaceInteraction,
  useWorkspaceInteractionController,
} from '@planner/ui/controls/useWorkspaceInteraction';
import { pickerRowIcon, rewardPickerNext } from '../rewards/rewardPickerSteps';
import { PurchaseCost } from './commerce/GoldAmount';
import { purchaseCostDescription } from './commerce/purchaseCostDescription';
import { RerollSpend } from '../rewards/RerollSpend';
import { rerollSpendDescription } from '../rewards/rerollSpendDescription';
import { rollIcon } from './commerce/rollIcon';
import { WorkspaceStageContext } from '../workspaceStage';
import { InlinePickerList } from './InlinePickerLayer';
import { InlinePickersContext } from './inlinePickers';
import {
  RowDraftContext,
  RowFlowContext,
  type PendingField,
  type RowFlowFields,
  type RowPending,
} from './rowFlowContext';
import { verbResultIcon } from './liveThingIcon';
import { roomKindIcon } from './roomIcon';

/** A list shorter than this opens without a search field. */
const SEARCH_FROM = 8;

/** The heading of a list's open choices, which a step names by its own label. */
const AVAILABLE = 'Available';

/** One step of a verb's picker; each carries the commands every step before it chose. */
type Step =
  /** The position's verbs. */
  | { readonly kind: 'verbs' }
  | {
      readonly kind: 'entries';
      readonly choiceLabel: string;
      readonly entries: readonly WorkspaceVerbMenuEntry[];
      readonly said: string;
    }
  | {
      readonly kind: 'fountain';
      readonly commands: readonly ProjectCommand[];
      readonly owner: SemanticAddress;
      readonly rowKey?: string;
      readonly said: string;
    }
  | {
      /** A taken Pom's result: a random Pom's target here, a chosen Pom's level in its dialog. */
      readonly kind: 'pomTarget';
      readonly commands: readonly ProjectCommand[];
      readonly owner: LevelResolutionAddress;
      readonly rowKey?: string;
      readonly said: string;
    }
  | {
      readonly kind: 'rerollTarget';
      readonly interactionKey: string;
      /** The staged press's row; a press that names none is taken with its result unpicked. */
      readonly rowKey: string | undefined;
      /** The action index the press takes. */
      readonly index: number;
      /** Target keys the press cannot name at its index. */
      readonly locked: readonly string[] | undefined;
      /** The one target the press names, chosen with no list of its own. */
      readonly target?: string;
      readonly said: string;
    }
  | {
      readonly kind: 'rerollResult';
      readonly commands: readonly ProjectCommand[];
      readonly interactionKey?: string;
      readonly rowKey: string;
      readonly said: string;
    }
  | {
      readonly kind: 'roll';
      readonly commands: readonly ProjectCommand[];
      /** The reroll row, whose restocked slots are pinned one after another. */
      readonly owner: SemanticAddress;
      readonly rowKey: string;
      /** The slot this step pins, by its place in the list. */
      readonly slot: number;
      readonly said: string;
    }
  | {
      /** A purchase's or press's own result, its settled value selected as the default. */
      readonly kind: 'rowResult';
      readonly picker: 'stygianWellTwist' | 'challengeSwitchOutcome' | 'unlockExitFight';
      readonly commands: readonly ProjectCommand[];
      readonly owner: SemanticAddress;
      readonly rowKey: string;
      readonly said: string;
      /** The step's settled value is its default; else it asks. */
      readonly defaulted?: true;
    }
  | {
      /** The item Travel Deal restocked, its own decision after the purchase that restocked it. */
      readonly kind: 'restock';
      readonly restock: TravelDealRestock;
    }
  | {
      readonly kind: 'nemesisFamily';
      readonly commands: readonly ProjectCommand[];
      readonly owner: SemanticAddress;
      readonly rowKey?: string;
      readonly said: string;
    }
  | {
      readonly kind: 'nemesisDetail';
      readonly commands: readonly ProjectCommand[];
      readonly owner: SemanticAddress;
      readonly rowKey?: string;
      readonly said: string;
    };

/** What a step does with a pick: the next step, the whole edit, or a staged result's dialog. */
interface Flow {
  /**
   * Moves to `step`. `later` names the stages after it, where the pick leading there knows them;
   * `picked` names that pick, which fills the current stage's blank.
   */
  readonly go: (step: Step, later?: readonly string[], picked?: string) => void;
  readonly finish: (commands: readonly ProjectCommand[], said: string) => void;
  readonly dialog: (edit: StagedEdit) => void;
  /**
   * Names the stage the step is filling and the stages after it, where the product the step reads
   * names them more closely than its kind does (a reroll's slots, Nemesis's answers).
   */
  readonly within: (stage: string, later: readonly string[]) => void;
  /** Fills the stage being filled with `picked`, within a step that asks several stages. */
  readonly fill: (picked: string) => void;
  /** The row's stages a step asks itself, held unstaged until the edit is taken. */
  readonly pend: (pending: RowPending) => void;
}

function sameNames(left: readonly string[] | undefined, right: readonly string[]): boolean {
  return (
    left !== undefined && left.length === right.length && left.every((name, i) => name === right[i])
  );
}

/** One filled part of a decision: its verb, then each filled stage and its pick. */
interface FilledPart {
  readonly stage?: string;
  readonly value: string;
}

/** A staged verb whose result a dialog picks, for the dialog host. */
function stagedEdit(
  picker:
    | 'traitOffer'
    | 'levelResolution'
    | 'anvilResult'
    | 'hexActivation'
    | 'keepsake'
    | 'unlockExitFight',
  owner: SemanticAddress,
  commands: readonly ProjectCommand[],
  rowKey: string | undefined,
): StagedEdit {
  const row = rowKey === undefined ? {} : { rowKey };
  switch (picker) {
    case 'traitOffer':
      return { ...row, picker, owner: owner as TraitOfferAddress, commands };
    case 'levelResolution':
      return { ...row, picker, owner: owner as LevelResolutionAddress, commands };
    case 'anvilResult':
    case 'hexActivation':
      return { ...row, picker, owner: owner as AcquisitionRoleAddress, commands };
    case 'unlockExitFight':
      return { ...row, picker, owner, commands };
    case 'keepsake':
      return {
        ...row,
        picker,
        owner: owner as Extract<StagedEdit, { readonly picker: 'keepsake' }>['owner'],
        commands,
      };
  }
}

/** A staged result's stage, named as its Timeline control names it. */
const stageNames: Record<LiveStagedPicker, string> = {
  traitOffer: 'Trait',
  levelResolution: 'Pom',
  anvilResult: 'Anvil',
  hexActivation: 'Path of Stars',
  fountainRarity: 'Target',
  rerollResult: 'Reward',
  nemesisEvent: 'Event',
  stygianWellRoll: 'Slot',
  purgingPoolRoll: 'Slot',
  stygianWellTwist: 'Twist result',
  challengeSwitchOutcome: 'Outcome',
  keepsake: 'Keepsake',
  unlockExitFight: 'Fight',
};

/** The stages a pick continues with, in order, as far as the pick names them. */
function stagesOf(take: WorkspaceVerbMenuEntry['take']): readonly string[] {
  switch (take.kind) {
    case 'staged':
      return [stageNames[take.picker]];
    case 'next': {
      // A list's picks continue alike (a Mystery Box's gods, each with its god's offer); a list
      // narrowing the same thing (a reward's gods) is no stage of its own.
      const first = take.entries[0]?.take;
      const after =
        first === undefined
          ? []
          : first.kind === 'next'
            ? stagesOf(first).slice(1)
            : stagesOf(first);
      return [take.choiceLabel, ...after];
    }
    case 'rerollPress':
      return ['Reroll', 'Reward'];
    default:
      return [];
  }
}

/** The stage a step fills, named as its list is. */
function stageOf(step: Step): string | undefined {
  switch (step.kind) {
    case 'verbs':
      return undefined;
    case 'entries':
      return step.choiceLabel;
    case 'fountain':
    case 'pomTarget':
      return 'Target';
    case 'rerollTarget':
      return 'Reroll';
    case 'rerollResult':
      return 'Reward';
    case 'roll':
      return 'Slot';
    case 'rowResult':
      return stageNames[step.picker];
    case 'restock':
      return undefined;
    case 'nemesisFamily':
    case 'nemesisDetail':
      return 'Event';
  }
}

/** The row field a step fills, where the row shows one: its result, a slot, an outcome. */
function fieldOf(step: Step): string | undefined {
  switch (step.kind) {
    case 'verbs':
    case 'restock':
      return undefined;
    case 'entries':
      return 'result';
    case 'fountain':
    case 'pomTarget':
    case 'rerollTarget':
      return 'target';
    case 'rerollResult':
      return 'reward';
    case 'roll':
      return `slot:${step.slot}`;
    case 'rowResult':
      return step.picker === 'stygianWellTwist'
        ? 'result'
        : step.picker === 'challengeSwitchOutcome'
          ? 'outcome'
          : 'fight';
    case 'nemesisFamily':
    case 'nemesisDetail':
      return 'event';
  }
}

/**
 * The decision's sentence over a map mark's picker: the verb and each filled stage, the stage
 * being filled as a blank, then the stages after it.
 */
function SentenceHeader({
  filled,
  later,
  stage,
}: {
  readonly filled: readonly FilledPart[];
  readonly later: readonly string[];
  readonly stage: string;
}) {
  const arrow = <span aria-hidden="true"> → </span>;
  return (
    <p className="verb-picker-sentence">
      {filled.map((part, index) => (
        <span key={`filled:${index}`}>
          {index === 0 ? null : arrow}
          {part.stage === undefined ? part.value : `${part.stage}: ${part.value}`}
        </span>
      ))}
      <span>
        {filled.length === 0 ? null : arrow}
        {stage}: <span aria-label="unfilled">▢</span>
      </span>
      {later.map((name, index) => (
        <span key={`later:${index}`}>
          {arrow}
          {name}
        </span>
      ))}
    </p>
  );
}

/**
 * One step's list under one heading, its step label: the label names the list's open choices in
 * place of their "Available" heading, and stands above a list that has none.
 */
function StepList<T>({
  choiceLabel,
  itemFace,
  itemHint,
  itemIcon,
  itemTrail,
  model,
  onSelect,
}: {
  readonly choiceLabel: string;
  readonly itemFace?: (value: T) => ReactNode;
  readonly itemHint?: (value: T) => string | undefined;
  readonly itemIcon?: (value: T) => ArtworkSource | undefined;
  readonly itemTrail?: (value: T) => ContextualPickerTrail | undefined;
  /** Absent while the step's options load. */
  readonly model: ContextualPickerModel<T> | undefined;
  readonly onSelect: (value: T) => void;
}) {
  const count = model?.sections.reduce((total, section) => total + section.items.length, 0) ?? 0;
  const named = model?.sections.some((section) => section.label === AVAILABLE) === true;
  const shown: ContextualPickerModel<T> | undefined =
    model === undefined || !named
      ? model
      : {
          ...model,
          sections: model.sections.map((section) =>
            section.label === AVAILABLE ? { ...section, label: choiceLabel } : section,
          ),
        };
  return (
    <>
      {named ? null : <p className="contextual-picker-step-label">{choiceLabel}</p>}
      <ContextualPickerList<T>
        choicesLabel={choiceLabel}
        {...(itemFace === undefined ? {} : { itemFace: (item) => itemFace(item.value) })}
        {...(itemHint === undefined ? {} : { itemHint: (item) => itemHint(item.value) })}
        {...(itemIcon === undefined ? {} : { itemIcon: (item) => itemIcon(item.value) })}
        {...(itemTrail === undefined ? {} : { itemTrail: (item) => itemTrail(item.value) })}
        loading={shown === undefined}
        model={shown ?? { sections: [] }}
        onCancel={() => undefined}
        onSelect={(item) => {
          if (!item.disabled) onSelect(item.value);
        }}
        searchable={count >= SEARCH_FROM}
      />
    </>
  );
}

/**
 * The edit `commands` leave, settled and unpublished, read through the application's binders;
 * nothing while there is no edit.
 */
function useStaged(
  commands: readonly ProjectCommand[] | undefined,
): WorkspaceStagedEdit | undefined {
  const stage = useContext(WorkspaceStageContext);
  const loadable = useMemo(
    () =>
      stage === undefined || commands === undefined
        ? undefined
        : sharedWorkspaceInteraction(stage(commands)),
    [commands, stage],
  );
  const { activate, result } = useOptionalWorkspaceInteraction(loadable);
  useEffect(() => {
    activate();
    // Stages once per edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadable]);
  return result;
}

/** A verb entry on one named thing, read as its word and the thing's picture; none for a value. */
function saysOf(entry: WorkspaceVerbMenuEntry): WorkspaceVerbMenuEntry['says'] {
  const says = entry.says;
  return says !== undefined &&
    entry.offer === undefined &&
    entry.label === `${says.word} ${says.subject}`
    ? says
    : undefined;
}

/** Picks among a position's verbs, or the values one of them continues with. */
function EntriesStep({
  flow,
  step,
  takeOnly = false,
}: {
  readonly flow: Flow;
  readonly step: Extract<Step, { readonly kind: 'entries' }>;
  /** Takes a lone pick at once, its trigger already naming it. */
  readonly takeOnly?: boolean;
}) {
  const byKey = new Map(step.entries.map((entry) => [entry.key, entry]));
  const model = declaredChoicesPicker(
    step.entries.map((entry) => ({
      key: entry.key,
      value: entry.key,
      label: entry.label,
      // Shown as its word and the thing's picture, it is still named in full.
      ...(saysOf(entry) === undefined ? {} : { ariaLabel: entry.label }),
      ...(entry.disabled === undefined
        ? {}
        : {
            disabled: true,
            // A reroll the rerolls held cannot pay shows its numbers greyed in place.
            ...(entry.rerollSpend === undefined && entry.disabled.inline !== true
              ? {}
              : { inline: true }),
            ...(entry.disabled.reason === undefined ? {} : { explanation: entry.disabled.reason }),
          }),
    })),
    step.entries.find((entry) => entry.current === true)?.key,
  );
  const select = (key: string) => {
    const entry = byKey.get(key);
    if (entry === undefined) return;
    const said = step.said === '' ? entry.label : `${step.said} ${entry.label}`;
    const take = entry.take;
    switch (take.kind) {
      case 'current':
        flow.finish([], '');
        return;
      case 'commit':
        flow.finish(take.intent.commands, said);
        return;
      case 'next':
        flow.go(
          {
            kind: 'entries',
            choiceLabel: take.choiceLabel,
            entries: take.entries,
            said,
          },
          stagesOf(take).slice(1),
          entry.label,
        );
        return;
      case 'rerollPress':
        flow.go(
          {
            kind: 'rerollTarget',
            interactionKey: take.interactionKey,
            rowKey: take.rowKey,
            index: take.index,
            locked: take.locked,
            ...(take.target === undefined ? {} : { target: take.target }),
            said,
          },
          stagesOf(take).slice(1),
          entry.label,
        );
        return;
      case 'staged':
        switch (take.picker) {
          case 'levelResolution':
            flow.go(
              {
                kind: 'pomTarget',
                commands: take.commands,
                owner: take.owner as LevelResolutionAddress,
                ...(take.rowKey === undefined ? {} : { rowKey: take.rowKey }),
                said,
              },
              stagesOf(take).slice(1),
              entry.label,
            );
            return;
          case 'traitOffer':
          case 'anvilResult':
          case 'hexActivation':
          case 'keepsake':
            flow.dialog(stagedEdit(take.picker, take.owner, take.commands, take.rowKey));
            return;
          case 'fountainRarity':
            flow.go(
              {
                kind: 'fountain',
                commands: take.commands,
                owner: take.owner,
                ...(take.rowKey === undefined ? {} : { rowKey: take.rowKey }),
                said,
              },
              stagesOf(take).slice(1),
              entry.label,
            );
            return;
          case 'nemesisEvent':
            flow.go(
              {
                kind: 'nemesisFamily',
                commands: take.commands,
                owner: take.owner,
                ...(take.rowKey === undefined ? {} : { rowKey: take.rowKey }),
                said,
              },
              stagesOf(take).slice(1),
              entry.label,
            );
            return;
          case 'stygianWellRoll':
          case 'purgingPoolRoll':
            if (take.rowKey !== undefined)
              flow.go(
                {
                  kind: 'roll',
                  commands: take.commands,
                  owner: take.owner,
                  rowKey: take.rowKey,
                  slot: 0,
                  said,
                },
                stagesOf(take).slice(1),
                entry.label,
              );
            return;
          case 'stygianWellTwist':
          case 'challengeSwitchOutcome':
          case 'unlockExitFight':
            if (take.rowKey !== undefined)
              flow.go(
                {
                  kind: 'rowResult',
                  picker: take.picker,
                  commands: take.commands,
                  owner: take.owner,
                  rowKey: take.rowKey,
                  said,
                  ...(take.defaulted === true ? { defaulted: true as const } : {}),
                },
                stagesOf(take).slice(1),
                entry.label,
              );
            return;
          case 'rerollResult':
            if (take.rowKey !== undefined)
              flow.go(
                { kind: 'rerollResult', commands: take.commands, rowKey: take.rowKey, said },
                stagesOf(take).slice(1),
                entry.label,
              );
            return;
        }
    }
  };
  const lone = step.entries.length === 1 && step.entries[0]!.disabled === undefined;
  // Takes the lone pick once, as the step opens: a remounted effect never takes it again.
  const took = useRef(false);
  useEffect(() => {
    if (!takeOnly || !lone || took.current) return;
    took.current = true;
    select(step.entries[0]!.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <StepList
      choiceLabel={step.choiceLabel}
      // A value leads with its reward; a verb reads first, then what it takes or rolls away.
      {...(step.entries.some((entry) => entry.offer !== undefined)
        ? {
            itemIcon: (key: string) => {
              const offer = byKey.get(key)?.offer;
              return offer === undefined ? undefined : offerIcon(offer);
            },
          }
        : {})}
      itemFace={(key) => {
        const entry = byKey.get(key);
        if (entry === undefined || entry.offer !== undefined) return undefined;
        const result = entry.rolls === undefined ? verbResultIcon(entry) : offerIcon(entry.rolls);
        if (result === undefined) return undefined;
        // A named thing's picture stands for its name, which its hint gives.
        return (
          <span className="verb-picker-rolls">
            <span className="contextual-picker-item-label">
              {saysOf(entry)?.word ?? entry.label}
            </span>
            <ArtworkIcon className="artwork-label-icon" source={result} />
          </span>
        );
      }}
      itemHint={(key) => {
        const entry = byKey.get(key);
        return entry === undefined || verbResultIcon(entry) === undefined
          ? undefined
          : saysOf(entry)?.subject;
      }}
      itemTrail={(key) => {
        const spend = byKey.get(key)?.rerollSpend;
        if (spend !== undefined)
          return {
            node: <RerollSpend spend={spend} />,
            description: rerollSpendDescription(spend),
          };
        const cost = byKey.get(key)?.cost;
        return cost === undefined
          ? undefined
          : {
              node: (
                <PurchaseCost
                  {...(cost.affordability === undefined
                    ? {}
                    : { affordability: cost.affordability })}
                  presentation="option"
                  price={cost.price}
                />
              ),
              description: purchaseCostDescription(cost),
            };
      }}
      model={model}
      onSelect={select}
    />
  );
}

/** The Phial's target, read where using the fountain leaves it. */
function FountainStep({
  flow,
  step,
}: {
  readonly flow: Flow;
  readonly step: Extract<Step, { readonly kind: 'fountain' }>;
}) {
  const staged = useStaged(step.commands);
  const fountain = staged?.workspace.interactions.fountainRarity.get(
    workspaceInteractionKey(step.owner),
  );
  const loadable = useMemo(() => fountain?.forTarget(undefined), [fountain]);
  const domain = useOptionalWorkspaceInteraction(loadable);
  useEffect(() => {
    domain.activate();
    // Loads once per staged fountain.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadable]);
  return (
    <StepList
      choiceLabel="Target"
      model={domain.result?.picker}
      onSelect={(target) => {
        if (fountain !== undefined)
          flow.finish([...step.commands, fountain.intentFor(target).command], step.said);
      }}
    />
  );
}

/**
 * A taken Pom's result, read where taking it leaves it: a random Pom's target is picked here; a
 * chosen Pom's level opens its dialog; a Pom whose context the edit does not reach, or with no
 * target to pick, is taken as is.
 */
function PomTargetStep({
  flow,
  step,
}: {
  readonly flow: Flow;
  readonly step: Extract<Step, { readonly kind: 'pomTarget' }>;
}) {
  const staged = useStaged(step.commands);
  const pom = staged?.workspace.interactions.levelResolutions.get(
    workspaceInteractionKey(step.owner),
  );
  const random = pom?.contextReached === true ? pom.randomTarget : undefined;
  const domain = useOptionalWorkspaceInteraction(random);
  useEffect(() => {
    domain.activate();
    // Loads once per staged Pom.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [random]);
  const settled = staged !== undefined;
  const opensDialog = settled && pom !== undefined && pom.randomTarget === undefined;
  const takenAsIs =
    settled &&
    !opensDialog &&
    (random === undefined ||
      domain.result?.assessed === false ||
      domain.result?.noEligibleTarget === true);
  useEffect(() => {
    if (opensDialog)
      flow.dialog(stagedEdit('levelResolution', step.owner, step.commands, step.rowKey));
    else if (takenAsIs) flow.finish(step.commands, step.said);
    // Settles once per staged Pom.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opensDialog, takenAsIs]);
  return (
    <StepList
      choiceLabel="Target"
      itemIcon={(key) => traitIcon(key)}
      model={opensDialog || takenAsIs ? undefined : domain.result?.picker}
      onSelect={(target) => {
        if (random !== undefined)
          flow.finish([...step.commands, random.intentFor(target).command], step.said);
      }}
    />
  );
}

/** A new press's target; its result is picked next, on the staged press. */
function RerollTargetStep({
  flow,
  interactions,
  step,
}: {
  readonly flow: Flow;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly step: Extract<Step, { readonly kind: 'rerollTarget' }>;
}) {
  const rerolls = requireWorkspaceInteraction(interactions.roomRerolls, step.interactionKey);
  return (
    <StepList
      choiceLabel="Reroll"
      model={rerolls.targets(undefined, step.locked)}
      onSelect={(target) => {
        const intent = rerolls.pressIntent(target, step.index);
        if (intent === undefined) return;
        if (step.rowKey === undefined) {
          flow.finish([intent.command], step.said);
          return;
        }
        flow.go({
          kind: 'rerollResult',
          commands: [intent.command],
          interactionKey: step.interactionKey,
          rowKey: step.rowKey,
          said: step.said,
        });
      }}
    />
  );
}

/**
 * A press's drawn reward, read on the staged press: type, then a Boon's or Trial's gods, which
 * narrow the one reward inside its list.
 */
function RerollResultStep({
  flow,
  step,
}: {
  readonly flow: Flow;
  readonly step: Extract<Step, { readonly kind: 'rerollResult' }>;
}) {
  const staged = useStaged(step.commands);
  const surfaces = staged?.workspace.interactions.roomRerolls;
  const rerolls =
    surfaces === undefined
      ? undefined
      : step.interactionKey !== undefined
        ? surfaces.get(step.interactionKey)
        : [...surfaces.values()].find((surface) => surface.holds(step.rowKey));
  const resolver = useMemo(() => rerolls?.rowReward(step.rowKey), [rerolls, step.rowKey]);
  if (rerolls === undefined || resolver === undefined)
    return <StepList choiceLabel="Reward" model={undefined} onSelect={() => undefined} />;
  return (
    <RewardSteps
      onCommit={(reward) =>
        flow.finish(
          [...step.commands, rerolls.replaceRewardIntent(step.rowKey, reward).command],
          step.said,
        )
      }
      resolver={resolver}
    />
  );
}

/** A reward picker's own steps over one resolver, as the reward picker takes them. */
function RewardSteps({
  current,
  heading,
  onCommit,
  resolver,
}: {
  /** The reward as it stands, selected as each step's default; absent where the step asks. */
  readonly current?: ResolvedRewardOffer | undefined;
  /** What the reward belongs to, before each step's label, where one edit asks several. */
  readonly heading?: string | undefined;
  readonly onCommit: (reward: ResolvedRewardOffer) => void;
  readonly resolver: WorkspaceRewardOfferResolver;
}) {
  const domain = useWorkspaceInteraction(resolver);
  useEffect(() => {
    domain.activate();
    // Loads once per resolver.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolver]);
  const [at, setAt] = useState<{
    readonly step: RewardPickerStep;
    readonly seed?: ResolvedRewardOffer;
  }>({ step: 'type' });
  const label = resolver.choiceLabel(at.step, at.seed);
  // The standing reward marks each step it passes through; a Trial's second god pairs with
  // the first god just picked.
  const selected =
    at.seed === undefined
      ? current
      : at.step !== 'secondGod' &&
          current !== undefined &&
          current.rewardType === at.seed.rewardType
        ? current
        : at.seed;
  return (
    <StepList
      choiceLabel={heading === undefined ? label : `${heading} ${label.toLowerCase()}`}
      itemIcon={(offer) => pickerRowIcon(offer, at.step)}
      key={at.step}
      model={
        domain.result === undefined ? undefined : resolver.model(domain.result, at.step, selected)
      }
      onSelect={(offer) => {
        const next = rewardPickerNext(at.step, offer);
        if (next.kind === 'commit') {
          onCommit(next.offer);
          return;
        }
        setAt({ step: next.step, seed: offer });
      }}
    />
  );
}

/**
 * A reroll's restocked list, read where the reroll's edit leaves it: each slot in turn, its drawn
 * item selected as the default, each pick read where the picks before it leave the list.
 */
function RollStep({
  flow,
  step,
}: {
  readonly flow: Flow;
  readonly step: Extract<Step, { readonly kind: 'roll' }>;
}) {
  const staged = useStaged(step.commands);
  const roll = staged?.workspace
    .roomOf(step.owner)
    ?.roomActions?.rows.find((row) => row.key === step.rowKey)?.featureRoll;
  const slot = roll?.slots[step.slot];
  const interaction =
    slot === undefined
      ? undefined
      : staged?.workspace.interactions.featureRollSlots.get(slot.interactionKey);
  const domain = useOptionalWorkspaceInteraction(interaction);
  useEffect(() => {
    domain.activate();
    // Loads once per staged slot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interaction]);
  // The staged list names its slots: this one, then those after it.
  const slotLabel = slot?.label;
  const laterSlots = roll?.slots.slice(step.slot + 1).map((later) => later.label) ?? [];
  useEffect(() => {
    if (slotLabel !== undefined) flow.within(slotLabel, laterSlots);
    // Names the slots once per staged slot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotLabel, laterSlots.join('\n')]);
  // A list with no slot left to pin is the whole edit.
  const done = staged !== undefined && slot === undefined;
  useEffect(() => {
    if (done) flow.finish(step.commands, step.said);
    // Settles once the staged list is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);
  return (
    <StepList
      choiceLabel={slot?.label ?? 'Slot'}
      {...(roll === undefined
        ? {}
        : {
            itemIcon: (key: string | null) =>
              key === null ? undefined : rollIcon(roll.feature, key),
          })}
      key={step.slot}
      model={domain.result === undefined ? undefined : withoutClear(domain.result)}
      onSelect={(value) => {
        if (slot === undefined || interaction === undefined || value === null) return;
        const commands =
          value === slot.value
            ? step.commands
            : [...step.commands, interaction.intentFor(value).command];
        if (step.slot + 1 >= roll!.slots.length) flow.finish(commands, step.said);
        else
          flow.go(
            { ...step, commands, slot: step.slot + 1 },
            undefined,
            domain.result?.sections
              .flatMap((section) => section.items)
              .find((item) => item.value === value)?.label,
          );
      }}
    />
  );
}

/** A staged reroll's list is drawn in full, so its slots offer no clear. */
function withoutClear(
  model: ContextualPickerModel<string | null>,
): ContextualPickerModel<string | null> {
  return {
    ...model,
    sections: model.sections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => item.value !== null),
      }))
      .filter((section) => section.items.length > 0),
  };
}

/** The staged edit's own row, read in the room holding the step's owner. */
function useStagedRow(step: {
  readonly commands: readonly ProjectCommand[];
  readonly owner: SemanticAddress;
  readonly rowKey: string;
}) {
  const staged = useStaged(step.commands);
  const row = staged?.workspace
    .roomOf(step.owner)
    ?.roomActions?.rows.find((candidate) => candidate.key === step.rowKey);
  return { staged, row };
}

/** Takes the verb as is when its staged row shows no result to pick. */
function useFinishWithout(
  flow: Flow,
  step: { readonly commands: readonly ProjectCommand[]; readonly said: string },
  none: boolean,
) {
  useEffect(() => {
    if (none) flow.finish(step.commands, step.said);
    // Settles once the staged row is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [none]);
}

/** A Fateful Twist's item, read where buying it leaves it, the rolled item as its default. */
function TwistStep({
  flow,
  step,
}: {
  readonly flow: Flow;
  readonly step: Extract<Step, { readonly kind: 'rowResult' }>;
}) {
  const { staged, row } = useStagedRow(step);
  const twist = row?.stygianWellTwist;
  const interaction =
    twist === undefined
      ? undefined
      : staged?.workspace.interactions.stygianWellTwistResults.get(twist.interactionKey);
  const domain = useOptionalWorkspaceInteraction(interaction);
  useEffect(() => {
    domain.activate();
    // Loads once per staged result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interaction]);
  useFinishWithout(flow, step, staged !== undefined && interaction === undefined);
  return (
    <StepList
      choiceLabel="Twist result"
      itemIcon={(itemKey: string) => wellArtwork[itemKey] ?? undefined}
      model={domain.result}
      onSelect={(itemKey) => {
        if (twist === undefined || interaction === undefined) return;
        flow.finish(
          itemKey === twist.itemKey
            ? step.commands
            : [...step.commands, interaction.intentFor(itemKey).command],
          step.said,
        );
      }}
    />
  );
}

/** How a pressed switch's fight ends, read where pressing it leaves it; asked, with no default. */
function SwitchOutcomeStep({
  flow,
  step,
}: {
  readonly flow: Flow;
  readonly step: Extract<Step, { readonly kind: 'rowResult' }>;
}) {
  const { staged, row } = useStagedRow(step);
  const outcome = row?.challengeSwitchOutcome;
  const interaction =
    outcome === undefined
      ? undefined
      : staged?.workspace.interactions.challengeSwitches.get(outcome.interactionKey);
  useFinishWithout(flow, step, staged !== undefined && interaction === undefined);
  return (
    <StepList
      choiceLabel="Outcome"
      model={
        outcome === undefined
          ? undefined
          : declaredChoicesPicker(
              outcome.choices.map((choice) => ({
                key: choice.key,
                value: choice.key,
                label: choice.nectar ? `${choice.label} with Nectar` : choice.label,
              })),
              outcome.current ?? undefined,
            )
      }
      onSelect={(key) => {
        const choice = outcome?.choices.find((candidate) => candidate.key === key);
        if (outcome === undefined || interaction === undefined || choice === undefined) return;
        const intent =
          key === outcome.current
            ? undefined
            : interaction.outcomeIntentFor(choice.outcome, choice.nectar);
        flow.finish(
          intent === undefined ? step.commands : [...step.commands, intent.command],
          step.said,
        );
      }}
    />
  );
}

/** The label a list shows for `value`, which fills its stage. */
function pickedLabel<T>(model: ContextualPickerModel<T> | undefined, value: T): string | undefined {
  return model?.sections.flatMap((section) => section.items).find((item) => item.value === value)
    ?.label;
}

/** A step that asks: no value is selected, the edit's own draw being no default. */
function asked<T>(
  model: ContextualPickerModel<T> | undefined,
): ContextualPickerModel<T> | undefined {
  return model === undefined
    ? undefined
    : {
        sections: model.sections.map((section) => ({
          ...section,
          items: section.items.map((item) => ({ ...item, selected: false })),
        })),
      };
}

/** The purchase row whose Travel Deal restock a mark sets, in the room holding `owner`. */
export interface TravelDealRestock {
  readonly owner: SemanticAddress;
  readonly rowKey: string;
}

const NO_COMMANDS: readonly ProjectCommand[] = Object.freeze([]);

/** One list of the item Travel Deal restocks, read where the purchase leaves it. */
interface RefillList<T> {
  readonly model: ContextualPickerModel<T> | undefined;
  readonly icon: (value: T) => ArtworkSource | undefined;
  readonly command: (value: T) => ProjectCommand | undefined;
}

/**
 * The item Travel Deal restocks, read on the staged edit whose purchase or rush row restocks it:
 * asked, or with the stocked item selected where it is the step's default. `onTake` receives the
 * pick's command, none for the stocked item kept, and is called with none where the staged row
 * restocks nothing to pick.
 */
export function TravelDealRestockList({
  defaulted = false,
  onTake,
  owner,
  rowKey,
  staged,
}: {
  readonly defaulted?: boolean;
  readonly onTake: (command: ProjectCommand | undefined) => void;
  readonly owner: SemanticAddress;
  readonly rowKey: string;
  /** Absent while the edit stages. */
  readonly staged: WorkspaceStagedEdit | undefined;
}) {
  const row = staged?.workspace
    .roomOf(owner)
    ?.roomActions?.rows.find((candidate) => candidate.key === rowKey);
  const line = row?.travelDealLine;
  const interactions = staged?.workspace.interactions;
  const interaction =
    line === undefined || interactions === undefined
      ? undefined
      : line.kind === 'worldShop'
        ? interactions.shopOffers.get(
            workspaceInteractionKey(line.offer.rewardControl.owner.address),
          )
        : line.kind === 'hermesShrine'
          ? interactions.hermesShrineOffers.get(line.refill.offerInteractionKey)
          : interactions.stygianWellOffers.get(line.refill.offerInteractionKey);
  const domain = useOptionalWorkspaceInteraction<unknown>(interaction);
  useEffect(() => {
    domain.activate();
    // Loads once per staged refill.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interaction]);
  const none = staged !== undefined && interaction === undefined;
  useEffect(() => {
    if (none) onTake(undefined);
    // Settles once the staged row is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [none]);
  const list = ((): RefillList<unknown> | undefined => {
    if (line === undefined || interactions === undefined) return undefined;
    switch (line.kind) {
      case 'worldShop': {
        const offer = interactions.shopOffers.get(
          workspaceInteractionKey(line.offer.rewardControl.owner.address),
        );
        return {
          model: domain.result as ContextualPickerModel<unknown> | undefined,
          icon: (value) => {
            const selection = value as ShopOptionSelection | null;
            return selection === null
              ? undefined
              : shopItemIcon(selection.optionKey, selection.offer);
          },
          command: (value) =>
            value === null ? undefined : offer?.intentFor(value as ShopOptionSelection).command,
        };
      }
      case 'hermesShrine': {
        const offer = interactions.hermesShrineOffers.get(line.refill.offerInteractionKey);
        return {
          model: domain.result as ContextualPickerModel<unknown> | undefined,
          icon: (value) => rewardIcon(value as string),
          command: (value) => offer?.intentFor(value as string).command,
        };
      }
      case 'stygianWell': {
        const offer = interactions.stygianWellOffers.get(line.refill.offerInteractionKey);
        return {
          model: domain.result as ContextualPickerModel<unknown> | undefined,
          icon: (value) => wellArtwork[value as string] ?? undefined,
          command: (value) => offer?.intentFor(value as string).command,
        };
      }
    }
  })();
  const kept = defaulted
    ? list?.model?.sections.flatMap((section) => section.items).find((item) => item.selected)
    : undefined;
  return (
    <StepList<unknown>
      choiceLabel="Restock"
      {...(list === undefined ? {} : { itemIcon: list.icon })}
      model={defaulted ? list?.model : asked(list?.model)}
      onSelect={(value) => {
        if (kept !== undefined && kept.value === value) {
          onTake(undefined);
          return;
        }
        const command = list?.command(value);
        if (command !== undefined) onTake(command);
      }}
    />
  );
}

/** The item Travel Deal restocked, read in the room as it stands and set on its own. */
function RestockStep({
  flow,
  restock,
}: {
  readonly flow: Flow;
  readonly restock: TravelDealRestock;
}) {
  const staged = useStaged(NO_COMMANDS);
  return (
    <TravelDealRestockList
      defaulted
      onTake={(command) => flow.finish(command === undefined ? [] : [command], 'Restock')}
      owner={restock.owner}
      rowKey={restock.rowKey}
      staged={staged}
    />
  );
}

const AS_DRAWN = 'drawn';
const CUSTOMIZE = 'customize';

/**
 * The fight a locked door's press starts: as drawn, its default, or customized in its draft
 * editor on the staged press.
 */
function UnlockExitFightStep({
  flow,
  step,
}: {
  readonly flow: Flow;
  readonly step: Extract<Step, { readonly kind: 'rowResult' }>;
}) {
  const { staged, row } = useStagedRow(step);
  const encounter = row?.unlockExitEncounter;
  const customizable =
    encounter?.customization !== undefined &&
    staged?.workspace.interactions.unlockExitEncounters.has(encounter.interactionKey) === true;
  useFinishWithout(flow, step, staged !== undefined && !customizable);
  return (
    <StepList
      choiceLabel="Fight"
      model={
        !customizable
          ? undefined
          : declaredChoicesPicker(
              [
                { key: AS_DRAWN, value: AS_DRAWN, label: 'As drawn' },
                { key: CUSTOMIZE, value: CUSTOMIZE, label: 'Customize fight' },
              ],
              AS_DRAWN,
            )
      }
      onSelect={(value) => {
        if (value === AS_DRAWN) flow.finish(step.commands, step.said);
        else flow.dialog(stagedEdit('unlockExitFight', step.owner, step.commands, step.rowKey));
      }}
    />
  );
}

/** Nemesis's event, read where talking to her leaves it. */
function NemesisFamilyStep({
  flow,
  step,
}: {
  readonly flow: Flow;
  readonly step: Extract<Step, { readonly kind: 'nemesisFamily' }>;
}) {
  const staged = useStaged(step.commands);
  const event = staged?.workspace.interactions.nemesisEvents.get(
    workspaceInteractionKey(step.owner),
  );
  return (
    <StepList
      choiceLabel="Event"
      model={event?.familyPicker}
      onSelect={(family) => {
        if (event === undefined) return;
        flow.go(
          {
            kind: 'nemesisDetail',
            commands: [...step.commands, event.familyIntentFor(family).command],
            owner: step.owner,
            ...(step.rowKey === undefined ? {} : { rowKey: step.rowKey }),
            said: step.said,
          },
          [],
          pickedLabel(event.familyPicker, family),
        );
      }}
    />
  );
}

type NemesisPart = 'response' | 'trait' | 'reward';

/** Each of her event's stages, named as its list is: a contest's answer is its result. */
function nemesisPartName(part: NemesisPart, kind: AuthoredNemesisRandomEventOutcome['kind']) {
  switch (part) {
    case 'response':
      return kind === 'damageContest' ? 'Result' : 'Response';
    case 'trait':
      return 'Boon';
    case 'reward':
      return 'Reward';
  }
}

/** The row field showing each of her event's stages. */
const nemesisPartFields: Record<NemesisPart, string> = {
  response: 'response',
  trait: 'boon',
  reward: 'reward',
};

interface NemesisAnswers {
  readonly response?: string;
  readonly traitKey?: string;
  readonly rewardType?: string;
}

/**
 * Her chosen event's stages in the game's order, read where choosing the event leaves it: what
 * she trades, then her answer; a contest's result, then the item only a success draws.
 */
function NemesisDetailStep({
  flow,
  step,
}: {
  readonly flow: Flow;
  readonly step: Extract<Step, { readonly kind: 'nemesisDetail' }>;
}) {
  const staged = useStaged(step.commands);
  const event = staged?.workspace.interactions.nemesisEvents.get(
    workspaceInteractionKey(step.owner),
  );
  const domain = useOptionalWorkspaceInteraction(event);
  useEffect(() => {
    domain.activate();
    // Loads once per staged event.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event]);
  const [picked, setPicked] = useState<NemesisAnswers>({});
  const value = event?.value ?? null;
  const asksResponse = event?.outcome !== undefined && event.outcome.choices.length > 1;
  const asksTrait = value?.kind === 'traitTrade' && domain.result?.traitPicker !== undefined;
  const asksReward =
    event?.fixedResultLabel === undefined && domain.result?.rewardPicker !== undefined;
  /** Her stages once these are picked: a failed contest draws no item of hers. */
  const partsFor = (answers: NemesisAnswers): readonly NemesisPart[] =>
    event === undefined || value === null || !event.contextReached
      ? []
      : value.kind === 'damageContest'
        ? [
            ...(asksResponse ? (['response'] as const) : []),
            ...(asksReward && answers.response !== 'failure' ? (['reward'] as const) : []),
          ]
        : [
            ...(asksTrait ? (['trait'] as const) : []),
            ...(asksReward ? (['reward'] as const) : []),
            ...(asksResponse ? (['response'] as const) : []),
          ];
  const answerOf = (answers: NemesisAnswers, part: NemesisPart) =>
    part === 'response'
      ? answers.response
      : part === 'trait'
        ? answers.traitKey
        : answers.rewardType;
  /** The first stage still unasked once these are picked. */
  const unasked = (answers: NemesisAnswers) =>
    partsFor(answers).find((candidate) => answerOf(answers, candidate) === undefined);
  const parts = partsFor(picked);
  const part = unasked(picked);
  const settle = (answers: NemesisAnswers) => {
    if (event === undefined || value === null) return;
    const answered: AuthoredNemesisRandomEventOutcome =
      answers.response === undefined
        ? value
        : value.kind === 'damageContest'
          ? { ...value, result: answers.response as 'success' | 'failure' }
          : value.kind === 'freeItem'
            ? value
            : { ...value, response: answers.response as 'accept' | 'decline' };
    const traded =
      answered.kind === 'traitTrade' && answers.traitKey !== undefined
        ? { ...answered, traitKey: answers.traitKey }
        : answered;
    const reward =
      answers.rewardType === undefined ? event.reward : { rewardType: answers.rewardType };
    flow.finish(
      [...step.commands, event.detailIntentFor({ ...traded, reward }).command],
      step.said,
    );
  };
  /** Records a stage, settling the event when nothing is left to ask. */
  const answer = (answers: NemesisAnswers, label: string | undefined) => {
    if (unasked(answers) === undefined) {
      settle(answers);
      return;
    }
    if (label !== undefined) flow.fill(label);
    setPicked(answers);
  };
  const kind = value?.kind ?? 'freeItem';
  // The event names its stages: the one being asked, then those after it.
  const laterParts = part === undefined ? [] : parts.slice(parts.indexOf(part) + 1);
  useEffect(() => {
    if (part !== undefined)
      flow.within(
        nemesisPartName(part, kind),
        laterParts.map((later) => nemesisPartName(later, kind)),
      );
    // Names the stages once per asked part.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part, laterParts.join('\n')]);
  // Her row shows each stage as it is picked, and those still to ask empty.
  const labels: Record<NemesisPart, string | undefined> = {
    response: event?.outcome?.choices.find((choice) => choice.value === picked.response)?.label,
    trait:
      picked.traitKey === undefined
        ? undefined
        : pickedLabel(domain.result?.traitPicker, picked.traitKey),
    reward:
      picked.rewardType === undefined
        ? undefined
        : pickedLabel(domain.result?.rewardPicker, picked.rewardType),
  };
  useEffect(() => {
    if (part === undefined) return;
    flow.pend({
      fields: new Map(
        parts.map((asked): [string, PendingField] => {
          const shown = answerOf(picked, asked);
          return [
            nemesisPartFields[asked],
            shown === undefined
              ? { kind: 'empty' }
              : { kind: 'picked', value: shown, label: labels[asked] ?? shown },
          ];
        }),
      ),
      current: nemesisPartFields[part],
    });
    // Holds the stages once per asked part.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part, parts.join('\n'), picked.response, picked.traitKey, picked.rewardType]);
  const ready = event !== undefined && (domain.result !== undefined || !event.contextReached);
  // Nothing left to ask: the event is the whole edit.
  useEffect(() => {
    if (!ready || part !== undefined) return;
    if (parts.length === 0) flow.finish(step.commands, step.said);
    // Settles once the staged event is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, part]);
  if (!ready || part === undefined)
    return <StepList choiceLabel="Event" model={undefined} onSelect={() => undefined} />;
  switch (part) {
    case 'response': {
      const outcome = event.outcome!;
      return (
        <StepList
          choiceLabel={nemesisPartName('response', kind)}
          key="response"
          model={declaredChoicesPicker(
            outcome.choices.map((choice) => ({
              key: choice.value,
              value: choice.value,
              label: choice.label,
            })),
            undefined,
          )}
          onSelect={(response) =>
            answer(
              { ...picked, response },
              outcome.choices.find((choice) => choice.value === response)?.label,
            )
          }
        />
      );
    }
    case 'trait':
      return (
        <StepList
          choiceLabel={nemesisPartName('trait', kind)}
          itemIcon={(traitKey) => traitIcon(traitKey)}
          key="trait"
          model={domain.result!.traitPicker}
          onSelect={(traitKey) =>
            answer({ ...picked, traitKey }, pickedLabel(domain.result!.traitPicker, traitKey))
          }
        />
      );
    case 'reward':
      return (
        <StepList
          choiceLabel={nemesisPartName('reward', kind)}
          itemIcon={(rewardType) => rewardIcon(rewardType)}
          key="reward"
          model={domain.result!.rewardPicker}
          onSelect={(rewardType) =>
            answer({ ...picked, rewardType }, pickedLabel(domain.result!.rewardPicker, rewardType))
          }
        />
      );
  }
}

/**
 * The picker of a thing's verbs at one position: the live row's frontier, a gap, or a placed
 * row, whose current way is selected and whose picks replace it in place. A verb with a result
 * continues in the same list with that result's steps; a trait offer, Pom, Anvil or Path of
 * Stars result opens its dialog on the staged verb. Every pick is the whole edit, dispatched
 * once; closing the picker at any step drops it. It anchors on its trigger alone.
 */
export function VerbPicker({
  acts,
  announce,
  applied = (label) => `${label} added to the timeline.`,
  children,
  current,
  entry,
  footer,
  heading,
  interactions,
  itemKey,
  label,
  menu,
  onApplied,
  refused,
  restock,
  result,
  rowKey,
  sentence,
  takeOnly,
}: {
  /** One part of an object: only the picks acting on its row are listed. */
  readonly acts?: string;
  readonly announce: (message: string) => void;
  /** What applying a verb of this label announces. */
  readonly applied?: (label: string) => string;
  /** The trigger, which keeps its own name and marks. */
  readonly children: ReactElement;
  /** A placed row's own way, listed alone where its position offers no other. */
  readonly current?: string;
  /**
   * Why that own way, listed alone, cannot be taken again there: it is shown refused with this
   * reason, never as a pick that does nothing.
   */
  readonly refused?: string;
  /** What else its mark offers, under the verbs: given the picker's close. */
  readonly footer?: (close: () => void) => ReactNode;
  /** What the verbs act on, pictured above them: a door with its room and rewards. */
  readonly heading?: ReactNode;
  readonly interactions: WorkspaceInteractionCatalog;
  /** The live thing whose verbs are listed; a row's picker lists its one thing. */
  readonly itemKey?: string;
  /** The list's name: the thing or row its verbs act on. */
  readonly label: string;
  readonly menu: WorkspaceLoadable<WorkspaceVerbMenus | undefined>;
  /**
   * Called once a verb applies, and once a staged verb's dialog opens (`staged`), whose row waits
   * for the dialog's Save.
   */
  readonly onApplied?: (staged?: true) => void;
  /** One pick of the thing, listed alone: a door mark's Unlock or Reroll. */
  readonly entry?: string;
  /** Opens at the row's current way's result, where that way lists one. */
  readonly result?: true;
  /** The placed row the picker reopens, which its decision is drawn on where a pick names none. */
  readonly rowKey?: string;
  /** The item Travel Deal restocked on this mark's slot, set from it as its own decision. */
  readonly restock?: TravelDealRestock;
  /**
   * Opened from a map mark, which has no row of fields: a multi-stage pick spells out the
   * decision's sentence above its list.
   */
  readonly sentence?: true;
  /** Takes the one listed verb at once, its trigger already naming it. */
  readonly takeOnly?: true;
}) {
  const dispatch = useAppDispatch();
  const rowFlow = useContext(RowFlowContext);
  const inline = useContext(InlinePickersContext);
  const publish = useContext(RowDraftContext);
  const stage = useContext(WorkspaceStageContext);
  const executeCommands = useCommandsIntent();
  const controller = useWorkspaceInteractionController<WorkspaceVerbMenus | undefined>();
  const observed = controller.observe(menu);
  const loaded = observed.result;
  // A change to the published plan drops the pick in progress.
  const [opened, setAt] = useState<{
    readonly step: Step;
    readonly depth: number;
    readonly menu: WorkspaceLoadable<WorkspaceVerbMenus | undefined>;
    /** The decision so far: the verb, then each filled stage. */
    readonly filled?: readonly FilledPart[];
    /** The stages after this step, as the picks so far name them. */
    readonly later?: readonly string[];
    /** The stage being filled, where the step names it more closely than its kind. */
    readonly stage?: string;
    /** The row's stages the step asks itself, where it holds several. */
    readonly pending?: RowPending;
  }>();
  const at = opened?.menu === menu ? opened : undefined;
  const step = at?.step;
  const open = step !== undefined;
  // The fields of the row drawn while the decision is filled, which the picker opens under.
  const [, fieldsChanged] = useReducer((count: number) => count + 1, 0);
  const [drawn] = useState<RowFlowFields>(() => ({ fields: new Map(), changed: fieldsChanged }));
  // Off the map and outside a popover, the decision is drawn as the row it settles into.
  const draws = publish !== undefined && sentence !== true && inline === undefined;
  const draft = useDraftStage(draws ? step : undefined, stage);
  const listed =
    loaded === undefined
      ? []
      : itemKey === undefined
        ? ([...loaded.items.values()][0] ?? [])
        : (loaded.items.get(itemKey) ?? []);
  const entries =
    entry !== undefined
      ? listed.filter((candidate) => candidate.key === entry)
      : acts === undefined
        ? listed
        : listed.filter((entry) => entry.acts === undefined || entry.acts === acts);
  const shown: readonly WorkspaceVerbMenuEntry[] =
    entries.length > 0 || current === undefined
      ? entries
      : [
          {
            key: 'current',
            label: current,
            current: true,
            ...(refused === undefined ? {} : { disabled: { reason: refused } }),
            take: { kind: 'current' },
          },
        ];
  const close = () => setAt(undefined);
  const finish = (commands: readonly ProjectCommand[], said: string) => {
    close();
    if (commands.length === 0) return;
    executeCommands({ commands });
    announce(applied(said));
    onApplied?.();
  };
  const flow: Flow = {
    go: (next: Step, later?: readonly string[], picked?: string) => {
      const current = at?.step;
      // A list after a list narrows the same thing (a reward, then its god): the picker stays on
      // its stage, which fills only once the thing is chosen.
      if (at !== undefined && current?.kind === 'entries' && next.kind === 'entries') {
        setAt({ ...at, step: next, depth: at.depth + 1, stage: at.stage ?? current.choiceLabel });
        return;
      }
      const stage = current === undefined ? undefined : (at?.stage ?? stageOf(current));
      // The verb opens the sentence; each later pick fills its stage.
      const filled: readonly FilledPart[] =
        current?.kind === 'verbs' || current === undefined
          ? next.kind === 'verbs' || !('said' in next) || next.said === ''
            ? []
            : [{ value: next.said }]
          : stage === undefined || picked === undefined
            ? (at?.filled ?? [])
            : [...(at?.filled ?? []), { stage, value: picked }];
      const bound = next.kind === 'rerollTarget' ? next.target : undefined;
      const press =
        next.kind === 'rerollTarget' && bound !== undefined
          ? requireWorkspaceInteraction(interactions.roomRerolls, next.interactionKey).pressIntent(
              bound,
              next.index,
            )
          : undefined;
      if (next.kind === 'rerollTarget' && press !== undefined && next.rowKey === undefined) {
        finish([press.command], next.said);
        return;
      }
      const step: Step =
        next.kind === 'rerollTarget' && press !== undefined && next.rowKey !== undefined
          ? {
              kind: 'rerollResult',
              commands: [press.command],
              interactionKey: next.interactionKey,
              rowKey: next.rowKey,
              said: next.said,
            }
          : next;
      setAt({
        step,
        depth: (at?.depth ?? 0) + 1,
        menu,
        filled,
        // A step that names none continues with what the earlier picks named, less itself.
        later: later ?? at?.later?.slice(1) ?? [],
      });
    },
    finish,
    dialog: (edit: StagedEdit) => {
      close();
      dispatch(stagedEditOpened(edit));
      onApplied?.(true);
    },
    within: (stage, later) =>
      setAt((prior) =>
        prior === undefined || (prior.stage === stage && sameNames(prior.later, later))
          ? prior
          : { ...prior, stage, later },
      ),
    fill: (picked) =>
      setAt((prior) => {
        if (prior === undefined) return prior;
        const stage = prior.stage ?? stageOf(prior.step);
        return stage === undefined
          ? prior
          : { ...prior, filled: [...(prior.filled ?? []), { stage, value: picked }] };
      }),
    pend: (pending) => setAt((prior) => (prior === undefined ? prior : { ...prior, pending })),
  };
  const body = () => {
    switch (step?.kind) {
      case undefined:
        return null;
      case 'verbs': {
        // Activation is synchronous: once opened, an empty result is the position's answer.
        if (observed.pending)
          return <StepList choiceLabel={label} model={undefined} onSelect={() => undefined} />;
        const way = result === true ? shown.find((entry) => entry.current === true) : undefined;
        // A mark with nothing else to do here opens at its restock.
        if (restock !== undefined && shown.length === 0)
          return <RestockStep flow={flow} restock={restock} />;
        const entries = (
          <EntriesStep
            flow={flow}
            step={
              way?.take.kind === 'next'
                ? {
                    kind: 'entries',
                    choiceLabel: way.take.choiceLabel,
                    entries: way.take.entries,
                    said: way.label,
                  }
                : { kind: 'entries', choiceLabel: label, entries: shown, said: '' }
            }
            takeOnly={takeOnly === true && way === undefined}
          />
        );
        const pictured =
          heading === undefined ? (
            entries
          ) : (
            <>
              <div className="verb-picker-heading">{heading}</div>
              {entries}
            </>
          );
        return restock === undefined ? (
          pictured
        ) : (
          <>
            {pictured}
            <div className="verb-picker-footer">
              <button
                className="room-map-restock"
                onClick={() => flow.go({ kind: 'restock', restock })}
                type="button"
              >
                Restock
              </button>
            </div>
          </>
        );
      }
      case 'entries':
        return <EntriesStep flow={flow} step={step} />;
      case 'fountain':
        return <FountainStep flow={flow} step={step} />;
      case 'pomTarget':
        return <PomTargetStep flow={flow} step={step} />;
      case 'rerollTarget':
        return <RerollTargetStep flow={flow} interactions={interactions} step={step} />;
      case 'rerollResult':
        return <RerollResultStep flow={flow} step={step} />;
      case 'roll':
        return <RollStep flow={flow} step={step} />;
      case 'rowResult':
        switch (step.picker) {
          case 'stygianWellTwist':
            return <TwistStep flow={flow} step={step} />;
          case 'challengeSwitchOutcome':
            return <SwitchOutcomeStep flow={flow} step={step} />;
          case 'unlockExitFight':
            return <UnlockExitFightStep flow={flow} step={step} />;
        }
        return null;
      case 'restock':
        return <RestockStep flow={flow} restock={step.restock} />;
      case 'nemesisFamily':
        return <NemesisFamilyStep flow={flow} step={step} />;
      case 'nemesisDetail':
        return <NemesisDetailStep flow={flow} step={step} />;
    }
  };
  const stageName = step === undefined ? undefined : (at?.stage ?? stageOf(step));
  const field = step === undefined ? undefined : fieldOf(step);
  // The row's stages the picker holds: a step's own, or the one field its list fills, empty until
  // its thing is chosen (a reward's god is picked in the same list, never shown on the row).
  const held = at?.pending;
  const pending = useMemo((): RowPending | undefined => {
    if (step === undefined || step.kind === 'verbs' || field === undefined) return undefined;
    if (held !== undefined) return held;
    const asks =
      step.kind === 'entries' || step.kind === 'rerollResult' || step.kind === 'nemesisFamily';
    return {
      fields: asks ? new Map([[field, { kind: 'empty' as const }]]) : new Map(),
      current: field,
    };
  }, [step, field, held]);
  // Draws the decision as its row while it is filled; the row goes when the picker closes.
  // A layout effect: drawn in the pick's own commit, the row never re-anchors the open
  // picker from inside a resize observation (a "ResizeObserver loop" error otherwise).
  const published = useRef(false);
  useLayoutEffect(() => {
    if (publish === undefined) return;
    if (draft === undefined || pending === undefined) {
      if (step === undefined && published.current) {
        published.current = false;
        publish(undefined);
      }
      return;
    }
    published.current = true;
    const drawnRowKey = draft.rowKey ?? rowKey;
    publish({
      staged: draft.staged,
      ...(drawnRowKey === undefined ? {} : { rowKey: drawnRowKey }),
      scope: drawn,
      pending,
      ...(draft.labelOnly ? { labelOnly: true as const } : {}),
    });
  }, [draft, drawn, pending, publish, rowKey, step]);
  useEffect(
    () => () => {
      if (published.current) publish?.(undefined);
    },
    [publish],
  );
  const headed =
    sentence === true && stageName !== undefined ? (
      <>
        <SentenceHeader filled={at?.filled ?? []} later={at?.later ?? []} stage={stageName} />
        {body()}
      </>
    ) : undefined;
  // On a Timeline row, each step opens under the field it fills: on the row drawn while it is
  // filled, else on the row as it stands.
  const asked = pending?.current ?? field;
  const anchor =
    asked === undefined
      ? undefined
      : ((draws && draft !== undefined ? drawn.fields.get(asked) : undefined) ??
        rowFlow?.fields.get(asked));
  return (
    <StepPopover
      anchor={anchor}
      body={
        headed !== undefined ? (
          headed
        ) : footer === undefined || step?.kind !== 'verbs' ? (
          body()
        ) : (
          <>
            {body()}
            <div className="verb-picker-footer">{footer(close)}</div>
          </>
        )
      }
      depth={at?.depth}
      label={label}
      onOpenChange={(next) => {
        if (!next) {
          close();
          return;
        }
        controller.activate(menu);
        setAt({ step: { kind: 'verbs' }, depth: 0, menu });
      }}
      open={open}
    >
      {children}
    </StepPopover>
  );
}

/** The edit a step has staged so far, drawn as the row it settles into. */
interface DraftStage {
  readonly staged: WorkspaceStagedEdit;
  /** The row the edit places; absent where the step's pick names none. */
  readonly rowKey?: string;
  /** Only the row's label: the picks so far reach none of its later decisions. */
  readonly labelOnly: boolean;
}

/**
 * A pick's commands that place its row, the first open one of a list: a list whose own picks
 * are not staged yet draws its row from one of them, its own field shown empty.
 */
function placingPick(
  entries: readonly WorkspaceVerbMenuEntry[],
):
  | { readonly commands: readonly ProjectCommand[]; readonly rowKey?: string | undefined }
  | undefined {
  for (const entry of [
    ...entries.filter((candidate) => candidate.disabled === undefined),
    ...entries.filter((candidate) => candidate.disabled !== undefined),
  ]) {
    const take = entry.take;
    switch (take.kind) {
      case 'commit':
        return { commands: take.intent.commands };
      case 'staged':
        return { commands: take.commands, rowKey: take.rowKey };
      case 'next': {
        const inner = placingPick(take.entries);
        if (inner !== undefined) return inner;
        break;
      }
      case 'current':
      case 'rerollPress':
        break;
    }
  }
  return undefined;
}

/** The edit `step` leaves staged, read once with the step's own list. */
function useDraftStage(
  step: Step | undefined,
  stage: StructuredWorkspaceProjection['stage'] | undefined,
): DraftStage | undefined {
  const placing = useMemo(() => {
    switch (step?.kind) {
      case 'fountain':
      case 'pomTarget':
      case 'rerollResult':
      case 'roll':
      case 'rowResult':
      case 'nemesisFamily':
      case 'nemesisDetail':
        return { commands: step.commands, rowKey: step.rowKey, labelOnly: false };
      case 'entries': {
        const pick = placingPick(step.entries);
        return pick === undefined ? undefined : { ...pick, labelOnly: true };
      }
      default:
        return undefined;
    }
  }, [step]);
  const loadable = useMemo(
    () =>
      placing === undefined || stage === undefined
        ? undefined
        : sharedWorkspaceInteraction(stage(placing.commands)),
    [placing, stage],
  );
  const { activate, result } = useOptionalWorkspaceInteraction(loadable);
  useEffect(() => {
    activate();
    // Stages once per step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadable]);
  const drawn = useMemo(
    () =>
      placing === undefined || result === undefined
        ? undefined
        : {
            staged: result,
            ...(placing.rowKey === undefined ? {} : { rowKey: placing.rowKey }),
            labelOnly: placing.labelOnly,
          },
    [placing, result],
  );
  // The row stays as drawn while the next step's edit stages, so its picker keeps its field.
  const [last, setLast] = useState<DraftStage>();
  const kept = placing === undefined ? undefined : (drawn ?? last);
  if (kept !== last) setLast(kept);
  return kept;
}

/**
 * The picker's popover on its trigger, its current step's list keyed by the step's depth; inside
 * a popover, the list hangs under its field in that popover's layer instead.
 */
function StepPopover({
  anchor,
  body,
  children,
  current = false,
  depth,
  label,
  onOpenChange,
  open,
}: {
  /** The row field the current step fills, which the list opens under in place of the trigger. */
  readonly anchor?: HTMLElement | undefined;
  readonly body: ReactNode;
  readonly children: ReactElement;
  /** Marks the trigger as the field a pending row's open step fills. */
  readonly current?: boolean;
  readonly depth: number | undefined;
  readonly label: string;
  readonly onOpenChange: (open: boolean) => void;
  readonly open: boolean;
}) {
  const trigger = useRef<HTMLSpanElement>(null);
  // The list opens under the field, else under the trigger; read as the popover places itself.
  const anchorRef = useMemo(
    () => ({
      get current() {
        return anchor ?? trigger.current?.firstElementChild ?? null;
      },
    }),
    [anchor],
  );
  const inline = useContext(InlinePickersContext);
  const inlineId = useId();
  const flows = inline?.open;
  useEffect(() => {
    if (flows === undefined || !open) return;
    const close = () => onOpenChange(false);
    flows.add(close);
    return () => {
      flows.delete(close);
    };
  }, [flows, onOpenChange, open]);
  // Marked while open, so a row held for its pick still takes this picker's input.
  if (inline !== undefined) {
    const control = children as ReactElement<{
      readonly onClick?: (event: MouseEvent<HTMLElement>) => void;
    }>;
    return (
      <span
        className="live-action-menu"
        {...(current ? { 'data-current': '' } : {})}
        {...(open ? { 'data-picker-open': '' } : {})}
        ref={trigger}
      >
        {cloneElement(control, {
          'aria-controls': open ? inlineId : undefined,
          'aria-expanded': open,
          onClick: (event: MouseEvent<HTMLElement>) => {
            control.props.onClick?.(event);
            if (!event.defaultPrevented) onOpenChange(!open);
          },
        } as never)}
        {open ? (
          <InlinePickerList
            field={() => anchorRef.current}
            id={inlineId}
            label={label}
            trigger={() => trigger.current?.firstElementChild ?? null}
          >
            <div key={depth}>{body}</div>
          </InlinePickerList>
        ) : null}
      </span>
    );
  }
  return (
    <span
      className="live-action-menu"
      {...(current ? { 'data-current': '' } : {})}
      {...(open ? { 'data-picker-open': '' } : {})}
      ref={trigger}
    >
      <Popover.Root onOpenChange={onOpenChange} open={open}>
        <Popover.Trigger asChild>{children}</Popover.Trigger>
        <Popover.Anchor virtualRef={anchorRef} />
        <Popover.Portal>
          <Popover.Content
            align="start"
            aria-label={label}
            className="contextual-picker-popover"
            collisionPadding={12}
            data-row-field={anchor?.dataset.rowField}
            side="bottom"
            sideOffset={6}
          >
            <div key={depth}>{body}</div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </span>
  );
}

/**
 * A door as one unit: its room, then each reward the door shows (one per Fields cage), each a
 * step of one edit. A door whose room is fixed starts at its rewards.
 */
export interface DoorFlow {
  /** The door's room picker; absent where its room is not chosen here. */
  readonly roomInteractionKey?: string;
  /** The door's room as it stands; absent while it has none. */
  readonly room?: OccurrenceAddress;
}

/** One step of a door's flow, each carrying the commands every step before it chose. */
type DoorStep =
  | { readonly kind: 'room' }
  | {
      readonly kind: 'reward';
      readonly room: OccurrenceAddress;
      readonly commands: readonly ProjectCommand[];
      /** The step's reward, by its place among the door's editable rewards. */
      readonly slot: number;
      /** Where the room's own edit moves focus once the door's edit applies. */
      readonly focus?: WorkspaceCommandIntent['focus'];
    };

/** A door's flow in progress, from the field it was opened at. */
interface DoorSession {
  readonly step: DoorStep;
  readonly depth: number;
  readonly interactions: WorkspaceInteractionCatalog;
  /** The field the flow opened at, which hosts a step whose own field shows no picker. */
  readonly origin: DoorField;
}

/** A field of a door's flow: its room, or a reward by its place among the door's rewards. */
export type DoorField = 'room' | number;

/**
 * One door's flow shared by its fields' pickers, so each step's list opens under the field it
 * fills: the room, then each reward's chip.
 */
interface DoorFlowScopeValue {
  readonly session: readonly [
    DoorSession | undefined,
    Dispatch<SetStateAction<DoorSession | undefined>>,
  ];
  /** The fields showing a picker now, each registered as it mounts. */
  readonly fields: ReadonlySet<DoorField>;
  readonly register: (field: DoorField) => () => void;
  /** The published plan's interactions, which an open flow belongs to. */
  readonly interactions: WorkspaceInteractionCatalog;
  /** True while the open flow has an edit staged and its row is read where that edit leaves it. */
  readonly pending: boolean;
}

const DoorFlowScopeContext = createContext<DoorFlowScopeValue | undefined>(undefined);

/** A door's flow with an edit staged: its row is read in `staged`, `current` its open field. */
export interface DoorFlowPending {
  readonly staged: WorkspaceStagedEdit;
  readonly current: DoorField;
}

/**
 * Holds one door's fields, whose pickers then share one flow that moves from field to field.
 * While a step holds an edit, the door's row is read where that edit leaves it: `children`
 * renders the one row from the staged plan, pending, until the flow is taken or dropped.
 */
export function DoorFlowScope({
  children,
  interactions,
}: {
  readonly children: (pending: DoorFlowPending | undefined) => ReactNode;
  readonly interactions: WorkspaceInteractionCatalog;
}) {
  const session = useState<DoorSession>();
  const [fields, setFields] = useState<ReadonlySet<DoorField>>(() => new Set());
  const register = useCallback((field: DoorField) => {
    setFields((shown) => (shown.has(field) ? shown : new Set(shown).add(field)));
    return () =>
      setFields((shown) => {
        if (!shown.has(field)) return shown;
        const next = new Set(shown);
        next.delete(field);
        return next;
      });
  }, []);
  // A change to the published plan drops the pick in progress.
  const open = session[0]?.interactions === interactions ? session[0] : undefined;
  const commands =
    open?.step.kind === 'reward' && open.step.commands.length > 0 ? open.step.commands : undefined;
  const staged = useStaged(commands);
  // The row stays where the last step left it while the next step's edit stages.
  const [last, setLast] = useState<WorkspaceStagedEdit>();
  const kept = commands === undefined ? undefined : (staged ?? last);
  if (kept !== last) setLast(kept);
  const current = open === undefined ? undefined : doorFieldOf(open.step);
  const pending = useMemo(
    () => (kept === undefined || current === undefined ? undefined : { staged: kept, current }),
    [kept, current],
  );
  const value = useMemo(
    () => ({ session, fields, register, interactions, pending: pending !== undefined }),
    [session, fields, register, interactions, pending],
  );
  return (
    <DoorFlowScopeContext.Provider value={value}>{children(pending)}</DoorFlowScopeContext.Provider>
  );
}

/** The field a step fills. */
function doorFieldOf(step: DoorStep): DoorField {
  return step.kind === 'room' ? 'room' : step.slot;
}

/** The room a door's room command leaves it leading to; undefined for a decision's own room. */
function doorRoomOf(command: ProjectCommand): OccurrenceAddress | undefined {
  switch (command.kind) {
    case 'CreateTarget':
      return createOccurrenceAddress(
        createBiomeAddress(command.target.routeKey, command.target.biomeKey),
        command.occurrenceId,
      );
    case 'ReplaceOccurrenceRoom':
    case 'ReplaceAnomalyReplacedRoom':
      return command.occurrence;
    default:
      return undefined;
  }
}

/**
 * The picker of one door: its room, then each reward it shows, read where the steps before leave
 * the edit, so a room change lets settlement clear a reward that no longer fits and the reward
 * step asks again. Opened on a reward, it starts at that reward. Every pick is the whole edit,
 * dispatched once; closing the picker at any step drops it.
 */
export function DoorPicker({
  at,
  children,
  door,
  interactions,
  label,
}: {
  /** Where the flow opens: the room, or the reward at this place among the door's rewards. */
  readonly at: 'room' | number;
  /** The trigger, which keeps its own name and marks. */
  readonly children: ReactElement;
  readonly door: DoorFlow;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly label: string;
}) {
  const dispatch = useAppDispatch();
  const executeCommands = useCommandsIntent();
  const scope = useContext(DoorFlowScopeContext);
  const local = useState<DoorSession>();
  const [opened, setAt] = scope?.session ?? local;
  const register = scope?.register;
  useEffect(() => register?.(at), [register, at]);
  // The flow belongs to the published plan, even where its row is read in a staged one.
  const published = scope?.interactions ?? interactions;
  // A change to the published plan drops the pick in progress.
  const session = opened?.interactions === published ? opened : undefined;
  // Each step opens under the field it fills; a field showing no picker leaves it where it opened.
  const host =
    session === undefined
      ? undefined
      : scope?.fields.has(doorFieldOf(session.step)) === true
        ? doorFieldOf(session.step)
        : session.origin;
  const current = host === at ? session : undefined;
  const close = () => setAt(undefined);
  const finish = (commands: readonly ProjectCommand[], focus?: WorkspaceCommandIntent['focus']) => {
    close();
    if (commands.length === 0) return;
    if (focus?.timing === 'before') dispatch(semanticOwnerFocused(focus.owner));
    executeCommands({ commands });
    if (focus?.timing === 'after') dispatch(semanticOwnerFocused(focus.owner));
  };
  const go = (step: DoorStep) =>
    setAt({
      step,
      depth: (current?.depth ?? 0) + 1,
      interactions: published,
      origin: current?.origin ?? at,
    });
  const start = (): DoorStep | undefined =>
    at === 'room' && door.roomInteractionKey !== undefined
      ? { kind: 'room' }
      : door.room === undefined
        ? undefined
        : { kind: 'reward', room: door.room, commands: [], slot: at === 'room' ? 0 : at };
  const step = current?.step;
  const body = () => {
    switch (step?.kind) {
      case undefined:
        return null;
      case 'room':
        return (
          <DoorRoomStep
            door={door}
            interactions={published}
            label={label}
            onPick={(intent) => {
              const room = intent === undefined ? door.room : doorRoomOf(intent.command);
              const commands = intent === undefined ? [] : [intent.command];
              if (room === undefined) finish(commands, intent?.focus);
              else
                go({
                  kind: 'reward',
                  room,
                  commands,
                  slot: 0,
                  ...(intent?.focus === undefined ? {} : { focus: intent.focus }),
                });
            }}
          />
        );
      case 'reward':
        return (
          <DoorRewardStep
            finish={(commands) => finish(commands, step.focus)}
            next={(commands) => go({ ...step, commands, slot: step.slot + 1 })}
            step={step}
          />
        );
    }
  };
  return (
    <StepPopover
      body={body()}
      current={scope?.pending === true && current !== undefined}
      depth={current?.depth}
      label={label}
      onOpenChange={(next) => {
        if (!next) {
          close();
          return;
        }
        // A pending door is filled by its open picker; its other fields wait for it.
        if (scope?.pending === true) return;
        const first = start();
        if (first !== undefined)
          setAt({ step: first, depth: 0, interactions: published, origin: at });
      }}
      open={step !== undefined}
    >
      {children}
    </StepPopover>
  );
}

/** A door's room, its current room selected; picking it again keeps the room. */
function DoorRoomStep({
  door,
  interactions,
  label,
  onPick,
}: {
  readonly door: DoorFlow;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly label: string;
  /** The room's edit, none where the current room is kept. */
  readonly onPick: (intent: WorkspaceCommandIntent | undefined) => void;
}) {
  const interaction = requireWorkspaceInteraction(interactions.rooms, door.roomInteractionKey!);
  const domain = useWorkspaceInteraction(interaction);
  useEffect(() => {
    domain.activate();
    // Loads once per room picker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interaction]);
  if (interaction.kind === 'startRoom') return null;
  return (
    <StepList<RoomDeclaration>
      choiceLabel={label}
      itemIcon={(room) => roomKindIcon(interaction.roomIcon(room))}
      model={domain.result}
      onSelect={(room) =>
        onPick(
          interaction.selected?.gameName === room.gameName
            ? undefined
            : interaction.intentFor(room.gameName),
        )
      }
    />
  );
}

/**
 * One reward the door shows, read where the steps before leave the edit, its standing value
 * selected; the door's last reward, or a door showing none, takes the edit.
 */
function DoorRewardStep({
  finish,
  next,
  step,
}: {
  readonly finish: (commands: readonly ProjectCommand[]) => void;
  readonly next: (commands: readonly ProjectCommand[]) => void;
  readonly step: Extract<DoorStep, { readonly kind: 'reward' }>;
}) {
  const staged = useStaged(step.commands);
  const rewards = staged?.workspace
    .roomOf(step.room)
    ?.offerRewardRewards.filter(
      (reward) => reward.control !== undefined && reward.control.shopOption === undefined,
    );
  const reward = rewards?.[step.slot];
  const resolver =
    reward?.control === undefined
      ? undefined
      : staged?.workspace.interactions.rewards.get(
          workspaceInteractionKey(reward.control.owner.address),
        );
  const done = staged !== undefined && resolver === undefined;
  useEffect(() => {
    if (done) finish(step.commands);
    // Settles once the staged door is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);
  if (reward === undefined || resolver === undefined)
    return <StepList choiceLabel="Reward" model={undefined} onSelect={() => undefined} />;
  const standing = reward.control?.offer ?? undefined;
  return (
    <RewardSteps
      current={standing}
      heading={rewards!.length > 1 ? reward.label : undefined}
      onCommit={(offer) => {
        const commands =
          standing !== undefined && sameRewardOffer(standing, offer)
            ? step.commands
            : [...step.commands, resolver.intentFor(offer).command];
        if (step.slot + 1 >= rewards!.length) finish(commands);
        else next(commands);
      }}
      resolver={resolver}
    />
  );
}
