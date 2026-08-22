// Prova end-to-end del codice reale contro le API vere.
// Non simula nulla: usa api.js e score.js dell'app.
// Uso: node scripts/prova_e2e.mjs
import { readFileSync } from 'node:fs';
import { scaricaDati } from '../app/js/api.js';
import { consenso, punteggioOra, finestraMigliore, rischioInstabilita } from '../app/js/score.js';
import { VETI, SEMAFORO } from '../app/js/config.js';

const anagrafica = JSON.parse(readFileSync(new URL('../app/data/spots.json', import.meta.url)));
const spots = anagrafica.spots;

const giornoDi = (t) => t.slice(0, 10);
const oraDi = (t) => t.slice(11, 16);

console.log(`Scarico i dati per ${spots.length} spot…`);
const inizio = Date.now();
const d = await scaricaDati(spots);
console.log(`Fatto in ${((Date.now() - inizio) / 1000).toFixed(1)} s — ${d.ore.length} ore, da ${d.ore[0]} a ${d.ore.at(-1)}\n`);

function notte(t) {
  const i = d.giorni.date.indexOf(giornoDi(t));
  if (i < 0) return false;
  const h = t.slice(11, 16);
  return h < d.giorni.alba[i].slice(11, 16) || h > d.giorni.tramonto[i].slice(11, 16);
}

const valutazioni = {};
let mancanti = 0;
for (const spot of spots) {
  const serie = d.spot[spot.id];
  valutazioni[spot.id] = serie.map((o, i) => {
    const dati = {
      vento: consenso(Object.values(o.ventoPerModello || {}), VETI.ventoNodi),
      raffiche: consenso(Object.values(o.raffichePerModello || {}), VETI.rafficheNodi),
      onda: o.ondaPerModello ? consenso(Object.values(o.ondaPerModello), VETI.ondaMetri) : null,
      periodoOnda: o.periodoOnda,
      direzioneVento: o.direzioneVento,
      temperaturaAria: o.temperaturaAria,
      temperaturaAcqua: o.temperaturaAcqua,
      pioggia: o.pioggia, cape: o.cape, uv: o.uv, visibilita: o.visibilita,
      corrente: o.corrente, spreadEnsemble: o.spreadEnsemble,
    };
    if (!dati.vento) mancanti += 1;
    return { ora: o.ora, dati, valutazione: punteggioOra(dati, spot, 'intermedio', { notte: notte(o.ora) }) };
  });
}

console.log('--- copertura dati ---');
const primo = d.spot[spots[0].id][12];
console.log(`modelli di vento presenti alle ${oraDi(primo.ora)}:`, Object.keys(primo.ventoPerModello).length);
console.log('ore senza vento su tutti gli spot:', mancanti);
const conOnda = spots.filter((s) => s.puntoMare).length;
const ondaOk = spots.filter((s) => s.puntoMare && d.spot[s.id][12].ondaPerModello
  && Object.keys(d.spot[s.id][12].ondaPerModello).length > 0).length;
console.log(`spot marini con onda a +12h: ${ondaOk}/${conOnda}`);
const sst = spots.filter((s) => s.puntoMare && d.spot[s.id][12].temperaturaAcqua !== null).length;
const corr = spots.filter((s) => s.puntoMare && d.spot[s.id][12].corrente !== null).length;
console.log(`spot con temperatura mare: ${sst}/${conOnda} — con corrente: ${corr}/${conOnda}`);
const ens = d.spot[spots[0].id].filter((o) => o.spreadEnsemble !== null).length;
console.log(`ore con spread ensemble: ${ens}/${d.ore.length}`);

// i campi scalari arrivano suffissati per modello: se qualcuno torna vuoto, e' un difetto
const scalari = ['temperaturaAria', 'percepita', 'pioggia', 'cape', 'uv', 'visibilita'];
const bucati = scalari.filter((k) => spots.some((s) => d.spot[s.id].some((o) => o[k] === null)));
console.log('campi scalari con buchi:', bucati.length ? bucati.join(', ') + '  <-- CONTROLLARE' : 'nessuno');

console.log('\n--- ore di modello disponibili per l\'onda (EWAM copre meno) ---');
const s0 = spots.find((s) => s.puntoMare);
const conteggio = {};
d.spot[s0.id].forEach((o) => {
  Object.keys(o.ondaPerModello || {}).forEach((m) => { conteggio[m] = (conteggio[m] || 0) + 1; });
});
console.log(s0.nome, conteggio);

console.log('\n--- situazione adesso ---');
const adesso = new Date();
const iAdesso = Math.max(0, d.ore.findIndex((t) => new Date(t) >= adesso));
console.log(`ora di riferimento: ${d.ore[iAdesso]}`);
for (const spot of spots) {
  const x = valutazioni[spot.id][iAdesso];
  const v = x.valutazione;
  const vento = x.dati.vento ? `${x.dati.vento.mediana.toFixed(1)} kn (${x.dati.vento.min.toFixed(0)}-${x.dati.vento.max.toFixed(0)})` : '—';
  const onda = x.dati.onda ? `${x.dati.onda.mediana.toFixed(2)} m` : '  —  ';
  const esito = v.veto ? `VETO: ${v.motiviVeto[0]}` : `${v.punteggio}/100 ${v.semaforo}`;
  console.log(`${spot.nome.padEnd(22)} vento ${vento.padEnd(20)} onda ${onda}  ${v.esposizione.padEnd(9)} ${esito}`);
}

console.log('\n--- finestra migliore nei 7 giorni, per spot ---');
for (const spot of spots) {
  const f = finestraMigliore(valutazioni[spot.id], SEMAFORO.verde);
  if (!f) { console.log(`${spot.nome.padEnd(22)} nessuna finestra`); continue; }
  const da = valutazioni[spot.id][f.indiceDa].ora;
  const a = valutazioni[spot.id][f.indiceA].ora;
  console.log(`${spot.nome.padEnd(22)} ${giornoDi(da)} ${oraDi(da)}-${oraDi(a)}  media ${f.media}/100 (${f.ore} ore)`);
}

console.log('\n--- controllo di coerenza ---');
let veti = 0, verdi = 0, notti = 0;
for (const spot of spots) {
  for (const x of valutazioni[spot.id]) {
    if (x.valutazione.veto) veti += 1;
    if (x.valutazione.semaforo === 'verde') verdi += 1;
    if (x.valutazione.motiviVeto.some((m) => m.includes('notturna'))) notti += 1;
  }
}
const totale = spots.length * d.ore.length;
console.log(`ore valutate: ${totale} — con veto: ${veti} (di cui notturne: ${notti}) — verdi: ${verdi}`);
const verdiDiNotte = spots.some((s) => valutazioni[s.id].some((x) =>
  x.valutazione.semaforo === 'verde' && notte(x.ora)));
console.log(`nessuna ora verde di notte: ${verdiDiNotte ? 'NO — PROBLEMA' : 'ok'}`);
const offshoreVerde = spots.some((s) => valutazioni[s.id].some((x) =>
  x.valutazione.semaforo === 'verde' && x.valutazione.esposizione === 'offshore'
  && x.dati.vento && x.dati.vento.mediana > 6));
console.log(`nessun verde con vento da terra sopra 6 kn: ${offshoreVerde ? 'NO — PROBLEMA' : 'ok'}`);
