import { useRef, useState } from 'react';
import type { SemanticAddress } from '@run-planner/engine/authored-project';
import type {
  WorkspaceCommandsIntent,
  WorkspaceInteractionCatalog,
  WorkspaceRoomPlanEnd,
} from '@planner/projections/structured-workspace';
import { semanticOwnerControlElementId } from '@planner/ui/feedback/semanticOwner';
import type { WorkspacePlanEndAvailability } from '@planner/projections/structured-workspace';
import type {
  ContextualPickerItem,
  ContextualPickerModel,
  ContextualPickerSection,
} from '@planner/projections/contextual/contextualPicker';
import { ContextualPickerPopover } from '@planner/ui/controls/ContextualPicker';
import { hintProps } from '@planner/ui/controls/hint';
import { candidateWaitingHint } from '@planner/ui/feedback/candidatePresentation';
import {
  useAuthoringLocked,
  useFindingMark,
  type FindingMarkProps,
} from '@planner/ui/feedback/useFindingTarget';
import { DoorChipFace } from './DecisionWorkbench';
import { doorChipMapLink } from './doorSummary';
import {
  batchLeaveOptions,
  endKey,
  useLeavePick,
  type BatchNode,
  type LeaveOption,
} from './leaveOptions';
import {
  highlightOwner,
  useRoomMapHighlightActions,
  useRoomMapLinks,
  useRoomMapPointedAmong,
  type RoomMapHighlight,
} from './room-map/roomMapHighlight';

/** The option's door on the room's map. */
const optionMapLink = (option: LeaveOption): RoomMapHighlight | undefined =>
  option.mapLink ?? (option.chip === undefined ? undefined : doorChipMapLink(option.chip));

/** Only an unsettled plan needs explaining; a room off the path already says so. */
function planEndUnavailableHint(availability: WorkspacePlanEndAvailability): string | undefined {
  return !availability.available && availability.reason === 'notSettled'
    ? 'Complete the plan up to this room first.'
    : undefined;
}

/** Ending the plan as a way out: a stop chip and its name. */
function PlanEndFace() {
  return (
    <>
      <span aria-hidden="true" className="plan-end-chip">
        <span className="plan-end-chip-glyph" />
      </span>
      <span className="timeline-leave-text">End plan</span>
    </>
  );
}

function OptionFace({ option }: { readonly option: LeaveOption }) {
  if (option.unplanned === true)
    return (
      <>
        <span className="timeline-door-chip">
          <span aria-hidden="true" className="timeline-door-chip-blank">
            ?
          </span>
        </span>
        <span className="timeline-leave-text">{option.label}</span>
      </>
    );
  return option.chip === undefined ? (
    <span className="timeline-leave-text">{option.label}</span>
  ) : (
    <>
      <span
        className="timeline-door-chip"
        data-unavailable={option.chip.unavailable || option.disabledHint !== undefined || undefined}
      >
        <DoorChipFace chip={option.chip} />
      </span>
      {option.name === undefined ? null : (
        <span className="timeline-leave-text">{option.name}</span>
      )}
    </>
  );
}

/**
 * How the room is left, picked on its last Timeline row: each way out, then
 * ending the plan here. Ending the plan keeps the picked way underneath, so
 * picking it again continues the plan through it. A Ship phase's Select wheel
 * picks its wheel offer with it, without ending the plan.
 */
export function LeavePicker({
  choiceLabel = 'Leave room',
  chosenKey,
  endThrough,
  findingMark,
  id,
  label = 'Exit door',
  onOpen,
  options,
  pastEnd = false,
  planEnd,
  readinessOwner,
  unreached = false,
}: {
  /** The list's name. */
  readonly choiceLabel?: string;
  /** The way out picked, kept while the plan ends here. */
  readonly chosenKey: string | undefined;
  /**
   * Ending the plan here by one edit that also changes the way out: whether
   * the plan can end after that edit, and why that way out cannot be picked.
   */
  readonly endThrough?:
    | {
        readonly intent: WorkspaceCommandsIntent;
        readonly availability: () => WorkspacePlanEndAvailability;
        readonly disabledHint?: string | undefined;
      }
    | undefined;
  readonly findingMark?: FindingMarkProps | undefined;
  readonly id: string;
  /** The trigger's name. */
  readonly label?: string;
  /** Called as the list opens, such as to evaluate its options. */
  readonly onOpen?: () => void;
  readonly options: readonly LeaveOption[];
  /** The plan ends before this way out: its pick stays as authored, not walked. */
  readonly pastEnd?: boolean;
  readonly planEnd: WorkspaceRoomPlanEnd | undefined;
  /** The owner whose readiness says whether the pick is reached yet. */
  readonly readinessOwner?: SemanticAddress | undefined;
  /** The plan does not reach the room: nothing is picked here yet. */
  readonly unreached?: boolean;
}) {
  const pick = useLeavePick({ chosenKey, endThrough, options, planEnd });
  const [open, setOpen] = useState(false);
  const mapPreview = useRoomMapHighlightActions();
  const mapLinks = useRoomMapLinks();
  const previewed = useRef<RoomMapHighlight | undefined>(undefined);
  const ended = planEnd?.relation === 'end';
  // Past the end the pick is locked as unreached; it still continues the plan from here.
  const locked = useAuthoringLocked(readinessOwner);
  const waiting = (unreached || locked) && !ended;
  const closed = waiting || pastEnd;
  const pointed = useRoomMapPointedAmong(options.map(optionMapLink));
  const chosen = options.find((option) => option.key === chosenKey);
  const chosenLink = ended || chosen === undefined ? undefined : optionMapLink(chosen);

  const preview = (link: RoomMapHighlight | undefined) => {
    const last = previewed.current;
    if (last !== undefined && (link === undefined || highlightOwner(last) !== highlightOwner(link)))
      mapPreview?.release(last);
    previewed.current = link;
    if (link !== undefined) mapPreview?.show(link);
  };

  // A way out the edit cannot take explains itself; the plan end is judged only past it.
  const endThroughHint = (through: NonNullable<typeof endThrough>): string | undefined =>
    through.disabledHint ?? planEndUnavailableHint(through.availability());
  const endThroughDisabled = (through: NonNullable<typeof endThrough>): boolean =>
    through.disabledHint !== undefined || !through.availability().available;

  const model = (): ContextualPickerModel<string> => {
    const item = (
      key: string,
      label: string,
      selected: boolean,
      disabled: boolean,
    ): ContextualPickerItem<string> => ({
      key,
      value: key,
      label,
      ariaLabel: label,
      selected,
      disabled,
      state: disabled ? 'impossible' : 'possible',
    });
    const ways = options.map((option) =>
      item(
        option.key,
        option.label,
        !ended && option.key === chosenKey,
        option.disabledHint !== undefined,
      ),
    );
    const availability = planEnd === undefined || ended ? undefined : planEnd.availability();
    const items = [
      ...ways,
      ...(endThrough !== undefined
        ? [item(endKey, 'End plan here', false, endThroughDisabled(endThrough))]
        : planEnd === undefined
          ? []
          : [item(endKey, 'End plan here', ended, availability?.available === false)]),
    ];
    const selected = items.find((candidate) => candidate.selected);
    const section: ContextualPickerSection<string> = {
      key: 'ways',
      kind: 'category',
      label: '',
      collapsible: false,
      items,
    };
    return { ...(selected === undefined ? {} : { selected }), sections: [section] };
  };

  const hint = (item: ContextualPickerItem<string>): string | undefined => {
    if (item.key === endKey)
      return endThrough !== undefined
        ? endThroughHint(endThrough)
        : ended || planEnd === undefined
          ? undefined
          : planEndUnavailableHint(planEnd.availability());
    const option = options.find((candidate) => candidate.key === item.key);
    return option?.disabledHint;
  };

  const marked = findingMark !== undefined && findingMark['data-has-findings'];
  const { 'data-map-pointed': _pointed, ...triggerLinks } = mapLinks(chosenLink);
  void _pointed;
  return (
    <span className="timeline-leave-door">
      <ContextualPickerPopover<string>
        choiceLabel={choiceLabel}
        itemFace={(item) => {
          if (item.key === endKey) return <PlanEndFace />;
          const option = options.find((candidate) => candidate.key === item.key);
          return option === undefined ? undefined : <OptionFace option={option} />;
        }}
        itemHint={hint}
        model={open ? model() : { sections: [] }}
        onActiveChange={(item) => {
          const option = options.find((candidate) => candidate.key === item?.key);
          preview(option === undefined ? undefined : optionMapLink(option));
        }}
        onOpenChange={(next) => {
          if (!next) preview(undefined);
          else if (!closed) onOpen?.();
          setOpen(next && !closed);
        }}
        onSelect={pick}
        open={open && !closed}
        searchable={false}
        side="bottom"
      >
        <button
          {...triggerLinks}
          {...(marked ? findingMark : {})}
          {...hintProps(
            waiting ? candidateWaitingHint : ended ? undefined : chosen?.label,
            marked ? findingMark['aria-description'] : undefined,
            label,
          )}
          aria-expanded={open && !closed}
          aria-haspopup="listbox"
          aria-label={label}
          className="timeline-door-chip timeline-door-option timeline-leave-picker"
          data-map-pointed={pointed || undefined}
          disabled={closed}
          id={id}
          type="button"
        >
          {ended ? (
            <PlanEndFace />
          ) : chosen === undefined ? (
            <span aria-hidden="true" className="timeline-door-chip-blank">
              ?
            </span>
          ) : chosen.chip === undefined ? (
            <span className="timeline-leave-text">{chosen.label}</span>
          ) : (
            <>
              <DoorChipFace chip={chosen.chip} />
              {chosen.name === undefined ? null : (
                <span className="timeline-leave-text">{chosen.name}</span>
              )}
            </>
          )}
        </button>
      </ContextualPickerPopover>
    </span>
  );
}

/** A batch's Leave room picker, over its ways out. */
export function BatchExitPicker({
  interactions,
  lockedAtLeave = [],
  node,
  planEnd,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  /** Doors still locked when the room is left: offered only while one is the saved pick. */
  readonly lockedAtLeave?: readonly string[];
  readonly node: BatchNode;
  readonly planEnd: WorkspaceRoomPlanEnd | undefined;
}) {
  const findingMark = useFindingMark();
  const { chosenKey, options, selection } = batchLeaveOptions({
    interactions,
    lockedAtLeave,
    node,
  });
  return (
    <LeavePicker
      chosenKey={chosenKey}
      findingMark={findingMark(selection)}
      id={semanticOwnerControlElementId(selection)}
      options={options}
      planEnd={planEnd}
      readinessOwner={selection}
    />
  );
}

/**
 * Leaving the room by one way out, from its mark on the map: picked, or picks it, as the
 * Leave room picker does.
 */
export function LeaveByChoice({
  chosenKey,
  option,
  options,
  planEnd,
  readinessOwner,
}: {
  readonly chosenKey: string | undefined;
  readonly option: LeaveOption;
  readonly options: readonly LeaveOption[];
  readonly planEnd: WorkspaceRoomPlanEnd | undefined;
  readonly readinessOwner?: SemanticAddress | undefined;
}) {
  // The pick stays on the map: no focus moves to the Timeline's picker.
  const pick = useLeavePick({
    chosenKey,
    options: options.map(({ intent, ...way }) =>
      intent === undefined ? way : { ...way, intent: { command: intent.command } },
    ),
    planEnd,
  });
  const locked = useAuthoringLocked(readinessOwner);
  const ended = planEnd?.relation === 'end';
  const chosen = !ended && option.key === chosenKey;
  const disabled = (locked && !ended) || option.disabledHint !== undefined;
  return (
    <button
      {...hintProps(
        undefined,
        locked && !ended ? candidateWaitingHint : option.disabledHint,
        'Leave room',
      )}
      aria-pressed={chosen}
      className="contextual-picker-trigger room-map-leave-choice"
      disabled={disabled}
      onClick={() => pick(option.key)}
      type="button"
    >
      Leave room
    </button>
  );
}
