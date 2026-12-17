import type { LuogoAvvisi } from '../auto/tipi';
import { inZtl } from './ztl';

const PAESI_CON_VIGNETTA: Record<string, string> = {
  AT: 'Austria', BG: 'Bulgaria', CZ: 'Cechia', HU: 'Ungheria',
  RO: 'Romania', SK: 'Slovacchia', SI: 'Slovenia', CH: 'Svizzera',
};

export function paeseConVignetta(codice: string): string | undefined {
  return PAESI_CON_VIGNETTA[codice];
}

export function avvisiDestinazione(l: LuogoAvvisi): string[] {
  const avvisi: string[] = [];
  if (inZtl(l.punto)) avvisi.push('La destinazione è in una ZTL: controlla permessi e orari.');
  const nome = l.paese && PAESI_CON_VIGNETTA[l.paese];
  if (nome) avvisi.push(`In ${nome} serve la vignetta autostradale.`);
  return avvisi;
}
