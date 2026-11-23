import type { ComponentProps, ReactNode } from 'react';
import { SourceOptionsRule } from '../rewards/LauncherButton';
import { TimelineRow } from './TimelineRow';

/**
 * An automatic effect's line under what triggered it: "Triggered", the effect's icon, which
 * carries its name, then what it settled. The effect's own controls fill the outcome.
 */
export function TriggeredEffectLine({
  kind = 'effect',
  outcome,
  source,
  ...row
}: Omit<ComponentProps<typeof TimelineRow>, 'editors' | 'hooked' | 'kind' | 'label'> & {
  readonly kind?: 'continuation' | 'effect';
  readonly outcome: ReactNode;
  /** The effect's icon, named by the effect. */
  readonly source: ReactNode;
}) {
  return (
    <TimelineRow
      {...row}
      editors={
        <span className="triggered-effect">
          {source}
          <SourceOptionsRule />
          {outcome}
        </span>
      }
      hooked
      kind={kind}
      label={<strong className="timeline-line-verb">Triggered</strong>}
    />
  );
}
