import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import * as Popover from '@radix-ui/react-popover';
import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import type {
  AcquisitionRoleAddress,
  LevelResolutionAddress,
  ProjectCommand,
  SemanticAddress,
  TraitOfferAddress,
} from '@run-planner/engine/authored-project';

import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceFountainRarityDomain,
  type WorkspaceInteractionCatalog,
  type WorkspaceLiveGap,
  type WorkspaceLiveItem,
  type WorkspaceLoadable,
  type WorkspaceRoomLive,
  type WorkspaceRowChoice,
  type WorkspaceStagedEdit,
  type WorkspaceVerbMenuEntry,
  type WorkspaceVerbMenus,
} from '@planner/projections/structured-workspace';
import { stagedEditOpened, type StagedEdit } from '@planner/state/editorSessionSlice';
import { authoredProjectCommandsDispatched } from '@planner/state/projectWorkspaceSlice';
import { useAppDispatch } from '@planner/state/store';
import { useWorkspaceInteractionController } from '@planner/ui/controls/useWorkspaceInteraction';
import { RewardOfferPicker } from '../rewards/RewardEditors';
import { WorkspaceStageContext } from '../workspaceStage';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { rerollDieArtwork } from '@planner/ui/artwork/rerolls/rerollArtwork';
import { offerIcon } from '@planner/ui/artwork/rewardIcon';
import { pickupSourceBadgeIcon } from '@planner/ui/artwork/sourceBadgeArtwork';
import { ActionIcon } from '@planner/ui/controls/ActionIcon';
import { hintProps } from '@planner/ui/controls/hint';
import { IconToggleLock } from '@planner/ui/controls/IconToggle';
import { useCommandIntent, useCommandsIntent } from '@planner/ui/controls/useCommandIntent';
import {
  useFindingAnchor,
  useFindingMark,
  type FindingMarkProps,
} from '@planner/ui/feedback/useFindingTarget';
import { faceIcon, liveThingIcon } from './liveThingIcon';
import { actionRowElement, openPlacedRow } from './placedRow';
import { TimelineRow } from './TimelineRow';

/** One mark carrying every finding of a thing's rows, the first owner focused. */
function combinedMark(marks: readonly FindingMarkProps[]): FindingMarkProps | undefined {
  const marked = marks.filter((mark) => mark['data-has-findings']);
  if (marked.length === 0) return undefined;
  return {
    'data-semantic-owner': marked[0]!['data-semantic-owner'],
    'data-has-findings': true,
    'aria-description': marked
      .map((mark) => mark['aria-description'])
      .filter((text) => text !== undefined)
      .join(' '),
  };
}

const groupNames: Readonly<Record<WorkspaceLiveItem['group'], string>> = {
  required: 'Required',
  optional: 'Optional',
  object: 'Objects',
};

/** A staged verb whose result a dialog picks, for the dialog host. */
function stagedEdit(
  picker: 'traitOffer' | 'levelResolution' | 'anvilResult' | 'hexActivation' | 'fountainRarity',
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
    case 'fountainRarity':
      throw new Error('the fountain rarity is listed in its menu');
  }
}

/** The picks of a picker model, as menu rows, each with its reason when refused. */
function pickerRows(model: ContextualPickerModel<string>) {
  return model.sections.flatMap((section) => section.items);
}

/** One row of a verb menu, its icon then its name; a current row is checked. */
function EntryFace({
  biomeKey,
  entry,
}: {
  readonly biomeKey: string;
  readonly entry: WorkspaceVerbMenuEntry;
}) {
  const icon = entry.offer !== undefined ? offerIcon(entry.offer) : faceIcon(entry, biomeKey);
  return (
    <>
      <span aria-hidden="true" className="verb-menu-check">
        {entry.current === true ? '✓' : ''}
      </span>
      {icon === undefined ? (
        <span aria-hidden="true" className="verb-menu-icon" />
      ) : (
        <ArtworkIcon className="artwork-label-icon verb-menu-icon" source={icon} />
      )}
      <span className="verb-menu-label">{entry.label}</span>
    </>
  );
}

/** A staged verb's result listed in the menu: the fountain's Phial target. */
function StagedFountainList({
  commands,
  owner,
  onPicked,
}: {
  readonly commands: readonly ProjectCommand[];
  readonly owner: SemanticAddress;
  readonly onPicked: () => void;
}) {
  const stage = useContext(WorkspaceStageContext);
  const dispatch = useAppDispatch();
  const stagedController = useWorkspaceInteractionController<WorkspaceStagedEdit | undefined>();
  const domainController = useWorkspaceInteractionController<
    WorkspaceFountainRarityDomain | undefined
  >();
  const stagedLoadable = useMemo(() => stage?.(commands), [commands, stage]);
  const staged = stagedController.observe(stagedLoadable).result;
  useEffect(() => {
    if (stagedLoadable !== undefined) stagedController.activate(stagedLoadable);
  }, [stagedController, stagedLoadable]);
  const fountain = staged?.workspace.interactions.fountainRarity.get(
    workspaceInteractionKey(owner),
  );
  const domainLoadable = useMemo(() => fountain?.forTarget(undefined), [fountain]);
  const domain = domainController.observe(domainLoadable).result;
  useEffect(() => {
    if (domainLoadable !== undefined) domainController.activate(domainLoadable);
  }, [domainController, domainLoadable]);
  if (fountain === undefined || domain === undefined)
    return <DropdownMenu.Item disabled>…</DropdownMenu.Item>;
  return (
    <>
      {pickerRows(domain.picker).map((item) => (
        <DropdownMenu.Item
          className="verb-menu-item"
          disabled={item.disabled}
          key={item.key}
          onSelect={() => {
            dispatch(
              authoredProjectCommandsDispatched([
                ...commands,
                fountain.intentFor(item.value).command,
              ]),
            );
            onPicked();
          }}
          {...hintProps(item.disabled ? item.explanations?.[0] : undefined)}
        >
          <span aria-hidden="true" className="verb-menu-check" />
          <span aria-hidden="true" className="verb-menu-icon" />
          <span className="verb-menu-label">{item.label}</span>
        </DropdownMenu.Item>
      ))}
    </>
  );
}

/** A staged reroll press's result: the row's own reward picker, read where the press leaves it. */
function StagedRerollResult({
  press,
  onDone,
}: {
  readonly press: {
    readonly commands: readonly ProjectCommand[];
    readonly interactionKey: string;
    readonly rowKey: string;
  };
  readonly onDone: () => void;
}) {
  const stage = useContext(WorkspaceStageContext);
  const dispatch = useAppDispatch();
  const controller = useWorkspaceInteractionController<WorkspaceStagedEdit | undefined>();
  const loadable = useMemo(() => stage?.(press.commands), [press.commands, stage]);
  const staged = controller.observe(loadable).result;
  useEffect(() => {
    if (loadable !== undefined) controller.activate(loadable);
  }, [controller, loadable]);
  const rerolls = staged?.workspace.interactions.roomRerolls.get(press.interactionKey);
  if (rerolls === undefined) return null;
  return (
    <RewardOfferPicker
      ariaLabel="Reroll result"
      defaultOpen
      id={`staged-reroll-${press.rowKey}`}
      label=""
      offer={null}
      onDismiss={onDone}
      onReplace={(reward) => {
        dispatch(
          authoredProjectCommandsDispatched([
            ...press.commands,
            rerolls.replaceRewardIntent(press.rowKey, reward).command,
          ]),
        );
        onDone();
      }}
      resolver={rerolls.rowReward(press.rowKey)}
      triggerSize="icon"
    />
  );
}

/**
 * The shared cascading menu of a thing's verbs at one position: the live row's frontier, a
 * gap, or a placed row, whose current way is checked and whose picks replace it in place. Each
 * pick is the whole edit: committed at once, or staged for its result's dialog or list.
 */
export function VerbMenu({
  announce,
  applied = (label) => `${label} added to the timeline.`,
  biomeKey,
  children,
  current,
  interactions,
  itemKey,
  label,
  menu,
  onApplied,
}: {
  readonly announce: (message: string) => void;
  /** What applying a verb of this label announces. */
  readonly applied?: (label: string) => string;
  readonly biomeKey: string;
  /** The trigger, which keeps its own name and marks. */
  readonly children: ReactElement;
  /** A placed row's own way, listed alone where its position offers no other. */
  readonly current?: string;
  readonly interactions: WorkspaceInteractionCatalog;
  /** The live thing whose verbs are listed; a row's menu lists its one thing. */
  readonly itemKey?: string;
  /** The list's name: the thing or row its verbs act on. */
  readonly label: string;
  readonly menu: WorkspaceLoadable<WorkspaceVerbMenus | undefined>;
  /** Called once a verb applies. */
  readonly onApplied?: () => void;
}) {
  const dispatch = useAppDispatch();
  const executeCommands = useCommandsIntent();
  const controller = useWorkspaceInteractionController<WorkspaceVerbMenus | undefined>();
  const observed = controller.observe(menu);
  const loaded = observed.result;
  // Activation is synchronous: once opened, an empty result is the position's answer.
  const [asked, setAsked] = useState(false);
  const settled = asked && !observed.pending;
  const [open, setOpen] = useState(false);
  const [press, setPress] = useState<{
    readonly commands: readonly ProjectCommand[];
    readonly interactionKey: string;
    readonly rowKey: string;
  }>();
  const anchor = useRef<HTMLSpanElement>(null);
  const afterClose = useRef<() => boolean>(undefined);
  const entries =
    loaded === undefined
      ? []
      : itemKey === undefined
        ? ([...loaded.items.values()][0] ?? [])
        : (loaded.items.get(itemKey) ?? []);
  /** The placed row's own choice opens once the Timeline shows it. */
  const openOnClose = (opens: { readonly rowKey: string; readonly choice: WorkspaceRowChoice }) => {
    const from = anchor.current;
    if (from === null) return;
    afterClose.current = () => {
      const row = actionRowElement(from, opens.rowKey);
      if (row === null) return false;
      openPlacedRow(row, opens.choice);
      return true;
    };
  };
  const done = (said: string) => {
    announce(applied(said));
    onApplied?.();
  };
  const pick = (entry: WorkspaceVerbMenuEntry, path: string) => {
    const take = entry.take;
    switch (take.kind) {
      case 'current':
      case 'submenu':
      case 'rerollPress':
        return;
      case 'commit':
        executeCommands(take.intent);
        done(path);
        return;
      case 'apply':
        executeCommands(take.intent);
        done(path);
        if (take.opens !== undefined) openOnClose(take.opens);
        return;
      case 'staged':
        if (take.picker !== 'nemesisEvent' && take.picker !== 'rerollResult') {
          dispatch(
            stagedEditOpened(stagedEdit(take.picker, take.owner, take.commands, take.rowKey)),
          );
          return;
        }
        // Results not yet staged in a dialog: the verb applies and its row opens the choice.
        executeCommands({ commands: take.commands });
        done(path);
        if (take.rowKey !== undefined)
          openOnClose({ rowKey: take.rowKey, choice: take.picker as WorkspaceRowChoice });
        return;
    }
  };
  const renderEntries = (list: readonly WorkspaceVerbMenuEntry[], path: string): ReactNode =>
    list.map((entry) => {
      const said = path === '' ? entry.label : `${path} ${entry.label}`;
      const hint = hintProps(entry.disabled?.reason);
      const take = entry.take;
      if (
        take.kind === 'submenu' ||
        take.kind === 'rerollPress' ||
        (take.kind === 'staged' && take.picker === 'fountainRarity')
      )
        return (
          <DropdownMenu.Sub key={entry.key}>
            <DropdownMenu.SubTrigger
              className="verb-menu-item"
              disabled={entry.disabled !== undefined}
              {...hint}
            >
              <EntryFace biomeKey={biomeKey} entry={entry} />
              <span aria-hidden="true" className="verb-menu-more">
                ▸
              </span>
            </DropdownMenu.SubTrigger>
            <DropdownMenu.Portal>
              <DropdownMenu.SubContent className="verb-menu" collisionPadding={12} sideOffset={4}>
                {take.kind === 'submenu' ? (
                  renderEntries(take.entries, said)
                ) : take.kind === 'staged' ? (
                  <StagedFountainList
                    commands={take.commands}
                    onPicked={() => done(said)}
                    owner={take.owner}
                  />
                ) : (
                  pickerRows(
                    requireWorkspaceInteraction(
                      interactions.roomRerolls,
                      take.interactionKey,
                    ).targets(undefined),
                  ).map((target) => (
                    <DropdownMenu.Item
                      className="verb-menu-item"
                      disabled={target.disabled}
                      key={target.key}
                      onSelect={() => {
                        const intent = requireWorkspaceInteraction(
                          interactions.roomRerolls,
                          take.interactionKey,
                        ).pressIntent(target.value);
                        const rowKey = take.rowKey;
                        if (intent === undefined || rowKey === undefined) return;
                        setPress({
                          commands: [intent.command],
                          interactionKey: take.interactionKey,
                          rowKey,
                        });
                        // The result picker opens once the menu has closed; focus stays with it.
                        afterClose.current = () => true;
                      }}
                      {...hintProps(target.disabled ? target.explanations?.[0] : undefined)}
                    >
                      <span aria-hidden="true" className="verb-menu-check" />
                      <ArtworkIcon
                        className="artwork-label-icon verb-menu-icon"
                        source={rerollDieArtwork}
                      />
                      <span className="verb-menu-label">{target.label}</span>
                    </DropdownMenu.Item>
                  ))
                )}
              </DropdownMenu.SubContent>
            </DropdownMenu.Portal>
          </DropdownMenu.Sub>
        );
      return (
        <DropdownMenu.Item
          className="verb-menu-item"
          data-current={entry.current === true || undefined}
          disabled={entry.disabled !== undefined}
          key={entry.key}
          onSelect={() => pick(entry, said)}
          {...hint}
        >
          <EntryFace biomeKey={biomeKey} entry={entry} />
        </DropdownMenu.Item>
      );
    });
  return (
    <span className="live-action-menu" ref={anchor}>
      <DropdownMenu.Root
        modal={false}
        onOpenChange={(next) => {
          if (next) {
            controller.activate(menu);
            setAsked(true);
          }
          setOpen(next);
        }}
        open={open}
      >
        <DropdownMenu.Trigger asChild>{children}</DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            aria-label={label}
            className="verb-menu"
            collisionPadding={12}
            onCloseAutoFocus={(event) => {
              const next = afterClose.current;
              afterClose.current = undefined;
              if (next?.() === true) event.preventDefault();
            }}
            side="bottom"
            sideOffset={4}
          >
            {entries.length > 0 ? (
              renderEntries(entries, '')
            ) : !settled ? (
              <DropdownMenu.Item disabled>…</DropdownMenu.Item>
            ) : current === undefined ? null : (
              <DropdownMenu.Item className="verb-menu-item" data-current disabled>
                <span aria-hidden="true" className="verb-menu-check">
                  ✓
                </span>
                <span aria-hidden="true" className="verb-menu-icon" />
                <span className="verb-menu-label">{current}</span>
              </DropdownMenu.Item>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {press === undefined || open ? null : (
        <StagedRerollResult onDone={() => setPress(undefined)} press={press} />
      )}
    </span>
  );
}

/** One live thing: its chip opens the list of its verbs. */
function LiveItemChip({
  announce,
  biomeKey,
  interactions,
  item,
  menu,
  onApplied,
}: {
  readonly announce: (message: string) => void;
  readonly biomeKey: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly item: WorkspaceLiveItem;
  readonly menu: WorkspaceLoadable<WorkspaceVerbMenus | undefined>;
  /** Called once a verb's rows are added. */
  readonly onApplied?: () => void;
}) {
  const findingMark = useFindingMark();
  const findingAnchor = useFindingAnchor();
  const mark = combinedMark(item.findingOwners.map((owner) => findingMark(owner, 'place')));
  const icon = liveThingIcon(item, biomeKey);
  const name = item.locked ? `${item.label}, locked` : item.label;
  const badge =
    item.object === undefined
      ? pickupSourceBadgeIcon(item.sourceFamily, item.challengeSwitchKind)
      : undefined;
  const inert = item.verbs.length === 0;
  const face = (
    <>
      {icon === undefined ? (
        <span className="live-chip-text">{item.label}</span>
      ) : (
        <ArtworkIcon className="artwork-label-icon" source={icon} />
      )}
      {badge === undefined ? null : (
        <img alt="" aria-hidden="true" className="corner-badge timeline-source-badge" src={badge} />
      )}
      {item.place === undefined ? null : (
        <span aria-hidden="true" className="corner-badge timeline-chip-badge">
          {item.place.badge}
        </span>
      )}
      {item.locked ? <IconToggleLock /> : null}
    </>
  );
  const className =
    icon === undefined ? 'timeline-chip live-chip live-chip-text-face' : 'timeline-chip live-chip';
  // A thing standing for a row off the Timeline is where that row's findings lead.
  const anchored = (node: ReactElement) =>
    item.anchor === undefined ? (
      node
    ) : (
      <span {...findingAnchor(item.anchor)} className="live-chip-anchor">
        {node}
      </span>
    );
  if (inert)
    return anchored(
      <button
        {...mark}
        {...hintProps(
          item.locked ? 'Unlocks when its fight ends.' : undefined,
          mark?.['aria-description'],
          name,
        )}
        aria-disabled
        aria-label={name}
        className={className}
        type="button"
      >
        {face}
      </button>,
    );
  return anchored(
    <VerbMenu
      announce={announce}
      biomeKey={biomeKey}
      interactions={interactions}
      itemKey={item.key}
      label={item.label}
      menu={menu}
      {...(onApplied === undefined ? {} : { onApplied })}
    >
      <button
        {...mark}
        {...hintProps(undefined, mark?.['aria-description'], name)}
        aria-label={name}
        className={className}
        type="button"
      >
        {face}
      </button>
    </VerbMenu>,
  );
}

/** The live things of one point, by group: Required, Optional, then Objects, named but unlabelled. */
function LiveGroups({
  announce,
  biomeKey,
  interactions,
  items,
  label,
  menu,
  onApplied,
}: {
  readonly announce: (message: string) => void;
  readonly biomeKey: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly items: readonly WorkspaceLiveItem[];
  readonly label: string;
  readonly menu: WorkspaceLoadable<WorkspaceVerbMenus | undefined>;
  readonly onApplied?: () => void;
}) {
  const groups = (['required', 'optional', 'object'] as const)
    .map((group) => ({ group, items: items.filter((item) => item.group === group) }))
    .filter((entry) => entry.items.length > 0);
  return (
    <span aria-label={label} className="live-row-groups" role="group">
      {groups.map(({ group, items: grouped }) => (
        <span
          aria-label={groupNames[group]}
          className="live-row-group"
          data-live-group={group}
          key={group}
          role="group"
        >
          {grouped.map((item) => (
            <LiveItemChip
              announce={announce}
              biomeKey={biomeKey}
              interactions={interactions}
              item={item}
              key={item.key}
              menu={menu}
              {...(onApplied === undefined ? {} : { onApplied })}
            />
          ))}
        </span>
      ))}
    </span>
  );
}

/**
 * The live row at the walk's frontier: the things the room has live there, by group. A
 * thing's chip lists its verbs; choosing one adds its row here.
 */
export function LiveRow({
  announce,
  biomeKey,
  interactions,
  live,
}: {
  readonly announce: (message: string) => void;
  readonly biomeKey: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly live: WorkspaceRoomLive;
}) {
  if (live.items.length === 0) return null;
  return (
    <TimelineRow
      className="timeline-live-row"
      data-live-gap={live.frontier}
      kind="insertion"
      label={
        <>
          <span aria-hidden="true" className="live-row-lead">
            Next
          </span>
          <LiveGroups
            announce={announce}
            biomeKey={biomeKey}
            interactions={interactions}
            items={live.items}
            label="Next"
            menu={live.menuAt({ kind: 'gap', index: live.frontier })}
          />
        </>
      }
    />
  );
}

/**
 * The `+` on the spine above a row: the things that can be inserted at the gap before it, as
 * the live row shows them, then Reset from here. Absent where the gap offers nothing.
 */
export function TimelineGapControl({
  announce,
  biomeKey,
  gap,
  interactions,
  live,
}: {
  readonly announce: (message: string) => void;
  readonly biomeKey: string;
  readonly gap: WorkspaceLiveGap | undefined;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly live: WorkspaceRoomLive;
}) {
  const executeIntent = useCommandIntent();
  const [open, setOpen] = useState(false);
  if (gap === undefined || (gap.items.length === 0 && gap.reset === undefined)) return null;
  const reset = gap.reset;
  return (
    <Popover.Root onOpenChange={setOpen} open={open}>
      <Popover.Trigger asChild>
        <button
          aria-label="Insert here"
          className="timeline-gap-control"
          data-live-gap={gap.index}
          type="button"
        >
          <span aria-hidden="true">+</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          aria-label="Insert here"
          className="timeline-gap-menu"
          collisionPadding={12}
          side="right"
          sideOffset={8}
        >
          {gap.items.length === 0 ? null : (
            <LiveGroups
              announce={announce}
              biomeKey={biomeKey}
              interactions={interactions}
              items={gap.items}
              label="Insert here"
              menu={live.menuAt({ kind: 'gap', index: gap.index })}
              onApplied={() => setOpen(false)}
            />
          )}
          {reset === undefined ? null : (
            <button
              aria-label="Reset from here"
              className="timeline-gap-reset"
              onClick={() => {
                setOpen(false);
                executeIntent(reset);
                announce('Rows after this point removed.');
              }}
              type="button"
            >
              <ActionIcon name="resetAfter" />
            </button>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
