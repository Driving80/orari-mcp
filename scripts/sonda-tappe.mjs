// Sonda a mano delle tappe intermedie su Routes: GOOGLE_MAPS_KEY=... node scripts/sonda-tappe.mjs > sonda-tappe.json
// L'uscita contiene risposte di Google: non si conserva nel repo. La chiave non si stampa mai.
const chiave = process.env.GOOGLE_MAPS_KEY;
if (!chiave) {
  console.error('Manca GOOGLE_MAPS_KEY');
  process.exit(2);
}

const ROUTES = 'https://routes.googleapis.com/directions/v2:computeRoutes';

async function chiama(url, campi, corpo) {
  try {
    const risposta = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chiave, 'X-Goog-FieldMask': campi },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(8000),
    });
    if (!risposta.ok) {
      // Status e messaggio di Google: non contengono la chiave.
      const errore = await risposta.json().then((j) => j.error, () => undefined);
      return { http: risposta.status, ...(errore ? { google: { status: errore.status, messaggio: errore.message } } : {}) };
    }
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

const coord = (p) => (p ? { lat: p.latitude, lon: p.longitude } : null);

const tappe = (nomi) => nomi.map((address) => ({ address }));

const CAMPI_ORDINE = 'routes.optimizedIntermediateWaypointIndex,routes.legs.startLocation,routes.legs.endLocation,routes.legs.duration';

const ordine = leggi(
  await inAuto('Roma Termini', 'Piazza del Popolo, Roma', CAMPI_ORDINE, {
    intermediates: tappe(['Vaticano, Roma', 'Colosseo, Roma', 'Trastevere, Roma']),
    optimizeWaypointOrder: true,
  }),
  (p) => ({
    optimizedIntermediateWaypointIndex: p.optimizedIntermediateWaypointIndex ?? [],
    legs: (p.legs ?? []).map((l) => ({
      da: coord(l.startLocation?.latLng),
      a: coord(l.endLocation?.latLng),
      duration: l.duration,
    })),
  }),
);

const inizio9 = performance.now();
const r9 = await inAuto('Roma Termini', 'Piazza del Popolo, Roma', CAMPI_ORDINE, {
  intermediates: tappe([
    'Vaticano, Roma', 'Colosseo, Roma', 'Trastevere, Roma', 'Piazza Navona, Roma', 'Pantheon, Roma',
    'Fontana di Trevi, Roma', 'Piazza di Spagna, Roma', 'Villa Borghese, Roma', 'Testaccio, Roma',
  ]),
  optimizeWaypointOrder: true,
});
const tempo_9_tappe_ms = {
  ms: performance.now() - inizio9,
  http: r9.http ?? null,
  ...(r9.google ? { google: r9.google } : {}),
  ...(r9.errore ? { errore: r9.errore } : {}),
};

const fine_testo = leggi(
  await inAuto('Roma Termini', 'Piazza del Popolo, Roma', 'routes.legs.endLocation', {
    intermediates: tappe(['Colosseo, Roma']),
  }),
  (p) => coord(p.legs?.[0]?.endLocation?.latLng),
);

const controllo = leggi(
  await inAuto('Roma Termini', 'Piazza del Popolo, Roma', 'routes.duration'),
  (p) => ({ duration: p.duration }),
);

console.log(JSON.stringify({
  controllo,
  ordine,
  tempo_9_tappe_ms,
  fine_testo,
}, null, 2));
