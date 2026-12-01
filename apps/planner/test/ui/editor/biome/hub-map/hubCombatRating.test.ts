import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { hubCombatRating } from '@planner/ui/editor/biome/hub-map/hubCombatRating';

const ratingBySet: Readonly<Record<string, string>> = {
  NEncountersSmaller: 'small',
  NEncountersDefault: 'normal',
  NEncountersBigger: 'large',
};

describe('hubCombatRating', () => {
  it("rates every Hub combat slot by its room's encounter set", () => {
    const hub = catalog.biomeLayouts.values.flatMap((layout) =>
      layout.progression.kind === 'hub' ? [layout.progression] : [],
    )[0]!;
    const combatSlots = hub.slots.filter((slot) => slot.roomNumber !== undefined);
    expect(combatSlots.length).toBe(23);
    for (const slot of combatSlots) {
      const bindings = catalog.rooms.byKey[slot.roomGameName]!.encounterSlotBindings;
      const sets = bindings.flatMap((binding) =>
        binding.kind === 'set' ? [binding.encounterSetKey] : [],
      );
      expect(sets, slot.slotKey).toHaveLength(1);
      expect(hubCombatRating(slot.slotKey), slot.slotKey).toBe(ratingBySet[sets[0]!]);
    }
    for (const slot of hub.slots.filter((entry) => entry.roomNumber === undefined)) {
      expect(hubCombatRating(slot.slotKey), slot.slotKey).toBeUndefined();
    }
  });
});
