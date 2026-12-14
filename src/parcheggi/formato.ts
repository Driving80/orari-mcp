import type { Parcheggio, RispostaParcheggi } from '../auto/tipi';

const GIA_PARCHEGGIO = /\b(parcheggio|parcheggi|parking|garage|autorimessa)\b/i;

const PAROLE_PARCHEGGIO = ['parcheggio', 'parcheggi', 'parking', 'garage', 'autorimessa'];

const parole = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

// Via e civico, senza CAP, provincia e paese: inutili a voce.
function indirizzoParlato(indirizzo: string): string {
  const parti = indirizzo.split(', ');
  const cap = parti.findIndex((c) => /^\d{4,5} /.test(c));
  if (cap < 0) return indirizzo;
  const [via = '', ...resto] = parti.slice(0, cap);
  if (/^\d/.test(resto[0] ?? '')) return [`${via} ${resto[0]}`, ...resto.slice(1)].join(', ');
  return [via, ...resto].join(', ');
}

const distanza = (m: number): string =>
  m < 1000 ? `${m} metri` : `${(Math.round(m / 100) / 10).toFixed(1).replace('.', ',')} km`;

function riga(p: Parcheggio): string {
  const indirizzo = indirizzoParlato(p.indirizzo);
  const a = `a ${distanza(p.distanza_m)}`;
  // Google spesso dà come nome l'indirizzo stesso: detto una volta sola.
  const note = new Set([...parole(indirizzo), ...PAROLE_PARCHEGGIO]);
  if (indirizzo && parole(p.nome).every((w) => note.has(w))) return `Parcheggio in ${indirizzo}, ${a}.`;
  const nome = GIA_PARCHEGGIO.test(p.nome) ? p.nome : `Parcheggio ${p.nome}`;
  return `${[nome, a, indirizzo].filter(Boolean).join(', ')}.`;
}

export function formattaParcheggi(r: Omit<RispostaParcheggi, 'testo'>): string {
  const righe = r.parcheggi.map(riga);
  if (r.parcheggi.length > 0) righe.push(`Mappe: ${r.parcheggi.map((p) => p.link_maps).join(' · ')}`);
  // Dopo un avviso di guasto non si afferma che non ci sono parcheggi.
  else if (r.avvisi.length === 0) righe.push('Nessun parcheggio trovato qui vicino.');
  righe.push(...r.avvisi);
  if (r.attribuzione) righe.push(r.attribuzione);
  return righe.join('\n');
}
