import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '@fart-together/shared';

describe('web bootstrap', () => {
  it('shows the current protocol version', () => {
    expect(PROTOCOL_VERSION).toBe(1);
  });
});
