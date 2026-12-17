import { conOffset } from './partenze';
import type { Leg, OrariGiro } from './tipi';

const MINUTO = 60_000;

const formatoRoma = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Rome',
  timeZoneName: 'longOffset',
});

export function offsetRoma(ms: number): string {
  const parte = formatoRoma.formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName')?.value ?? '';
  return /GMT([+-]\d{2}:\d{2})/.exec(parte)?.[1] ?? '+00:00';
}

export function componiOrari(inizioMs: number, soste: number[], legs: Leg[], offset: string): OrariGiro {
  const arrivi_iso: string[] = [];
  const ripartenze_iso: string[] = [];
  let trascorso = 0;
  let guida_min = 0;

  for (let k = 0; k < soste.length; k++) {
    const durata = legs[k].durata_min;
    guida_min += durata;
    trascorso += durata * MINUTO;
    const arrivo = inizioMs + trascorso;
    arrivi_iso.push(conOffset(arrivo, offset));
    const sosta = soste[k];
    trascorso += sosta * MINUTO;
    ripartenze_iso.push(conOffset(inizioMs + trascorso, offset));
  }

  const ultimo = legs[legs.length - 1]?.durata_min ?? 0;
  guida_min += ultimo;
  trascorso += ultimo * MINUTO;

  return {
    arrivi_iso,
    ripartenze_iso,
    arrivo_finale_iso: conOffset(inizioMs + trascorso, offset),
    guida_min,
    soste_min: soste.reduce((a, b) => a + b, 0),
  };
}
