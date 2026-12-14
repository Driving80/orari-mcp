// Rigenera src/avvisi/ztl-italia.json dalle ZTL di OpenStreetMap (ODbL).
// Uso: node scripts/aggiorna-ztl.mjs
import { readFile, writeFile } from 'node:fs/promises';

const URL_OVERPASS = 'https://overpass-api.de/api/interpreter';
const TOLLERANZA_M = 5;
const MAX_BYTE = 600 * 1024;
const M_PER_GRADO = 111_320;
const INTERROGAZIONE = `[out:json][timeout:300];
area["ISO3166-1"="IT"]->.it;
(
  way["boundary"="limited_traffic_zone"](area.it);
  relation["boundary"="limited_traffic_zone"](area.it);
);
out geom;`;

const uguali = (a, b) => a.lat === b.lat && a.lon === b.lon;
const chiuso = (a) => a.length >= 4 && uguali(a[0], a.at(-1));

/** Unisce i segmenti per gli estremi fino a chiudere gli anelli; quelli che restano aperti si scartano. */
function anelli(segmenti) {
  const liberi = segmenti.filter((s) => s.length >= 2);
  const chiusi = [];
  let aperti = 0;
  while (liberi.length) {
    let catena = liberi.shift();
    while (!chiuso(catena)) {
      const fine = catena.at(-1);
      const i = liberi.findIndex((s) => uguali(s[0], fine) || uguali(s.at(-1), fine));
      if (i < 0) break;
      const [s] = liberi.splice(i, 1);
      catena = catena.concat((uguali(s[0], fine) ? s : [...s].reverse()).slice(1));
    }
    if (chiuso(catena)) chiusi.push(catena);
    else aperti++;
  }
  return { chiusi, aperti };
}

function distanzaDaSegmento(p, a, b) {
  const kx = M_PER_GRADO * Math.cos((a.lat * Math.PI) / 180);
  const bx = (b.lon - a.lon) * kx, by = (b.lat - a.lat) * M_PER_GRADO;
  const px = (p.lon - a.lon) * kx, py = (p.lat - a.lat) * M_PER_GRADO;
  const l2 = bx * bx + by * by;
  const t = l2 ? Math.max(0, Math.min(1, (px * bx + py * by) / l2)) : 0;
  return Math.hypot(px - t * bx, py - t * by);
}

/** Douglas-Peucker. Su un anello chiuso il primo passo sceglie il punto più lontano dall'inizio. */
function semplifica(punti) {
  if (punti.length < 3) return punti;
  const a = punti[0], b = punti.at(-1);
  let max = 0, indice = 0;
  for (let i = 1; i < punti.length - 1; i++) {
    const d = distanzaDaSegmento(punti[i], a, b);
    if (d > max) { max = d; indice = i; }
  }
  if (max <= TOLLERANZA_M) return [a, b];
  return [...semplifica(punti.slice(0, indice + 1)).slice(0, -1), ...semplifica(punti.slice(indice))];
}

const arrotonda = (n) => Math.round(n * 1e5) / 1e5;

const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const risposta = await fetch(URL_OVERPASS, {
  method: 'POST',
  headers: { 'User-Agent': `orari-mcp/${version} (+https://drivingtech.it)` },
  body: new URLSearchParams({ data: INTERROGAZIONE }),
});
if (!risposta.ok) throw new Error(`Overpass: HTTP ${risposta.status}`);
const { elements, remark, osm3s } = await risposta.json();
if (remark) throw new Error(`Overpass: ${remark}`);

const zone = [];
let apertiTotali = 0;
for (const e of elements) {
  // ruolo vuoto = outer, come nell'uso comune di OSM
  const segmenti = e.type === 'way'
    ? [e.geometry]
    : e.members.filter((m) => m.type === 'way' && (m.role === 'outer' || m.role === '')).map((m) => m.geometry);
  const { chiusi, aperti } = anelli(segmenti.filter(Boolean));
  apertiTotali += aperti;
  const ridotti = chiusi
    .map((c) => semplifica(c).map((p) => [arrotonda(p.lat), arrotonda(p.lon)]))
    .filter((c) => c.length >= 4);
  if (!ridotti.length) continue;
  const lat = ridotti.flat().map((p) => p[0]), lon = ridotti.flat().map((p) => p[1]);
  zone.push({
    nome: e.tags?.name ?? '',
    bbox: [Math.min(...lat), Math.min(...lon), Math.max(...lat), Math.max(...lon)],
    anelli: ridotti,
  });
}
if (!zone.length) throw new Error('Overpass: nessuna zona, il file non viene toccato');

const testo = JSON.stringify({
  attribuzione: '© OpenStreetMap contributors (ODbL)',
  dati_al: osm3s?.timestamp_osm_base ?? null,
  zone,
}) + '\n';
const byte = Buffer.byteLength(testo);
if (byte >= MAX_BYTE) throw new Error(`File di ${byte} byte, oltre il limite di ${MAX_BYTE}`);
await writeFile(new URL('../src/avvisi/ztl-italia.json', import.meta.url), testo);
console.log(`elementi ${elements.length}, zone ${zone.length}, catene aperte scartate ${apertiTotali}, ${byte} byte`);
