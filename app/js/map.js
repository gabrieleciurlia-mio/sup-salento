// Mappa Leaflet: un pin per spot, colorato dal semaforo dell'ora scelta.
// Tile OpenStreetMap; la libreria e' in vendor/, non da CDN.

import { STATO } from './charts.js';

let mappa = null;
let livelloPin = null;

const COLORE = { verde: STATO.verde, giallo: STATO.giallo, rosso: STATO.rosso, nero: STATO.nero };

export function creaMappa(elemento) {
  if (mappa) return mappa;
  mappa = L.map(elemento, { scrollWheelZoom: false, zoomControl: true })
    .setView([40.22, 18.15], 9);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 17,
    attribution: '&copy; OpenStreetMap',
  }).addTo(mappa);
  livelloPin = L.layerGroup().addTo(mappa);
  return mappa;
}

function icona(spot, valutazione) {
  const colore = COLORE[valutazione.semaforo] || '#888';
  const punteggio = valutazione.veto ? '✕' : valutazione.punteggio;
  const dir = valutazione.direzioneVento;
  const freccia = dir === null || dir === undefined ? '' :
    `<span class="pin-freccia" style="transform:rotate(${(dir + 180) % 360}deg)">↑</span>`;
  return L.divIcon({
    className: 'pin-spot',
    html: `<div class="pin-corpo" style="background:${colore}">
             <span class="pin-punteggio">${punteggio}</span>${freccia}
           </div>
           <div class="pin-nome">${spot.nome}</div>`,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });
}

/** Ridisegna i pin per l'ora selezionata. `onClick` riceve l'id dello spot. */
export function aggiornaPin(spots, valutazioni, onClick, selezionato) {
  if (!mappa) return;
  livelloPin.clearLayers();
  spots.forEach((spot) => {
    const v = valutazioni[spot.id];
    if (!v) return;
    const marker = L.marker([spot.lat, spot.lon], {
      icon: icona(spot, v),
      title: spot.nome,
      riseOnHover: true,
      opacity: selezionato && selezionato !== spot.id ? 0.75 : 1,
    });
    const riga = v.veto
      ? `<strong>non si esce</strong><br>${v.motiviVeto[0]}`
      : `<strong>${v.punteggio}/100</strong> · vento ${v.ventoTesto}<br>${v.esposizione === 'offshore' ? '⚠ vento da terra' : v.esposizione}`;
    marker.bindTooltip(`<strong>${spot.nome}</strong><br>${riga}`, { direction: 'top' });
    marker.on('click', () => onClick(spot.id));
    livelloPin.addLayer(marker);
  });
}

export function ridimensionaMappa() {
  if (mappa) setTimeout(() => mappa.invalidateSize(), 60);
}

export function centraSu(spot) {
  if (mappa && spot) mappa.setView([spot.lat, spot.lon], 11, { animate: true });
}
