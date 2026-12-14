export type Coordinate = { lat: number; lon: number };
export type Luogo = Coordinate | string;
export type Preferenza = 'veloce' | 'meno_cambi' | 'meno_piedi';
export type Fonte = 'google' | 'transitous';
export type TempoReale = 'sì' | 'no' | 'ignoto';
export type Fetch = typeof fetch;

export interface Richiesta {
  origine: Luogo; destinazione: Luogo;
  partenza?: string; arrivo_entro?: string;        // RFC 3339, al massimo uno dei due
  preferenza: Preferenza; fonte: 'auto' | Fonte;
}
export type Veicolo = 'metro' | 'tram' | 'bus' | 'filobus' | 'treno' | 'treno suburbano'
  | 'traghetto' | 'funicolare' | 'funivia' | 'mezzo';
export interface TrattoPiedi { tipo: 'piedi'; metri: number; minuti: number }
export interface TrattoMezzo {
  tipo: 'mezzo'; veicolo: Veicolo; linea: string; direzione: string;
  sale_a: string; ora_partenza: string; partenza_iso: string;   // HH:MM locale + ISO
  scende_a: string; ora_arrivo: string; arrivo_iso: string;
  fermate: number; frequenza_min?: number; tempo_reale: boolean;
}
export type Tratto = TrattoPiedi | TrattoMezzo;
export interface Itinerario {
  partenza: string; arrivo: string;                 // HH:MM locale: prima salita, arrivo a destinazione
  partenza_iso: string; arrivo_iso: string;
  durata_min: number; cambi: number; piedi_m: number; tratti: Tratto[];
}
export interface Destinazione { nome: string; indirizzo?: string; coordinate?: Coordinate; distanza_km?: number }
export type EsitoFonte =
  | { ok: true; fonte: Fonte; fuso: string; tempo_reale: TempoReale; destinazione: Destinazione; itinerari: Itinerario[] }
  | { ok: false; fonte: Fonte; motivo: 'vuoto' | 'solo_piedi' | 'quota' | 'server' | 'tempo' | 'configurazione'; dettaglio: string };
export interface RispostaOrari {
  fonte: Fonte | null; tempo_reale: TempoReale; fuso: string | null;
  destinazione: Destinazione | null; itinerari: Itinerario[];
  link_maps: string; attribuzione: string; avvisi: string[]; testo: string;
}
export interface Ambiente {
  GOOGLE_MAPS_KEY: string; GITHUB_CLIENT_ID: string; GITHUB_CLIENT_SECRET: string;
  GITHUB_ID_AMMESSI: string; COOKIE_ENCRYPTION_KEY: string;
  OAUTH_KV: KVNamespace; MCP_OBJECT: DurableObjectNamespace;
  CONTATORI: DurableObjectNamespace;
  [chiave: `CHIAVE_MACCHINA_${string}`]: string | undefined;
}
