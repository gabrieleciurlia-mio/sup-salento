# SUP Salento — prompt di ripresa sessione

*Ultimo aggiornamento: 22 agosto 2026*

## Cosa sto continuando

**SUP Salento**: pagina web che dice, partendo da Lecce, su quale versante e in quale finestra
oraria dei prossimi 7 giorni si può uscire in SUP in sicurezza. Nata e completata il
22 agosto 2026 dal piano `plans/2026-08-22-landing-sup-salento.md`. Progetto personale,
non MYLOS.

## Cosa leggere per primo

1. `personale/SUP_Salento/ANALISI.md` — **specifica vincolante**: algoritmo, soglie, fonti,
   trappole delle API, vincoli normativi.
2. `personale/SUP_Salento/app/README.md` — come si apre e come si modifica.
3. Il codice sta in `personale/SUP_Salento/app`.

## Stato attuale

| | |
|---|---|
| Online | **https://gabrieleciurlia-mio.github.io/sup-salento/** — GitHub Pages, repo pubblico `gabrieleciurlia-mio/sup-salento`, si aggiorna a ogni push su `main` |
| In locale | doppio clic su `app/Apri SUP Salento.command` (serve localhost, non `file://`); il server stampa anche l'indirizzo per il telefono sul Wi-Fi di casa |
| Backend | nessuno: tutto nel browser, dati in diretta da Open-Meteo |
| Spot | 12 (6 adriatici, 6 ionici, incluso il lago Alimini come piano B) |
| Fonti | 7 modelli meteo + 4 modelli d'onda + ensemble a 40 membri |
| Test | 21 sul motore (`npm test`), tutti verdi |
| Prova end-to-end | `node scripts/prova_e2e.mjs`, eseguita con dati veri |

## Cosa è stato verificato davvero

- Le API rispondono per tutti e 12 gli spot: 168 ore su 168 su vento, onda, temperatura mare,
  correnti, ensemble. Nessun campo vuoto.
- Il codice reale gira contro le API vere (`prova_e2e.mjs`) e i controlli di coerenza passano:
  nessuna ora verde di notte, nessun verde con vento da terra sopra 6 nodi.
- La pagina è stata **aperta e guardata** in Chrome: desktop, 390 px reali (via iframe) e tema
  scuro. Nessun elemento sfora la larghezza; mappa e tabella scorrono nel loro contenitore.
- Gli orientamenti della costa sono **calcolati** dalla linea di costa OSM, non stimati: la prima
  versione a occhio dava San Cataldo con il mare a NNW, il che era sbagliato.
- I limiti normativi sono stati letti nelle ordinanze delle due Capitanerie, non dedotti.

## Difetti trovati e corretti durante il lavoro

1. **Differenza angolare invertita**: offshore e onshore risultavano scambiati — il difetto più
   pericoloso possibile qui. Trovato al primo test.
2. **Alba e tramonto assenti**: con `models=` diventano `sunrise_<modello>`. Senza di loro il
   veto notturno non scattava.
3. **Tutte le variabili scalari a `null`** (temperatura, CAPE, UV, visibilità), stessa causa:
   comfort e veto temporali non funzionavano.
4. **Lago peggio del mare** a parità di vento, perché onda e corrente mancanti non contavano.
5. **Testi tagliati sul telefono**: in parte un artefatto di Chrome headless (viewport minima
   500 px), in parte figli flex senza `min-width: 0`. Corretto e riverificato a 390 px veri.

## Revisione del 22.08.2026 (stessa giornata, dopo la prima prova d'uso)

Gabriele ha provato la prima versione e l'ha bocciata: *"non è per niente intuitiva… i grafici
dovrebbero dipendere dal riquadro che si clicca; grafici così piccoli con i dati di un'intera
settimana sono praticamente inutili"*. Aveva ragione su entrambi i punti. Rifatta la navigazione:
la griglia è diventata il comando unico (un riquadro = spot + giorno), il dettaglio mostra solo
il giorno scelto con un grafico a barre ora per ora, mappa e grafici di andamento sono finiti in
blocchi pieghevoli. Dettagli in `ANALISI.md` §8, che ora è una decisione di progetto: **un grafico
mostra al massimo una giornata**.

## Cosa NON è stato verificato

1. **Nessuna uscita vera**: le soglie sono una calibrazione di partenza (profilo intermedio),
   non tarate sull'esperienza. Dopo qualche uscita vale la pena annotare previsto vs trovato.
2. **Nessun confronto sistematico con Windy** o con i dati osservati: METAR di Brindisi e
   stazione ISPRA di Otranto restano un controllo manuale da fare ogni tanto (i METAR non
   espongono CORS, ISPRA non ha API pubblica).
3. **Ordinanza diporto di Gallipoli**: quella trovata è del 2024. Se esce l'edizione aggiornata,
   ricontrollare il limite dei 300 m.
4. Il sito online è stato aperto e controllato subito dopo il primo deploy (nessun errore, dati
   veri, 84 riquadri): non è stato ancora usato dal telefono in mobilità.

## Se ci si torna

- Il primo passo utile è usarla per un'uscita vera e vedere se il punteggio corrisponde.
- Secondo passo possibile: pubblicarla (hosting statico) per consultarla fuori casa.
- Terzo: se la risoluzione sull'Adriatico dà fastidio, valutare Copernicus Marine
  (MEDSEA 1/24°), che però richiede registrazione e un piccolo backend.
