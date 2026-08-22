// Chiamate a Open-Meteo, normalizzazione e cache.
// Tutto gira nel browser: Open-Meteo espone CORS *, quindi non serve backend.

import { MODELLI_VENTO, MODELLI_ONDA, CACHE_MINUTI } from './config.js';

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const MARINE = 'https://marine-api.open-meteo.com/v1/marine';
const ENSEMBLE_URL = 'https://ensemble-api.open-meteo.com/v1/ensemble';
const CHIAVE_CACHE = 'sup-salento-dati';

const KMH_IN_NODI = 0.539957;

async function prendi(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} su ${url.split('?')[0]}`);
  const j = await r.json();
  if (j.error) throw new Error(j.reason || 'errore API');
  return j;
}

const lista = (spots, campo) => spots.map((s) => s[campo]).join(',');

/** Vento, raffiche, direzione e contorno atmosferico, per tutti gli spot e tutti i modelli. */
async function meteo(spots) {
  const url = `${FORECAST}?latitude=${lista(spots, 'lat')}&longitude=${lista(spots, 'lon')}`
    + '&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m,'
    + 'apparent_temperature,precipitation_probability,cape,uv_index,visibility'
    + `&models=${MODELLI_VENTO.join(',')}`
    + '&daily=sunrise,sunset&forecast_days=7&timezone=Europe%2FRome&wind_speed_unit=kn';
  const j = await prendi(url);
  return Array.isArray(j) ? j : [j];
}

/** Onda dai modelli d'onda (che pero' non hanno ne' temperatura del mare ne' correnti). */
async function onda(punti) {
  const url = `${MARINE}?latitude=${lista(punti, 'lat')}&longitude=${lista(punti, 'lon')}`
    + '&hourly=wave_height,wave_period,wave_direction'
    + `&models=${MODELLI_ONDA.join(',')}&forecast_days=7&timezone=Europe%2FRome`;
  const j = await prendi(url);
  return Array.isArray(j) ? j : [j];
}

/** Temperatura del mare e correnti: solo dalla chiamata senza `models`. */
async function mare(punti) {
  const url = `${MARINE}?latitude=${lista(punti, 'lat')}&longitude=${lista(punti, 'lon')}`
    + '&hourly=sea_surface_temperature,ocean_current_velocity,ocean_current_direction'
    + '&forecast_days=7&timezone=Europe%2FRome';
  const j = await prendi(url);
  return Array.isArray(j) ? j : [j];
}

/** Ensemble a 40 membri: un punto per versante, serve solo lo spread. */
async function ensemble(punti) {
  const url = `${ENSEMBLE_URL}?latitude=${lista(punti, 'lat')}&longitude=${lista(punti, 'lon')}`
    + '&hourly=wind_speed_10m&models=icon_seamless&forecast_days=7'
    + '&timezone=Europe%2FRome&wind_speed_unit=kn';
  const j = await prendi(url);
  return Array.isArray(j) ? j : [j];
}

/** Da una risposta multi-modello: per ogni ora, l'elenco dei valori dei modelli. */
function perModello(hourly, variabile, modelli) {
  const n = hourly.time.length;
  const serie = [];
  for (let i = 0; i < n; i += 1) {
    const valori = {};
    modelli.forEach((m) => {
      const v = hourly[`${variabile}_${m}`];
      if (v && v[i] !== null && v[i] !== undefined) valori[m] = v[i];
    });
    serie.push(valori);
  }
  return serie;
}

/**
 * Mediana oraria di una variabile su tutti i modelli.
 * Serve perche' con `models=` ogni variabile prende il suffisso del modello:
 * `temperature_2m` non esiste, esistono `temperature_2m_ecmwf_ifs025` e compagnia.
 */
function medianaPerOra(hourly, variabile, modelli, n) {
  const chiavi = modelli
    .map((m) => `${variabile}_${m}`)
    .filter((k) => Array.isArray(hourly[k]));
  const dirette = Array.isArray(hourly[variabile]) ? hourly[variabile] : null;
  const out = new Array(n);
  for (let i = 0; i < n; i += 1) {
    if (dirette) { out[i] = dirette[i]; continue; }
    const v = chiavi.map((k) => hourly[k][i]).filter((x) => x !== null && x !== undefined);
    if (!v.length) { out[i] = null; continue; }
    v.sort((a, b) => a - b);
    const mid = Math.floor(v.length / 2);
    out[i] = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  }
  return out;
}

function spreadEnsemble(hourly) {
  const chiavi = Object.keys(hourly).filter((k) => k.startsWith('wind_speed_10m_member'));
  return hourly.time.map((_, i) => {
    const v = chiavi.map((k) => hourly[k][i]).filter((x) => x !== null && x !== undefined);
    if (v.length < 5) return null;
    const ord = v.sort((a, b) => a - b);
    const p10 = ord[Math.floor(ord.length * 0.1)];
    const p90 = ord[Math.floor(ord.length * 0.9)];
    return { p10, p90, spread: p90 - p10, mediana: ord[Math.floor(ord.length / 2)] };
  });
}

/**
 * Scarica tutto e restituisce una struttura pronta per il motore:
 * { aggiornato, ore: [...], spot: { id: { serie: [...] } } }
 */
export async function scaricaDati(spots) {
  const conMare = spots.filter((s) => s.puntoMare);
  const puntiMare = conMare.map((s) => ({ lat: s.puntoMare.lat, lon: s.puntoMare.lon }));
  const puntiEnsemble = [
    { lat: 40.31, lon: 18.42, versante: 'adriatico' },
    { lat: 40.25, lon: 17.88, versante: 'ionio' },
  ];

  const [meteoRisp, ondaRisp, mareRisp, ensRisp] = await Promise.all([
    meteo(spots), onda(puntiMare), mare(puntiMare), ensemble(puntiEnsemble),
  ]);

  const ore = meteoRisp[0].hourly.time;
  // con `models=` anche i campi daily prendono il suffisso del modello
  const daily = meteoRisp[0].daily;
  const primoCampo = (prefisso) => {
    const chiave = Object.keys(daily).find((k) => k === prefisso || k.startsWith(`${prefisso}_`));
    return chiave ? daily[chiave] : [];
  };
  const giorni = {
    date: daily.time,
    alba: primoCampo('sunrise'),
    tramonto: primoCampo('sunset'),
  };

  const spreadPerVersante = {};
  puntiEnsemble.forEach((p, i) => {
    spreadPerVersante[p.versante] = ensRisp[i] ? spreadEnsemble(ensRisp[i].hourly) : [];
  });

  const perSpot = {};
  spots.forEach((spot, i) => {
    const h = meteoRisp[i].hourly;
    const vento = perModello(h, 'wind_speed_10m', MODELLI_VENTO);
    const raffiche = perModello(h, 'wind_gusts_10m', MODELLI_VENTO);
    const direzione = perModello(h, 'wind_direction_10m', MODELLI_VENTO);

    const n = ore.length;
    const scalari = {
      temperature_2m: medianaPerOra(h, 'temperature_2m', MODELLI_VENTO, n),
      apparent_temperature: medianaPerOra(h, 'apparent_temperature', MODELLI_VENTO, n),
      precipitation_probability: medianaPerOra(h, 'precipitation_probability', MODELLI_VENTO, n),
      cape: medianaPerOra(h, 'cape', MODELLI_VENTO, n),
      uv_index: medianaPerOra(h, 'uv_index', MODELLI_VENTO, n),
      visibility: medianaPerOra(h, 'visibility', MODELLI_VENTO, n),
    };

    const idxMare = conMare.findIndex((s) => s.id === spot.id);
    const ho = idxMare >= 0 && ondaRisp[idxMare] ? ondaRisp[idxMare].hourly : null;
    const hm = idxMare >= 0 && mareRisp[idxMare] ? mareRisp[idxMare].hourly : null;
    const ondaSerie = ho ? perModello(ho, 'wave_height', MODELLI_ONDA) : null;
    const periodoSerie = ho ? perModello(ho, 'wave_period', MODELLI_ONDA) : null;
    const dirOndaSerie = ho ? perModello(ho, 'wave_direction', MODELLI_ONDA) : null;

    const spread = spreadPerVersante[spot.versante] || [];

    perSpot[spot.id] = ore.map((t, k) => {
      const primo = (o) => {
        const v = Object.values(o || {});
        return v.length ? v[0] : null;
      };
      const media = (o) => {
        const v = Object.values(o || {});
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      };
      const dirVenti = Object.values(direzione[k] || {});
      // media circolare delle direzioni
      let dirMedia = null;
      if (dirVenti.length) {
        const sx = dirVenti.reduce((a, b) => a + Math.sin(b * Math.PI / 180), 0);
        const sy = dirVenti.reduce((a, b) => a + Math.cos(b * Math.PI / 180), 0);
        dirMedia = (Math.atan2(sx, sy) * 180 / Math.PI + 360) % 360;
      }
      const corrKmh = hm && hm.ocean_current_velocity ? hm.ocean_current_velocity[k] : null;
      return {
        ora: t,
        ventoPerModello: vento[k],
        raffichePerModello: raffiche[k],
        ondaPerModello: ondaSerie ? ondaSerie[k] : null,
        periodoOnda: periodoSerie ? media(periodoSerie[k]) : null,
        direzioneOnda: dirOndaSerie ? primo(dirOndaSerie[k]) : null,
        direzioneVento: dirMedia,
        temperaturaAria: scalari.temperature_2m[k],
        percepita: scalari.apparent_temperature[k],
        pioggia: scalari.precipitation_probability[k],
        cape: scalari.cape[k],
        uv: scalari.uv_index[k],
        visibilita: scalari.visibility[k],
        temperaturaAcqua: hm && hm.sea_surface_temperature ? hm.sea_surface_temperature[k] : null,
        corrente: corrKmh === null || corrKmh === undefined ? null : corrKmh * KMH_IN_NODI,
        direzioneCorrente: hm && hm.ocean_current_direction ? hm.ocean_current_direction[k] : null,
        spreadEnsemble: spread[k] ? spread[k].spread : null,
        ensemble: spread[k] || null,
      };
    });
  });

  return { aggiornato: new Date().toISOString(), ore, giorni, spot: perSpot };
}

/** Dati dalla cache se freschi, altrimenti dalla rete; in caso di errore, cache vecchia. */
export async function dati(spots) {
  let cache = null;
  try {
    const grezzo = localStorage.getItem(CHIAVE_CACHE);
    if (grezzo) cache = JSON.parse(grezzo);
  } catch (e) { cache = null; }

  const etaMinuti = cache ? (Date.now() - new Date(cache.aggiornato).getTime()) / 60000 : Infinity;
  if (cache && etaMinuti < CACHE_MINUTI) return { ...cache, daCache: true, etaMinuti };

  try {
    const freschi = await scaricaDati(spots);
    try { localStorage.setItem(CHIAVE_CACHE, JSON.stringify(freschi)); } catch (e) { /* quota */ }
    return { ...freschi, daCache: false, etaMinuti: 0 };
  } catch (errore) {
    if (cache) return { ...cache, daCache: true, etaMinuti, errore: errore.message };
    throw errore;
  }
}
