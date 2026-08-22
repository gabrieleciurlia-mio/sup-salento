// Motore di valutazione: funzioni pure, nessuna dipendenza dal DOM.
// Tutte le soglie arrivano da config.js.

import {
  PROFILI, FATTORI, VETI, OFFSHORE, SEMAFORO, DISACCORDO, ENSEMBLE, FINESTRA, COMFORT,
} from './config.js';

/** Differenza angolare minima fra due bearing, in gradi (0-180). */
export function differenzaAngolare(a, b) {
  return Math.abs(((a - b) % 360 + 540) % 360 - 180);
}

/**
 * Consenso fra modelli: mediana (valore usato) e disaccordo (max-min).
 * Ignora i modelli che non coprono quell'ora.
 */
export function consenso(valori, sogliaVeto = null) {
  const v = valori.filter((x) => x !== null && x !== undefined && !Number.isNaN(x));
  if (v.length === 0) return null;
  const ord = [...v].sort((a, b) => a - b);
  const mid = Math.floor(ord.length / 2);
  const mediana = ord.length % 2 ? ord[mid] : (ord[mid - 1] + ord[mid]) / 2;
  return {
    mediana,
    min: ord[0],
    max: ord[ord.length - 1],
    disaccordo: ord[ord.length - 1] - ord[0],
    nModelli: ord.length,
    nOltreSoglia: sogliaVeto === null ? 0 : v.filter((x) => x > sogliaVeto).length,
  };
}

/**
 * Esposizione del vento rispetto allo spot.
 * `settoreOffshore` e' la provenienza del vento che spinge al largo.
 */
export function esposizioneVento(dirProvenienza, settoreOffshore) {
  if (settoreOffshore === null || settoreOffshore === undefined) return 'riparato';
  const scartoOffshore = differenzaAngolare(dirProvenienza, settoreOffshore);
  if (scartoOffshore <= OFFSHORE.semiAmpiezzaGradi) return 'offshore';
  const scartoOnshore = differenzaAngolare(dirProvenienza, (settoreOffshore + 180) % 360);
  if (scartoOnshore <= OFFSHORE.semiAmpiezzaGradi) return 'onshore';
  return 'cross';
}

/** Fetch (km di mare libero) nella direzione da cui arriva il vento. */
export function fetchDaDirezione(spot, dirProvenienza) {
  if (!spot.fetchKm) return 0;
  const b = Math.round(dirProvenienza / 10) * 10 % 360;
  const v = spot.fetchKm[String(b)];
  return v === undefined ? null : v;
}

function soglie(fattore, profilo) {
  const f = FATTORI[fattore];
  const k = f.scalabile ? PROFILI[profilo].fattore : 1;
  return { ottimo: f.ottimo * k, medio: f.medio * k, pessimo: f.pessimo * k, peso: f.peso };
}

/** Punti 0-100 per un valore, interpolando fra ottimo (100), medio (50) e pessimo (0). */
export function puntiFattore(valore, { ottimo, medio, pessimo }) {
  if (valore === null || valore === undefined) return null;
  if (valore <= ottimo) return 100;
  if (valore >= pessimo) return 0;
  if (valore <= medio) return 100 - 50 * (valore - ottimo) / (medio - ottimo);
  return 50 - 50 * (valore - medio) / (pessimo - medio);
}

function puntiComfort(d) {
  let p = 100;
  const [aMin, aMax] = COMFORT.ariaOttima;
  if (d.temperaturaAria !== null) {
    if (d.temperaturaAria < aMin) p -= Math.min(50, (aMin - d.temperaturaAria) * 6);
    if (d.temperaturaAria > aMax) p -= Math.min(40, (d.temperaturaAria - aMax) * 5);
  }
  const [wMin] = COMFORT.acquaOttima;
  if (d.temperaturaAcqua !== null && d.temperaturaAcqua !== undefined && d.temperaturaAcqua < wMin) {
    p -= Math.min(40, (wMin - d.temperaturaAcqua) * 5);
  }
  if (d.uv !== null && d.uv > COMFORT.uvAlto) p -= 10;
  if (d.pioggia !== null && d.pioggia > COMFORT.pioggiaFastidio) p -= 20;
  return Math.max(0, Math.min(100, p));
}

/**
 * Veti: condizioni in cui non si esce, punto.
 * Ritorna un array di motivi (vuoto = nessun veto).
 */
export function veti(d, { esposizione, notte }) {
  const m = [];
  if (notte) m.push('fuori dalla finestra alba-tramonto: la navigazione notturna e\' vietata');

  const oltre = (c, soglia) => c && (c.mediana > soglia || c.nOltreSoglia >= VETI.modelliOltreSoglia);
  if (oltre(d.vento, VETI.ventoNodi)) {
    m.push(`vento ${Math.round(d.vento.mediana)} kn (veto sopra ${VETI.ventoNodi})`);
  }
  if (oltre(d.raffiche, VETI.rafficheNodi)) {
    m.push(`raffiche ${Math.round(d.raffiche.mediana)} kn (veto sopra ${VETI.rafficheNodi})`);
  }
  if (oltre(d.onda, VETI.ondaMetri)) {
    m.push(`onda ${d.onda.mediana.toFixed(1)} m (veto sopra ${VETI.ondaMetri} m)`);
  }
  if (esposizione === 'offshore' && d.vento && d.vento.mediana >= VETI.offshoreNodi) {
    m.push(`vento da terra a ${Math.round(d.vento.mediana)} kn: ti porta al largo`);
  }
  if (d.cape !== null && d.pioggia !== null
      && d.cape >= VETI.capeJkg && d.pioggia >= VETI.precipPercento) {
    m.push('temporali probabili');
  }
  if (d.visibilita !== null && d.visibilita < VETI.visibilitaMetri) {
    m.push('visibilita\' sotto i 2 km');
  }
  return m;
}

/**
 * Punteggio di una singola ora per uno spot.
 * `d` contiene i consensi (vento, raffiche, onda) e i valori singoli.
 */
export function punteggioOra(d, spot, profilo, opzioni = {}) {
  const notte = opzioni.notte === true;
  const dirVento = d.direzioneVento;
  const esposizione = dirVento === null || dirVento === undefined
    ? 'riparato'
    : esposizioneVento(dirVento, spot.settoreOffshore);

  const motiviVeto = veti(d, { esposizione, notte });
  const disaccordoVento = d.vento ? d.vento.disaccordo : null;
  const affid = affidabilita(d.spreadEnsemble, disaccordoVento);

  if (motiviVeto.length) {
    return {
      punteggio: 0, semaforo: 'nero', veto: true, motiviVeto,
      esposizione, affidabilita: affid, contributi: {},
    };
  }

  const contributi = {};
  let somma = 0;
  let pesoTotale = 0;

  const aggiungi = (nome, valore) => {
    const s = soglie(nome, profilo);
    const p = puntiFattore(valore, s);
    if (p === null) return;
    contributi[nome] = { valore, punti: Math.round(p), peso: s.peso };
    somma += p * s.peso;
    pesoTotale += s.peso;
  };

  if (d.vento) aggiungi('vento', d.vento.mediana);
  if (d.raffiche) aggiungi('raffiche', d.raffiche.mediana);
  if (d.vento && d.raffiche && d.vento.mediana > 1) {
    aggiungi('gustFactor', d.raffiche.mediana / d.vento.mediana);
  }
  if (d.onda) {
    aggiungi('onda', d.onda.mediana);
    if (d.periodoOnda) aggiungi('ripidita', d.onda.mediana / (d.periodoOnda ** 2));
  } else if (spot.tipo === 'acqua_interna') {
    // su un lago onda e corrente non mancano: sono zero, ed e' un vantaggio reale
    aggiungi('onda', 0);
  }
  if (d.corrente !== null && d.corrente !== undefined) aggiungi('corrente', d.corrente);
  else if (spot.tipo === 'acqua_interna') aggiungi('corrente', 0);

  const comfort = puntiComfort(d);
  contributi.comfort = { valore: null, punti: Math.round(comfort), peso: FATTORI.comfort.peso };
  somma += comfort * FATTORI.comfort.peso;
  pesoTotale += FATTORI.comfort.peso;

  let punteggio = pesoTotale ? somma / pesoTotale : 0;
  const limiti = [];

  if (esposizione === 'offshore' && d.vento && d.vento.mediana > OFFSHORE.nodiTetto) {
    if (punteggio > OFFSHORE.tetto) limiti.push('vento da terra');
    punteggio = Math.min(punteggio, OFFSHORE.tetto);
  }
  if (disaccordoVento !== null && disaccordoVento > DISACCORDO.vietaVerde) {
    if (punteggio >= SEMAFORO.verde) limiti.push('modelli in disaccordo');
    punteggio = Math.min(punteggio, SEMAFORO.verde - 1);
  }

  punteggio = Math.round(punteggio);
  return {
    punteggio,
    semaforo: punteggio >= SEMAFORO.verde ? 'verde' : punteggio >= SEMAFORO.giallo ? 'giallo' : 'rosso',
    veto: false,
    motiviVeto: [],
    esposizione,
    affidabilita: affid,
    limiti,
    contributi,
  };
}

/** Affidabilita': la peggiore fra incertezza dell'ensemble e disaccordo fra modelli. */
export function affidabilita(spreadEnsemble, disaccordoModelli) {
  const liv = (v, s) => (v === null || v === undefined ? null : v < s.alta ? 3 : v <= s.media ? 2 : 1);
  const a = liv(spreadEnsemble, ENSEMBLE);
  const b = liv(disaccordoModelli, DISACCORDO);
  const valori = [a, b].filter((x) => x !== null);
  if (!valori.length) return { livello: null, etichetta: 'non valutabile', spreadEnsemble, disaccordoModelli };
  const livello = Math.min(...valori);
  return {
    livello,
    etichetta: livello === 3 ? 'alta' : livello === 2 ? 'media' : 'bassa',
    spreadEnsemble,
    disaccordoModelli,
  };
}

/**
 * Rischio che le condizioni cambino all'improvviso.
 * Guarda raffiche, instabilita' (CAPE) e quanto cresce il vento nelle 3 ore dopo.
 */
export function rischioInstabilita(serie, i) {
  const d = serie[i];
  if (!d) return { livello: 'basso', motivi: [] };
  const motivi = [];
  let punti = 0;

  if (d.vento && d.raffiche && d.vento.mediana > 1) {
    const gf = d.raffiche.mediana / d.vento.mediana;
    if (gf >= 1.8) { punti += 2; motivi.push('raffiche molto superiori al vento medio'); }
    else if (gf >= 1.5) { punti += 1; motivi.push('vento a raffiche'); }
  }
  if (d.cape !== null && d.cape >= 1500) { punti += 2; motivi.push('atmosfera molto instabile'); }
  else if (d.cape !== null && d.cape >= 800) { punti += 1; motivi.push('atmosfera instabile'); }

  const dopo = serie.slice(i + 1, i + 4).filter((x) => x && x.vento);
  if (d.vento && dopo.length) {
    const max = Math.max(...dopo.map((x) => x.vento.mediana));
    if (max >= d.vento.mediana + 6) { punti += 2; motivi.push(`il vento sale a ${Math.round(max)} kn entro 3 ore`); }
    else if (max >= d.vento.mediana + 4) { punti += 1; motivi.push('vento in rinforzo nelle ore successive'); }
  }
  if (d.spreadEnsemble !== null && d.spreadEnsemble > 6) { punti += 1; motivi.push('previsione poco stabile'); }

  return { livello: punti >= 3 ? 'alto' : punti >= 1 ? 'medio' : 'basso', motivi };
}

/**
 * Finestre: sequenze di almeno N ore consecutive senza veti e sopra soglia.
 */
export function finestre(serie, soglia = SEMAFORO.verde, oreMinime = FINESTRA.oreMinime) {
  const out = [];
  let corrente = null;
  serie.forEach((ora, i) => {
    const ok = ora && !ora.valutazione.veto && ora.valutazione.punteggio >= soglia;
    if (ok) {
      if (!corrente) corrente = { da: i, a: i, punteggi: [] };
      corrente.a = i;
      corrente.punteggi.push(ora.valutazione.punteggio);
    } else if (corrente) {
      out.push(corrente);
      corrente = null;
    }
  });
  if (corrente) out.push(corrente);

  return out
    .filter((f) => f.punteggi.length >= oreMinime)
    .map((f) => ({
      indiceDa: f.da,
      indiceA: f.a,
      ore: f.punteggi.length,
      media: Math.round(f.punteggi.reduce((a, b) => a + b, 0) / f.punteggi.length),
      massimo: Math.max(...f.punteggi),
    }));
}

/** La finestra migliore: media piu' alta, a parita' la piu' lunga. */
export function finestraMigliore(serie, soglia = SEMAFORO.verde) {
  let tutte = finestre(serie, soglia);
  if (!tutte.length) tutte = finestre(serie, SEMAFORO.giallo);
  if (!tutte.length) return null;
  return tutte.sort((a, b) => b.media - a.media || b.ore - a.ore)[0];
}
