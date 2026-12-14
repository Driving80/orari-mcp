import { TETTI, type Consuma, type Fascia } from './auto/tipi';
import type { Ambiente } from './tipi';

interface Archivio {
  get(k: string): Promise<number | undefined>;
  put(k: string, v: number): Promise<void>;
}

export class Registro {
  constructor(private readonly archivio: Archivio) {}

  async consuma(fascia: Fascia, quante: number, giorno: string): Promise<boolean> {
    const chiave = `${giorno}:${fascia}`;
    const totale = ((await this.archivio.get(chiave)) ?? 0) + quante;
    if (totale > TETTI[fascia]) return false;
    await this.archivio.put(chiave, totale);
    return true;
  }
}

type Stub = { consuma(fascia: Fascia, quante: number, giorno: string): Promise<boolean> };

export function consumaDa(env: Pick<Ambiente, 'CONTATORI'>, adesso: () => Date = () => new Date()): Consuma {
  return (fascia, quante) => {
    const spazio = env.CONTATORI;
    const stub = spazio.get(spazio.idFromName('globale')) as unknown as Stub;
    return stub.consuma(fascia, quante, adesso().toISOString().slice(0, 10));
  };
}
