// Grafici. Palette e regole dalla skill dataviz: colori categoriali in ordine fisso,
// stato (semaforo) da palette riservata, marche sottili, assi discreti, un solo asse y.

const PALETTE = {
  chiaro: {
    superficie: '#fcfcfb',
    testo: '#0b0b0b',
    testoSecondario: '#52514e',
    griglia: 'rgba(11,11,11,0.08)',
    serie1: '#2a78d6',   // vento medio
    serie2: '#eb6834',   // raffiche
    serie3: '#1baf7a',   // onda / acqua
    banda: 'rgba(42,120,214,0.14)',
    bandaModelli: 'rgba(42,120,214,0.08)',
    notte: 'rgba(11,11,11,0.06)',
    veto: 'rgba(208,59,59,0.10)',
  },
  scuro: {
    superficie: '#1a1a19',
    testo: '#ffffff',
    testoSecondario: '#c3c2b7',
    griglia: 'rgba(255,255,255,0.10)',
    serie1: '#3987e5',
    serie2: '#d95926',
    serie3: '#199e70',
    banda: 'rgba(57,135,229,0.20)',
    bandaModelli: 'rgba(57,135,229,0.10)',
    notte: 'rgba(255,255,255,0.05)',
    veto: 'rgba(230,103,103,0.14)',
  },
};

export const STATO = {
  verde: '#0ca30c',
  giallo: '#fab219',
  rosso: '#ec835a',
  nero: '#d03b3b',
};

export function tema() {
  const stampato = document.documentElement.dataset.tema;
  if (stampato === 'scuro') return PALETTE.scuro;
  if (stampato === 'chiaro') return PALETTE.chiaro;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? PALETTE.scuro : PALETTE.chiaro;
}

// fasce di sfondo: notte e ore sotto veto
const fasce = {
  id: 'fasce',
  beforeDatasetsDraw(chart, args, opzioni) {
    const { ctx, chartArea, scales } = chart;
    if (!opzioni || !opzioni.ore) return;
    const c = tema();
    opzioni.ore.forEach((o, i) => {
      if (!o.notte && !o.veto) return;
      const x1 = scales.x.getPixelForValue(i) - scales.x.getPixelForValue(0.5) + scales.x.getPixelForValue(0);
      const larghezza = (chartArea.right - chartArea.left) / opzioni.ore.length;
      const x = chartArea.left + larghezza * i;
      ctx.save();
      ctx.fillStyle = o.veto ? c.veto : c.notte;
      ctx.fillRect(x, chartArea.top, larghezza, chartArea.bottom - chartArea.top);
      ctx.restore();
    });
  },
};

function assi(c, titoloY) {
  return {
    x: {
      grid: { display: false },
      ticks: { color: c.testoSecondario, maxRotation: 0, autoSkip: true, maxTicksLimit: 8, font: { size: 11 } },
    },
    y: {
      beginAtZero: true,
      grid: { color: c.griglia, drawTicks: false },
      border: { display: false },
      ticks: { color: c.testoSecondario, font: { size: 11 }, padding: 6 },
      title: { display: !!titoloY, text: titoloY, color: c.testoSecondario, font: { size: 11 } },
    },
  };
}

function base(c, titoloY, ore) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        display: true,
        position: 'top',
        align: 'end',
        labels: { color: c.testoSecondario, boxWidth: 8, boxHeight: 8, usePointStyle: true, font: { size: 11 } },
      },
      tooltip: {
        backgroundColor: c.superficie,
        titleColor: c.testo,
        bodyColor: c.testo,
        borderColor: c.griglia,
        borderWidth: 1,
        padding: 10,
        displayColors: true,
      },
      fasce: { ore },
    },
    scales: assi(c, titoloY),
    elements: { point: { radius: 0, hitRadius: 12, hoverRadius: 4 }, line: { borderWidth: 2, tension: 0.3 } },
  };
}

const distruggi = (rif) => { if (rif && rif.destroy) rif.destroy(); };

/**
 * Il grafico principale: una barra per ora della giornata, colorata dal semaforo.
 * Risponde a "a che ora si esce oggi" senza dover leggere numeri.
 * `onClick` riceve l'indice dell'ora nella serie passata.
 */
export function graficoOre(canvas, ore, precedente, onClick, oraSelezionata) {
  distruggi(precedente);
  const c = tema();
  const colore = (o, i) => {
    const base = o.veto ? c.griglia : STATO[o.semaforo];
    return i === oraSelezionata ? base : base;
  };

  return new Chart(canvas, {
    type: 'bar',
    data: {
      labels: ore.map((o) => o.etichetta),
      datasets: [{
        label: 'punteggio',
        data: ore.map((o) => (o.veto ? 100 : o.punteggio)),
        backgroundColor: ore.map(colore),
        borderColor: ore.map((o, i) => (i === oraSelezionata ? c.testo : 'transparent')),
        borderWidth: ore.map((o, i) => (i === oraSelezionata ? 2 : 0)),
        borderRadius: 4,
        borderSkipped: false,
        barPercentage: 0.82,
        categoryPercentage: 0.92,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      onClick: (evt, elementi) => {
        if (elementi.length && onClick) onClick(elementi[0].index);
      },
      onHover: (evt, elementi) => {
        evt.native.target.style.cursor = elementi.length ? 'pointer' : 'default';
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: { color: c.testoSecondario, font: { size: 11 }, maxRotation: 0, autoSkip: false,
            callback(v, i) { return i % 2 === 0 ? this.getLabelForValue(v) : ''; } },
        },
        y: {
          max: 100, beginAtZero: true,
          grid: { color: c.griglia, drawTicks: false },
          border: { display: false },
          ticks: { color: c.testoSecondario, font: { size: 11 }, stepSize: 50, padding: 6 },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: c.superficie,
          titleColor: c.testo,
          bodyColor: c.testo,
          borderColor: c.griglia,
          borderWidth: 1,
          padding: 10,
          displayColors: false,
          callbacks: {
            title: (items) => `ore ${ore[items[0].dataIndex].etichetta}`,
            label: (ctx) => {
              const o = ore[ctx.dataIndex];
              if (o.veto) return `non si esce: ${o.motiviVeto}`;
              return `${o.punteggio}/100 · vento ${o.vento.toFixed(0)} kn ${o.direzioneTesto}`
                + (o.onda !== null ? ` · onda ${o.onda.toFixed(2)} m` : '');
            },
          },
        },
      },
    },
  });
}

/** Vento medio, raffiche, banda di disaccordo fra modelli e banda ensemble. */
export function graficoVento(canvas, serie, precedente) {
  distruggi(precedente);
  const c = tema();
  const etichette = serie.map((o) => o.etichetta);
  const ore = serie.map((o) => ({ notte: o.notte, veto: o.veto }));

  return new Chart(canvas, {
    type: 'line',
    plugins: [fasce],
    data: {
      labels: etichette,
      datasets: [
        {
          label: 'Disaccordo fra modelli',
          data: serie.map((o) => o.ventoMax),
          borderWidth: 0,
          backgroundColor: c.bandaModelli,
          fill: '+1',
          pointRadius: 0,
        },
        { label: '_min', data: serie.map((o) => o.ventoMin), borderWidth: 0, pointRadius: 0, fill: false },
        {
          label: 'Vento medio (mediana dei modelli)',
          data: serie.map((o) => o.vento),
          borderColor: c.serie1,
          backgroundColor: c.serie1,
        },
        {
          label: 'Raffiche',
          data: serie.map((o) => o.raffiche),
          borderColor: c.serie2,
          backgroundColor: c.serie2,
          borderDash: [4, 3],
        },
      ],
    },
    options: {
      ...base(c, 'nodi', ore),
      plugins: {
        ...base(c, 'nodi', ore).plugins,
        legend: {
          ...base(c, 'nodi', ore).plugins.legend,
          labels: {
            ...base(c, 'nodi', ore).plugins.legend.labels,
            filter: (v) => v.text !== '_min',
          },
        },
        tooltip: {
          ...base(c, 'nodi', ore).plugins.tooltip,
          filter: (v) => v.dataset.label !== '_min',
          callbacks: {
            label: (ctx) => {
              const o = serie[ctx.dataIndex];
              if (ctx.dataset.label === 'Disaccordo fra modelli') {
                return `modelli: da ${o.ventoMin.toFixed(0)} a ${o.ventoMax.toFixed(0)} kn`;
              }
              return `${ctx.dataset.label}: ${ctx.parsed.y.toFixed(1)} kn`;
            },
            afterBody: (items) => {
              const o = serie[items[0].dataIndex];
              const righe = [`direzione: ${o.direzioneTesto} (${o.esposizione})`];
              if (o.veto) righe.push(`VETO: ${o.motiviVeto}`);
              return righe;
            },
          },
        },
      },
    },
  });
}

/** Altezza d'onda con la banda dei modelli. */
export function graficoOnda(canvas, serie, precedente) {
  distruggi(precedente);
  const c = tema();
  const ore = serie.map((o) => ({ notte: o.notte, veto: o.veto }));
  return new Chart(canvas, {
    type: 'line',
    plugins: [fasce],
    data: {
      labels: serie.map((o) => o.etichetta),
      datasets: [
        {
          label: 'Onda (mediana dei modelli)',
          data: serie.map((o) => o.onda),
          borderColor: c.serie3,
          backgroundColor: 'rgba(27,175,122,0.12)',
          fill: 'origin',
        },
      ],
    },
    options: {
      ...base(c, 'metri', ore),
      plugins: {
        ...base(c, 'metri', ore).plugins,
        legend: { display: false },
        tooltip: {
          ...base(c, 'metri', ore).plugins.tooltip,
          callbacks: {
            label: (ctx) => {
              const o = serie[ctx.dataIndex];
              const p = o.periodo ? `, periodo ${o.periodo.toFixed(1)} s` : '';
              return `onda ${ctx.parsed.y.toFixed(2)} m${p}`;
            },
          },
        },
      },
    },
  });
}

/** Temperature aria e acqua: stessa unita', un solo asse. */
export function graficoTemperature(canvas, serie, precedente) {
  distruggi(precedente);
  const c = tema();
  const ore = serie.map((o) => ({ notte: o.notte, veto: false }));
  return new Chart(canvas, {
    type: 'line',
    plugins: [fasce],
    data: {
      labels: serie.map((o) => o.etichetta),
      datasets: [
        { label: 'Aria', data: serie.map((o) => o.aria), borderColor: c.serie2, backgroundColor: c.serie2 },
        { label: 'Acqua', data: serie.map((o) => o.acqua), borderColor: c.serie3, backgroundColor: c.serie3 },
      ],
    },
    options: { ...base(c, '°C', ore), scales: { ...assi(c, '°C'), y: { ...assi(c, '°C').y, beginAtZero: false } } },
  });
}

/** Corrente in nodi. */
export function graficoCorrente(canvas, serie, precedente) {
  distruggi(precedente);
  const c = tema();
  const ore = serie.map((o) => ({ notte: o.notte, veto: false }));
  return new Chart(canvas, {
    type: 'line',
    plugins: [fasce],
    data: {
      labels: serie.map((o) => o.etichetta),
      datasets: [{
        label: 'Corrente',
        data: serie.map((o) => o.corrente),
        borderColor: c.serie1,
        backgroundColor: 'rgba(42,120,214,0.10)',
        fill: 'origin',
      }],
    },
    options: {
      ...base(c, 'nodi', ore),
      plugins: { ...base(c, 'nodi', ore).plugins, legend: { display: false } },
    },
  });
}

/**
 * Rosa dei venti in SVG: settore da cui il vento porta al largo in rosso,
 * raggio proporzionale al fetch (quanto mare libero c'e' da quella direzione).
 */
export function rosaDeiVenti(contenitore, spot, ventoOra) {
  const c = tema();
  const R = 78;
  const cx = 100;
  const cy = 100;
  const punti = [];
  for (let b = 0; b < 360; b += 10) {
    const f = spot.fetchKm ? (spot.fetchKm[String(b)] ?? 0) : 0;
    const r = 14 + (R - 14) * Math.min(f / 30, 1);
    const rad = ((b - 90) * Math.PI) / 180;
    punti.push(`${cx + r * Math.cos(rad)},${cy + r * Math.sin(rad)}`);
  }

  const settore = (centro, semi, colore, opacita) => {
    const a1 = ((centro - semi - 90) * Math.PI) / 180;
    const a2 = ((centro + semi - 90) * Math.PI) / 180;
    return `<path d="M ${cx} ${cy} L ${cx + R * Math.cos(a1)} ${cy + R * Math.sin(a1)} `
      + `A ${R} ${R} 0 0 1 ${cx + R * Math.cos(a2)} ${cy + R * Math.sin(a2)} Z" `
      + `fill="${colore}" opacity="${opacita}"/>`;
  };

  const freccia = () => {
    if (ventoOra === null || ventoOra === undefined) return '';
    const rad = ((ventoOra - 90) * Math.PI) / 180;
    const x = cx + (R - 6) * Math.cos(rad);
    const y = cy + (R - 6) * Math.sin(rad);
    return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${c.testo}" stroke-width="2.5"
            marker-end="url(#punta)"/>`;
  };

  const etichette = [['N', 0], ['E', 90], ['S', 180], ['O', 270]].map(([t, b]) => {
    const rad = ((b - 90) * Math.PI) / 180;
    return `<text x="${cx + (R + 12) * Math.cos(rad)}" y="${cy + (R + 12) * Math.sin(rad) + 4}"
            text-anchor="middle" font-size="11" fill="${c.testoSecondario}">${t}</text>`;
  }).join('');

  contenitore.innerHTML = `
    <svg viewBox="0 0 200 200" width="200" height="200" role="img"
         aria-label="Rosa dei venti: in rosso le direzioni da cui il vento spinge al largo">
      <defs>
        <marker id="punta" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6 Z" fill="${c.testo}"/>
        </marker>
      </defs>
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${c.griglia}" stroke-width="1"/>
      <circle cx="${cx}" cy="${cy}" r="${R * 0.5}" fill="none" stroke="${c.griglia}" stroke-width="1"/>
      ${spot.settoreOffshore !== null ? settore(spot.settoreOffshore, 45, STATO.nero, 0.18) : ''}
      ${spot.settoreOffshore !== null ? settore((spot.settoreOffshore + 180) % 360, 45, STATO.verde, 0.12) : ''}
      <polygon points="${punti.join(' ')}" fill="${c.banda}" stroke="${c.serie1}" stroke-width="1.5"/>
      ${freccia()}
      ${etichette}
    </svg>`;
}
