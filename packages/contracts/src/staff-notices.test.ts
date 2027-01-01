import { describe, expect, it } from 'vitest';
import { parseShiftButtonId, shiftButtonId } from './staff-notices.js';

describe('shift buttons', () => {
  it('reads back what a notice was sent with', () => {
    expect(shiftButtonId('take', 7)).toBe('shift:take:7');
    expect(parseShiftButtonId('shift:take:7')).toEqual({ action: 'take', shiftId: 7 });
    for (const other of ['shift:drop:7', 'shift:yes:x', 'shift:yes', 'other:yes:1']) expect(parseShiftButtonId(other)).toBeNull();
  });
});
