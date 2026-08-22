// Verifica il comportamento di `dati()` quando la rete non c'e'.
// Serve localStorage, che in Node e' sperimentale:
//   node --experimental-webstorage --localstorage-file=/tmp/sup-ls.db scripts/prova_offline.mjs
import { readFileSync } from 'node:fs';

const spots = JSON.parse(readFileSync(new URL('../app/data/spots.json', import.meta.url))).spots;
const { dati } = await import('../app/js/api.js');

const vero = globalThis.fetch;
const rompi = () => { globalThis.fetch = async () => { throw new Error('getaddrinfo ENOTFOUND'); }; };
const invecchia = (minuti) => {
  const s = JSON.parse(localStorage.getItem('sup-salento-dati'));
  s.aggiornato = new Date(Date.now() - minuti * 60000).toISOString();
  localStorage.setItem('sup-salento-dati', JSON.stringify(s));
};

localStorage.removeItem('sup-salento-dati');

console.log('1) niente cache, niente rete: deve fallire con un messaggio chiaro');
rompi();
try { await dati(spots); console.log('   NESSUN ERRORE — sbagliato'); }
catch (e) { console.log(`   ok: "${e.message}"`); }

console.log('2) rete disponibile: primo scaricamento');
globalThis.fetch = vero;
const a = await dati(spots);
console.log(`   daCache=${a.daCache}, ore=${a.ore.length}`);

console.log('3) cache scaduta (2 ore) e rete giu: deve servire i dati vecchi dichiarando l\'eta');
invecchia(120);
rompi();
const b = await dati(spots);
console.log(`   daCache=${b.daCache}, eta=${Math.round(b.etaMinuti)} min, errore="${b.errore}", ore=${b.ore.length}`);

console.log('4) cache fresca: non deve nemmeno chiamare la rete');
globalThis.fetch = vero;
await dati(spots);
globalThis.fetch = async () => { throw new Error('non doveva chiamare la rete'); };
const c = await dati(spots);
console.log(`   daCache=${c.daCache}, errore=${c.errore ?? 'nessuno'} (atteso: nessuno)`);
