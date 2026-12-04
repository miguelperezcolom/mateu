import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fieldActionAccessibleName, fieldActionLabel, fieldActionRun, fieldActionsOf } from './fieldActions.ts';

describe('fieldActions', () => {
  it('reads the wire entries (conformance case field-actions)', () => {
    const metadata = {
      fieldId: 'description',
      fieldActions: [
        { actionId: 'fieldaction-description-review', icon: 'vaadin:eye', label: 'Review' },
        { actionId: 'fieldaction-description-cleanUp', label: 'Clean up' },
      ],
    };
    assert.deepEqual(fieldActionsOf(metadata), [
      { actionId: 'fieldaction-description-review', label: 'Review', icon: 'vaadin:eye' },
      { actionId: 'fieldaction-description-cleanUp', label: 'Clean up', icon: null },
    ]);
  });

  it('a field without actions, or entries without an id, draws none', () => {
    assert.deepEqual(fieldActionsOf({}), []);
    assert.deepEqual(fieldActionsOf(null), []);
    assert.deepEqual(fieldActionsOf({ fieldActions: 'x' }), []);
    assert.deepEqual(fieldActionsOf({ fieldActions: [null, { label: 'No id' }, { actionId: '  ' }] }), []);
  });

  it('the label, else the action id; the accessible name says the field', () => {
    assert.equal(fieldActionLabel({ actionId: 'a', label: ' Review ' }), 'Review');
    assert.equal(fieldActionLabel({ actionId: 'a' }), 'a');
    assert.equal(fieldActionAccessibleName({ actionId: 'a', label: 'Review' }, 'Description'), 'Review, Description');
    assert.equal(fieldActionAccessibleName({ actionId: 'a', label: 'Review' }, ''), 'Review');
  });

  it('a press sends the field, the value on screen and a click origin', () => {
    assert.deepEqual(fieldActionRun({ actionId: 'fieldaction-description-review', label: 'Review' }, 'description', 'Typed text'), {
      actionId: 'fieldaction-description-review',
      parameters: { _fieldId: 'description', _value: 'Typed text' },
      origin: { kind: 'click', controlId: 'fieldaction-description-review', fieldId: 'description' },
    });
  });

  it('an empty field sends null, never undefined (it would be dropped)', () => {
    assert.equal(fieldActionRun({ actionId: 'a' }, 'f', undefined).parameters._value, null);
    assert.equal(fieldActionRun({ actionId: 'a' }, 'f', 0).parameters._value, 0);
  });
});
