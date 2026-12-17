import type { Coordinate, Luogo } from '../tipi';

export type Evita = 'pedaggi' | 'autostrade' | 'traghetti';
export type Fascia = 'routes_enterprise' | 'routes_pro' | 'places';
export const TETTI: Record<Fascia, number> = { routes_enterprise: 30, routes_pro: 150, places: 100 };
export const SOGLIA_RITARDO_MIN = 3;
export const SOGLIA_RISPARMIO_MIN = 10;
export const DISTANZA_CONTROLLO_KM = 1;
export const PARTENZE_SCANSIONE_MIN = [30, 60, 90, 120] as const;
export const MARGINE_MINIMO_MIN = 5;
export const MARGINE_QUOTA = 0.25;

export interface RichiestaAuto {
  origine: Luogo; destinazione: Luogo;
  partenza?: string; arrivo_entro?: string;          // RFC 3339 con offset, al massimo uno
  evita: Evita[]; confronta_partenze: boolean;
}
export interface Pedaggio { presente: boolean; prezzo?: { importo: number; valuta: string } }
export interface PercorsoAuto {
  durata_min: number; durata_statica_min: number;
  ritardo_min: number;                               // max(0, durata - statica)
  distanza_km: number; descrizione: string;          // '' se Google non la dà
  etichette: string[]; avvisi_google: string[];
  pedaggio: Pedaggio | null;                         // null = non controllato
}
export type MotivoFallimento = 'vuoto' | 'quota' | 'server' | 'tempo' | 'configurazione';
export type EsitoAuto =
  | { ok: true; percorsi: PercorsoAuto[]; arrivo?: Coordinate }
  | { ok: false; motivo: MotivoFallimento; dettaglio: string };
export type DurataA = (partenzaIso: string) => Promise<number | null>;   // minuti, null se Google non risponde
export interface Partenza { tra_min: number; durata_min: number; risparmio_min: number }
export interface PartenzaPerArrivo { arrivo_iso: string; partenza_iso: string; durata_min: number; subito: boolean; durata_di_ora?: boolean; margine_min?: number }
export interface LuogoAvvisi { punto: Coordinate; preciso: boolean; paese?: string }   // ISO 3166-1 alfa-2 maiuscolo
export interface RispostaAuto {
  percorsi: PercorsoAuto[]; partenze: Partenza[]; partenza_per_arrivo: PartenzaPerArrivo | null;
  avvisi: string[]; pedaggi_controllati: boolean; orario_futuro: boolean; partenza_iso?: string;
  link_maps: string; attribuzione: string; testo: string;
}
export interface RichiestaParcheggi { vicino_a: Luogo; quanti: number }
export interface Parcheggio { nome: string; indirizzo: string; punto: Coordinate; distanza_m: number; link_maps: string }
export type EsitoParcheggi =
  | { ok: true; centro: Coordinate; parcheggi: Parcheggio[] }
  | { ok: false; motivo: MotivoFallimento; dettaglio: string };
export interface RispostaParcheggi { parcheggi: Parcheggio[]; avvisi: string[]; attribuzione: string; testo: string }
export type Consuma = (fascia: Fascia, quante: number) => Promise<boolean>;   // true = rientra nel tetto e conta
