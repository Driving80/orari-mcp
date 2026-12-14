import { describe, expect, it } from 'vitest';
import { distanzaKm } from '../src/geo';

describe('distanzaKm', () => {
  const budapest = { lat: 47.4979, lon: 19.0402 };
  const vienna = { lat: 48.2082, lon: 16.3738 };

  it('Budapest - Vienna è fra 210 e 220 km', () => {
    const d = distanzaKm(budapest, vienna);
    expect(d).toBeGreaterThan(210);
    expect(d).toBeLessThan(220);
  });

  it('due punti uguali distano 0', () => {
    expect(distanzaKm(budapest, budapest)).toBe(0);
  });
});
