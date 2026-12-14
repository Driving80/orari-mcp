import { describe, expect, it } from 'vitest';
import { cercaAuto } from '../src/fonti/google-auto';
import { luogoDestinazione } from '../src/fonti/transitous-luogo';
import { avvisiDestinazione } from '../src/avvisi/avvisi';
import { attribuzioneAuto, formattaAuto, linkMapsAuto } from '../src/auto/formato';
import { scansionaPartenze } from '../src/auto/partenze';
import { Registro } from '../src/contatori';
import { risolviChiaveMacchina } from '../src/accesso-chiavi';
import { gestisciAuto } from '../src/auto/strumento';
import { cercaParcheggi } from '../src/parcheggi/places';
import { formattaParcheggi } from '../src/parcheggi/formato';
import type { Fetch } from '../src/tipi';

const json = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });
const DUOMO = { lat: 43.7731, lon: 11.256 };
const google = { routes: [
  { duration: '2280s', staticDuration: '1740s', distanceMeters: 31000, description: 'A1',
    travelAdvisory: { tollInfo: { estimatedPrice: [{ currencyCode: 'EUR', units: '3', nanos: 500000000 }] } },
    legs: [{ endLocation: { latLng: { latitude: 43.7735, longitude: 11.2562 } } }] },
  { duration: '2640s', staticDuration: '2400s', distanceMeters: 29000, description: 'Via Appia',
    legs: [{ endLocation: { latLng: { latitude: 43.7735, longitude: 11.2562 } } }] },
] };
const geocode = [{ type: 'ADDRESS', name: 'Piazza del Duomo', lat: DUOMO.lat, lon: DUOMO.lon, country: 'IT' }];

describe('ricomposizione onda 1', () => {
  it('Google → avvisi → testo, nell\'ordine della spec', async () => {
    const esito = await cercaAuto({ origine: 'Prato', destinazione: 'Piazza del Duomo, Firenze', evita: [], confronta_partenze: false },
      'k', { pedaggi: true }, (async () => json(google)) as unknown as Fetch);
    if (!esito.ok) throw new Error(esito.dettaglio);
    const luogo = await luogoDestinazione('Piazza del Duomo, Firenze', undefined, 'ua', (async () => json(geocode)) as unknown as Fetch);
    const avvisi = avvisiDestinazione(luogo!);
    const testo = formattaAuto({ percorsi: esito.percorsi, partenze: [], partenza_per_arrivo: null, avvisi,
      pedaggi_controllati: true, orario_futuro: false,
      link_maps: linkMapsAuto('Prato', 'Piazza del Duomo, Firenze', []), attribuzione: attribuzioneAuto(true) });
    const righe = testo.split('\n');
    expect(righe[0]).toBe('Ci vogliono 38 minuti passando da A1, col traffico di ora.');
    expect(righe[1]).toBe('Il traffico aggiunge 9 minuti.');
    expect(righe[2]).toBe('La destinazione è in una ZTL: controlla permessi e orari.');
    expect(righe[3]).toBe("C'è un pedaggio: circa 3,50 EUR.");
    expect(righe[4]).toBe('Passando da Via Appia sono 6 minuti in più, senza pedaggio.');
    expect(righe.at(-2)).toMatch(/^Percorso: https:\/\/www\.google\.com\/maps\/dir\/\?api=1&.*travelmode=driving/);
    expect(righe.at(-1)).toBe('Dati: Google Maps · ZTL: © OpenStreetMap');
  });

  it('scansione → testo della partenza migliore', async () => {
    const partenze = await scansionaPartenze(new Date('2026-12-15T07:00:00Z'), 40, async (iso) => (iso.startsWith('2026-12-15T08:00') ? 25 : 38));
    const testo = formattaAuto({ percorsi: [{ durata_min: 40, durata_statica_min: 30, ritardo_min: 10, distanza_km: 20,
      descrizione: '', etichette: [], avvisi_google: [], pedaggio: null }], partenze, partenza_per_arrivo: null, avvisi: [],
      pedaggi_controllati: false, orario_futuro: false, link_maps: 'L', attribuzione: attribuzioneAuto(false) });
    expect(testo).toContain("Se parti fra un'ora ci metti 25 minuti invece di 40 minuti.");
  });

  it('contatore, chiave macchina, strumento e parcheggi stanno insieme', async () => {
    const mappa = new Map<string, number>();
    const registro = new Registro({ get: async (k) => mappa.get(k), put: async (k, v) => void mappa.set(k, v) });
    expect(await registro.consuma('routes_enterprise', 30, '2026-12-15')).toBe(true);
    expect(await registro.consuma('routes_enterprise', 1, '2026-12-15')).toBe(false);
    const chiave = 'a'.repeat(64);
    expect(await risolviChiaveMacchina(chiave, { CHIAVE_MACCHINA_KITT: chiave })).toMatchObject({ props: { client: 'kitt' } });
    const out = await gestisciAuto({ origine: 'A', destinazione: 'B' }, async (r) => {
      expect(r).toMatchObject({ evita: [], confronta_partenze: false });
      return { percorsi: [], partenze: [], partenza_per_arrivo: null, avvisi: ['x'], pedaggi_controllati: false,
        orario_futuro: false, link_maps: 'L', attribuzione: 'Dati: Google Maps', testo: 'x' };
    });
    expect(out.content[0].text).toBe('x');
    const places = { places: [{ displayName: { text: 'Garage Navona' }, formattedAddress: 'Via X 1, Roma',
      location: { latitude: 41.8995, longitude: 12.4735 } }] };
    const esito = await cercaParcheggi({ vicino_a: { lat: 41.8992, lon: 12.4731 }, quanti: 3 }, 'k', (async () => json(places)) as unknown as Fetch);
    if (!esito.ok) throw new Error(esito.dettaglio);
    expect(formattaParcheggi({ parcheggi: esito.parcheggi, avvisi: [], attribuzione: 'Dati: Google Maps' }).split('\n')[0])
      .toBe('Garage Navona, a 50 metri, Via X 1, Roma.');
  });
});
