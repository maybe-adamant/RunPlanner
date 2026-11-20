import type { ReactNode } from 'react';

/** Marks a press's drawn reward on its row, which placing the press from its list opens. */
export function RowChoice({
  children,
  choice,
  rowKey,
}: {
  readonly children: ReactNode;
  readonly choice: 'rerollResult';
  readonly rowKey: string;
}) {
  return (
    <span className="row-choice" data-row-choice={choice} data-row-choice-for={rowKey}>
      {children}
    </span>
  );
}
