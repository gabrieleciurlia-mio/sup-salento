// Unico punto di verita' di soglie, pesi e veti.
// Cambiare qui, mai dentro le funzioni di score.js.
// Le soglie sono riferite al profilo "intermedio"; gli altri profili le scalano.

export const PROFILI = {
  principiante: { nome: 'Principiante', fattore: 0.75 },
  intermedio: { nome: 'Intermedio', fattore: 1.0 },
  esperto: { nome: 'Esperto', fattore: 1.25 },
};

export const PROFILO_DEFAULT = 'intermedio';

// Interpolazione a tre punti: 100 punti al valore "ottimo", 50 al "medio", 0 al "pessimo".
export const FATTORI = {
  vento:        { peso: 30, ottimo: 6,   medio: 10,  pessimo: 16,  scalabile: true },
  raffiche:     { peso: 15, ottimo: 9,   medio: 14,  pessimo: 20,  scalabile: true },
  gustFactor:   { peso: 10, ottimo: 1.3, medio: 1.6, pessimo: 2.0, scalabile: false },
  onda:         { peso: 20, ottimo: 0.2, medio: 0.4, pessimo: 0.8, scalabile: true },
  ripidita:     { peso: 5,  ottimo: 0.02, medio: 0.05, pessimo: 0.10, scalabile: false },
  corrente:     { peso: 10, ottimo: 0.5, medio: 1.0, pessimo: 1.5, scalabile: false },
  comfort:      { peso: 10 },
};

export const VETI = {
  ventoNodi: 18,
  rafficheNodi: 25,
  ondaMetri: 1.0,
  offshoreNodi: 10,
  capeJkg: 1000,
  precipPercento: 40,
  visibilitaMetri: 2000,
  // il veto scatta se la mediana supera la soglia oppure se almeno
  // questo numero di modelli la supera
  modelliOltreSoglia: 2,
};

// vento da terra: penalizzato ben prima del veto
export const OFFSHORE = {
  semiAmpiezzaGradi: 45,   // entro +-45 gradi dal settore offshore = vento da terra
  nodiTetto: 6,            // sopra questa soglia il punteggio non puo' superare...
  tetto: 45,               // ...questo valore
};

export const SEMAFORO = { verde: 70, giallo: 45 };

// con i modelli cosi' in disaccordo il verde non e' concesso
export const DISACCORDO = { alta: 3, media: 6, vietaVerde: 5 };
export const ENSEMBLE = { alta: 3, media: 6 };

export const FINESTRA = { oreMinime: 2 };

export const COMFORT = {
  ariaOttima: [22, 32],
  acquaOttima: [20, 30],
  uvAlto: 8,
  pioggiaFastidio: 30,
};

export const MODELLI_VENTO = [
  'ecmwf_ifs025', 'gfs_seamless', 'icon_seamless',
  'meteofrance_seamless', 'ukmo_seamless', 'jma_seamless',
  'italia_meteo_arpae_icon_2i',
];

// ewam ha celle a 2-4 km ma copre solo ~81 ore; gli altri arrivano a 7 giorni
export const MODELLI_ONDA = ['ewam', 'meteofrance_wave', 'gwam', 'ecmwf_wam025'];

export const CACHE_MINUTI = 30;
