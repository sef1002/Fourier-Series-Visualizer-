/* ==========================================================================
   Fourier Series Visualizer
   --------------------------------------------------------------------------
   Vanilla JS + canvas. Everything is drawn by hand, no plotting libraries.

   Conventions
   - All three waveforms are odd, so each is a pure sine series:
       f_N(x) = sum over the first N non-zero harmonics n of  c_n * sin(n x)
   - "N" is the NUMBER OF TERMS (non-zero harmonics), matching the formulas
     on the page. For square/triangle the terms are n = 1, 3, 5, ...
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Constants                                                           */
  /* ------------------------------------------------------------------ */

  const PI = Math.PI;
  const MAX_TERMS = 50;
  const GRID_POINTS = 800;          // interior samples (midpoint rule)
  const Y_LIMIT = 1.5;              // time plot shows y in [-1.5, 1.5]
  const SPECTRUM_Y_MAX = 1.4;       // fixed so waveforms can be compared
  const GIBBS_LIMIT = 0.0894898722; // overshoot / jump, as N -> infinity
  const COMPONENTS_SHOWN = 4;

  /* ------------------------------------------------------------------ */
  /* Waveform definitions                                                */
  /* ------------------------------------------------------------------ */

  // `lines` are the ideal waveform as polylines on [-PI, PI]; breaks between
  // polylines are jump discontinuities.
  const WAVES = {
    square: {
      name: 'Square',
      lines: [[[-PI, -1], [0, -1]], [[0, 1], [PI, 1]]],
      jumps: [{ x: 0, y0: -1, y1: 1 }],
      hasJump: true,
      harmonic: (k) => 2 * k + 1,
      coeff: (n) => 4 / (PI * n),
    },
    sawtooth: {
      name: 'Sawtooth',
      lines: [[[-PI, 0], [0, 1]], [[0, -1], [PI, 0]]],
      jumps: [{ x: 0, y0: 1, y1: -1 }],
      hasJump: true,
      harmonic: (k) => k + 1,
      coeff: (n) => -2 / (PI * n),
    },
    triangle: {
      name: 'Triangle',
      lines: [[[-PI, 0], [-PI / 2, -1], [0, 0], [PI / 2, 1], [PI, 0]]],
      jumps: [],
      hasJump: false,
      harmonic: (k) => 2 * k + 1,
      coeff: (n) => (((n - 1) / 2) % 2 === 0 ? 1 : -1) * 8 / (PI * PI * n * n),
    },
  };

  function interpolate(lines, x) {
    for (const line of lines) {
      for (let i = 0; i < line.length - 1; i++) {
        const [x0, y0] = line[i];
        const [x1, y1] = line[i + 1];
        if (x >= x0 && x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
      }
    }
    return 0;
  }

  /* ------------------------------------------------------------------ */
  /* Sample grid                                                         */
  /* ------------------------------------------------------------------ */

  // Index 0 and GRID_POINTS+1 are the endpoints (-PI, PI), used only for
  // drawing. Interior points are cell midpoints, so they never land exactly
  // on a jump and the error statistics aren't biased by a single sample.
  const xs = new Float64Array(GRID_POINTS + 2);
  xs[0] = -PI;
  xs[GRID_POINTS + 1] = PI;
  for (let i = 0; i < GRID_POINTS; i++) {
    xs[i + 1] = -PI + ((i + 0.5) * 2 * PI) / GRID_POINTS;
  }

  for (const wave of Object.values(WAVES)) {
    wave.ideal = Float64Array.from(xs, (x) => interpolate(wave.lines, x));
  }

  /* ------------------------------------------------------------------ */
  /* DOM + theme                                                         */
  /* ------------------------------------------------------------------ */

  const $ = (id) => document.getElementById(id);

  const plotCanvas = $('plot');
  const specCanvas = $('spectrum');
  const specCard = $('spectrum-card');
  const tooltip = $('spectrum-tooltip');

  const termsSlider = $('terms-slider');
  const speedSlider = $('speed-slider');
  const spectrumToggle = $('spectrum-toggle');
  const componentsToggle = $('components-toggle');
  const playButton = $('play-button');
  const chipsEl = $('harmonic-chips');

  const css = getComputedStyle(document.documentElement);
  const color = (name) => css.getPropertyValue(name).trim();
  const C = {
    plate: color('--plate'),
    paper: color('--paper'),
    ink: color('--ink'),
    muted: color('--muted'),
    dim: color('--dim'),
    approx: color('--approx'),
    ideal: color('--ideal'),
    gibbs: color('--gibbs'),
    comp: color('--comp'),
    grid: color('--grid'),
    gridStrong: color('--grid-strong'),
  };
  const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';
  const FONT = `12px ${SERIF}`;
  const FONT_ITALIC = `italic 13px ${SERIF}`;

  /* ------------------------------------------------------------------ */
  /* State                                                               */
  /* ------------------------------------------------------------------ */

  const state = {
    wave: 'square',
    terms: Number(termsSlider.value),
    speed: Number(speedSlider.value),   // terms per second while playing
    spectrum: spectrumToggle.checked,
    components: componentsToggle.checked,
    off: new Set(),                     // muted harmonic indices n
    hovered: null,                      // harmonic n under the pointer
    playing: false,
  };

  let model = null;       // last computed numbers
  let specLayout = null;  // last spectrum geometry (for hit-testing)

  /* ------------------------------------------------------------------ */
  /* Maths                                                               */
  /* ------------------------------------------------------------------ */

  function compute() {
    const wave = WAVES[state.wave];
    const ns = Array.from({ length: state.terms }, (_, k) => wave.harmonic(k));
    const approx = new Float64Array(xs.length);
    const active = [];

    for (const n of ns) {
      if (state.off.has(n)) continue;
      active.push(n);
      const c = wave.coeff(n);
      for (let i = 0; i < xs.length; i++) approx[i] += c * Math.sin(n * xs[i]);
    }

    let sumSq = 0;
    let peak = 0;
    let peakIdx = 1;
    for (let i = 1; i <= GRID_POINTS; i++) {
      const err = approx[i] - wave.ideal[i];
      sumSq += err * err;
      const a = Math.abs(approx[i]);
      if (a > peak) { peak = a; peakIdx = i; }
    }

    // All three series are odd, so the mirrored sample is the other extreme.
    const mirrorIdx = xs.length - 1 - peakIdx;
    const jump = 2; // every waveform here swings between -1 and +1
    const overshoot = wave.hasJump ? Math.max(0, peak - 1) / jump : null;

    return {
      wave, ns, active, approx, peak, peakIdx, mirrorIdx, overshoot,
      rms: Math.sqrt(sumSq / GRID_POINTS),
    };
  }

  /* ------------------------------------------------------------------ */
  /* Canvas helpers                                                      */
  /* ------------------------------------------------------------------ */

  // Size the backing store to the CSS size × devicePixelRatio so lines stay
  // crisp on retina screens and when the layout resizes. Drawing then uses
  // plain CSS pixels.
  function fit(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const pw = Math.max(1, Math.round(w * dpr));
    const ph = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = C.plate;
    g.fillRect(0, 0, w, h);
    return { g, w, h };
  }

  const crisp = (v) => Math.round(v) + 0.5;

  function line(g, x0, y0, x1, y1) {
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  }

  function trace(g, values, px, py) {
    g.beginPath();
    for (let i = 0; i < xs.length; i++) {
      const X = px(xs[i]);
      const Y = py(values[i]);
      if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Time-domain plot                                                    */
  /* ------------------------------------------------------------------ */

  function drawPlot(m) {
    const { g, w, h } = fit(plotCanvas);
    const L = 58, R = 18, T = 18, B = 46;
    const pw = w - L - R;
    const ph = h - T - B;
    const px = (x) => L + ((x + PI) / (2 * PI)) * pw;
    const py = (y) => T + ph * (0.5 - y / (2 * Y_LIMIT));

    // grid, ticks, axis titles
    g.lineWidth = 1;
    g.font = FONT;
    g.fillStyle = C.muted;

    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const xLabels = ['−π', '−π/2', '0', 'π/2', 'π'];
    for (let k = -2; k <= 2; k++) {
      const X = crisp(px((k * PI) / 2));
      g.strokeStyle = k === 0 ? C.gridStrong : C.grid;
      line(g, X, T, X, T + ph);
      g.fillText(xLabels[k + 2], X, T + ph + 17);
    }

    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (const y of [-1, 0, 1]) {
      const Y = crisp(py(y));
      g.strokeStyle = y === 0 ? C.gridStrong : C.grid;
      line(g, L, Y, L + pw, Y);
      g.fillText(y > 0 ? '+1' : y < 0 ? '−1' : '0', L - 8, Y);
    }

    g.font = FONT_ITALIC;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillText('x (radians)', L + pw / 2, h - 8);
    g.save();
    g.translate(15, T + ph / 2);
    g.rotate(-PI / 2);
    g.fillText('f(x)', 0, 0);
    g.restore();

    // plate frame
    g.strokeStyle = C.gridStrong;
    g.strokeRect(crisp(L), crisp(T), Math.round(pw), Math.round(ph));

    // everything curve-like is clipped to the plotting area
    g.save();
    g.beginPath();
    g.rect(L, T, pw, ph);
    g.clip();

    // individual harmonics (first few active ones)
    if (state.components) {
      m.active.slice(0, COMPONENTS_SHOWN).forEach((n, idx) => {
        const c = m.wave.coeff(n);
        g.strokeStyle = C.comp;
        g.globalAlpha = 0.9 - idx * 0.15;
        g.lineWidth = 1;
        g.beginPath();
        for (let i = 0; i < xs.length; i++) {
          const X = px(xs[i]);
          const Y = py(c * Math.sin(n * xs[i]));
          if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
        }
        g.stroke();
      });
      g.globalAlpha = 1;
    }

    // Gibbs peak guides
    const showPeak = m.overshoot !== null && m.overshoot > 0.004;
    if (showPeak) {
      g.strokeStyle = C.gibbs;
      g.globalAlpha = 0.6;
      g.lineWidth = 1;
      g.setLineDash([2, 3]);
      for (const sgn of [1, -1]) {
        const Y = crisp(py(sgn * m.peak));
        line(g, L, Y, L + pw, Y);
      }
      g.setLineDash([]);
      g.globalAlpha = 1;
    }

    // ideal waveform: thin dashed ink, with the jumps joined by a dotted rule
    g.strokeStyle = C.ideal;
    g.lineWidth = 1.4;
    g.setLineDash([6, 4]);
    for (const ln of m.wave.lines) {
      g.beginPath();
      ln.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
      g.stroke();
    }
    g.lineWidth = 1;
    g.globalAlpha = 0.45;
    g.setLineDash([1, 3]);
    for (const j of m.wave.jumps) line(g, px(j.x), py(j.y0), px(j.x), py(j.y1));
    g.setLineDash([]);
    g.globalAlpha = 1;

    // Fourier approximation: plain solid line
    g.lineJoin = 'round';
    g.strokeStyle = C.approx;
    g.lineWidth = 2;
    trace(g, m.approx, px, py);
    g.stroke();

    // peak markers
    if (showPeak) {
      for (const i of [m.peakIdx, m.mirrorIdx]) {
        g.beginPath();
        g.arc(px(xs[i]), py(m.approx[i]), 3.5, 0, 2 * PI);
        g.fillStyle = C.plate;
        g.fill();
        g.lineWidth = 1.5;
        g.strokeStyle = C.gibbs;
        g.stroke();
      }
    }
    g.restore();

    const compact = w < 520;   // small screens: shorter legend; peak is in the readout
    if (showPeak && !compact) {
      g.font = FONT;
      g.fillStyle = C.gibbs;
      g.textAlign = 'right';
      g.textBaseline = 'alphabetic';
      g.fillText(`Gibbs peak ${m.peak.toFixed(3)}`, L + pw - 8, py(m.peak) - 6);
    }

    // legend
    const items = [
      { label: compact ? `N = ${state.terms}` : `Fourier approximation, N = ${state.terms}`, color: C.approx, dash: [], width: 2 },
      { label: compact ? 'Ideal' : 'Ideal waveform', color: C.ideal, dash: [6, 4], width: 1.4 },
    ];
    if (state.components) {
      items.push({ label: compact ? 'Harmonics' : 'First harmonics', color: C.comp, dash: [], width: 1 });
    }

    g.font = FONT;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const legendW = Math.max(...items.map((it) => g.measureText(it.label).width)) + 52;
    g.globalAlpha = 0.92;
    g.fillStyle = C.plate;
    g.fillRect(L + 8, T + 6, legendW, items.length * 17 + 8);
    g.globalAlpha = 1;
    items.forEach((it, i) => {
      const Y = T + 18 + i * 17;
      g.strokeStyle = it.color;
      g.lineWidth = it.width;
      g.setLineDash(it.dash);
      line(g, L + 16, Y, L + 38, Y);
      g.setLineDash([]);
      g.fillStyle = C.ink;
      g.fillText(it.label, L + 46, Y);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Spectrum                                                            */
  /* ------------------------------------------------------------------ */

  function drawSpectrum(m) {
    const { g, w, h } = fit(specCanvas);
    const L = 58, R = 18, T = 14, B = 42;
    const pw = w - L - R;
    const ph = h - T - B;
    const wave = m.wave;
    const domain = wave.harmonic(MAX_TERMS - 1);     // axis is fixed per waveform
    const slot = pw / domain;
    const cx = (n) => L + (n - 0.5) * slot;
    const py = (a) => T + ph * (1 - a / SPECTRUM_Y_MAX);

    g.lineWidth = 1;
    g.font = FONT;
    g.fillStyle = C.muted;
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (const a of [0, 0.5, 1]) {
      const Y = crisp(py(a));
      g.strokeStyle = a === 0 ? C.gridStrong : C.grid;
      line(g, L, Y, L + pw, Y);
      g.fillText(a.toFixed(1), L - 8, Y);
    }

    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const ticks = [1];
    for (let n = 10; n <= domain; n += 10) ticks.push(n);
    for (const n of ticks) g.fillText(String(n), cx(n), T + ph + 16);

    g.font = FONT_ITALIC;
    g.fillText('harmonic n', L + pw / 2, h - 7);
    g.save();
    g.translate(15, T + ph / 2);
    g.rotate(-PI / 2);
    g.fillText('|cₙ|', 0, 0);
    g.restore();

    // dots: where the harmonics that aren't added yet will land
    g.fillStyle = C.dim;
    for (let k = state.terms; k < MAX_TERMS; k++) {
      const n = wave.harmonic(k);
      g.beginPath();
      g.arc(cx(n), py(Math.abs(wave.coeff(n))), 1.5, 0, 2 * PI);
      g.fill();
    }

    // bars: flat, solid; removed harmonics are drawn as outlines
    const bw = Math.max(2, Math.min(slot * 0.6, 20));
    const index = new Map();
    for (const n of m.ns) {
      const amp = Math.abs(wave.coeff(n));
      const top = py(amp);
      const muted = state.off.has(n);
      index.set(n, { cx: cx(n), top, amp, muted });

      const x = cx(n) - bw / 2;
      const bar = T + ph - top;
      if (muted) {
        g.strokeStyle = C.dim;
        g.lineWidth = 1;
        g.strokeRect(x + 0.5, top + 0.5, Math.max(1, bw - 1), Math.max(1, bar - 1));
      } else {
        g.fillStyle = state.hovered === n ? C.gibbs : C.approx;
        g.fillRect(x, top, bw, bar);
      }
    }

    specLayout = { L, pw, slot, index };
  }

  function updateTooltip() {
    const info = specLayout && state.hovered !== null && specLayout.index.get(state.hovered);
    if (!info || !state.spectrum) {
      tooltip.hidden = true;
      return;
    }
    const n = state.hovered;
    tooltip.hidden = false;
    tooltip.textContent =
      `n = ${n}   |cₙ| = ${info.amp.toFixed(3)}   ${info.muted ? 'removed · click to restore' : 'click to remove'}`;
    const half = tooltip.offsetWidth / 2;
    const x = Math.min(Math.max(info.cx, half + 4), specCanvas.clientWidth - half - 4);
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${Math.max(info.top, tooltip.offsetHeight + 12)}px`;
  }

  /* ------------------------------------------------------------------ */
  /* UI sync                                                             */
  /* ------------------------------------------------------------------ */

  const chips = Array.from({ length: MAX_TERMS }, () => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.addEventListener('click', () => toggleHarmonic(Number(b.dataset.n)));
    chipsEl.append(b);
    return b;
  });

  function syncChips(ns) {
    chips.forEach((b, k) => {
      if (k >= ns.length) { b.hidden = true; return; }
      const n = ns[k];
      const on = !state.off.has(n);
      b.hidden = false;
      b.dataset.n = n;
      b.textContent = n;
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', `Harmonic ${n}, ${on ? 'on' : 'muted'}`);
    });
  }

  function syncUI(m) {
    $('terms-label').textContent = state.terms;
    $('speed-label').textContent = `${state.speed} terms/s`;
    syncChips(m.ns);

    const top = m.ns[m.ns.length - 1];
    $('stat-terms').textContent = state.terms;
    $('stat-terms-sub').textContent = `highest harmonic n = ${top}`;
    $('stat-rms').textContent = m.rms.toFixed(3);
    $('stat-peak').textContent = m.peak.toFixed(3);

    if (m.overshoot === null) {
      $('stat-gibbs').textContent = '—';
      $('stat-gibbs-sub').textContent = 'continuous: no jump';
    } else {
      $('stat-gibbs').textContent = `${(m.overshoot * 100).toFixed(1)}%`;
      $('stat-gibbs-sub').textContent = `of jump · limit ${(GIBBS_LIMIT * 100).toFixed(2)}%`;
    }

    const muted = m.ns.length - m.active.length;
    const removed = muted ? ` ${muted} harmonic${muted > 1 ? 's' : ''} removed.` : '';
    $('caption-time').textContent =
      `${m.wave.name} wave (dashed) and its ${state.terms}-term Fourier approximation (solid) over one period.${removed}`;
    $('caption-spectrum').textContent =
      `Amplitude |cₙ| of the ${m.ns.length} harmonics in the sum. Dots mark harmonics not yet added.`;
    plotCanvas.setAttribute(
      'aria-label',
      `${m.wave.name} wave (dashed) and its ${state.terms}-term Fourier approximation. ` +
      `RMS error ${m.rms.toFixed(3)}${muted ? `, ${muted} harmonics removed` : ''}.`
    );
    specCanvas.setAttribute(
      'aria-label',
      `Spectrum of ${m.ns.length} harmonics for the ${m.wave.name.toLowerCase()} wave.`
    );
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */

  function render() {
    model = compute();
    syncUI(model);
    drawPlot(model);
    specCard.hidden = !state.spectrum;
    if (state.spectrum) drawSpectrum(model);
    updateTooltip();
  }

  let queued = false;
  function scheduleRender() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; render(); });
  }

  /* ------------------------------------------------------------------ */
  /* Actions                                                             */
  /* ------------------------------------------------------------------ */

  function toggleHarmonic(n) {
    if (state.off.has(n)) state.off.delete(n); else state.off.add(n);
    scheduleRender();
  }

  function setTerms(n) {
    state.terms = n;
    termsSlider.value = n;
  }

  /* ----- playback (requestAnimationFrame, honours the speed slider) ----- */

  let lastTick = 0;

  function loop(now) {
    if (!state.playing) return;
    if (now - lastTick >= 1000 / state.speed) {
      lastTick = now;
      setTerms((state.terms % MAX_TERMS) + 1);
      render();
    }
    requestAnimationFrame(loop);
  }

  function setPlaying(on) {
    state.playing = on;
    $('play-icon').textContent = on ? '❚❚' : '▶';
    $('play-text').textContent = on ? 'Pause' : 'Play';
    if (on) {
      lastTick = performance.now();
      requestAnimationFrame(loop);
    }
  }

  /* ----- export: header + plot (+ spectrum) on a solid background ----- */

  function downloadImage() {
    const m = model || compute();
    const s = plotCanvas.width / plotCanvas.clientWidth;      // device scale
    const pad = Math.round(20 * s);
    const head = Math.round(58 * s);
    const gap = Math.round(14 * s);
    const withSpec = state.spectrum;

    const out = document.createElement('canvas');
    out.width = plotCanvas.width + pad * 2;
    out.height =
      head + plotCanvas.height + (withSpec ? gap + specCanvas.height : 0) + pad;

    const g = out.getContext('2d');
    g.fillStyle = C.paper;
    g.fillRect(0, 0, out.width, out.height);

    g.textBaseline = 'alphabetic';
    g.fillStyle = C.ink;
    g.font = `600 ${Math.round(18 * s)}px ${SERIF}`;
    g.fillText(`Fourier series: ${m.wave.name.toLowerCase()} wave, N = ${state.terms}`, pad, pad + Math.round(14 * s));
    g.fillStyle = C.muted;
    g.font = `${Math.round(13 * s)}px ${SERIF}`;
    const gibbs = m.overshoot === null ? '' : `  ·  Gibbs overshoot ${(m.overshoot * 100).toFixed(1)}% of jump`;
    g.fillText(`RMS error ${m.rms.toFixed(3)}  ·  peak ${m.peak.toFixed(3)}${gibbs}`, pad, pad + Math.round(36 * s));

    g.drawImage(plotCanvas, pad, head);
    if (withSpec) g.drawImage(specCanvas, pad, head + plotCanvas.height + gap);

    out.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fourier-${state.wave}-N${state.terms}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  }

  /* ------------------------------------------------------------------ */
  /* Events                                                              */
  /* ------------------------------------------------------------------ */

  document.querySelectorAll('input[name="waveform"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      state.wave = radio.value;
      state.off.clear();          // harmonic indices mean different things per wave
      state.hovered = null;
      scheduleRender();
    });
  });

  termsSlider.addEventListener('input', () => {
    state.terms = Number(termsSlider.value);
    scheduleRender();
  });

  speedSlider.addEventListener('input', () => {
    state.speed = Number(speedSlider.value);
    scheduleRender();
  });

  spectrumToggle.addEventListener('change', () => {
    state.spectrum = spectrumToggle.checked;
    scheduleRender();
  });

  componentsToggle.addEventListener('change', () => {
    state.components = componentsToggle.checked;
    scheduleRender();
  });

  playButton.addEventListener('click', () => setPlaying(!state.playing));
  $('download-btn').addEventListener('click', downloadImage);

  $('reset-harmonics').addEventListener('click', () => {
    state.off.clear();
    scheduleRender();
  });

  // spectrum: hover to inspect, click to remove
  function harmonicAt(e) {
    if (!specLayout) return null;
    const mx = e.clientX - specCanvas.getBoundingClientRect().left;
    if (mx < specLayout.L || mx > specLayout.L + specLayout.pw) return null;
    const n = Math.floor((mx - specLayout.L) / specLayout.slot) + 1;
    return specLayout.index.has(n) ? n : null;
  }

  specCanvas.addEventListener('pointermove', (e) => {
    const n = harmonicAt(e);
    specCanvas.style.cursor = n === null ? 'default' : 'pointer';
    if (n !== state.hovered) {
      state.hovered = n;
      scheduleRender();
    }
  });

  specCanvas.addEventListener('pointerleave', () => {
    if (state.hovered !== null) {
      state.hovered = null;
      scheduleRender();
    }
  });

  specCanvas.addEventListener('click', (e) => {
    const n = harmonicAt(e);
    if (n !== null) toggleHarmonic(n);
  });

  // redraw whenever the layout changes the canvas size
  const resizeObserver = new ResizeObserver(scheduleRender);
  resizeObserver.observe(plotCanvas);
  resizeObserver.observe(specCanvas);

  /* ------------------------------------------------------------------ */
  /* Go                                                                  */
  /* ------------------------------------------------------------------ */

  render();
})();
