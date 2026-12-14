import { DurableObject } from 'cloudflare:workers';
import type { Fascia } from './auto/tipi';
import { Registro } from './contatori';

export class Contatori extends DurableObject {
  consuma(fascia: Fascia, quante: number, giorno: string): Promise<boolean> {
    // L'input gate del Durable Object serializza lettura e scrittura su storage.
    return new Registro(this.ctx.storage).consuma(fascia, quante, giorno);
  }
}
