import { describe, expect, it } from 'vitest';

import { createBrowserWhatsNewPreference } from '@planner/persistence/whatsNewPreference';

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

describe("What's new seen preference", () => {
  it('reads a first install, an earlier app without a record and a recorded version', () => {
    const storage = memoryStorage({ other: 'x' });
    const preference = createBrowserWhatsNewPreference(() => storage);
    expect(preference.read()).toEqual({ kind: 'unrecorded', earlierUse: false });
    storage.setItem('run-planner.app-scale', '100');
    expect(preference.read()).toEqual({ kind: 'unrecorded', earlierUse: true });
    preference.write('0.27.0');
    expect(preference.read()).toEqual({ kind: 'seen', version: '0.27.0' });
  });

  it('reads restricted storage as a first install and ignores a failed write', () => {
    const preference = createBrowserWhatsNewPreference(() => {
      throw new Error('blocked');
    });
    expect(preference.read()).toEqual({ kind: 'unrecorded', earlierUse: false });
    expect(() => preference.write('0.27.0')).not.toThrow();
  });
});
