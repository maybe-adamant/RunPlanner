import { useCallback, useEffect, useState } from 'react';

import type { LibraryCopyStamp } from '@planner/persistence/projectLibrary';
import type { ProjectOperations } from '@planner/workspace/projectOperations';

const NO_COPIES: {
  readonly copies: Readonly<Record<string, string>>;
  readonly stamps: Readonly<Record<string, LibraryCopyStamp>>;
} = Object.freeze({ copies: Object.freeze({}), stamps: Object.freeze({}) });

/**
 * Library copies of catalog entries and recorded runs, with what each run's copy was taken
 * from, read again after each addition or replace.
 */
export function useLibraryCopies(operations: ProjectOperations) {
  const [read, setRead] = useState(NO_COPIES);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all([operations.libraryCopies(), operations.libraryCopyStamps()]).then(
      ([copies, stamps]) => {
        if (live) setRead({ copies, stamps });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [operations, revision]);
  return { ...read, refresh: useCallback(() => setRevision((current) => current + 1), []) };
}
