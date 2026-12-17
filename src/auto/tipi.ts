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
export const TAPPE_MAX = 9;
export const SOSTA_MAX_MIN = 480;
export const AVVISO_A_PAGAMENTO = 'Il percorso entra in una zona a pagamento o a traffico limitato: controlla permessi e orari.';

export interface RichiestaAuto {
  origine: Luogo; destinazione: Luogo;
  partenza?: string; arrivo_entro?: string;          // RFC 3339 con offset, al massimo uno
  evita: Evita[]; confronta_partenze: boolean;
  tappe?: Tappa[]; ordine?: Ordine;
}
export type Ordine = 'fisso' | 'migliore';
export interface Tappa { luogo: Luogo; sosta_min: number }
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
  // Solo con le tappe. ordine_migliore: assente con ordine fisso; false = l'ordine chiesto era già il migliore.
  tappe?: TappaRisposta[]; guida_min?: number; soste_min?: number; arrivo_finale_iso?: string;
  ordine_migliore?: boolean;
}
export interface RichiestaParcheggi { vicino_a: Luogo; quanti: number }
export interface Parcheggio { nome: string; indirizzo: string; punto: Coordinate; distanza_m: number; link_maps: string }
export type EsitoParcheggi =
  | { ok: true; centro: Coordinate; parcheggi: Parcheggio[] }
  | { ok: false; motivo: MotivoFallimento; dettaglio: string };
export interface RispostaParcheggi { parcheggi: Parcheggio[]; avvisi: string[]; attribuzione: string; testo: string }
export type Consuma = (fascia: Fascia, quante: number) => Promise<boolean>;   // true = rientra nel tetto e conta

// --- Tappe multiple (spec 2026-12-17-orari-auto-tappe-design) ---
export interface Leg { durata_min: number; durata_statica_min: number; distanza_km: number; arrivo?: Coordinate }
export interface OpzioniGiro { partenzaIso?: string; evita: Evita[]; ottimizza: boolean }
// ordine: per ogni posizione di visita, l'indice (da 0) dell'intermedio chiesto; identità senza ottimizzazione.
export type EsitoGiro =
  | { ok: true; ordine: number[]; legs: Leg[]; descrizione: string; etichette: string[]; avvisi_google: string[] }
  | { ok: false; motivo: MotivoFallimento; dettaglio: string };
export type CercaGiro = (origine: Luogo, intermedi: Luogo[], destinazione: Luogo, o: OpzioniGiro) => Promise<EsitoGiro>;

// Fermate del giro ordinato: 0 = origine, 1..n = tappe, n+1 = destinazione. legs[i] va dalla fermata i alla i+1.
export interface Tratto { da: number; a: number }
export interface OrariGiro {
  arrivi_iso: string[]; ripartenze_iso: string[];   // uno per tappa, nell'ordine usato
  arrivo_finale_iso: string; guida_min: number; soste_min: number;
}
export interface OpzioniCalcolo {
  partenzaMs: number; adessoMs: number; offset: string; evita: Evita[]; ordine: Ordine;
  ordineFisso?: number[];                            // ordine già deciso: niente ottimizzazione
}
export interface GiroCalcolato {
  ordine: number[];                                  // indici (da 0) delle tappe chieste, nell'ordine usato
  legs: Leg[];                                       // n+1 leg finali, nell'ordine usato
  ripieghi: number[];                                // posizioni (da 1) delle tappe il cui tratto dopo è del passo 1
  descrizione: string; etichette: string[]; avvisi_google: string[];   // avvisi_google: unione, senza doppioni
  avvisi_chiamate: string[][];                       // avvisi di Google di ogni chiamata usata: [0] passo 1, poi i tratti riusciti
  chiamate: number;
}
export type EsitoCalcolo = { ok: true; giro: GiroCalcolato } | { ok: false; motivo: MotivoFallimento; dettaglio: string };
export type CalcolaGiro = (
  origine: Luogo, tappe: Tappa[], destinazione: Luogo, o: OpzioniCalcolo, cerca: CercaGiro,
) => Promise<EsitoCalcolo>;

export interface TappaRisposta {
  nome: string; indice_chiesto: number;              // da 1, come nella richiesta
  arrivo_iso: string; sosta_min: number; ripartenza_iso: string;
  guida_min: number; distanza_km: number;            // del leg che arriva alla tappa
}
