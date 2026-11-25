import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * Whether the editor is too narrow to keep the panel list beside it, so the list folds first;
 * the stylesheet owns when, through the list column's `--navigation-auto-fold`.
 */
export function useNavigationAutoFold(workspaceElement: RefObject<HTMLElement | null>): boolean {
  const [autoFolded, setAutoFolded] = useState(false);
  useLayoutEffect(() => {
    const element = workspaceElement.current;
    const column = element?.querySelector('.panel-navigation-column');
    if (element === null || element === undefined || column === null || column === undefined)
      return;
    const read = (): void =>
      setAutoFolded(
        getComputedStyle(column).getPropertyValue('--navigation-auto-fold').trim() === '1',
      );
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [workspaceElement]);
  return autoFolded;
}
