import test from 'node:test';
import assert from 'node:assert/strict';
import {
  consenso, esposizioneVento, differenzaAngolare, puntiFattore, veti,
  punteggioOra, affidabilita, rischioInstabilita, finestre, finestraMigliore,
} from '../js/score.js';

const spotAdriatico = { id: 'san-foca', settoreOffshore: 233, fetchKm: { 230: 0.8, 50: 30 } };
const spotInterno = { id: 'alimini', settoreOffshore: null, fetchKm: null };

// dati di un'ora: valori comodi da modificare caso per caso
function ora(over = {}) {
  return {
    vento: consenso([6, 6, 7, 6, 6, 7, 6], 18),
    raffiche: consenso([9, 9, 10, 9, 9, 10, 9], 25),
    onda: consenso([0.2, 0.2, 0.25, 0.2], 1.0),
    periodoOnda: 3.5,
    direzioneVento: 50,
    temperaturaAria: 27,
    temperaturaAcqua: 27,
    pioggia: 0,
    cape: 100,
    uv: 6,
    visibilita: 30000,
    corrente: 0.3,
    spreadEnsemble: 2,
    ...over,
  };
}

test('differenza angolare gestisce il giro completo', () => {
  assert.equal(differenzaAngolare(10, 350), 20);
  assert.equal(differenzaAngolare(230, 230), 0);
  assert.equal(differenzaAngolare(0, 180), 180);
});

test('esposizione: offshore, onshore e cross', () => {
  assert.equal(esposizioneVento(233, 233), 'offshore');
  assert.equal(esposizioneVento(270, 233), 'offshore');
  assert.equal(esposizioneVento(53, 233), 'onshore');
  assert.equal(esposizioneVento(143, 233), 'cross');
  assert.equal(esposizioneVento(120, null), 'riparato');
});

test('consenso: mediana, disaccordo e modelli oltre soglia', () => {
  const c = consenso([6, 20, 8, 7, 21, 8, 7], 18);
  assert.equal(c.mediana, 8);
  assert.equal(c.disaccordo, 15);
  assert.equal(c.nOltreSoglia, 2);
  assert.equal(consenso([null, undefined]), null);
});

test('un solo modello outlier non fa scattare il veto, ma abbassa affidabilita', () => {
  const v = punteggioOra(ora({ vento: consenso([6, 6, 20, 6, 6, 7, 6], 18) }), spotAdriatico, 'intermedio');
  assert.equal(v.veto, false);
  assert.equal(v.affidabilita.etichetta, 'bassa');
  assert.ok(v.punteggio < 70, 'con modelli discordi il verde non e\' concesso');
});

test('due modelli oltre soglia fanno scattare il veto', () => {
  const v = punteggioOra(ora({ vento: consenso([6, 19, 20, 6, 6, 7, 6], 18) }), spotAdriatico, 'intermedio');
  assert.equal(v.veto, true);
  assert.match(v.motiviVeto.join(' '), /vento/);
});

test('vento da terra forte: veto', () => {
  const v = punteggioOra(ora({
    direzioneVento: 233,
    vento: consenso([12, 12, 13, 12, 12, 12, 12], 18),
    raffiche: consenso([15, 15, 16, 15, 15, 15, 15], 25),
  }), spotAdriatico, 'intermedio');
  assert.equal(v.veto, true);
  assert.match(v.motiviVeto.join(' '), /ti porta al largo/);
});

test('vento da terra moderato: tetto a 45, mai verde', () => {
  const v = punteggioOra(ora({ direzioneVento: 233, vento: consenso([8, 8, 8, 8, 8, 8, 8], 18) }),
    spotAdriatico, 'intermedio');
  assert.equal(v.veto, false);
  assert.equal(v.esposizione, 'offshore');
  assert.ok(v.punteggio <= 45, `atteso <=45, ottenuto ${v.punteggio}`);
  assert.ok(v.limiti.includes('vento da terra'));
});

test('notte: veto con motivo esplicito', () => {
  const v = punteggioOra(ora(), spotAdriatico, 'intermedio', { notte: true });
  assert.equal(v.veto, true);
  assert.match(v.motiviVeto.join(' '), /notturna/);
});

test('temporale probabile: veto', () => {
  const v = punteggioOra(ora({ cape: 1500, pioggia: 60 }), spotAdriatico, 'intermedio');
  assert.equal(v.veto, true);
  assert.match(v.motiviVeto.join(' '), /[Tt]emporali/);
});

test('onda oltre un metro: veto', () => {
  const v = punteggioOra(ora({ onda: consenso([1.1, 1.2, 1.1, 1.2], 1.0) }), spotAdriatico, 'intermedio');
  assert.equal(v.veto, true);
});

test('condizioni ottime e modelli d\'accordo: verde', () => {
  const v = punteggioOra(ora(), spotAdriatico, 'intermedio');
  assert.equal(v.veto, false);
  assert.equal(v.semaforo, 'verde');
  assert.equal(v.esposizione, 'onshore');
});

test('il profilo principiante e\' piu\' severo dell\'esperto', () => {
  const dati = ora({
    vento: consenso([11, 11, 11, 11, 11, 11, 11], 18),
    raffiche: consenso([14, 14, 14, 14, 14, 14, 14], 25),
    onda: consenso([0.4, 0.4, 0.4, 0.4], 1.0),
  });
  const p = punteggioOra(dati, spotAdriatico, 'principiante').punteggio;
  const i = punteggioOra(dati, spotAdriatico, 'intermedio').punteggio;
  const e = punteggioOra(dati, spotAdriatico, 'esperto').punteggio;
  assert.ok(p < i && i < e, `atteso p<i<e, ottenuto ${p} ${i} ${e}`);
});

test('gust factor alto abbassa il punteggio', () => {
  const calmo = punteggioOra(ora(), spotAdriatico, 'intermedio').punteggio;
  const raffiche = punteggioOra(ora({ raffiche: consenso([13, 13, 13, 13, 13, 13, 13], 25) }),
    spotAdriatico, 'intermedio').punteggio;
  assert.ok(raffiche < calmo);
});

test('acqua interna: a parita\' di vento non e\' peggio del mare', () => {
  const datiMare = ora({ onda: consenso([0.35, 0.35, 0.33, 0.35], 1.0), corrente: 0.3 });
  const datiLago = ora({ onda: null, periodoOnda: null, corrente: null, temperaturaAcqua: null });
  const mare = punteggioOra(datiMare, spotAdriatico, 'intermedio').punteggio;
  const lago = punteggioOra(datiLago, { ...spotInterno, tipo: 'acqua_interna' }, 'intermedio').punteggio;
  assert.ok(lago >= mare, `lago ${lago} dovrebbe essere >= mare ${mare}`);
});

test('spot ad acqua interna: nessun dato marino, nessun veto per onda', () => {
  const v = punteggioOra(ora({ onda: null, periodoOnda: null, corrente: null, temperaturaAcqua: null }),
    spotInterno, 'intermedio');
  assert.equal(v.veto, false);
  assert.equal(v.esposizione, 'riparato');
  assert.ok(v.punteggio > 0);
});

test('affidabilita: vince la peggiore delle due misure', () => {
  assert.equal(affidabilita(1, 1).etichetta, 'alta');
  assert.equal(affidabilita(1, 8).etichetta, 'bassa');
  assert.equal(affidabilita(8, 1).etichetta, 'bassa');
  assert.equal(affidabilita(4, 1).etichetta, 'media');
  assert.equal(affidabilita(null, null).etichetta, 'non valutabile');
});

test('rischio instabilita: vento che rinforza entro tre ore', () => {
  const serie = [
    ora({ vento: consenso([6, 6, 6, 6, 6, 6, 6]) }),
    ora({ vento: consenso([8, 8, 8, 8, 8, 8, 8]) }),
    ora({ vento: consenso([13, 13, 13, 13, 13, 13, 13]) }),
    ora({ vento: consenso([15, 15, 15, 15, 15, 15, 15]) }),
  ];
  const r = rischioInstabilita(serie, 0);
  assert.notEqual(r.livello, 'basso');
  assert.match(r.motivi.join(' '), /sale a/);
});

test('finestre: servono almeno due ore consecutive', () => {
  const fai = (p, veto = false) => ({ valutazione: { punteggio: p, veto } });
  const alterne = [fai(80), fai(40), fai(80), fai(40)];
  assert.equal(finestre(alterne, 70).length, 0);
  const consecutive = [fai(80), fai(85), fai(40), fai(75), fai(90), fai(95)];
  const f = finestre(consecutive, 70);
  assert.equal(f.length, 2);
  assert.equal(f[0].ore, 2);
  assert.equal(f[1].ore, 3);
  const migliore = finestraMigliore(consecutive, 70);
  assert.equal(migliore.ore, 3);
});

test('una finestra con un veto in mezzo si spezza', () => {
  const fai = (p, veto = false) => ({ valutazione: { punteggio: p, veto } });
  const serie = [fai(90), fai(95), fai(99, true), fai(90), fai(90)];
  const f = finestre(serie, 70);
  assert.equal(f.length, 2);
});

test('puntiFattore interpola fra i tre riferimenti', () => {
  const s = { ottimo: 6, medio: 10, pessimo: 16 };
  assert.equal(puntiFattore(5, s), 100);
  assert.equal(puntiFattore(6, s), 100);
  assert.equal(puntiFattore(10, s), 50);
  assert.equal(puntiFattore(16, s), 0);
  assert.equal(puntiFattore(20, s), 0);
  assert.equal(puntiFattore(8, s), 75);
  assert.equal(puntiFattore(null, s), null);
});

test('veti: nessun motivo quando e\' tutto tranquillo', () => {
  assert.deepEqual(veti(ora(), { esposizione: 'onshore', notte: false }), []);
});
