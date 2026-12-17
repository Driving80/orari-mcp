import { describe, expect, it } from 'vitest';
import { linkMapsAuto, quandoLink } from '../../src/auto/formato';

describe('linkMapsAuto con orario', () => {
  const o = { lat: 45, lon: 9 };
  const d = 'Piazza Finta';
  const oggi = 'https://www.google.com/maps/dir/?api=1&origin=45,9&destination=Piazza%20Finta&travelmode=driving';
  const link = (quando: { tipo: 'parti' | 'arriva'; iso: string }) =>
    linkMapsAuto(o, d, [], quando);

  it('parti e arriva usano il tipo e l\'epoca da orologio', () => {
    expect(link({ tipo: 'parti', iso: '2026-12-18T08:00:00+01:00' }))
      .toBe('https://www.google.com/maps/dir/45,9/Piazza%20Finta/data=!4m6!4m5!2m3!6e0!7e2!8j1797580800!3e0');
    expect(link({ tipo: 'arriva', iso: '2026-12-18T08:30:00+01:00' }))
      .toBe('https://www.google.com/maps/dir/45,9/Piazza%20Finta/data=!4m6!4m5!2m3!6e1!7e2!8j1797582600!3e0');
  });

  it('ignora l\'offset: Z e offset negativo danno la stessa epoca', () => {
    const atteso = 'https://www.google.com/maps/dir/45,9/Piazza%20Finta/data=!4m6!4m5!2m3!6e1!7e2!8j1797582600!3e0';
    expect(link({ tipo: 'arriva', iso: '2026-12-18T08:30:00Z' })).toBe(atteso);
    expect(link({ tipo: 'arriva', iso: '2026-12-18T08:30:00-03:30' })).toBe(atteso);
  });

  it('luogo testo con spazi e virgole e luogo coordinate', () => {
    const quando = { tipo: 'parti' as const, iso: '2026-12-18T08:00:00+01:00' };
    expect(linkMapsAuto('Via Roma 1, Milano', { lat: 41.871, lon: 12.466 }, [], quando))
      .toBe('https://www.google.com/maps/dir/Via%20Roma%201%2C%20Milano/41.871,12.466/data=!4m6!4m5!2m3!6e0!7e2!8j1797580800!3e0');
  });

  it('con evita non vuoto torna il link di oggi', () => {
    const quando = { tipo: 'parti' as const, iso: '2026-12-18T08:00:00+01:00' };
    expect(linkMapsAuto(o, d, ['pedaggi'], quando)).toBe(`${oggi}&avoid=tolls`);
  });

  it('senza quando torna il link di oggi', () => {
    expect(linkMapsAuto(o, d, [])).toBe(oggi);
  });
});

describe('quandoLink', () => {
  const adesso = new Date('2026-12-18T07:00:00+01:00');

  it('arrivo entro nel futuro ha la precedenza', () => {
    expect(quandoLink({ arrivo_entro: '2026-12-18T09:00:00+01:00', partenza: '2026-12-18T08:00:00+01:00' }, adesso))
      .toEqual({ tipo: 'arriva', iso: '2026-12-18T09:00:00+01:00' });
  });

  it('arrivo passato usa la partenza futura', () => {
    expect(quandoLink({ arrivo_entro: '2026-12-18T06:30:00+01:00', partenza: '2026-12-18T08:00:00+01:00' }, adesso))
      .toEqual({ tipo: 'parti', iso: '2026-12-18T08:00:00+01:00' });
  });

  it('partenza futura senza arrivo', () => {
    expect(quandoLink({ partenza: '2026-12-18T08:00:00+01:00' }, adesso))
      .toEqual({ tipo: 'parti', iso: '2026-12-18T08:00:00+01:00' });
  });

  it('partenza passata e nessuno dei due', () => {
    expect(quandoLink({ partenza: '2026-12-18T06:00:00+01:00' }, adesso)).toBeUndefined();
    expect(quandoLink({ arrivo_entro: '2026-12-18T06:30:00+01:00', partenza: '2026-12-18T06:45:00+01:00' }, adesso)).toBeUndefined();
    expect(quandoLink({}, adesso)).toBeUndefined();
  });
});
