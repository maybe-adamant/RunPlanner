/** Every What's new file, bundled at build time and keyed by its path. */
export const whatsNewFiles: Readonly<Record<string, string>> = import.meta.glob<string>(
  '../../whats-new/*.md',
  { eager: true, import: 'default', query: '?raw' },
);
