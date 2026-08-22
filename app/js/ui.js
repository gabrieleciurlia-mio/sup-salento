// Composizione della pagina.
// Il centro della navigazione e' la griglia: la cella che si clicca sceglie spot E giorno,
// e tutto il resto mostra solo quel giorno.

import { dati } from './api.js';
import { consenso, punteggioOra, rischioInstabilita, finestraMigliore } from './score.js';
import { VETI, SEMAFORO, PROFILO_DEFAULT, MODELLI_VENTO } from './config.js';
import { creaMappa, aggiornaPin, centraSu, ridimensionaMappa } from './map.js';
import {
  graficoOre, graficoVento, graficoOnda, graficoTemperature, graficoCorrente, rosaDeiVenti,
} from './charts.js';

const stato = {
  spots: [],
  dati: null,
  profilo: localStorage.getItem('sup-profilo') || PROFILO_DEFAULT,
  giornoScelto: null,
  spotScelto: null,
  indiceOra: 0,      // indice nella serie completa delle 168 ore
  valutazioni: {},
  grafici: {},
};

const $ = (sel) => document.querySelector(sel);
const bussola = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const direzioneTesto = (g) => (g === null || g === undefined ? '—' : `${bussola[Math.round(g / 22.5) % 16]} ${Math.round(g)}°`);
const oraDi = (iso) => iso.slice(11, 16);
const giornoDi = (iso) => iso.slice(0, 10);

const NOMI_GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
function etichettaGiorno(iso, oggi) {
  const d = new Date(`${iso}T12:00:00`);
  if (iso === oggi) return 'oggi';
  const domani = new Date(`${oggi}T12:00:00`);
  domani.setDate(domani.getDate() + 1);
  if (iso === domani.toISOString().slice(0, 10)) return 'domani';
  return `${NOMI_GIORNI[d.getDay()]} ${d.getDate()}`;
}

function eNotte(iso) {
  const { giorni } = stato.dati;
  const i = giorni.date.indexOf(giornoDi(iso));
  if (i < 0) return false;
  const t = iso.slice(11, 16);
  return t < giorni.alba[i].slice(11, 16) || t > giorni.tramonto[i].slice(11, 16);
}

/** Indici delle ore di un giorno che vale la pena mostrare: dall'alba al tramonto. */
function oreDelGiorno(giorno) {
  const { ore, giorni } = stato.dati;
  const i = giorni.date.indexOf(giorno);
  const alba = i >= 0 ? Number(giorni.alba[i].slice(11, 13)) : 6;
  const tramonto = i >= 0 ? Number(giorni.tramonto[i].slice(11, 13)) : 20;
  return ore
    .map((t, k) => (giornoDi(t) === giorno ? k : -1))
    .filter((k) => k >= 0 && Number(ore[k].slice(11, 13)) >= alba && Number(ore[k].slice(11, 13)) <= tramonto);
}

/** Applica il motore a tutti gli spot e a tutte le ore. */
function valutaTutto() {
  const { ore } = stato.dati;
  const risultato = {};
  stato.spots.forEach((spot) => {
    const serie = stato.dati.spot[spot.id];
    if (!serie) return;
    risultato[spot.id] = serie.map((o, i) => {
      const d = {
        vento: consenso(Object.values(o.ventoPerModello || {}), VETI.ventoNodi),
        raffiche: consenso(Object.values(o.raffichePerModello || {}), VETI.rafficheNodi),
        onda: o.ondaPerModello ? consenso(Object.values(o.ondaPerModello), VETI.ondaMetri) : null,
        periodoOnda: o.periodoOnda,
        direzioneVento: o.direzioneVento,
        temperaturaAria: o.temperaturaAria,
        temperaturaAcqua: o.temperaturaAcqua,
        pioggia: o.pioggia,
        cape: o.cape,
        uv: o.uv,
        visibilita: o.visibilita,
        corrente: o.corrente,
        spreadEnsemble: o.spreadEnsemble,
      };
      return {
        ora: ore[i], dati: d, grezzo: o,
        valutazione: punteggioOra(d, spot, stato.profilo, { notte: eNotte(ore[i]) }),
      };
    });
  });
  Object.keys(risultato).forEach((id) => {
    const serie = risultato[id].map((x) => x.dati);
    risultato[id].forEach((x, i) => { x.rischio = rischioInstabilita(serie, i); });
  });
  return risultato;
}

function migliorSpot(indice) {
  let migliore = null;
  stato.spots.forEach((spot) => {
    const v = stato.valutazioni[spot.id];
    if (!v || !v[indice]) return;
    const p = v[indice].valutazione;
    if (!migliore || (!p.veto && p.punteggio > migliore.valutazione.punteggio)) {
      migliore = { spot, valutazione: p };
    }
  });
  return migliore;
}

function prossimaFinestra() {
  const adesso = new Date();
  const partenza = stato.dati.ore.findIndex((t) => new Date(t) >= adesso);
  const da = partenza < 0 ? 0 : partenza;
  let migliore = null;
  stato.spots.forEach((spot) => {
    const serie = stato.valutazioni[spot.id];
    if (!serie) return;
    const f = finestraMigliore(serie.slice(da), SEMAFORO.verde);
    if (!f) return;
    if (!migliore || f.media > migliore.finestra.media
        || (f.media === migliore.finestra.media && f.indiceDa < migliore.finestra.indiceDa)) {
      migliore = { spot, finestra: f, offset: da };
    }
  });
  return migliore;
}

function renderVerdetto() {
  const adesso = new Date();
  const iAdesso = Math.max(0, stato.dati.ore.findIndex((t) => new Date(t) >= adesso));
  const ora = migliorSpot(iAdesso);
  const prossima = prossimaFinestra();
  let html = '';

  if (ora && !ora.valutazione.veto && ora.valutazione.punteggio >= SEMAFORO.giallo) {
    html += `<button class="verdetto-riga" type="button" data-vai="${ora.spot.id}|${giornoDi(stato.dati.ore[iAdesso])}|${iAdesso}">
      <span class="pallino ${ora.valutazione.semaforo}"></span>
      <span>
        <span class="verdetto-titolo">Adesso: ${ora.spot.nome}</span>
        <span class="verdetto-sotto">${ora.valutazione.punteggio}/100 · ${ora.spot.minutiDaLecce} min da Lecce ·
          affidabilità ${ora.valutazione.affidabilita.etichetta}</span>
      </span></button>`;
  } else {
    const motivo = ora && ora.valutazione.motiviVeto.length ? ora.valutazione.motiviVeto[0] : 'condizioni sotto soglia ovunque';
    html += `<div class="verdetto-riga">
      <span class="pallino nero"></span>
      <span><span class="verdetto-titolo">Adesso non si esce</span>
      <span class="verdetto-sotto">${motivo}</span></span></div>`;
  }

  if (prossima) {
    const s = stato.valutazioni[prossima.spot.id];
    const i0 = prossima.offset + prossima.finestra.indiceDa;
    const i1 = prossima.offset + prossima.finestra.indiceA;
    const g = giornoDi(s[i0].ora);
    html += `<button class="verdetto-riga" type="button" data-vai="${prossima.spot.id}|${g}|${i0}">
      <span class="pallino verde"></span>
      <span>
        <span class="verdetto-titolo">Prossima finestra buona: ${prossima.spot.nome},
          ${etichettaGiorno(g, giornoDi(stato.dati.ore[0]))} ${oraDi(s[i0].ora)}–${oraDi(s[i1].ora)}</span>
        <span class="verdetto-sotto">${prossima.finestra.ore} ore sopra ${SEMAFORO.verde}/100 ·
          affidabilità ${s[i0].valutazione.affidabilita.etichetta}</span>
      </span></button>`;
  }

  $('#verdetto').innerHTML = html;
  $('#verdetto').querySelectorAll('[data-vai]').forEach((b) => {
    b.addEventListener('click', () => {
      const [id, giorno, indice] = b.dataset.vai.split('|');
      seleziona(id, giorno, Number(indice));
    });
  });
}

function renderSettimana() {
  const { ore } = stato.dati;
  const oggi = giornoDi(ore[0]);
  const giorni = [...new Set(ore.map(giornoDi))];

  let html = '<table class="settimana"><thead><tr><th class="col-spot">spot</th>';
  giorni.forEach((g) => { html += `<th>${etichettaGiorno(g, oggi)}</th>`; });
  html += '</tr></thead><tbody>';

  ['adriatico', 'ionio'].forEach((versante) => {
    html += `<tr class="riga-versante"><td colspan="${giorni.length + 1}">${versante}</td></tr>`;
    stato.spots.filter((s) => s.versante === versante).forEach((spot) => {
      const serie = stato.valutazioni[spot.id];
      html += `<tr><td class="col-spot">${spot.nome}</td>`;
      giorni.forEach((g) => {
        const indici = oreDelGiorno(g);
        const sotto = indici.map((i) => serie[i]);
        const f = finestraMigliore(sotto, SEMAFORO.verde);
        const scelta = stato.spotScelto === spot.id && stato.giornoScelto === g ? ' scelta' : '';
        if (!f) {
          html += `<td class="cella nero${scelta}" data-spot="${spot.id}" data-giorno="${g}" tabindex="0">
            <span class="cella-punteggio">—</span></td>`;
        } else {
          const v = sotto[f.indiceDa].valutazione;
          const cls = f.media >= SEMAFORO.verde ? 'verde' : f.media >= SEMAFORO.giallo ? 'giallo' : 'rosso';
          html += `<td class="cella ${cls}${scelta}" data-spot="${spot.id}" data-giorno="${g}"
              data-ora="${indici[f.indiceDa]}" tabindex="0" title="clicca per vedere questa giornata">
            <span class="cella-punteggio">${f.media}</span>
            <span class="cella-orario">${oraDi(sotto[f.indiceDa].ora)}–${oraDi(sotto[f.indiceA].ora)}</span>
            <span class="affid affid-${v.affidabilita.livello}" title="affidabilità ${v.affidabilita.etichetta}"></span>
          </td>`;
        }
      });
      html += '</tr>';
    });
  });
  html += '</tbody></table>';
  $('#settimana').innerHTML = html;

  $('#settimana').querySelectorAll('.cella').forEach((td) => {
    const vai = () => seleziona(td.dataset.spot, td.dataset.giorno,
      td.dataset.ora ? Number(td.dataset.ora) : oreDelGiorno(td.dataset.giorno)[3]);
    td.addEventListener('click', vai);
    td.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); vai(); } });
  });
}

function serieGrafico(spotId, indici) {
  const serie = stato.valutazioni[spotId];
  return indici.map((i) => serie[i]).map((x) => ({
    etichetta: oraDi(x.ora),
    punteggio: x.valutazione.punteggio,
    semaforo: x.valutazione.semaforo,
    veto: x.valutazione.veto,
    motiviVeto: x.valutazione.motiviVeto.join('; '),
    vento: x.dati.vento ? x.dati.vento.mediana : null,
    ventoMin: x.dati.vento ? x.dati.vento.min : null,
    ventoMax: x.dati.vento ? x.dati.vento.max : null,
    raffiche: x.dati.raffiche ? x.dati.raffiche.mediana : null,
    onda: x.dati.onda ? x.dati.onda.mediana : null,
    periodo: x.dati.periodoOnda,
    aria: x.dati.temperaturaAria,
    acqua: x.dati.temperaturaAcqua,
    corrente: x.dati.corrente,
    notte: false,
    direzioneTesto: direzioneTesto(x.dati.direzioneVento),
    esposizione: x.valutazione.esposizione,
  }));
}

function renderDettaglio() {
  const spot = stato.spots.find((s) => s.id === stato.spotScelto);
  if (!spot || !stato.giornoScelto) return;
  const serie = stato.valutazioni[spot.id];
  const indici = oreDelGiorno(stato.giornoScelto);
  if (!indici.includes(stato.indiceOra)) stato.indiceOra = indici[Math.floor(indici.length / 2)];
  const x = serie[stato.indiceOra];
  const v = x.valutazione;
  const oggi = giornoDi(stato.dati.ore[0]);

  $('#dettaglio-nome').textContent = `${spot.nome} — ${etichettaGiorno(stato.giornoScelto, oggi)}`;
  $('#dettaglio-meta').textContent =
    `${spot.versante} · ${spot.minutiDaLecce} min da Lecce · alba ${oraDi(stato.dati.giorni.alba[stato.dati.giorni.date.indexOf(stato.giornoScelto)])}`
    + ` · tramonto ${oraDi(stato.dati.giorni.tramonto[stato.dati.giorni.date.indexOf(stato.giornoScelto)])}`;

  const finestra = finestraMigliore(indici.map((i) => serie[i]), SEMAFORO.verde);
  $('#badge-giorno').innerHTML = finestra
    ? `<span class="badge ${finestra.media >= SEMAFORO.verde ? 'verde' : finestra.media >= SEMAFORO.giallo ? 'giallo' : 'rosso'}">
         ${finestra.media}/100 · ${oraDi(serie[indici[finestra.indiceDa]].ora)}–${oraDi(serie[indici[finestra.indiceA]].ora)}</span>`
    : '<span class="badge nero">nessuna finestra utile</span>';

  const ore = serieGrafico(spot.id, indici);
  stato.grafici.ore = graficoOre($('#g-ore'), ore, stato.grafici.ore,
    (locale) => { stato.indiceOra = indici[locale]; renderDettaglio(); renderMappa(); },
    indici.indexOf(stato.indiceOra));

  const righe = [];
  righe.push(`<li class="ora-scelta">ore <strong>${oraDi(x.ora)}</strong> —
    ${v.veto ? `<span class="motivo">non si esce: ${v.motiviVeto.join('; ')}</span>` : `<strong>${v.punteggio}/100</strong>`}</li>`);
  if (v.limiti && v.limiti.length) righe.push(`<li class="limite">punteggio limitato: ${v.limiti.join(', ')}</li>`);
  righe.push(`<li>vento <strong>${x.dati.vento ? x.dati.vento.mediana.toFixed(1) : '—'} kn</strong>
    da ${direzioneTesto(x.dati.direzioneVento)} — <em>${v.esposizione === 'offshore' ? 'da terra: ti porta al largo' : v.esposizione}</em>
    <span class="muto">(i 7 modelli vanno da ${x.dati.vento ? x.dati.vento.min.toFixed(0) : '—'} a ${x.dati.vento ? x.dati.vento.max.toFixed(0) : '—'} kn)</span></li>`);
  righe.push(`<li>raffiche <strong>${x.dati.raffiche ? x.dati.raffiche.mediana.toFixed(0) : '—'} kn</strong></li>`);
  if (x.dati.onda) {
    righe.push(`<li>onda <strong>${x.dati.onda.mediana.toFixed(2)} m</strong>${x.dati.periodoOnda ? `, periodo ${x.dati.periodoOnda.toFixed(1)} s` : ''}
      <span class="muto">(cella del modello a ${spot.puntoMare.distanzaCellaKm} km)</span></li>`);
    if (x.dati.corrente !== null) righe.push(`<li>corrente <strong>${x.dati.corrente.toFixed(1)} kn</strong></li>`);
  } else {
    righe.push('<li>acqua interna: niente onda, niente corrente, niente deriva verso il largo</li>');
  }
  righe.push(`<li>aria ${x.dati.temperaturaAria !== null ? `${Math.round(x.dati.temperaturaAria)} °C` : '—'}${x.dati.temperaturaAcqua ? `, acqua ${x.dati.temperaturaAcqua} °C` : ''}</li>`);
  righe.push(`<li>affidabilità <strong>${v.affidabilita.etichetta}</strong></li>`);
  righe.push(`<li>rischio di cambiamento improvviso: <strong>${x.rischio.livello}</strong>
    ${x.rischio.motivi.length ? `<span class="muto">(${x.rischio.motivi.join(', ')})</span>` : ''}</li>`);

  $('#dettaglio-valori').innerHTML = `<ul>${righe.join('')}</ul>
    <p class="nota-spot">${spot.noteSicurezza}</p>
    <p class="nota-spot muto">accesso: ${spot.accesso} · parcheggio: ${spot.parcheggio}</p>`;

  stato.grafici.vento = graficoVento($('#g-vento'), ore, stato.grafici.vento);
  if (x.dati.onda) {
    $('#box-onda').hidden = false;
    $('#box-corrente').hidden = false;
    stato.grafici.onda = graficoOnda($('#g-onda'), ore, stato.grafici.onda);
    stato.grafici.corrente = graficoCorrente($('#g-corrente'), ore, stato.grafici.corrente);
  } else {
    $('#box-onda').hidden = true;
    $('#box-corrente').hidden = true;
  }
  stato.grafici.temperature = graficoTemperature($('#g-temperature'), ore, stato.grafici.temperature);
  rosaDeiVenti($('#rosa'), spot, x.dati.direzioneVento);

  const modelli = x.grezzo.ventoPerModello || {};
  const nomi = { ecmwf_ifs025: 'ECMWF', gfs_seamless: 'GFS', icon_seamless: 'ICON',
    meteofrance_seamless: 'Météo-France', ukmo_seamless: 'UKMO', jma_seamless: 'JMA',
    italia_meteo_arpae_icon_2i: 'ICON-2I (Italia)' };
  const celle = MODELLI_VENTO.filter((m) => modelli[m] !== undefined)
    .map((m) => `<tr><td>${nomi[m] || m}</td><td>${modelli[m].toFixed(1)} kn</td></tr>`).join('');
  $('#tabella-modelli').innerHTML = celle
    ? `<table class="modelli"><caption>Vento alle ${oraDi(x.ora)} secondo i singoli modelli</caption>
       <thead><tr><th>modello</th><th>vento</th></tr></thead><tbody>${celle}</tbody></table>`
    : '<p class="muto">nessun modello disponibile per quest\'ora</p>';
}

function renderMappa() {
  const valutazioni = {};
  stato.spots.forEach((spot) => {
    const serie = stato.valutazioni[spot.id];
    if (!serie || !serie[stato.indiceOra]) return;
    const x = serie[stato.indiceOra];
    valutazioni[spot.id] = {
      ...x.valutazione,
      direzioneVento: x.dati.direzioneVento,
      ventoTesto: x.dati.vento ? `${x.dati.vento.mediana.toFixed(0)} kn ${direzioneTesto(x.dati.direzioneVento)}` : '—',
    };
  });
  aggiornaPin(stato.spots, valutazioni,
    (id) => seleziona(id, stato.giornoScelto, stato.indiceOra), stato.spotScelto);
}

/** Il gesto centrale: scegliere spot, giorno e ora insieme. */
function seleziona(spotId, giorno, indiceOra) {
  stato.spotScelto = spotId;
  stato.giornoScelto = giorno;
  if (indiceOra !== undefined && indiceOra !== null) stato.indiceOra = indiceOra;
  renderSettimana();
  renderDettaglio();
  renderMappa();
  centraSu(stato.spots.find((s) => s.id === spotId));
  $('#dettaglio').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderTutto() {
  renderVerdetto();
  renderSettimana();
  renderDettaglio();
  renderMappa();
}

function banner(testo, tipo = 'avviso') {
  const b = $('#banner');
  b.className = `banner ${tipo}`;
  b.textContent = testo;
  b.hidden = !testo;
}

export async function avvia() {
  const risposta = await fetch('data/spots.json');
  stato.spots = (await risposta.json()).spots;

  const temi = ['auto', 'chiaro', 'scuro'];
  const applicaTema = (t) => {
    if (t === 'auto') delete document.documentElement.dataset.tema;
    else document.documentElement.dataset.tema = t;
    localStorage.setItem('sup-tema', t);
    if (stato.dati) renderDettaglio();
  };
  applicaTema(localStorage.getItem('sup-tema') || 'auto');
  $('#tema').addEventListener('click', () => {
    applicaTema(temi[(temi.indexOf(localStorage.getItem('sup-tema') || 'auto') + 1) % temi.length]);
  });

  $('#profilo').value = stato.profilo;
  $('#profilo').addEventListener('change', (e) => {
    stato.profilo = e.target.value;
    localStorage.setItem('sup-profilo', stato.profilo);
    stato.valutazioni = valutaTutto();
    renderTutto();
  });

  $('#aggiorna').addEventListener('click', async () => {
    localStorage.removeItem('sup-salento-dati');
    await carica();
  });

  // la mappa vive dentro un <details>: Leaflet va creato e ridimensionato all'apertura
  const boxMappa = $('#mappa').closest('details');
  boxMappa.addEventListener('toggle', () => {
    if (!boxMappa.open) return;
    creaMappa($('#mappa'));
    ridimensionaMappa();
    renderMappa();
  });

  await carica();
}

async function carica() {
  banner('Scarico le previsioni…', 'attesa');
  try {
    stato.dati = await dati(stato.spots);
  } catch (e) {
    banner(`Non riesco a scaricare le previsioni (${e.message}) e non ho dati salvati. Riprova con la rete attiva.`, 'errore');
    return;
  }

  const adesso = new Date();
  const i = stato.dati.ore.findIndex((t) => new Date(t) >= adesso);
  stato.indiceOra = i < 0 ? 0 : i;
  stato.valutazioni = valutaTutto();
  stato.giornoScelto = giornoDi(stato.dati.ore[stato.indiceOra]);
  if (!stato.spotScelto) {
    const m = migliorSpot(stato.indiceOra);
    stato.spotScelto = m ? m.spot.id : stato.spots[0].id;
  }

  const eta = Math.round(stato.dati.etaMinuti || 0);
  if (stato.dati.errore) {
    banner(`Rete non raggiungibile: sto mostrando dati di ${eta} minuti fa.`, 'errore');
  } else if (stato.dati.daCache) {
    banner(`Dati salvati ${eta} minuti fa.`, 'avviso');
  } else {
    banner('');
  }
  $('#aggiornato').textContent = new Date(stato.dati.aggiornato)
    .toLocaleString('it-IT', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

  renderTutto();
}
