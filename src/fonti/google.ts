import type {
  Coordinate, EsitoFonte, Fetch, Itinerario, Luogo, Preferenza, Richiesta, Tratto, TrattoMezzo, Veicolo,
} from '../tipi';

const URL_ROUTES = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const CAMPI = [
  'routes.duration', 'routes.legs.endLocation', 'routes.legs.steps.travelMode',
  'routes.legs.steps.distanceMeters', 'routes.legs.steps.staticDuration', 'routes.legs.steps.transitDetails',
].join(',');

const PREFERENZE: Record<Preferenza, string | undefined> = {
  veloce: undefined, meno_cambi: 'FEWER_TRANSFERS', meno_piedi: 'LESS_WALKING',
};

const VEICOLI: Record<string, Veicolo> = {
  SUBWAY: 'metro', METRO_RAIL: 'metro', TRAM: 'tram',
  BUS: 'bus', INTERCITY_BUS: 'bus', SHARE_TAXI: 'bus', TROLLEYBUS: 'filobus',
  COMMUTER_TRAIN: 'treno suburbano',
  RAIL: 'treno', HEAVY_RAIL: 'treno', HIGH_SPEED_TRAIN: 'treno', LONG_DISTANCE_TRAIN: 'treno', MONORAIL: 'treno',
  FERRY: 'traghetto', FUNICULAR: 'funicolare', CABLE_CAR: 'funicolare', GONDOLA_LIFT: 'funivia',
};

// Solo i campi letti. La Routes API omette quelli a zero.
interface Passo {
  travelMode?: string;
  distanceMeters?: number;
  staticDuration?: string;
  transitDetails?: {
    stopDetails: {
      departureStop?: { name?: string }; arrivalStop?: { name?: string };
      departureTime: string; arrivalTime: string;
    };
    localizedValues?: {
      departureTime?: { time?: { text?: string }; timeZone?: string };
      arrivalTime?: { time?: { text?: string } };
    };
    headsign?: string;
    headway?: string;
    transitLine?: { name?: string; nameShort?: string; vehicle?: { type?: string } };
    stopCount?: number;
  };
}
interface Percorso {
  legs?: { endLocation?: { latLng?: { latitude: number; longitude: number } }; steps?: Passo[] }[];
}

const secondi = (durata?: string) => (durata ? Number.parseFloat(durata) : 0);

const punto = (l: Luogo) =>
  typeof l === 'string' ? { address: l } : { location: { latLng: { latitude: l.lat, longitude: l.lon } } };

const oraLocale = (istante: string | number, fuso: string) =>
  new Intl.DateTimeFormat('it-IT', { timeZone: fuso, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(istante));

function mappaMezzo(d: NonNullable<Passo['transitDetails']>): TrattoMezzo {
  const { stopDetails: fermate, localizedValues: ore, transitLine: linea } = d;
  const fuso = ore?.departureTime?.timeZone ?? 'UTC';
  return {
    tipo: 'mezzo',
    veicolo: VEICOLI[linea?.vehicle?.type ?? ''] ?? 'mezzo',
    linea: linea?.nameShort || linea?.name || '',
    direzione: d.headsign ?? '',
    sale_a: fermate.departureStop?.name ?? '',
    ora_partenza: ore?.departureTime?.time?.text ?? oraLocale(fermate.departureTime, fuso),
    partenza_iso: fermate.departureTime,
    scende_a: fermate.arrivalStop?.name ?? '',
    ora_arrivo: ore?.arrivalTime?.time?.text ?? oraLocale(fermate.arrivalTime, fuso),
    arrivo_iso: fermate.arrivalTime,
    fermate: d.stopCount ?? 0,
    ...(d.headway ? { frequenza_min: Math.round(secondi(d.headway) / 60) } : {}),
    tempo_reale: false,
  };
}

/** null se il percorso non ha alcun mezzo. */
function mappaItinerario(percorso: Percorso): { itinerario: Itinerario; fuso: string } | null {
  const tratti: Tratto[] = [];
  const mezzi: TrattoMezzo[] = [];
  let fuso = 'UTC';
  let metri = 0;
  let sec = 0; // tratto a piedi in corso: si arrotonda una volta sola, dopo la somma
  let piediTotali = 0;
  let codaSec = 0;
  const chiudiPiedi = () => {
    if (metri || sec) tratti.push({ tipo: 'piedi', metri, minuti: Math.round(sec / 60) });
    codaSec = sec;
    metri = sec = 0;
  };

  for (const passo of percorso.legs?.flatMap((leg) => leg.steps ?? []) ?? []) {
    if (passo.travelMode === 'TRANSIT' && passo.transitDetails) {
      chiudiPiedi();
      if (!mezzi.length) fuso = passo.transitDetails.localizedValues?.departureTime?.timeZone ?? fuso;
      const mezzo = mappaMezzo(passo.transitDetails);
      tratti.push(mezzo);
      mezzi.push(mezzo);
    } else if (passo.travelMode === 'WALK') {
      metri += passo.distanceMeters ?? 0;
      sec += secondi(passo.staticDuration);
      piediTotali += passo.distanceMeters ?? 0;
    }
  }
  const primo = mezzi[0];
  const ultimo = mezzi.at(-1);
  if (!primo || !ultimo) return null;
  // Dopo l'ultimo mezzo contano solo i piedi che lo seguono.
  codaSec = 0;
  chiudiPiedi();

  const arrivoMs = Date.parse(ultimo.arrivo_iso) + Math.round(codaSec / 60) * 60_000;
  return {
    fuso,
    itinerario: {
      partenza: primo.ora_partenza,
      partenza_iso: primo.partenza_iso,
      arrivo: oraLocale(arrivoMs, fuso),
      arrivo_iso: new Date(arrivoMs).toISOString().replace('.000Z', 'Z'),
      durata_min: Math.round((arrivoMs - Date.parse(primo.partenza_iso)) / 60_000),
      cambi: mezzi.length - 1,
      piedi_m: piediTotali,
      tratti,
    },
  };
}

const errore = (motivo: Extract<EsitoFonte, { ok: false }>['motivo'], dettaglio: string): EsitoFonte =>
  ({ ok: false, fonte: 'google', motivo, dettaglio });

export async function cercaGoogle(r: Richiesta, chiave: string, fetchFn: Fetch = fetch): Promise<EsitoFonte> {
  const preferenza = PREFERENZE[r.preferenza];
  let corpo: { routes?: Percorso[] };
  try {
    const risposta = await fetchFn(URL_ROUTES, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chiave, 'X-Goog-FieldMask': CAMPI },
      body: JSON.stringify({
        origin: punto(r.origine),
        destination: punto(r.destinazione),
        travelMode: 'TRANSIT',
        computeAlternativeRoutes: true,
        languageCode: 'it',
        units: 'METRIC',
        ...(r.partenza ? { departureTime: r.partenza } : r.arrivo_entro ? { arrivalTime: r.arrivo_entro } : {}),
        ...(preferenza ? { transitPreferences: { routingPreference: preferenza } } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    const { status } = risposta;
    if (!risposta.ok) {
      const motivo = status === 429 ? 'quota' : status >= 400 && status < 500 ? 'configurazione' : 'server';
      return errore(motivo, `Google Routes ha risposto HTTP ${status}`);
    }
    corpo = (await risposta.json()) as typeof corpo;
  } catch (e) {
    // Il messaggio dell'errore non si riporta: può contenere la richiesta, chiave compresa.
    const nome = e instanceof Error ? e.name : '';
    return nome === 'TimeoutError' || nome === 'AbortError'
      ? errore('tempo', 'Google Routes non ha risposto entro 8 s')
      : errore('server', 'Google Routes non raggiungibile o risposta illeggibile');
  }

  const percorsi = corpo?.routes ?? [];
  if (!percorsi.length) return errore('vuoto', 'Google Routes non ha trovato percorsi');

  const trovati = percorsi.flatMap((p) => {
    const mappato = mappaItinerario(p);
    return mappato ? [{ ...mappato, percorso: p }] : [];
  });
  const primo = trovati[0];
  if (!primo) return errore('solo_piedi', 'Google Routes propone solo percorsi a piedi');

  const fine = primo.percorso.legs?.at(-1)?.endLocation?.latLng;
  const coordinate: Coordinate | undefined = fine && { lat: fine.latitude, lon: fine.longitude };
  const d = r.destinazione;
  return {
    ok: true,
    fonte: 'google',
    fuso: primo.fuso,
    tempo_reale: 'ignoto',
    destinazione: { nome: typeof d === 'string' ? d : `${d.lat},${d.lon}`, ...(coordinate ? { coordinate } : {}) },
    itinerari: trovati.map((t) => t.itinerario),
  };
}
