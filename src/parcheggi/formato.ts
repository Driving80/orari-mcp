import type { Parcheggio, RispostaParcheggi } from '../auto/tipi';

const GIA_PARCHEGGIO = /\b(parcheggio|parcheggi|parking|garage|autorimessa)\b/i;

const distanza = (m: number): string =>
  m < 1000 ? `${m} metri` : `${(Math.round(m / 100) / 10).toFixed(1).replace('.', ',')} km`;

function riga(p: Parcheggio): string {
  const nome = GIA_PARCHEGGIO.test(p.nome) ? p.nome : `Parcheggio ${p.nome}`;
  return `${[nome, `a ${distanza(p.distanza_m)}`, p.indirizzo].filter(Boolean).join(', ')}.`;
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
