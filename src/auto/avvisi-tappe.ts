import { paeseConVignetta } from '../avvisi/avvisi';
import { inZtl } from '../avvisi/ztl';
import { luogoDestinazione } from '../fonti/transitous-luogo';
import { distanzaKm } from '../geo';
import type { Coordinate, Fetch, Luogo } from '../tipi';
import { DISTANZA_CONTROLLO_KM } from './tipi';
import type { LuogoAvvisi } from './tipi';

const maiuscola = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** ZTL e vignetta per ogni fermata del giro: ZTL col nome della tappa, vignetta una volta per paese. */
export async function avvisiGiro(
  fermate: { nome: string; luogo: Luogo; arrivo?: Coordinate }[],
  vicinoA: Coordinate | undefined, userAgent: string, fetchFn: Fetch,
): Promise<string[]> {
  const luoghi: (LuogoAvvisi | null)[] = await Promise.all(fermate.map(async (f) => {
    if (typeof f.luogo !== 'string') return { punto: f.luogo, preciso: true };
    if (!f.arrivo) return null;
    const luogo = await luogoDestinazione(f.luogo, vicinoA, userAgent, fetchFn);
    if (!luogo?.preciso || distanzaKm(luogo.punto, f.arrivo) >= DISTANZA_CONTROLLO_KM) return null;
    return luogo;
  }));

  const avvisi: string[] = [];
  const paesiDetti = new Set<string>();
  fermate.forEach((f, i) => {
    const luogo = luoghi[i];
    if (!luogo) return;
    if (inZtl(luogo.punto)) {
      avvisi.push(`${maiuscola(f.nome)} è in una ZTL: controlla permessi e orari.`);
    }
    const paese = luogo.paese && paeseConVignetta(luogo.paese);
    if (paese && !paesiDetti.has(paese)) {
      paesiDetti.add(paese);
      avvisi.push(`In ${paese} serve la vignetta autostradale.`);
    }
  });
  return avvisi;
}
