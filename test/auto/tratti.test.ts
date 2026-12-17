import { describe, expect, it } from 'vitest';
import { dividiInTratti } from '../../src/auto/tratti';

describe('dividiInTratti', () => {
  it.each([
    [[], [{ da: 0, a: 1 }]],
    [[0, 0], [{ da: 0, a: 3 }]],
    [[0, 60, 0], [{ da: 0, a: 2 }, { da: 2, a: 4 }]],
    [[30, 0], [{ da: 0, a: 1 }, { da: 1, a: 3 }]],
    [[0, 0, 45], [{ da: 0, a: 3 }, { da: 3, a: 4 }]],
    [[10, 10], [{ da: 0, a: 1 }, { da: 1, a: 2 }, { da: 2, a: 3 }]],
  ])('soste %j -> %j', (soste, attesi) => {
    expect(dividiInTratti(soste)).toEqual(attesi);
  });
});
