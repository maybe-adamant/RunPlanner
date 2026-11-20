import {
  requireWorkspaceInteraction,
  type WorkspaceCommandIntent,
  type WorkspaceInteractionCatalog,
  type WorkspaceRoomActionProposal,
  type WorkspaceRoomActionRow,
  type WorkspaceRoomActions,
} from '@planner/projections/structured-workspace';

/** A row's remove or unplace proposal, as its Timeline Remove reads it. */
export function rowRemovalProposal(
  proposals: readonly WorkspaceRoomActionProposal[],
): WorkspaceRoomActionProposal | undefined {
  return proposals.find((proposal) => proposal.kind === 'remove' || proposal.kind === 'unplace');
}

/** Eris is removed with her presence on the Overview; her row only unplaces. */
export function rowRemovalOwned(
  row: WorkspaceRoomActionRow,
  proposal: WorkspaceRoomActionProposal | undefined,
): boolean {
  return row.reference.kind !== 'interactEris' || proposal?.kind === 'unplace';
}

/**
 * The command a row's Remove runs: its own purchase or collect undo, else its remove or
 * unplace proposal; absent where neither is authorable or the row's removal is owned elsewhere.
 */
export function roomActionRemoval(
  row: WorkspaceRoomActionRow,
  actions: WorkspaceRoomActions,
  interactions: WorkspaceInteractionCatalog,
): WorkspaceCommandIntent | undefined {
  const proposal = rowRemovalProposal(
    actions.proposals.filter((candidate) => row.proposalKeys.includes(candidate.key)),
  );
  if (!rowRemovalOwned(row, proposal)) return undefined;
  if (row.purchaseRemoval !== undefined) return row.purchaseRemoval;
  if (proposal?.structurallyAuthorable !== true) return undefined;
  return requireWorkspaceInteraction(interactions.roomActions, actions.interactionKey).intentFor(
    proposal.key,
  );
}
