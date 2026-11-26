import { Fragment, useMemo } from 'react';

import { parseWhatsNewMarkdown, type WhatsNewInline } from '@planner/projections/whatsNewMarkdown';
import type { WhatsNewEntry } from '@planner/workspace/whatsNew';
import { ModalDialog } from '../controls/ModalDialog';

function Inline({ parts }: { readonly parts: readonly WhatsNewInline[] }) {
  return parts.map((part, index) =>
    part.kind === 'strong' ? (
      <strong key={index}>{part.text}</strong>
    ) : part.kind === 'emphasis' ? (
      <em key={index}>{part.text}</em>
    ) : part.kind === 'code' ? (
      <code key={index}>{part.text}</code>
    ) : (
      <Fragment key={index}>{part.text}</Fragment>
    ),
  );
}

// A release day is a calendar date; reading it in UTC keeps it from shifting a day.
const releaseDate = (released: string) =>
  new Date(`${released}T00:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
    year: 'numeric',
  });

function Entry({ entry }: { readonly entry: WhatsNewEntry }) {
  const blocks = useMemo(() => parseWhatsNewMarkdown(entry.markdown), [entry.markdown]);
  return (
    <section className="whats-new-entry">
      <h3 className="whats-new-version">
        <span>
          {entry.version ?? 'Unreleased'}
          {entry.released === undefined ? null : (
            <>
              {' '}
              <time className="whats-new-date" dateTime={entry.released}>
                {releaseDate(entry.released)}
              </time>
            </>
          )}
        </span>
      </h3>
      {blocks.map((block, index) =>
        block.kind === 'heading' ? (
          <h4 key={index}>
            <Inline parts={block.content} />
          </h4>
        ) : block.kind === 'list' ? (
          <ul key={index}>
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>
                <Inline parts={item} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={index}>
            <Inline parts={block.content} />
          </p>
        ),
      )}
    </section>
  );
}

/** Release notes, newest first. */
export function WhatsNewDialog({
  entries,
  onClose,
}: {
  readonly entries: readonly WhatsNewEntry[];
  readonly onClose: () => void;
}) {
  return (
    <ModalDialog
      className="game-publication-dialog whats-new-dialog"
      labelledBy="whats-new-title"
      onCancel={onClose}
    >
      <header className="panel-heading">
        <h2 id="whats-new-title">What's new</h2>
      </header>
      <div className="whats-new-entries">
        {entries.map((entry) => (
          <Entry entry={entry} key={entry.version ?? 'unreleased'} />
        ))}
      </div>
      <footer className="game-publication-actions">
        <button className="primary-action" data-initial-focus onClick={onClose} type="button">
          Close
        </button>
      </footer>
    </ModalDialog>
  );
}
