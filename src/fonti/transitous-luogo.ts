// Punto della destinazione dal geocoder di Transitous: GET /api/v1/geocode (OpenAPI motis v2.11.4).
// `place=lat,lon` orienta i risultati. Città e quartieri sono `PLACE` con `category` "none".
import type { LuogoAvvisi } from '../auto/tipi';
import type { Coordinate, Fetch } from '../tipi';

const URL_GEOCODE = 'https://api.transitous.org/api/v1/geocode';

interface Trovato {
  type: 'ADDRESS' | 'PLACE' | 'STOP'; name: string; lat: number; lon: number;
  category?: string; country?: string; areas?: { name: string }[];
}

/** Un `PLACE` vale come punto solo se ha una categoria e non porta il nome di un'area che lo contiene. */
function preciso(t: Trovato): boolean {
  if (t.type !== 'PLACE') return t.type === 'ADDRESS' || t.type === 'STOP';
  if (!t.category || t.category === 'none') return false;
  return !t.areas?.some((a) => a.name.toLowerCase() === t.name.toLowerCase());
}

export async function luogoDestinazione(
  testo: string, vicinoA: Coordinate | undefined, userAgent: string, fetchFn: Fetch = fetch,
): Promise<LuogoAvvisi | null> {
  const parametri = new URLSearchParams({ text: testo, language: 'it' });
  if (vicinoA) parametri.set('place', `${vicinoA.lat},${vicinoA.lon}`);
  try {
    const risposta = await fetchFn(`${URL_GEOCODE}?${parametri}`, {
      headers: { 'User-Agent': userAgent },
      signal: AbortSignal.timeout(5000),
    });
    if (!risposta.ok) return null;
    const [primo] = (await risposta.json()) as Trovato[];
    if (!primo || !Number.isFinite(primo.lat) || !Number.isFinite(primo.lon)) return null;
    const paese = primo.country?.toUpperCase();
    return {
      punto: { lat: primo.lat, lon: primo.lon },
      preciso: preciso(primo),
      ...(paese && /^[A-Z]{2}$/.test(paese) ? { paese } : {}),
    };
  } catch {
    return null;
  }
}
