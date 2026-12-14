import type { Fonte, Itinerario, Luogo, RispostaOrari, TrattoMezzo } from './tipi';

const mezzi = (i: Itinerario): TrattoMezzo[] => i.tratti.filter((t): t is TrattoMezzo => t.tipo === 'mezzo');

function primaRiga(i: Itinerario): string {
  const [primo, ...cambi] = mezzi(i);
  const veicolo = primo.veicolo[0].toUpperCase() + primo.veicolo.slice(1);
  const inizio = `${veicolo} ${primo.linea} da ${primo.sale_a}, direzione ${primo.direzione}: parte alle ${primo.ora_partenza}`
    + (primo.tempo_reale ? ' (in tempo reale)' : '');
  if (cambi.length === 0) {
    const frequenza = primo.frequenza_min ? ` Poi ogni ${primo.frequenza_min} minuti.` : '';
    return `${inizio}, scendi a ${primo.scende_a} alle ${primo.ora_arrivo}.${frequenza}`;
  }
  const seguito = cambi.map((t) => `; a ${t.sale_a} prendi ${t.veicolo} ${t.linea} direzione ${t.direzione} alle ${t.ora_partenza}`);
  return `${inizio}${seguito.join('')}; arrivi alle ${i.arrivo}.`;
}

function alternativa(i: Itinerario): string {
  const tratti = mezzi(i);
  const linee = tratti.map((t) => `${t.veicolo} ${t.linea}`).join(' + ');
  return `${linee} alle ${tratti[0].ora_partenza} (arrivo ${i.arrivo})`;
}

export function formatta(r: Omit<RispostaOrari, 'testo'>): string {
  const righe = [...r.avvisi];
  const [primo, ...altri] = r.itinerari;
  if (primo) {
    righe.push(primaRiga(primo));
    if (altri.length > 0) righe.push(`Alternative: ${altri.map(alternativa).join('; ')}`);
    if (r.destinazione) righe.push(`Verso: ${r.destinazione.nome}`);
  } else if (r.avvisi.length === 0) {
    righe.push(`Nessun mezzo trovato verso ${r.destinazione?.nome ?? 'la destinazione'}.`);
  }
  righe.push(`Percorso: ${r.link_maps}`);
  if (r.attribuzione) righe.push(r.attribuzione);
  return righe.join('\n');
}

const punto = (l: Luogo): string => (typeof l === 'string' ? encodeURIComponent(l) : `${l.lat},${l.lon}`);

export function linkMaps(o: Luogo, d: Luogo): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${punto(o)}&destination=${punto(d)}&travelmode=transit`;
}

export function attribuzione(f: Fonte | null): string {
  if (f === 'google') return 'Dati: Google Maps';
  if (f === 'transitous') return 'Dati: Transitous, transitous.org/sources';
  return '';
}
