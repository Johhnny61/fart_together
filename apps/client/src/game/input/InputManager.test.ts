import { describe, expect, it } from 'vitest';
import { deriveMoveAxis } from './InputManager';

describe('input movement axis', () => {
  it('maps left and right actions independently', () => {
    expect(deriveMoveAxis(true, false)).toBe(-1);
    expect(deriveMoveAxis(false, true)).toBe(1);
  });

  it('cancels simultaneous left and right input', () => {
    expect(deriveMoveAxis(true, true)).toBe(0);
  });
});
