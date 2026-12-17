import type { Tratto } from './tipi';

export function dividiInTratti(soste: number[]): Tratto[] {
  const tratti: Tratto[] = [];
  let da = 0;
  for (let k = 0; k < soste.length; k++) {
    if (soste[k] > 0) {
      const fermata = k + 1;
      tratti.push({ da, a: fermata });
      da = fermata;
    }
  }
  tratti.push({ da, a: soste.length + 1 });
  return tratti;
}
