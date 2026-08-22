# SUP Salento — specifica funzionale

*Ultimo aggiornamento: 22 agosto 2026*

Questo documento è **vincolante**: il codice deve restare coerente con quanto scritto qui.
Se una regola cambia davvero, si aggiorna prima questo file.

---

## 1. Cosa fa

Una pagina web che, aperta da Lecce in un qualsiasi momento, risponde a tre domande:

1. **Adesso si esce?** e in quale spot dei due versanti.
2. **Qual è la prossima finestra buona** nei 7 giorni successivi.
3. **Perché** — con i numeri, i limiti e le regole della Guardia Costiera.

Non c'è backend, non c'è database, non c'è login: tutto gira nel browser e i dati arrivano
in diretta da Open-Meteo, che espone CORS aperto.

## 2. Gli spot

12 spot in `app/data/spots.json`, 6 per versante, più i Laghi Alimini come acqua interna.
Per ognuno l'anagrafica contiene dati **calcolati, non stimati**:

- `normaleMare` — direzione del mare aperto vista dallo spot;
- `settoreOffshore` — provenienza del vento che spinge al largo (= normale + 180°);
- `fetchKm` — km di mare libero ogni 10° (max 30): dice quanto l'onda può crescere da quella
  direzione e da dove lo spot è riparato;
- `puntoMare` — il punto usato per la marine API e la distanza della cella del modello.

Sono prodotti da `scripts/orientamento_costa.py` (linea di costa OpenStreetMap + API elevation
per stabilire da che parte è il mare) e `scripts/verifica_griglia.py`. **Non modificarli a mano**:
si rilanciano gli script.

### Orientamenti calcolati

| Spot | Mare verso | Vento da terra (offshore) | Orizzonte aperto |
|---|---|---|---|
| San Cataldo | 50° | 230° | 190° |
| Torre Chianca | 42° | 222° | 180° |
| San Foca | 53° | 233° | 200° |
| Torre dell'Orso | 50° | 230° | **110°** (il più riparato dell'Adriatico) |
| Otranto | 59° | 239° | 170° |
| Punta Prosciutto | 201° | 21° | 130° |
| Torre Lapillo | 210° | 30° | 130° |
| Porto Cesareo | 225° | 45° | 120° |
| Sant'Isidoro | 236° | 56° | 130° |
| Porto Selvaggio | 244° | 64° | 130° |
| Gallipoli — Baia Verde | 236° | 56° | 150° |

Regola che ne discende, e che la pagina applica da sola: **con vento da E/NE conviene lo Ionio,
con vento da W/SW conviene l'Adriatico** — è il versante sottovento a essere riparato.

## 3. Le fonti

Tutto passa da Open-Meteo, che **ridistribuisce** gli output di servizi meteo nazionali diversi.

| Cosa | Endpoint | Modelli |
|---|---|---|
| Vento, raffiche, direzione, temperatura, pioggia, CAPE, UV, visibilità, alba/tramonto | `api.open-meteo.com/v1/forecast` | ECMWF IFS, NOAA GFS, DWD ICON, Météo-France, UKMO, JMA, ARPAE ICON-2I |
| Altezza, periodo e direzione d'onda | `marine-api.open-meteo.com/v1/marine` | EWAM, MFWAM, GWAM, ECMWF WAM |
| Temperatura del mare e correnti | stesso endpoint **senza `models=`** | best match |
| Incertezza sul vento | `ensemble-api.open-meteo.com/v1/ensemble` | ICON, 40 membri |

Quattro chiamate per aggiornamento, tutte multi-località. Limiti del piano gratuito:
600/min, 5.000/ora, 10.000/giorno. Cache 30 minuti in `localStorage`.

### Trappole verificate sul campo (22.08.2026)

1. **Con `models=` ogni variabile prende il suffisso del modello.** `temperature_2m` non
   esiste: esistono `temperature_2m_ecmwf_ifs025` e compagnia. Vale **anche per i campi
   `daily`** (`sunrise_ecmwf_ifs025`). Due bug veri nati da qui, entrambi corretti: alba e
   tramonto assenti (niente veto notturno) e tutte le variabili scalari a `null`
   (niente comfort, niente veto temporali). `api.js` ora ne calcola la mediana fra i modelli.
2. **`wave_peak_period` è sempre vuoto nel Mediterraneo**: usare `wave_period`.
3. **I modelli d'onda non hanno temperatura del mare né correnti** (0/168 ore): quelle
   arrivano solo dalla chiamata senza `models=`.
4. **EWAM copre 81 ore, non 168.** In compenso ha celle a 2-4 km contro gli 11-20 km di MFWAM
   sull'Adriatico: nei primi 3 giorni — quelli su cui si decide davvero — gli spot adriatici
   sono distinguibili fra loro. Oltre, la risoluzione peggiora.
5. **I certificati di Python su questo Mac non sono configurati**: `urllib` fallisce con
   `CERTIFICATE_VERIFY_FAILED`, gli script passano da `curl`.

### Distanza delle celle d'onda dallo spot

| Spot | MFWAM (7 giorni) | EWAM (81 ore) |
|---|---|---|
| Otranto | 11,1 km | 0,4 km |
| San Cataldo | 14,0 km | 2,0 km |
| San Foca | 16,4 km | 2,4 km |
| Torre dell'Orso | 19,9 km | 4,3 km |
| Punta Prosciutto | 0,5 km | 4,3 km |
| Sant'Isidoro | 2,2 km | 0,6 km |
| Gallipoli | 8,2 km | 4,6 km |

## 4. Il punteggio

### 4.1 Esposizione del vento

`esposizioneVento(provenienza, settoreOffshore)` con semiampiezza ±45°:

- **offshore** — il vento allontana da riva. Sopra 6 kn il punteggio è **limitato a 45**;
  a 10 kn scatta il **veto**.
- **cross** — penalizzato solo dall'intensità.
- **onshore** — nessuna penalità di sicurezza (riporta a riva); la penalità arriva dall'onda.

### 4.2 Punteggio base

Media pesata, interpolazione a tre punti (ottimo 100, medio 50, pessimo 0). Soglie per il
profilo **intermedio**; principiante ×0,75, esperto ×1,25 su vento, raffiche e onda.

| Fattore | Peso | Ottimo | Medio | Pessimo |
|---|---|---|---|---|
| Vento medio | 30 | 6 kn | 10 kn | 16 kn |
| Raffiche | 15 | 9 kn | 14 kn | 20 kn |
| Gust factor | 10 | 1,3 | 1,6 | 2,0 |
| Onda | 20 | 0,2 m | 0,4 m | 0,8 m |
| Ripidità (H/T²) | 5 | 0,02 | 0,05 | 0,10 |
| Corrente | 10 | 0,5 kn | 1,0 kn | 1,5 kn |
| Comfort | 10 | — | — | — |

**Acqua interna**: onda e corrente non sono "mancanti", valgono **zero** — sul lago è un
vantaggio reale. Senza questa regola Alimini risultava peggio del mare a parità di vento.

### 4.3 Veti (punteggio 0)

Notte · vento ≥ 18 kn · raffiche ≥ 25 kn · onda ≥ 1,0 m · offshore ≥ 10 kn ·
CAPE ≥ 1000 J/kg **e** pioggia ≥ 40% · visibilità < 2 km.

Il veto scatta se **la mediana** supera la soglia **oppure** se **almeno 2 modelli su 7** la
superano. Un modello isolato non basta, due sono un segnale.

### 4.4 Consenso e affidabilità

Il punteggio si calcola sulla **mediana dei modelli**, mai su un modello solo. L'affidabilità è
la **peggiore** fra due misure diverse:

- **incertezza interna** (spread p10-p90 dell'ensemble a 40 membri);
- **disaccordo fra modelli** (max−min sui 7).

< 3 kn alta, 3-6 media, > 6 bassa. **Con disaccordo > 5 kn il semaforo non può essere verde**:
al massimo giallo, con i valori dei singoli modelli visibili in pagina.

### 4.5 Finestre e semaforo

Finestra = almeno 2 ore consecutive senza veti sopra soglia. Verde ≥ 70, giallo 45-69,
rosso < 45, nero = veto.

## 5. Vincoli normativi

Verificati leggendo le ordinanze, non dedotti. **Su entrambi i versanti valgono gli stessi limiti**:

- **vietato oltre 300 m dalla costa** (art. 26 c.1 lett. e);
- **cintura di salvataggio omologata con fischietto** fuori dall'area di balneazione (art. 25 c.2);
- vietato **di notte** (art. 26 c.1 lett. f) e **in condizioni meteomarine non favorevoli** (lett. a);
- obbligo di **interrompere l'uscita se le condizioni cambiano** (art. 25 c.4);
- 5 m dai bagnanti; 200 m da navi (500 se militari); 100 m da segnali sub; 50 m dalle foci;
- vietato dentro i porti e sulle rotte di accesso (art. 26 c.2);
- età minima 14 anni (8 se assistiti da istruttore).

Fonti:
- Adriatico — Circondario di **Otranto** (Squinzano→Castro): *Disciplina del diporto nautico 2026*,
  Capo IX, artt. 25-26.
- Ionio — Circondario di **Gallipoli** (Punta Prosciutto→Diso): ordinanza **04/2024**, Capo IX,
  artt. 25-26 — testo identico. È la più recente edizione pubblicata che si è trovata:
  **da ricontrollare** quando esce l'aggiornamento.
- Sovraordinato: DM 29/07/2008 n. 146, regolamento di attuazione del Codice della nautica
  (D.lgs. 171/2005).

## 6. Cosa la pagina non sa, e lo dice

- Celle dei modelli d'onda da 5 a 25 km: sotto costa la realtà può essere diversa.
- Correnti locali, risacca, rip current e onda riflessa dagli scogli non sono modellate.
- La brezza di mare pomeridiana è spesso sottostimata dai modelli globali.
- Oltre 3-4 giorni la previsione serve a farsi un'idea, non a decidere.

## 7. Struttura del codice

```
app/
  index.html            pagina unica in cinque blocchi
  css/style.css         tema chiaro e scuro, entrambi definiti
  js/config.js          soglie, pesi, veti — unico punto di verità
  js/api.js             chiamate, normalizzazione, cache, fallback
  js/score.js           motore: funzioni pure, nessun DOM
  js/charts.js          grafici e rosa dei venti
  js/map.js             mappa Leaflet
  js/ui.js              composizione della pagina
  data/spots.json       anagrafica spot (generata dagli script)
  vendor/               Leaflet e Chart.js in locale, non da CDN
  test/                 21 test su score.js + due pagine di prova
scripts/
  orientamento_costa.py orientamenti e fetch dalla costa OSM
  verifica_griglia.py   scelta dei punti mare
  prova_e2e.mjs         prova end-to-end contro le API vere
```

## 8. Come si naviga (rivisto il 22.08.2026 dopo la prima prova d'uso)

La prima versione metteva mappa, slider a 168 posizioni e quattro grafici settimanali tutti sullo
stesso piano: troppa roba, e i grafici su 168 ore in 200 px non si leggevano. Ora la pagina ha
**un solo gesto**:

1. **Il verdetto** in cima dice se si esce adesso e qual è la prossima finestra buona. Entrambe
   le righe sono cliccabili e portano al giorno giusto.
2. **La griglia** (spot × 7 giorni) è il comando principale: ogni riquadro mostra la finestra
   migliore di quel giorno. **Cliccando un riquadro si scelgono spot e giorno insieme.**
3. **Il dettaglio** mostra *solo il giorno scelto*: un grafico a barre con il punteggio ora per
   ora — dall'alba al tramonto, 13-15 barre invece di 168 punti — e cliccando una barra si
   scende all'ora.
4. **Gli approfondimenti** (andamento di vento, onda e temperature; mappa) stanno dentro blocchi
   pieghevoli, chiusi di default: ci sono quando servono, non intralciano quando non servono.

Regola di progetto che ne discende: **un grafico mostra al massimo una giornata**. La settimana
si legge dalla griglia, non da una linea schiacciata.

## 9. Decisioni vincolanti

1. Le soglie stanno **solo** in `config.js`.
2. Il punteggio non dipende mai da un singolo modello.
3. Un fattore di sicurezza non può essere compensato dal comfort: esistono i veti e i tetti.
4. Ogni numero mostrato dichiara la sua incertezza.
5. La pagina non sostituisce lo sguardo al mare: lo dice a schermo.
