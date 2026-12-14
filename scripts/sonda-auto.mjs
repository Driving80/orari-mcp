// Sonda a mano di Routes e Places: GOOGLE_MAPS_KEY=... node scripts/sonda-auto.mjs > sonda-auto.json
// L'uscita contiene risposte di Google: non si conserva nel repo. La chiave non si stampa mai.
const chiave = process.env.GOOGLE_MAPS_KEY;
if (!chiave) {
  console.error('Manca GOOGLE_MAPS_KEY');
  process.exit(2);
}

const ROUTES = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const PLACES = 'https://places.googleapis.com/v1/places:searchText';

async function chiama(url, campi, corpo) {
  try {
    const risposta = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chiave, 'X-Goog-FieldMask': campi },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(8000),
    });
    if (!risposta.ok) return { http: risposta.status };
    return { http: risposta.status, dati: await risposta.json() };
  } catch (e) {
    // Solo il nome: il messaggio può contenere la richiesta.
    return { errore: e.name };
  }
}

const inAuto = (da, a, campi, extra = {}) => chiama(ROUTES, campi, {
  origin: { address: da },
  destination: { address: a },
  travelMode: 'DRIVE',
  routingPreference: 'TRAFFIC_AWARE',
  languageCode: 'it',
  units: 'METRIC',
  ...extra,
});

// Il valore letto dal primo percorso, oppure lo stato HTTP (o l'errore) se la chiamata non è riuscita.
const leggi = (r, f) => (r.dati ? f(r.dati.routes?.[0] ?? {}) : r);

const durata = leggi(
  await inAuto('Roma Termini', 'Roma EUR Fermi', 'routes.duration,routes.staticDuration'),
  (p) => ({ duration: p.duration, staticDuration: p.staticDuration }),
);

const pedaggio = leggi(
  await inAuto('Milano', 'Bologna', 'routes.travelAdvisory.tollInfo', { extraComputations: ['TOLLS'] }),
  (p) => p.travelAdvisory?.tollInfo ?? null,
);

const tragitti = [];
for (const [da, a] of [
  ['Roma Termini', 'Colosseo, Roma'],
  ['Milano Duomo', 'Aeroporto di Linate'],
  ['Firenze Santa Maria Novella', 'Fiesole'],
]) {
  const r = await inAuto(da, a, 'routes.description,routes.warnings');
  tragitti.push({ da, a, ...leggi(r, (p) => ({ description: p.description ?? '', warnings: p.warnings ?? [] })) });
}

const alternative = {};
for (const [nome, da, a] of [
  ['citta', 'Roma Termini', 'Vaticano'],
  ['fuori', 'Roma', "L'Aquila"],
]) {
  const r = await inAuto(da, a, 'routes.duration', { computeAlternativeRoutes: true });
  alternative[nome] = r.dati ? (r.dati.routes?.length ?? 0) : r;
}

const places = await chiama(PLACES, 'places.displayName,places.formattedAddress,places.location', {
  textQuery: 'parcheggio',
  languageCode: 'it',
  locationBias: { circle: { center: { latitude: 41.8992, longitude: 12.4731 }, radius: 500 } },
});

console.log(JSON.stringify({
  durata, pedaggio, tragitti, alternative, places: places.http ?? places.errore,
}, null, 2));
