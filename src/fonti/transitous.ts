// Adattatore Transitous (motore MOTIS). Specifica OpenAPI usata: motis v2.11.4
// (GET /api/v6/plan, GET /api/v1/geocode).
//
// Fuso: campo `tz` dei luoghi (Place), facoltativo nella specifica. Se manca si usa il `tz`
// del luogo dato dal geocoding, e in ultima istanza UTC (gli orari ISO restano corretti).
// Senza filtri su `cancelled`, ordinamento o deduplica: l'ordine è quello della risposta.
import type {
  Coordinate, EsitoFonte, Fetch, Itinerario, Luogo, Richiesta, Tratto, TrattoMezzo, Veicolo,
} from '../tipi';

const BASE = 'https://api.transitous.org/api/';

interface Posto { name: string; tz?: string }
interface Leg {
  mode: string; from: Posto; to: Posto; duration: number; distance?: number; realTime: boolean;
  startTime: string; endTime: string; scheduledStartTime: string; scheduledEndTime: string;
  routeShortName?: string; displayName?: string; routeLongName?: string; headsign?: string;
  intermediateStops?: Posto[];
}
interface Piano { itineraries: { legs: Leg[] }[]; direct?: unknown[] }
interface Trovato extends Coordinate { name: string; tz?: string }

type Motivo = Extract<EsitoFonte, { ok: false }>['motivo'];

class Fallimento extends Error {
  constructor(readonly motivo: Motivo, dettaglio: string) {
    super(dettaglio);
  }
}

const VEICOLI: Record<string, Veicolo> = {
  SUBWAY: 'metro', METRO: 'metro', TRAM: 'tram', BUS: 'bus', COACH: 'bus',
  SUBURBAN: 'treno suburbano', RAIL: 'treno', REGIONAL_RAIL: 'treno', REGIONAL_FAST_RAIL: 'treno',
  HIGHSPEED_RAIL: 'treno', LONG_DISTANCE: 'treno', NIGHT_RAIL: 'treno',
  FERRY: 'traghetto', FUNICULAR: 'funicolare', AERIAL_LIFT: 'funivia', AREAL_LIFT: 'funivia',
};

async function chiama<T>(
  percorso: string, parametri: Record<string, string>, userAgent: string, fetchFn: Fetch,
): Promise<T> {
  const risposta = await fetchFn(`${BASE}${percorso}?${new URLSearchParams(parametri)}`, {
    headers: { 'User-Agent': userAgent },
    signal: AbortSignal.timeout(8000),
  });
  const { status } = risposta;
  if (!risposta.ok) {
    const motivo = status === 429 ? 'quota' : status >= 500 ? 'server' : 'configurazione';
    throw new Fallimento(motivo, `Transitous ha risposto ${status}`);
  }
  return (await risposta.json()) as T;
}

const oraLocale = (iso: string, fuso: string) =>
  new Intl.DateTimeFormat('it-IT', { timeZone: fuso, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(iso));

const inizio = (l: Leg) => (l.mode === 'WALK' || l.realTime ? l.startTime : l.scheduledStartTime);
const fine = (l: Leg) => (l.mode === 'WALK' || l.realTime ? l.endTime : l.scheduledEndTime);

function tratto(l: Leg, fusoRiserva: string): Tratto {
  if (l.mode === 'WALK') {
    return { tipo: 'piedi', metri: Math.round(l.distance ?? 0), minuti: Math.round(l.duration / 60) };
  }
  return {
    tipo: 'mezzo',
    veicolo: VEICOLI[l.mode] ?? 'mezzo',
    linea: l.routeShortName || l.displayName || l.routeLongName || '',
    direzione: l.headsign ?? '',
    sale_a: l.from.name,
    ora_partenza: oraLocale(inizio(l), l.from.tz ?? fusoRiserva),
    partenza_iso: inizio(l),
    scende_a: l.to.name,
    ora_arrivo: oraLocale(fine(l), l.to.tz ?? fusoRiserva),
    arrivo_iso: fine(l),
    fermate: (l.intermediateStops?.length ?? 0) + 1,
    tempo_reale: l.realTime,
  };
}

/** null se l'itinerario non usa mezzi. */
function itinerario(legs: Leg[], fusoRiserva: string): Itinerario | null {
  const tratti = legs.map((l) => tratto(l, fusoRiserva));
  const mezzi = tratti.filter((t): t is TrattoMezzo => t.tipo === 'mezzo');
  if (mezzi.length === 0) return null;
  const ultimo = legs[legs.length - 1];
  const partenza_iso = mezzi[0].partenza_iso;
  const arrivo_iso = fine(ultimo);
  return {
    partenza: mezzi[0].ora_partenza,
    arrivo: oraLocale(arrivo_iso, ultimo.to.tz ?? fusoRiserva),
    partenza_iso,
    arrivo_iso,
    durata_min: Math.round((Date.parse(arrivo_iso) - Date.parse(partenza_iso)) / 60_000),
    cambi: mezzi.length - 1,
    piedi_m: tratti.reduce((somma, t) => somma + (t.tipo === 'piedi' ? t.metri : 0), 0),
    tratti,
  };
}

export async function cercaTransitous(
  r: Richiesta, userAgent: string, fetchFn: Fetch = fetch,
): Promise<EsitoFonte> {
  try {
    const risolvi = async (luogo: Luogo, quale: 'origine' | 'destinazione'): Promise<Trovato> => {
      if (typeof luogo !== 'string') return { ...luogo, name: `${luogo.lat},${luogo.lon}` };
      const [primo] = await chiama<Trovato[]>('v1/geocode', { text: luogo }, userAgent, fetchFn);
      if (!primo) throw new Fallimento('vuoto', `${quale} non trovata`);
      return { ...primo, name: primo.name || luogo };
    };
    const origine = await risolvi(r.origine, 'origine');
    const destinazione = await risolvi(r.destinazione, 'destinazione');

    const piano = await chiama<Piano>('v6/plan', {
      fromPlace: `${origine.lat},${origine.lon}`,
      toPlace: `${destinazione.lat},${destinazione.lon}`,
      time: r.arrivo_entro ?? r.partenza ?? new Date().toISOString(),
      arriveBy: String(r.arrivo_entro !== undefined),
      numItineraries: '3',
      maxItineraries: '3',
    }, userAgent, fetchFn);

    const posti = piano.itineraries.flatMap((i) => i.legs.flatMap((l) => [l.from, l.to]));
    const fuso = posti.find((p) => p.tz)?.tz ?? destinazione.tz ?? origine.tz ?? 'UTC';
    const itinerari = piano.itineraries
      .map((i) => itinerario(i.legs, fuso))
      .filter((i) => i !== null);

    if (itinerari.length === 0) {
      const aPiedi = piano.itineraries.length > 0 || (piano.direct?.length ?? 0) > 0;
      throw new Fallimento(
        aPiedi ? 'solo_piedi' : 'vuoto',
        aPiedi ? 'solo percorsi a piedi' : 'nessun itinerario',
      );
    }
    const inTempoReale = itinerari.some((i) => i.tratti.some((t) => t.tipo === 'mezzo' && t.tempo_reale));
    return {
      ok: true,
      fonte: 'transitous',
      fuso,
      tempo_reale: inTempoReale ? 'sì' : 'no',
      destinazione: {
        nome: destinazione.name,
        coordinate: { lat: destinazione.lat, lon: destinazione.lon },
      },
      itinerari,
    };
  } catch (errore) {
    const fallito = (motivo: Motivo, dettaglio: string): EsitoFonte =>
      ({ ok: false, fonte: 'transitous', motivo, dettaglio });
    if (errore instanceof Fallimento) return fallito(errore.motivo, errore.message);
    const nome = (errore as { name?: string })?.name;
    if (nome === 'TimeoutError' || nome === 'AbortError') {
      return fallito('tempo', 'Transitous non ha risposto entro 8 secondi');
    }
    return fallito('server', 'Transitous non raggiungibile o risposta illeggibile');
  }
}
