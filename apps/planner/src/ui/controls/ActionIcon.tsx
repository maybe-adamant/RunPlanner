export type ActionIconName =
  | 'chevronLeft'
  | 'chevronRight'
  | 'close'
  | 'duplicate'
  | 'edit'
  | 'folder'
  | 'hidden'
  | 'load'
  | 'map'
  | 'move'
  | 'openInEditor'
  | 'redo'
  | 'rename'
  | 'replace'
  | 'reset'
  | 'resetAfter'
  | 'settings'
  | 'shuffle'
  | 'trash'
  | 'undo'
  | 'zoom';

export function ActionIcon({ name }: { readonly name: ActionIconName }) {
  const content = (() => {
    switch (name) {
      case 'load':
        return (
          <>
            <path d="M2.5 5.5h4l1-2h6v9h-11z" />
            <path d="m5.5 9 2 2 3-3" />
          </>
        );
      case 'undo':
        return (
          <>
            <path d="m6 4-3 3 3 3" />
            <path d="M3 7h6a4 4 0 0 1 4 4" />
          </>
        );
      case 'redo':
        return (
          <>
            <path d="m10 4 3 3-3 3" />
            <path d="M13 7H7a4 4 0 0 0-4 4" />
          </>
        );
      case 'reset':
        return (
          <>
            <path d="M12.5 8a4.5 4.5 0 1 1-1.3-3.2" />
            <path d="M12 2.5v2.8H9.2" />
          </>
        );
      // Rows kept above, the dashed rows after them taken back.
      case 'resetAfter':
        return (
          <>
            <path d="M2.5 3.5h11M2.5 6.5h11" />
            <path d="M2.5 10h6M2.5 13h6" strokeDasharray="1.6 1.9" />
            <path d="m11 9.5 3 3m0-3-3 3" />
          </>
        );
      case 'shuffle':
        return (
          <>
            <path d="M2 4.5h2.2c1 0 1.9.5 2.4 1.3l2.8 4.4c.5.8 1.4 1.3 2.4 1.3H14" />
            <path d="M2 11.5h2.2c1 0 1.9-.5 2.4-1.3l2.8-4.4c.5-.8 1.4-1.3 2.4-1.3H14" />
            <path d="m12 2.5 2 2-2 2M12 9.5l2 2-2 2" />
          </>
        );
      // Three sliders, each line broken around its knob.
      case 'settings':
        return (
          <>
            <path d="M2.5 4.5h6m3 0h2M2.5 8h1.5m3 0h6.5M2.5 11.5h7m3 0h1" />
            <circle cx="10" cy="4.5" r="1.5" />
            <circle cx="5.5" cy="8" r="1.5" />
            <circle cx="11" cy="11.5" r="1.5" />
          </>
        );
      case 'chevronLeft':
        return <path d="m10 3.5-4.5 4.5 4.5 4.5" />;
      case 'chevronRight':
        return <path d="m6 3.5 4.5 4.5-4.5 4.5" />;
      case 'close':
        return <path d="m4.5 4.5 7 7m0-7-7 7" />;
      case 'duplicate':
        return (
          <>
            <rect height="8" rx="1" width="8" x="5.5" y="5.5" />
            <path d="M10.5 3.5v-1h-8v8h1" />
          </>
        );
      case 'folder':
        return <path d="M1.5 4.5v8h13v-7h-6.5l-1.5-1.5h-5z" />;
      case 'move':
        return (
          <>
            <path d="M1.5 4.5v8h13v-7h-6.5l-1.5-1.5h-5z" />
            <path d="m7.5 7.5 2 1.5-2 1.5M5 9h4.5" />
          </>
        );
      case 'edit':
        return (
          <>
            <path d="M2.5 4.5h3m3 0h5M2.5 11.5h7m3 0h1" />
            <circle cx="7" cy="4.5" r="1.5" />
            <circle cx="11" cy="11.5" r="1.5" />
          </>
        );
      // One copy swapped for another.
      case 'replace':
        return (
          <>
            <path d="M2.5 5.5h10m-2.5-2.5 2.5 2.5-2.5 2.5" />
            <path d="M13.5 10.5h-10m2.5-2.5-2.5 2.5 2.5 2.5" />
          </>
        );
      case 'rename':
        return <path d="M10.5 2.5 13.5 5.5 6 13H3v-3zM9 4l3 3" />;
      case 'map':
        return (
          <>
            <path d="M2.5 4 6 2.5l4 1.5 3.5-1.5V12L10 13.5 6 12l-3.5 1.5z" />
            <path d="M6 2.5V12M10 4v9.5" />
          </>
        );
      case 'hidden':
        return (
          <>
            <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z" />
            <path d="M8 6.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6ZM2.5 2.5l11 11" />
          </>
        );
      case 'trash':
        return <path d="M3.5 4.5h9M6 2.5h4l.5 2h-5l.5-2Zm-1 2 .5 9h5l.5-9M7 7v4M9 7v4" />;
      case 'openInEditor':
        return (
          <>
            <path d="M7 3.5H3.5v9h9V9" />
            <path d="M9.5 2.5h4v4M13.5 2.5 7.5 8.5" />
          </>
        );
    }
  })();

  return (
    <svg aria-hidden="true" className="action-icon" viewBox="0 0 16 16">
      {content}
    </svg>
  );
}
