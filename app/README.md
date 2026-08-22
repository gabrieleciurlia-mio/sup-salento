# SUP Salento — come si usa

## Online (anche dal telefono, ovunque)

**https://gabrieleciurlia-mio.github.io/sup-salento/**

Pubblicata su GitHub Pages dal repository `gabrieleciurlia-mio/sup-salento`. Ogni `git push` su
`main` la aggiorna da solo (workflow `.github/workflows/pages.yml`, pubblica la cartella `app/`).
Sul telefono conviene aggiungerla alla schermata Home: diventa un'icona come un'app.

## Aprire la pagina in locale

Doppio clic su **`Apri SUP Salento.command`**.

Parte un piccolo server locale (`python3 -m http.server 8777`) e si apre il browser.
**Non funziona aprendo `index.html` con doppio clic**: i browser bloccano i moduli JavaScript
caricati da `file://`, e la pagina resterebbe vuota. Provato: da `file://` il verdetto non si
popola, da `localhost` sì.

Il server stampa anche l'indirizzo per il telefono sulla stessa rete Wi-Fi
(`http://<ip-del-mac>:8777`), utile quando si sta lavorando a una modifica non ancora pubblicata.

Da terminale, in alternativa:

```bash
python3 scripts/server.py 8777
```

## Come è organizzata

Un solo gesto: **clicchi un riquadro della griglia** (spot × giorno) e tutto sotto mostra quel
giorno. Il grafico a barre dà il punteggio ora per ora dall'alba al tramonto; cliccando una barra
scendi a quell'ora. Vento/onda/temperature e la mappa stanno in blocchi pieghevoli, chiusi di
default. Nessun grafico mostra più di una giornata: la settimana si legge dalla griglia.

## Cosa fa a ogni apertura

Quattro chiamate a Open-Meteo (previsioni multi-modello, onda, mare, ensemble), poi calcola il
punteggio di ogni ora per ogni spot. I dati restano in cache 30 minuti: il pulsante **aggiorna**
la svuota e riscarica. Senza rete mostra l'ultimo scaricamento con un banner che ne dichiara l'età.

## Comandi

```bash
cd app && npm test                    # 21 test sul motore di valutazione
node scripts/prova_e2e.mjs            # prova end-to-end contro le API vere
node --experimental-webstorage --localstorage-file=/tmp/sup-ls.db scripts/prova_offline.mjs   # comportamento senza rete
python3 scripts/orientamento_costa.py coastline.json   # ricalcola orientamenti e fetch
python3 scripts/verifica_griglia.py                    # ricontrolla i punti mare
```

La linea di costa per il primo script si scarica così:

```bash
curl -s -X POST -d '[out:json][timeout:90];way["natural"="coastline"](39.90,17.70,40.65,18.60);out geom;' \
  https://overpass-api.de/api/interpreter -o coastline.json
```

## Dove si cambiano le cose

| Voglio… | File |
|---|---|
| cambiare una soglia, un peso, un veto | `js/config.js` — e aggiornare `ANALISI.md` |
| aggiungere o togliere uno spot | `data/spots.json`, poi rilanciare i due script Python |
| cambiare la logica del punteggio | `js/score.js` + un test in `test/score.test.js` |
| cambiare grafici o colori | `js/charts.js` (palette validata: non cambiarla a occhio) |

## Prove visive

`test/prova_mobile.html` mostra la pagina in un iframe da 390 px e segnala in `document.title`
gli elementi che sforano. `test/prova_scuro.html` la mostra in tema scuro forzato.
Servono perché Chrome headless non scende sotto i 500 px di viewport e non emula il tema
da riga di comando.

## Se l'API cambia

Il punto fragile è il suffisso dei modelli: con `models=` ogni variabile diventa
`nome_modello` — vale anche per `sunrise`/`sunset`. Se un valore in pagina risulta vuoto,
è quasi sempre questo. `node scripts/prova_e2e.mjs` stampa "campi scalari con buchi": se
elenca qualcosa, è lì che guardare.
