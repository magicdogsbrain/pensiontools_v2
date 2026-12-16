/**
 * The field table (lead4.md R3, G5; src/reading/fields.js): the planner's boxes carry the mark of the field they hold, from
 * the one table, and boxes drawn in code write the mark where they are drawn.
 */
import { describe, it, expect } from 'vitest';
import { FIELD_IDS, simpleFieldId, fieldAttrOf, markFieldBoxes } from '../../src/reading/fields.js';
import { wantFormHtml } from '../../src/ui/saverAnswerUi.js';

describe('the mark on a box', () => {
  it('the planner\'s boxes are marked from the table; boxes drawn in code write the mark where they are drawn', () => {
    document.body.innerHTML = '<input id="ssPot"><input id="tmAge"><input id="acAge"><input type="radio" id="tmRetired"><input type="radio" id="tmFuture">';
    expect(markFieldBoxes(document)).toBe(5);
    expect(document.getElementById('ssPot').getAttribute('data-field')).toBe('pots.pension');
    expect(document.getElementById('acAge').getAttribute('data-field')).toBe('about.age');
    expect(markFieldBoxes(document)).toBe(0);   // safe to run again
    expect(simpleFieldId('pots', 'pension')).toBe('pots.pension');
    expect(fieldAttrOf('spend.first')).toBe(' data-field="spend.first"');
    expect(() => fieldAttrOf('not.a.field')).toThrow();
    const want = wantFormHtml({ open: true, locked: false, monthly: 2000, stopAge: 60 });
    expect(want).toContain('data-field="saving.want.monthly"');
    expect(want).toContain('data-field="saving.want.stopAge"');
    expect(FIELD_IDS.length).toBe(new Set(FIELD_IDS).size);
  });
});
