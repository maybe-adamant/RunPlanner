import { semanticAddressKey, type SemanticAddress } from '@run-planner/engine/authored-project';
import type { SemanticFinding } from '@run-planner/engine/simulation';
import { createContext, useContext, useMemo, useRef, type ReactNode } from 'react';
import {
  findingControlKey,
  type StructuredWorkspaceProjection,
  type WorkspaceFindingControl,
} from '@planner/projections/structured-workspace';
import {
  formatFindingExplanation,
  formatFindingSentence,
  presentFinding,
  semanticFindingKey,
  type FindingLabels,
  type WalkStop,
} from '@planner/projections/evaluationProjection';
import { findingScreenTab, type ScreenTab } from '@planner/projections/rewards/screenRerollTabs';
import { useAppSelector } from '@planner/state/store';
import { semanticOwnerControlElementId } from './semanticOwner';

interface TargetFeedback {
  readonly authoringReadiness: StructuredWorkspaceProjection['authoringReadiness'] | undefined;
  readonly findings: StructuredWorkspaceProjection['findingsByRepairTarget'];
  readonly selectedKey: string | undefined;
  /** The selection names the assessment issue whose reasons the findings index holds. */
  readonly issueSelected: boolean;
  readonly focusKey: string | undefined;
  readonly revision: number;
  /** Set inside an open dialog whose findings map holds only that dialog's findings. */
  readonly dialog?: true;
  /** Set on a second copy of controls shown elsewhere: the suffix its element ids take. */
  readonly copy?: string;
  /** Names catalog entries in finding copy. */
  readonly labels?: FindingLabels;
  /** Where the walk stops, for the notices that lead there. */
  readonly walkStop?: WalkStop;
}
const emptyFindings: StructuredWorkspaceProjection['findingsByRepairTarget'] = new Map();
const feedback = createContext<TargetFeedback>({
  authoringReadiness: undefined,
  findings: emptyFindings,
  selectedKey: undefined,
  issueSelected: false,
  focusKey: undefined,
  revision: 0,
});

export function FindingTargetScope({
  authoringReadiness,
  children,
  findings,
  labels,
  walkStop,
}: {
  readonly authoringReadiness?: StructuredWorkspaceProjection['authoringReadiness'];
  readonly children: ReactNode;
  readonly findings: StructuredWorkspaceProjection['findingsByRepairTarget'] | undefined;
  readonly labels?: FindingLabels;
  readonly walkStop?: WalkStop | undefined;
}) {
  const selected = useAppSelector((state) => state.editorSession.selectedFinding);
  const focused = useAppSelector((state) => state.editorSession.focusedSemanticOwner);
  const revision = useAppSelector((state) => state.editorSession.semanticNavigationRevision);
  const issueKey = useAppSelector(
    (state) => state.projectWorkspace.assembly?.evaluation.issue?.regionKey,
  );
  const value = useMemo(
    () => ({
      authoringReadiness,
      findings: findings ?? emptyFindings,
      selectedKey: selected?.key,
      issueSelected: selected != null && selected.key === issueKey,
      focusKey: focused == null ? undefined : semanticAddressKey(focused),
      revision,
      ...(labels === undefined ? {} : { labels }),
      ...(walkStop === undefined ? {} : { walkStop }),
    }),
    [authoringReadiness, findings, selected, focused, revision, issueKey, labels, walkStop],
  );
  return <feedback.Provider value={value}>{children}</feedback.Provider>;
}

/** Where the walk stops, as the enclosing scope publishes it. */
// eslint-disable-next-line react-refresh/only-export-components -- Reads the same feedback boundary.
export function useWalkStop(): WalkStop | undefined {
  return useContext(feedback).walkStop;
}

/** An open dialog's own marks: its controls read these findings instead of the outer ones. */
export function DialogFindingScope({
  children,
  findings,
}: {
  readonly children: ReactNode;
  readonly findings: StructuredWorkspaceProjection['findingsByRepairTarget'];
}) {
  const outer = useContext(feedback);
  const value = useMemo(() => ({ ...outer, findings, dialog: true as const }), [outer, findings]);
  return <feedback.Provider value={value}>{children}</feedback.Provider>;
}

const alwaysLocked: NonNullable<TargetFeedback['authoringReadiness']> = () => 'locked';

/** Content past the plan end: every bound control inside is read-only. */
export function ReadOnlyFindingScope({ children }: { readonly children: ReactNode }) {
  const outer = useContext(feedback);
  const value = useMemo(() => ({ ...outer, authoringReadiness: alwaysLocked }), [outer]);
  return <feedback.Provider value={value}>{children}</feedback.Provider>;
}

/** The feedback a plan gives the controls drawn from it. */
export type PlanFeedback = Pick<
  StructuredWorkspaceProjection,
  'authoringReadiness' | 'findingsByRepairTarget'
>;

/**
 * Controls drawn from another plan than the published one, such as a decision's pending row read
 * in its staged edit: they read ready or locked, and carry findings, as that plan has them.
 * Without a plan they read the enclosing feedback, so a row keeps one tree pending or not.
 */
export function PlanFeedbackScope({
  children,
  plan,
}: {
  readonly children: ReactNode;
  readonly plan: PlanFeedback | undefined;
}) {
  const outer = useContext(feedback);
  const value = useMemo(
    () =>
      plan === undefined
        ? outer
        : {
            ...outer,
            authoringReadiness: plan.authoringReadiness,
            findings: plan.findingsByRepairTarget,
          },
    [outer, plan],
  );
  return <feedback.Provider value={value}>{children}</feedback.Provider>;
}

/**
 * A second copy of controls the page already shows (the map's moment controls mirror the
 * Timeline's): its element ids take a suffix, and finding navigation lands on the original.
 */
export function CopiedControlsScope({
  children,
  suffix,
}: {
  readonly children: ReactNode;
  readonly suffix: string;
}) {
  const outer = useContext(feedback);
  const value = useMemo(() => ({ ...outer, copy: suffix }), [outer, suffix]);
  return <feedback.Provider value={value}>{children}</feedback.Provider>;
}

/** A control's element id, suffixed inside a copy of controls shown elsewhere. */
// eslint-disable-next-line react-refresh/only-export-components -- Reads the same feedback boundary.
export function useControlElementId(): (id: string) => string {
  const { copy } = useContext(feedback);
  return (id) => (copy === undefined ? id : `${id}${copy}`);
}

/** Inside a copy of controls shown elsewhere: navigation and shared dialogs belong to the original. */
// eslint-disable-next-line react-refresh/only-export-components -- Reads the same feedback boundary.
export function useControlCopy(): boolean {
  return useContext(feedback).copy !== undefined;
}

export interface FindingTargetProps {
  readonly 'aria-disabled': true | undefined;
  readonly 'data-authoring-locked': true | undefined;
  readonly inert: boolean;
  readonly id: string;
  readonly 'data-semantic-owner': string;
  readonly 'data-has-findings': boolean;
  readonly 'data-selected-finding': boolean;
  readonly 'aria-description': string | undefined;
  readonly ref: (element: HTMLElement | null) => void;
}

export type FindingTargetFilter = (finding: { readonly code: string }) => boolean;

/** The owner's findings as dialog feedback entries, folded as its launcher marks them. */
// eslint-disable-next-line react-refresh/only-export-components -- Reads the same feedback boundary.
export function useFindingFeedbackEntries(
  address: SemanticAddress,
): readonly (readonly [key: string, message: string])[] {
  const { findings, labels } = useContext(feedback);
  return (findings.get(semanticAddressKey(address)) ?? []).map(
    (finding) =>
      [
        semanticFindingKey(finding),
        formatFindingExplanation(presentFinding(finding, labels)),
      ] as const,
  );
}

/**
 * The keys of every finding these owners carry on any of their controls, and
 * of each coded owner's findings of its code, in a stable order.
 */
// eslint-disable-next-line react-refresh/only-export-components -- Reads the same feedback boundary.
export function useFindingKeys(
  owners: readonly SemanticAddress[],
  codedOwners: readonly { readonly owner: SemanticAddress; readonly code: string }[] = [],
): readonly string[] {
  const { findings } = useContext(feedback);
  const ownerKeys = new Set(owners.map((owner) => semanticAddressKey(owner)));
  const codesByOwner = new Map<string, Set<string>>();
  for (const { owner, code } of codedOwners) {
    const key = semanticAddressKey(owner);
    codesByOwner.set(key, (codesByOwner.get(key) ?? new Set()).add(code));
  }
  const keys = new Set<string>();
  for (const [target, marked] of findings) {
    // A control's findings are keyed by its owner's key, then `#` and the control.
    const owner = target.endsWith(']') ? target : target.slice(0, target.lastIndexOf('#'));
    const codes = codesByOwner.get(owner);
    for (const finding of marked)
      if (ownerKeys.has(owner) || codes?.has(finding.code) === true)
        keys.add(semanticFindingKey(finding));
  }
  return [...keys].sort();
}

/** Explanations of the owner's unavailable encounter customizations, by decision key. */
// eslint-disable-next-line react-refresh/only-export-components -- Reads the same feedback boundary.
export function useCustomizationFindingExplanations(
  address: SemanticAddress,
): ReadonlyMap<string, string> {
  const { findings, labels } = useContext(feedback);
  return new Map(
    (findings.get(semanticAddressKey(address)) ?? []).flatMap((finding) =>
      (finding.code === 'encounterCustomizationUnavailable' ||
        finding.code === 'challengeSwitchCustomizationUnavailable' ||
        finding.code === 'unlockExitCustomizationUnavailable') &&
      typeof finding.evidence.decisionKey === 'string'
        ? [
            [
              finding.evidence.decisionKey,
              formatFindingExplanation(presentFinding(finding, labels)),
            ] as const,
          ]
        : [],
    ),
  );
}

/**
 * An open dialog's findings as feedback entries, once each; `owner` narrows them to one
 * nested owner. Undefined outside a dialog scope.
 */
// eslint-disable-next-line react-refresh/only-export-components -- Reads the same feedback boundary.
export function useDialogFindingEntries(
  owner?: SemanticAddress,
  screen?: ScreenTab,
): readonly (readonly [key: string, message: string])[] | undefined {
  const { dialog, findings, labels } = useContext(feedback);
  if (dialog !== true) return undefined;
  const ownerKey = owner === undefined ? undefined : semanticAddressKey(owner);
  const entries = new Map<string, string>();
  for (const group of findings.values())
    for (const finding of group)
      if (
        (ownerKey === undefined || semanticAddressKey(finding.origin) === ownerKey) &&
        (screen === undefined || semanticFindingScreen(finding) === screen)
      )
        entries.set(
          semanticFindingKey(finding),
          formatFindingExplanation(presentFinding(finding, labels)),
        );
  return [...entries];
}

function semanticFindingScreen(finding: SemanticFinding): ScreenTab {
  const { screen, reason } = finding.evidence;
  return findingScreenTab({
    code: finding.code,
    ...(typeof screen === 'number' ? { screen } : {}),
    ...(typeof reason === 'string' ? { reason } : {}),
  });
}

/**
 * Which screens of a rerolled screen carry an owner's findings, by screen
 * index (`final` for the last screen), and which one navigation opens on.
 */
// eslint-disable-next-line react-refresh/only-export-components -- Reads the same feedback boundary.
export function useFindingScreens(owner: SemanticAddress): {
  readonly marked: ReadonlySet<number | 'final'>;
  readonly selected?: number | 'final';
} {
  const { findings, selectedKey, focusKey } = useContext(feedback);
  const ownerKey = semanticAddressKey(owner);
  const marked = new Set<number | 'final'>();
  let selected: number | 'final' | undefined;
  for (const group of findings.values())
    for (const finding of group) {
      if (semanticAddressKey(finding.origin) !== ownerKey) continue;
      const screen = semanticFindingScreen(finding);
      marked.add(screen);
      if (selectedKey !== undefined && semanticFindingKey(finding) === selectedKey)
        selected = screen;
    }
  // Navigation to the owner names no screen; its screens settle oldest first.
  if (selected === undefined && focusKey === ownerKey && marked.size > 0)
    selected = [...marked].reduce((earliest, screen) =>
      earliest === 'final' || (screen !== 'final' && screen < earliest) ? screen : earliest,
    );
  return selected === undefined ? { marked } : { marked, selected };
}

/**
 * Dispatched on a navigation landing inside an inert container; a collapsed container that
 * listens opens synchronously so the landing can take focus.
 */
export const findingRevealEvent = 'findingreveal';

type FocusTarget = (anchor: HTMLElement) => HTMLElement | null;

const nativeControls = 'button, input, select, textarea';

function isEnabled(element: Element): boolean {
  return !element.matches(':disabled') && element.getAttribute('aria-disabled') !== 'true';
}

/** The marked element itself, or the first enabled control inside a marked group. */
function focusableMark(marked: HTMLElement): HTMLElement | null {
  if (marked.matches(nativeControls)) return isEnabled(marked) ? marked : null;
  const inner = [...marked.querySelectorAll<HTMLElement>(nativeControls)].find(isEnabled);
  return inner ?? (marked.hasAttribute('tabindex') ? marked : null);
}

/** Navigation lands on the selected finding's mark inside the anchor, else on the anchor. */
function navigationFocus(anchor: HTMLElement, markKeys: ReadonlySet<string>): HTMLElement {
  for (const marked of anchor.querySelectorAll<HTMLElement>(
    '[data-semantic-owner][data-has-findings="true"]',
  )) {
    if (!markKeys.has(marked.dataset.semanticOwner ?? '')) continue;
    const control = focusableMark(marked);
    if (control !== null) return control;
  }
  return anchor;
}

/** Whether the engine's authoring readiness locks this owner. */
// eslint-disable-next-line react-refresh/only-export-components -- The scope and hook form one feedback boundary.
export function useAuthoringLocked(owner: SemanticAddress | undefined): boolean {
  const readiness = useContext(feedback).authoringReadiness;
  return owner !== undefined && readiness?.(owner) === 'locked';
}

/** Binds feedback directly to an existing control or truthful group, including mapped controls. */
// eslint-disable-next-line react-refresh/only-export-components -- The scope and hook form one feedback boundary.
export function useFindingTarget() {
  const bind = useTargetBinder();
  return (
    address: SemanticAddress,
    id = semanticOwnerControlElementId(address),
    readinessOwner: SemanticAddress = address,
    filter?: FindingTargetFilter,
    /** Owners edited behind this launcher; their findings mark it too. */
    nestedOwners: readonly SemanticAddress[] = [],
  ): FindingTargetProps => bind(address, id, readinessOwner, filter, undefined, nestedOwners);
}

function useTargetBinder() {
  const {
    authoringReadiness,
    findings: findingsByTarget,
    selectedKey,
    issueSelected,
    focusKey,
    revision,
    labels,
    copy,
  } = useContext(feedback);
  const handledRequest = useRef<string | undefined>(undefined);
  return (
    address: SemanticAddress,
    id: string,
    readinessOwner: SemanticAddress,
    filter: FindingTargetFilter | undefined,
    focusTarget?: FocusTarget,
    nestedOwners: readonly SemanticAddress[] = [],
  ): FindingTargetProps => {
    const key = semanticAddressKey(address);
    const locked = authoringReadiness?.(readinessOwner) === 'locked';
    const keys = [key, ...nestedOwners.map(semanticAddressKey)];
    const allFindings = keys.flatMap((markKey) => findingsByTarget.get(markKey) ?? []);
    const findings = filter === undefined ? allFindings : allFindings.filter(filter);
    const selectedAtTarget =
      selectedKey !== undefined &&
      focusKey !== undefined &&
      keys.includes(focusKey) &&
      (filter === undefined ||
        findings.some((finding) => semanticFindingKey(finding) === selectedKey));
    const request = `${revision}:${selectedKey ?? ''}:${key}`;
    return {
      id: copy === undefined ? id : `${id}${copy}`,
      'aria-disabled': locked || undefined,
      'data-authoring-locked': locked || undefined,
      inert: locked,
      'data-semantic-owner': key,
      'data-has-findings': findings.length > 0,
      'data-selected-finding': selectedAtTarget,
      'aria-description':
        findings.length === 0
          ? undefined
          : findings
              .map((finding) => formatFindingSentence(presentFinding(finding, labels)))
              .join(' '),
      ref: (element) => {
        if (copy !== undefined) return;
        if (element === null || !selectedAtTarget || handledRequest.current === request) return;
        handledRequest.current = request;
        const markKeys = new Set(
          [...findingsByTarget]
            .filter(
              ([, marked]) =>
                issueSelected ||
                marked.some((finding) => semanticFindingKey(finding) === selectedKey),
            )
            .map(([markKey]) => markKey),
        );
        const landing = navigationFocus(focusTarget?.(element) ?? element, markKeys);
        const land = () => {
          landing.focus({ preventScroll: true, focusVisible: true });
          element.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        };
        if (landing.closest('[inert]') === null) {
          land();
          return;
        }
        // A collapsed container mounted in this same commit listens only once its effects run.
        setTimeout(() => {
          if (!landing.isConnected) return;
          landing.dispatchEvent(new Event(findingRevealEvent, { bubbles: true }));
          land();
        });
      },
    };
  };
}

export type FindingAnchorProps = Omit<FindingTargetProps, 'data-has-findings' | 'aria-description'>;

/**
 * Binds a navigation anchor: it is focused and locked like its owner, but its
 * owner's findings mark the controls inside it, never the anchor.
 */
// eslint-disable-next-line react-refresh/only-export-components -- The scope and hook form one feedback boundary.
export function useFindingAnchor() {
  const bind = useTargetBinder();
  return (
    address: SemanticAddress,
    options: {
      readonly id?: string;
      readonly readinessOwner?: SemanticAddress;
      /** The element inside the anchor that navigation focuses, when one exists. */
      readonly focusTarget?: FocusTarget;
    } = {},
  ): FindingAnchorProps => {
    const {
      'data-has-findings': _hasFindings,
      'aria-description': _description,
      ...anchor
    } = bind(
      address,
      options.id ?? semanticOwnerControlElementId(address),
      options.readinessOwner ?? address,
      undefined,
      options.focusTarget,
    );
    void _hasFindings;
    void _description;
    return anchor;
  };
}

export interface FindingMarkProps {
  readonly 'data-semantic-owner': string;
  readonly 'data-has-findings': boolean;
  readonly 'aria-description': string | undefined;
}

/** Marks a control with its owner's findings without making it a navigation target. */
// eslint-disable-next-line react-refresh/only-export-components -- The scope and hook form one feedback boundary.
export function useFindingMark() {
  const { findings: findingsByTarget, labels } = useContext(feedback);
  return (address: SemanticAddress, control?: WorkspaceFindingControl): FindingMarkProps => {
    const key = findingControlKey(address, control);
    const findings = findingsByTarget.get(key) ?? [];
    return {
      'data-semantic-owner': key,
      'data-has-findings': findings.length > 0,
      'aria-description':
        findings.length === 0
          ? undefined
          : findings
              .map((finding) => formatFindingSentence(presentFinding(finding, labels)))
              .join(' '),
    };
  };
}
