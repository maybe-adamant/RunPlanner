import type { SemanticAddress } from '@run-planner/engine/authored-project';
import { semanticAddressKey } from '@run-planner/engine/authored-project';
import {
  type WorkspaceDoorContract,
  type WorkspaceDoorReward,
  type WorkspaceInteractionCatalog,
  type WorkspaceRewardControl,
} from '@planner/projections/structured-workspace';
import { useAppSelector } from '@planner/state/store';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { clockworkCountdownArtwork } from '@planner/ui/artwork/clockwork/clockworkCountdownArtwork';
import { useFindingAnchor, useFindingTarget } from '@planner/ui/feedback/useFindingTarget';
import { DoorPicker, type DoorFlow } from './VerbPicker';
import { doorRewardIcon } from './doorSummary';
import { semanticOwnerControlElementId } from '@planner/ui/feedback/semanticOwner';
import { FixedIconChip } from '@planner/ui/controls/FixedValueChip';
import { RewardControlEditor } from '../rewards/RewardControlEditor';
import { offerIcon, rewardIcon } from '@planner/ui/artwork/rewardIcon';
import { TriggerBecomesMark } from '@planner/ui/controls/ContextualPicker';
import { rerollDieArtwork } from '@planner/ui/artwork/rerolls/rerollArtwork';
import { hintProps } from '@planner/ui/controls/hint';
import { OnionArtworkIcon, onionMarkName } from '@planner/ui/controls/OnionMark';
import { useEffect, type ReactNode } from 'react';

/** Shared editor for any complete room-owned offer reward surface. */
export function RewardSurfaceEditor({
  ariaLabel,
  flow,
  idPrefix,
  interactions,
  focusOwner,
  layout = 'field',
  rewards,
  visibility,
}: {
  readonly ariaLabel: string;
  /** The door the rewards belong to, whose picker each reward chip opens at that reward. */
  readonly flow?: DoorFlow | undefined;
  readonly idPrefix: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly focusOwner?: SemanticAddress;
  /** `row` is a door row's reward cell; the row shows a hidden reward's notice itself. */
  readonly layout?: 'field' | 'row';
  readonly rewards: readonly WorkspaceDoorReward[];
  readonly visibility: 'hidden' | 'visible';
}) {
  const findingAnchor = useFindingAnchor();
  const focusedOwner = useAppSelector((state) => state.editorSession.focusedSemanticOwner);
  const firstEditableReward = rewards.find((reward) => reward.control !== undefined);
  useEffect(() => {
    if (
      focusOwner === undefined ||
      focusedOwner === null ||
      semanticAddressKey(focusedOwner) !== semanticAddressKey(focusOwner)
    ) {
      return;
    }
    const target =
      firstEditableReward === undefined
        ? document.getElementById(`${idPrefix}-status`)
        : document.getElementById(
            semanticOwnerControlElementId(firstEditableReward.control!.owner.address),
          );
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, [firstEditableReward, focusOwner, focusedOwner, idPrefix]);
  if (layout === 'row') {
    return (
      <RowRewardSurface
        ariaLabel={ariaLabel}
        flow={flow}
        idPrefix={idPrefix}
        interactions={interactions}
        rewards={rewards}
        visibility={visibility}
      />
    );
  }
  if (rewards.length === 0) {
    return (
      <div aria-label={ariaLabel} className="door-reward-list">
        <div
          aria-live="polite"
          className="field-control field-control-inline door-fixed-reward"
          id={`${idPrefix}-status`}
          tabIndex={-1}
        >
          <span>Reward</span>
          {visibility === 'hidden' ? null : <NoRewardChip />}
        </div>
        {visibility === 'hidden' ? (
          <p className="door-information-note">Reward hidden on this door.</p>
        ) : null}
      </div>
    );
  }
  const showRewardLabels = rewards.length > 1;
  return (
    <div aria-label={ariaLabel} className="door-reward-list">
      {rewards.map((reward, index) => (
        <section key={reward.key}>
          {reward.control === undefined ? (
            <div
              {...findingAnchor(reward.marker.address)}
              aria-live={firstEditableReward === undefined && index === 0 ? 'polite' : undefined}
              className="field-control field-control-inline door-fixed-reward"
              id={
                firstEditableReward === undefined && index === 0 ? `${idPrefix}-status` : undefined
              }
              tabIndex={firstEditableReward === undefined && index === 0 ? -1 : undefined}
            >
              <span>{showRewardLabels ? reward.label : 'Reward'}</span>
              <span className="fixed-room-state">
                {reward.clockworkGoalsRemaining === undefined ? null : (
                  <ArtworkIcon
                    className="door-fixed-reward-icon"
                    source={
                      clockworkCountdownArtwork[String(reward.clockworkGoalsRemaining)] ?? undefined
                    }
                  />
                )}
                {reward.summary}
              </span>
            </div>
          ) : (
            <RewardControlEditor
              control={reward.control}
              idPrefix={`${idPrefix}-${reward.key}`}
              interactions={interactions}
              label={showRewardLabels ? reward.label : 'Reward'}
            />
          )}
          <RerolledRewardLine reward={reward} />
        </section>
      ))}
      {visibility === 'hidden' ? (
        <p className="door-information-note">Reward hidden on this door.</p>
      ) : null}
    </div>
  );
}

/**
 * A door-table reward: its first draw, then where rerolls changed it, the
 * final reward as its icon carrying the reroll die.
 */
export function RowReward({
  first,
  reward,
}: {
  readonly first: ReactNode;
  readonly reward: Pick<WorkspaceDoorReward, 'rerolledOffer' | 'rerolledSummary'>;
}) {
  return (
    <span className="row-reward-value">
      {first}
      {reward.rerolledSummary === undefined ? null : (
        <>
          <span aria-hidden="true" className="row-reward-arrow">
            →
          </span>
          <span
            aria-label={`Rerolled into ${reward.rerolledSummary}`}
            className="row-reward-rerolled"
            role="img"
            tabIndex={0}
            {...hintProps(`Rerolled into ${reward.rerolledSummary}`)}
          >
            <ArtworkIcon
              className="row-reward-rerolled-icon"
              source={
                reward.rerolledOffer === undefined ? undefined : offerIcon(reward.rerolledOffer)
              }
            />
            <img alt="" className="corner-badge row-reward-rerolled-die" src={rerollDieArtwork} />
          </span>
        </>
      )}
    </span>
  );
}

/** A door row's notice that the game hides this door's reward, shown beside the reward. */
export function DoorRewardHiddenTag({ door }: { readonly door: WorkspaceDoorContract }) {
  return door.offerRewardSurface.visibility === 'hidden' ? (
    <span className="text-badge timeline-row-tag">Hidden on door</span>
  ) : null;
}

function RowRewardSurface({
  ariaLabel,
  flow,
  idPrefix,
  interactions,
  rewards,
  visibility,
}: {
  readonly ariaLabel: string;
  readonly flow: DoorFlow | undefined;
  readonly idPrefix: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly rewards: readonly WorkspaceDoorReward[];
  readonly visibility: 'hidden' | 'visible';
}) {
  const findingAnchor = useFindingAnchor();
  const findingTarget = useFindingTarget();
  const firstEditable = rewards.findIndex((reward) => reward.control !== undefined);
  // Each editable reward's step among the door's, as its flow reads them.
  const steps = rewards
    .filter((reward) => reward.control !== undefined && reward.control.shopOption === undefined)
    .map((reward) => reward.key);
  if (rewards.length === 0) {
    return (
      <div aria-label={ariaLabel} className="door-row-rewards">
        {/* A door that hides its reward shows nothing here; its row says the reward is hidden. */}
        <span
          aria-live="polite"
          className="row-reward-value"
          id={`${idPrefix}-status`}
          tabIndex={-1}
        >
          {visibility === 'hidden' ? null : <NoRewardChip />}
        </span>
      </div>
    );
  }
  const labelled = rewards.length > 1;
  return (
    <div aria-label={ariaLabel} className="door-row-rewards">
      {rewards.map((reward, index) => {
        const status = firstEditable < 0 && index === 0;
        const badge = labelled ? reward.badge : undefined;
        const name = rewardChipName(reward, labelled, reward.control);
        const target =
          reward.control === undefined ? undefined : findingTarget(reward.control.owner.address);
        const first =
          reward.control === undefined ? (
            <span
              {...findingAnchor(reward.marker.address)}
              aria-live={status ? 'polite' : undefined}
              className="row-reward-fixed"
              {...(status ? { id: `${idPrefix}-status`, tabIndex: -1 } : {})}
            >
              <FixedIconChip
                badge={badge}
                icon={doorRewardIcon(reward, 'first')}
                name={rewardChipName(reward, labelled)}
                onion={rowRewardOnion(reward)}
              />
            </span>
          ) : flow !== undefined && steps.includes(reward.key) ? (
            <span
              className="field-control contextual-picker field-control-inline"
              data-trigger-size="icon"
            >
              <DoorPicker
                at={steps.indexOf(reward.key)}
                door={flow}
                interactions={interactions}
                label={name}
              >
                <button
                  {...target}
                  aria-haspopup="listbox"
                  aria-label={name}
                  className="contextual-picker-trigger timeline-chip"
                  data-unknown={reward.offer === null || undefined}
                  disabled={target?.['data-authoring-locked'] === true}
                  type="button"
                  data-becomes={reward.control.realizedAcquisition === undefined ? undefined : true}
                  {...hintProps(name, target?.['aria-description'], name)}
                >
                  {reward.offer === null ? (
                    <span aria-hidden="true" className="timeline-chip-unknown">
                      ?
                    </span>
                  ) : (
                    <OnionArtworkIcon
                      className="artwork-label-icon"
                      onion={rowRewardOnion(reward)}
                      source={offerIcon(reward.offer)}
                    />
                  )}
                  {badge === undefined ? null : (
                    <span
                      aria-hidden="true"
                      className="corner-badge text-badge timeline-chip-badge"
                    >
                      {badge}
                    </span>
                  )}
                  {reward.control.realizedAcquisition === undefined ? null : (
                    <TriggerBecomesMark
                      becomes={{
                        icon: rewardIcon(reward.control.realizedAcquisition.rewardType),
                        label: reward.control.realizedAcquisition.label,
                      }}
                    />
                  )}
                </button>
              </DoorPicker>
            </span>
          ) : (
            <RewardControlEditor
              ariaLabel={rewardChipName(reward, labelled, reward.control)}
              control={reward.control}
              idPrefix={`${idPrefix}-${reward.key}`}
              interactions={interactions}
              label=""
              triggerSize="icon"
              {...(badge === undefined ? {} : { triggerBadge: badge })}
            />
          );
        return <RowReward first={first} key={reward.key} reward={reward} />;
      })}
    </div>
  );
}

/**
 * A door reward chip's name: its cage, or Reward on a door with one, then the
 * reward and any Vow of Forfeit conversion.
 */
function rewardChipName(
  reward: WorkspaceDoorReward,
  labelled: boolean,
  control?: WorkspaceRewardControl,
): string {
  const owner = labelled ? reward.label : 'Reward';
  // A fixed reward without a drawn offer, such as a Shop, still names what the door shows.
  if (reward.offer === null)
    return reward.control === undefined ? `${owner}: ${reward.summary}` : owner;
  const realized = control?.realizedAcquisition?.label;
  return [
    `${owner}: ${reward.summary}${realized === undefined ? '' : ` (${realized})`}`,
    ...(rowRewardOnion(reward) ? [onionMarkName] : []),
  ].join(' · ');
}

/** The Onion on a row's reward Forfeit would take, unless the reward already shows what it becomes. */
function rowRewardOnion(reward: WorkspaceDoorReward): boolean {
  return reward.onion === true && reward.control?.realizedAcquisition === undefined;
}

/**
 * A door or room that has no reward by the game's rules: a solid chip with a
 * dash, unlike the dashed empty slot of a reward still to be chosen.
 */
export function NoRewardChip() {
  return (
    <span
      {...hintProps('No reward', undefined, 'No reward')}
      aria-label="No reward"
      className="timeline-chip"
      data-chip-state="none"
      role="img"
    >
      <span aria-hidden="true" className="timeline-chip-none" />
    </span>
  );
}

/** A rerolled reward's final draw. */
export function RerolledRewardLine({
  reward,
}: {
  readonly reward: Pick<WorkspaceDoorReward, 'rerollLineReserved' | 'rerolledSummary'>;
}) {
  // Where rerolls are enabled the line keeps its place, so rerolling shifts nothing.
  if (reward.rerolledSummary === undefined)
    return reward.rerollLineReserved === true ? (
      <div aria-hidden="true" className="door-rerolled-line door-rerolled-line-reserved" />
    ) : null;
  return (
    <div className="door-rerolled-line">
      <span className="door-rerolled-reward">
        <span aria-hidden="true">→ </span>
        <span className="visually-hidden">Rerolled to </span>
        {reward.rerolledSummary}
      </span>
    </div>
  );
}

/** Exact base reward identity editor for one physical door contract. */
export function DoorRewardEditor({
  door,
  flow,
  focusOwner,
  idPrefix,
  interactions,
  layout = 'field',
}: {
  readonly door: WorkspaceDoorContract;
  /** The door as one unit, whose picker its reward chips open; absent where edited apart. */
  readonly flow?: DoorFlow;
  readonly focusOwner?: SemanticAddress;
  readonly idPrefix: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly layout?: 'field' | 'row';
}) {
  return (
    <RewardSurfaceEditor
      flow={flow}
      ariaLabel={`${door.room.label} door rewards`}
      idPrefix={idPrefix}
      interactions={interactions}
      layout={layout}
      {...(focusOwner === undefined ? {} : { focusOwner })}
      rewards={door.offerRewardSurface.rewards}
      visibility={door.offerRewardSurface.visibility}
    />
  );
}
