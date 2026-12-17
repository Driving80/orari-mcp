import { describe, expect, it } from 'vitest';
import { schemaAuto, gestisciAuto } from '../src/auto/strumento';
import { cercaGiro } from '../src/fonti/google-giro';
import { dividiInTratti } from '../src/auto/tratti';
import { componiOrari, offsetRoma } from '../src/auto/orari-giro';
import { formattaGiro, linkMapsGiro, nomeTappa } from '../src/auto/formato-giro';
import { avvisiGiro } from '../src/auto/avvisi-tappe';
import type { Fetch } from '../src/tipi';

const origine = { lat: 41.9, lon: 12.5 };
const legs = (s: number[]) => s.map((d) => ({ duration: `${d}s`, staticDuration: `${d}s`, distanceMeters: 1000 }));
const finto = (corpo: object) => (async () => new Response(JSON.stringify(corpo))) as unknown as Fetch;

describe('ricomposizione tappe, onda 1', () => {
  it('schema: tappe con sosta predefinita, al massimo 9, niente confronto partenze', async () => {
    const letto = schemaAuto.parse({ origine, destinazione: 'Vaticano, Roma', tappe: [{ luogo: 'A, Roma' }] });
    expect(letto.tappe).toEqual([{ luogo: 'A, Roma', sosta_min: 0 }]);
    const dieci = Array.from({ length: 10 }, (_, i) => ({ luogo: `T${i}` }));
    expect(schemaAuto.safeParse({ origine, destinazione: 'V', tappe: dieci }).success).toBe(false);
    let chiamato = false;
    const esito = await gestisciAuto(
      { origine, destinazione: 'V', tappe: [{ luogo: 'A' }], confronta_partenze: true },
      async () => { chiamato = true; throw new Error('no'); });
    expect(esito.isError).toBe(true);
    expect(chiamato).toBe(false);
  });

  it('Google, tratti, orari, testo e link si incastrano', async () => {
    const esito = await cercaGiro(origine, ['A, Roma', 'B, Roma'], 'Vaticano, Roma', { evita: [], ottimizza: true }, 'k',
      finto({ routes: [{ optimizedIntermediateWaypointIndex: [1, 0], legs: legs([300, 360, 420]) }] }));
    if (!esito.ok) throw new Error(esito.dettaglio);
    expect(esito.ordine).toEqual([1, 0]);
    const chieste = [{ luogo: 'A, Roma', sosta_min: 0 }, { luogo: 'B, Roma', sosta_min: 30 }];
    const usate = esito.ordine.map((i) => chieste[i]!);
    const soste = usate.map((t) => t.sosta_min);
    expect(dividiInTratti(soste)).toEqual([{ da: 0, a: 1 }, { da: 1, a: 3 }]);
    const orari = componiOrari(Date.parse('2026-12-18T07:00:00Z'), soste, esito.legs, offsetRoma(Date.parse('2026-12-18T07:00:00Z')));
    expect(orari).toEqual({
      arrivi_iso: ['2026-12-18T08:05:00+01:00', '2026-12-18T08:41:00+01:00'],
      ripartenze_iso: ['2026-12-18T08:35:00+01:00', '2026-12-18T08:41:00+01:00'],
      arrivo_finale_iso: '2026-12-18T08:48:00+01:00', guida_min: 18, soste_min: 30,
    });
    const link = linkMapsGiro(origine, usate.map((t) => t.luogo), 'Vaticano, Roma', []);
    expect(link).toBe('https://www.google.com/maps/dir/?api=1&origin=41.9,12.5&destination=Vaticano%2C%20Roma'
      + '&waypoints=B%2C%20Roma%7CA%2C%20Roma&travelmode=driving');
    const testo = formattaGiro({
      percorsi: [{ durata_min: 18, durata_statica_min: 18, ritardo_min: 0, distanza_km: 3, descrizione: '', etichette: [],
        avvisi_google: [], pedaggio: { presente: false } }],
      partenze: [], partenza_per_arrivo: null, avvisi: [], pedaggi_controllati: true, orario_futuro: false,
      link_maps: link, attribuzione: 'Dati: Google Maps',
      tappe: usate.map((t, k) => ({ nome: nomeTappa(t.luogo, esito.ordine[k]! + 1), indice_chiesto: esito.ordine[k]! + 1,
        arrivo_iso: orari.arrivi_iso[k]!, sosta_min: t.sosta_min, ripartenza_iso: orari.ripartenze_iso[k]!,
        guida_min: esito.legs[k]!.durata_min, distanza_km: esito.legs[k]!.distanza_km })),
      guida_min: 18, soste_min: 30, arrivo_finale_iso: orari.arrivo_finale_iso, ordine_migliore: true,
    }, 'Vaticano');
    expect(testo.split('\n')).toEqual([
      'Due tappe, ordine migliore: B, A. In auto 18 minuti col traffico previsto, più 30 minuti di sosta.',
      'Arrivi: B alle 08:05, riparti alle 08:35; A alle 08:41; Vaticano alle 08:48.',
      `Percorso: ${link}`, 'Dati: Google Maps',
    ]);
  });

  it('avvisi per tappa: ZTL col nome, destinazione come oggi', async () => {
    const navona = { lat: 41.8992, lon: 12.4731 };
    const avvisi = await avvisiGiro(
      [{ nome: 'la tappa 1', luogo: navona, arrivo: navona }, { nome: 'la destinazione', luogo: navona, arrivo: navona }],
      undefined, 'test', finto([]));
    expect(avvisi).toEqual([
      'La tappa 1 è in una ZTL: controlla permessi e orari.',
      'La destinazione è in una ZTL: controlla permessi e orari.',
    ]);
  });
});
