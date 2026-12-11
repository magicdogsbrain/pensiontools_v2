/**
 * The three families of strategies (src/strategies/families.js, src/ui/familiesView.js, 7.13.0): every registered strategy
 * is in exactly one family; the two questions point to one family and never hide a strategy.
 */
import { describe, it, expect } from 'vitest';
import { STRATEGY_IDS } from '../src/strategies/registry.js';
import { FAMILIES, familyOf, pointedTo, SECURED, UNTIL } from '../src/strategies/families.js';
import { familiesCardHtml } from '../src/ui/familiesView.js';

const ALL = Object.values(STRATEGY_IDS);

describe('three families', () => {
  it('every registered strategy is in exactly one family, and nothing else is', () => {
    for (const id of ALL) expect(FAMILIES.filter((f) => f.ids.includes(id)).length, id).toBe(1);
    expect(FAMILIES.flatMap((f) => f.ids).sort()).toEqual([...ALL].sort());
    expect(familyOf('pots-and-valves').id).toBe('invested');
    expect(familyOf('bridge-and-engine').id).toBe('years-first');
    expect(familyOf('full-il-gilt').id).toBe('whole-plan');
    expect(familyOf('nope')).toBe(null);
  });
  it('the answers point to one family; its own strategies first, the whole family kept', () => {
    expect(pointedTo({ secured: 'none', until: 'sp' }).family).toBe('invested');
    expect(pointedTo({ secured: 'essentials', until: 'sp' }).ids[0]).toBe('bridge-and-engine');
    expect(pointedTo({ secured: 'all', until: 'age' }).family).toBe('years-first');
    expect(pointedTo({ secured: 'essentials', until: 'whole' }).ids[0]).toBe('floor-and-flex');
    expect(pointedTo({ secured: 'all', until: 'whole' }).family).toBe('whole-plan');
    for (const s of SECURED) for (const u of UNTIL) {
      const pt = pointedTo({ secured: s.id, until: u.id });
      expect([...pt.ids].sort()).toEqual([...FAMILIES.find((f) => f.id === pt.family).ids].sort());
    }
  });
  it('the card shows all nine whatever the answers, and marks one family', () => {
    for (const s of SECURED) for (const u of UNTIL) {
      const h = familiesCardHtml({ secured: s.id, until: u.id, names: {} });
      for (const id of ALL) expect((h.match(new RegExp('data-strategy-id="' + id + '"', 'g')) || []).length, id).toBe(1);
      expect((h.match(/data-pointed="1"/g) || []).length).toBe(1);
      expect(h).not.toMatch(/\byou should\b|run-up/i);
    }
  });
});
