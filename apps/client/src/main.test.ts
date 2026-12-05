import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '@fart-together/shared';

describe('client bootstrap', () => {
  it('uses the shared protocol', () => {
    expect(PROTOCOL_VERSION).toBe(1);
  });
});
