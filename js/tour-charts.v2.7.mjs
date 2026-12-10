/**
 * Roofwise — "All charts" view for the 3D tour (v2.7)
 *
 * showCharts(root, result, opts) fills `root` with five charts drawn from the customer's own
 * inputs (the same engine result the tour shows):
 *   1. Monthly bill before / after solar (SAR)      grouped bars
 *   2. Monthly home use vs solar production (kWh)   grouped bars
 *   3. Typical day, summer or winter (kW)           two lines + crosshair
 *   4. Money over 25 years (SAR, discounted)        one line + zero baseline
 *   5. Where the solar energy goes (kWh)            one stacked bar, direct labels
 * plus a table view of the monthly numbers. Every chart has a hover / focus tooltip.
 * Colours: categorical slots 1–3 (blue, orange, aqua), validated for colour-blind separation;
 * orange and aqua are below 3:1 on white, so values are also in the tooltip and the table.
 */

import { META } from './engine.v2.7.mjs';
import { monthLabel } from './i18n.v2.7.mjs';

const C = { blue: '#257de0', orange: '#f47230', aqua: '#00b894' };
const nf = new Intl.NumberFormat('en-US');
const fmt = (n) => nf.format(Math.round(n));
// Chart size follows its card (set by fit() before each chart is drawn), so text stays 1:1.
let W = 640, H = 250, PAD = { l: 52, r: 14, t: 14, b: 30 };
/** Size the next chart to its container; `tilt` leaves room for slanted category labels. */
function fit(wrap, tilt = false) {
  W = Math.max(280, Math.round(wrap.clientWidth || 600));
  H = W < 460 ? 220 : 250;
  PAD = { l: 44, r: 12, t: 14, b: tilt ? 50 : 30 };
}

const TEXT = {
  ar: {
    title: 'كل الرسومات', close: 'إغلاق', table: 'عرض كجدول', chartsView: 'عرض الرسومات',
    estNote: '* شهر مقدّر من فواتيرك وحرارة مدينتك',
    billT: 'فاتورتك كل شهر قبل وبعد الألواح', before: 'قبل الألواح', after: 'بعد الألواح', sar: 'ريال',
    energyT: 'استهلاك بيتك وإنتاج الألواح كل شهر', use: 'استهلاك البيت', solar: 'إنتاج الألواح', kwh: 'ك.و.س',
    dayT: 'يوم عادي: استهلاك بيتك وإنتاج الألواح بالساعة', summer: 'الصيف (يوليو)', winter: 'الشتاء (يناير)', kw: 'كيلوواط',
    moneyT: 'فلوسك على مر 25 سنة (بعد خصم تكلفة التركيب)', year: 'سنة', balance: 'الرصيد', paybackL: 'هنا ترجع فلوسك',
    splitT: 'وين تروح كهرباء الألواح بالسنة', home: 'يستخدمها البيت', grid: 'تروح للشبكة (رصيد لك)',
    month: 'الشهر', moneyNote: 'المبالغ محسوبة بقيمتها اليوم (بعد احتساب التضخم والعائد البديل).',
  },
  en: {
    title: 'All charts', close: 'Close', table: 'Show as table', chartsView: 'Show charts',
    estNote: "* month estimated from your bills and your city's temperatures",
    billT: 'Your bill each month, before and after solar', before: 'Before solar', after: 'After solar', sar: 'SAR',
    energyT: 'Home use and solar production each month', use: 'Home use', solar: 'Solar production', kwh: 'kWh',
    dayT: 'A typical day: home use and solar production by hour', summer: 'Summer (July)', winter: 'Winter (January)', kw: 'kW',
    moneyT: 'Your money over 25 years (after the installation cost)', year: 'Year', balance: 'Balance', paybackL: 'Money back here',
    splitT: 'Where the solar energy goes each year', home: 'Used by the home', grid: 'Sent to the grid (credit)',
    month: 'Month', moneyNote: "Amounts are in today's money (inflation and the alternative return are taken out).",
  },
};

// ─── Small SVG helpers ────────────────────────────────────────────────────────

const el = (tag, attrs = {}, text) => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  return n;
};
const html = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
/** "Nice" axis maximum and step for 4 grid lines. */
function niceScale(min, max) {
  const span = Math.max(1e-9, max - min), raw = span / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw);
  return { lo: Math.floor(min / step) * step, hi: Math.ceil(max / step) * step, step };
}
/** Bar path with 4 px rounded data end, anchored on the baseline. */
function barPath(x, y0, w, y1) {
  const h = y0 - y1, r = Math.min(4, w / 2, Math.abs(h));
  if (h <= 0.5) return `M${x},${y0}h${w}v-0.5h${-w}Z`;
  return `M${x},${y0}V${y1 + r}q0,${-r} ${r},${-r}H${x + w - r}q${r},0 ${r},${r}V${y0}Z`;
}
/** Shared tooltip: value first (strong), then the series name, each keyed by a short line. */
function makeTip(wrap) {
  const tip = html('div', 'ch-tip');
  tip.hidden = true;
  wrap.appendChild(tip);
  return {
    show(evt, title, rows) {
      tip.replaceChildren(html('div', 'ch-tip-title', title));
      for (const r of rows) {
        const row = html('div', 'ch-tip-row'), key = html('i', 'ch-key');
        key.style.background = r.color;
        row.append(key, html('strong', '', r.value), html('span', '', r.name));
        tip.appendChild(row);
      }
      tip.hidden = false;
      const box = wrap.getBoundingClientRect(), p = evt.touches?.[0] || evt;
      let x = (p.clientX ?? box.left + box.width / 2) - box.left + 12;
      const y = (p.clientY ?? box.top + 40) - box.top - 10;
      if (x + tip.offsetWidth > box.width) x -= tip.offsetWidth + 24;
      tip.style.transform = `translate(${Math.max(0, x)}px, ${Math.max(0, y - tip.offsetHeight)}px)`;
    },
    hide: () => (tip.hidden = true),
  };
}
/** Chart card with title, optional legend and a note. */
function card(title, legend, note) {
  const c = html('figure', 'ch-card');
  c.appendChild(html('figcaption', 'ch-title', title));
  if (legend?.length) {
    const lg = html('div', 'ch-legend');
    for (const s of legend) {
      const item = html('span', 'ch-legend-item'), key = html('i', s.line ? 'ch-key line' : 'ch-key');
      key.style.background = s.color;
      item.append(key, html('span', '', s.name));
      lg.appendChild(item);
    }
    c.appendChild(lg);
  }
  const wrap = html('div', 'ch-plot');
  c.appendChild(wrap);
  if (note) c.appendChild(html('p', 'ch-note', note));
  return { c, wrap };
}
/** Axes + grid; returns the y mapper. */
function frame(svg, scale, unitFmt) {
  const y = (v) => PAD.t + (1 - (v - scale.lo) / (scale.hi - scale.lo)) * (H - PAD.t - PAD.b);
  for (let v = scale.lo; v <= scale.hi + 1e-9; v += scale.step) {
    svg.appendChild(el('line', { x1: PAD.l, x2: W - PAD.r, y1: y(v), y2: y(v), class: v === 0 ? 'ch-zero' : 'ch-gridline' }));
    svg.appendChild(el('text', { x: PAD.l - 8, y: y(v) + 4, class: 'ch-axis', 'text-anchor': 'end' }, unitFmt(v)));
  }
  return y;
}
const shortNum = (v) => (Math.abs(v) >= 1000 ? `${+(v / 1000).toFixed(1)}k` : fmt(v));

// ─── Chart builders ───────────────────────────────────────────────────────────

/** Grouped bars: one hover band per category listing every series. */
function groupedBars(wrap, cats, series, unit) {
  fit(wrap, (Math.max(280, wrap.clientWidth || 600) - 56) / cats.length < 36);
  const tiltLabels = PAD.b > 30;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ch-svg', role: 'img' });
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const scale = niceScale(0, max), y = frame(svg, scale, shortNum);
  const band = (W - PAD.l - PAD.r) / cats.length, gap = 2, bw = Math.min(16, (band * 0.7 - gap) / series.length);
  const tip = makeTip(wrap);
  cats.forEach((cat, i) => {
    const x0 = PAD.l + i * band, groupW = series.length * bw + (series.length - 1) * gap;
    series.forEach((s, k) => {
      svg.appendChild(el('path', { d: barPath(x0 + (band - groupW) / 2 + k * (bw + gap), y(0), bw, y(s.values[i])), fill: s.color, class: 'ch-bar' }));
    });
    const lx = x0 + band / 2, ly = tiltLabels ? H - PAD.b + 14 : H - 10;
    svg.appendChild(el('text', tiltLabels
      ? { x: lx, y: ly, class: 'ch-axis', 'text-anchor': 'end', transform: `rotate(-45 ${lx} ${ly})` }
      : { x: lx, y: ly, class: 'ch-axis', 'text-anchor': 'middle' }, cat));
    const hit = el('rect', { x: x0, y: PAD.t, width: band, height: H - PAD.t - PAD.b + 20, class: 'ch-hit', tabindex: 0 });
    const show = (e) => {
      hit.classList.add('on');
      tip.show(e, cat, series.map((s) => ({ name: s.name, color: s.color, value: `${fmt(s.values[i])} ${unit}` })));
    };
    hit.addEventListener('pointermove', show);
    hit.addEventListener('focus', show);
    hit.addEventListener('pointerleave', () => (hit.classList.remove('on'), tip.hide()));
    hit.addEventListener('blur', () => (hit.classList.remove('on'), tip.hide()));
    svg.appendChild(hit);
  });
  wrap.appendChild(svg);
}
/** Lines with a crosshair that snaps to the nearest x. */
function lines(wrap, xs, series, unit, opts = {}) {
  fit(wrap);
  const every = W < 460 ? (opts.every || 1) * 2 : opts.every || 1;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ch-svg', role: 'img' });
  const all = series.flatMap((s) => s.values);
  const scale = niceScale(Math.min(0, ...all), Math.max(1e-6, ...all)), y = frame(svg, scale, opts.yFmt || shortNum);
  const step = (W - PAD.l - PAD.r) / Math.max(1, xs.length - 1), x = (i) => PAD.l + i * step;
  xs.forEach((lab, i) => {
    if (i % every === 0)
      svg.appendChild(el('text', { x: x(i), y: H - 10, class: 'ch-axis', 'text-anchor': 'middle' }, lab));
  });
  for (const s of series) {
    const d = s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    svg.appendChild(el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  }
  if (opts.marker) {
    const { i, label } = opts.marker, mx = x(i), my = y(opts.marker.value);
    svg.appendChild(el('circle', { cx: mx, cy: my, r: 5, fill: series[0].color, stroke: '#fff', 'stroke-width': 2 }));
    svg.appendChild(el('text', { x: mx, y: my - 12, class: 'ch-label', 'text-anchor': 'middle' }, label));
  }
  const hair = el('line', { y1: PAD.t, y2: H - PAD.b, class: 'ch-hair', visibility: 'hidden' });
  svg.appendChild(hair);
  const dots = series.map((s) => svg.appendChild(el('circle', { r: 4, fill: s.color, stroke: '#fff', 'stroke-width': 2, visibility: 'hidden' })));
  const tip = makeTip(wrap);
  const hit = el('rect', { x: PAD.l - step / 2, y: 0, width: W - PAD.l - PAD.r + step, height: H, class: 'ch-hit', tabindex: 0 });
  let focusI = 0;
  const at = (i, e) => {
    i = Math.max(0, Math.min(xs.length - 1, i));
    focusI = i;
    hair.setAttribute('x1', x(i));
    hair.setAttribute('x2', x(i));
    hair.setAttribute('visibility', 'visible');
    series.forEach((s, k) => {
      dots[k].setAttribute('cx', x(i));
      dots[k].setAttribute('cy', y(s.values[i]));
      dots[k].setAttribute('visibility', 'visible');
    });
    tip.show(e, opts.title ? opts.title(i) : xs[i], series.map((s) => ({ name: s.name, color: s.color, value: `${(opts.vFmt || fmt)(s.values[i])} ${unit}` })));
  };
  hit.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
    at(Math.round((px - PAD.l) / step), e);
  });
  hit.addEventListener('focus', (e) => at(focusI, e));
  hit.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      at(focusI + (e.key === 'ArrowRight' ? 1 : -1), e);
      e.preventDefault();
    }
  });
  const off = () => {
    hair.setAttribute('visibility', 'hidden');
    dots.forEach((d) => d.setAttribute('visibility', 'hidden'));
    tip.hide();
  };
  hit.addEventListener('pointerleave', off);
  hit.addEventListener('blur', off);
  svg.appendChild(hit);
  wrap.appendChild(svg);
}
/** Average hourly profile for one month (kW). */
function dayProfile(hourly, month) {
  const sum = new Array(24).fill(0), n = new Array(24).fill(0);
  for (let i = 0; i < 8760; i++) {
    if (META[i].month !== month) continue;
    sum[META[i].h] += hourly[i];
    n[META[i].h]++;
  }
  return sum.map((v, h) => v / Math.max(1, n[h]));
}

// ─── Public ───────────────────────────────────────────────────────────────────

/**
 * Fill `root` with every chart for the result.
 *   opts.lang        'ar' | 'en'
 *   opts.estimated   12 booleans: months estimated rather than entered
 */
export function showCharts(root, r, opts) {
  const x = TEXT[opts.lang] || TEXT.ar, est = opts.estimated || [];
  const cats = Array.from({ length: 12 }, (_, m) => monthLabel(m, opts.lang).slice(0, opts.lang === 'ar' ? 6 : 3) + (est[m] ? '*' : ''));
  const months = r.current.monthly;
  root.replaceChildren();
  const body = html('div', 'ch-body'), charts = html('div', 'ch-grid'), table = html('div', 'ch-table-wrap');
  table.hidden = true;
  body.append(charts, table);
  root.appendChild(body); // in the page first, so each chart can size itself to its card

  // 1. Bills
  let k = card(x.billT, [{ name: x.before, color: C.blue }, { name: x.after, color: C.aqua }], est.some(Boolean) ? x.estNote : '');
  charts.appendChild(k.c);
  groupedBars(k.wrap, cats, [
    { name: x.before, color: C.blue, values: months.map((m) => m.before) },
    { name: x.after, color: C.aqua, values: months.map((m) => Math.max(0, m.after)) },
  ], x.sar);

  // 2. Energy
  k = card(x.energyT, [{ name: x.use, color: C.blue }, { name: x.solar, color: C.orange }]);
  charts.appendChild(k.c);
  groupedBars(k.wrap, cats, [
    { name: x.use, color: C.blue, values: months.map((m) => m.demand) },
    { name: x.solar, color: C.orange, values: months.map((m) => m.pv) },
  ], x.kwh);

  // 3. Typical day with a summer / winter switch
  k = card(x.dayT, [{ name: x.use, color: C.blue, line: true }, { name: x.solar, color: C.orange, line: true }]);
  charts.appendChild(k.c);
  const seg = html('div', 'ch-seg');
  const hours = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);
  const drawDay = (month) => {
    k.wrap.replaceChildren();
    lines(k.wrap, hours, [
      { name: x.use, color: C.blue, values: dayProfile(r.cons.load, month) },
      { name: x.solar, color: C.orange, values: dayProfile(r.current.solar, month) },
    ], x.kw, { every: 3, yFmt: (v) => v.toFixed(v < 10 ? 1 : 0), vFmt: (v) => v.toFixed(2) });
    for (const b of seg.children) b.classList.toggle('active', Number(b.dataset.m) === month);
  };
  for (const [m, label] of [[6, x.summer], [0, x.winter]]) {
    const b = html('button', 'ch-seg-btn', label);
    b.type = 'button';
    b.dataset.m = String(m);
    b.addEventListener('click', () => drawDay(m));
    seg.appendChild(b);
  }
  k.c.insertBefore(seg, k.wrap);
  drawDay(6);

  // 4. Money over 25 years (one series: no legend)
  k = card(x.moneyT, null, x.moneyNote);
  charts.appendChild(k.c);
  const years = [0, ...r.cashflows.map((c) => c.year)], bal = [-r.capex, ...r.cashflows.map((c) => c.cumulative)];
  const pb = r.payback === null ? null : Math.round(r.payback);
  lines(k.wrap, years.map(String), [{ name: x.balance, color: C.blue, values: bal }], x.sar, {
    every: 5, title: (i) => `${x.year} ${years[i]}`,
    marker: pb !== null && pb <= 25 ? { i: pb, value: bal[pb], label: x.paybackL } : null,
  });

  // 5. Where the solar energy goes: one stacked bar with direct labels
  k = card(x.splitT);
  charts.appendChild(k.c);
  const self = r.current.self, exp = r.current.exp, total = Math.max(1, self + exp);
  const bar = html('div', 'ch-split');
  for (const [v, color, name] of [[self, C.orange, x.home], [exp, C.aqua, x.grid]]) {
    const seg2 = html('div', 'ch-split-seg');
    seg2.style.flexBasis = `${(100 * v) / total}%`;
    seg2.style.background = color;
    seg2.title = `${name}: ${fmt(v)} ${x.kwh}`;
    bar.appendChild(seg2);
  }
  const labels = html('div', 'ch-split-labels');
  for (const [v, color, name] of [[self, C.orange, x.home], [exp, C.aqua, x.grid]]) {
    const l = html('div', 'ch-split-label'), key = html('i', 'ch-key');
    key.style.background = color;
    l.append(key, html('strong', '', `${Math.round((100 * v) / total)}%`), html('span', '', `${name} · ${fmt(v)} ${x.kwh}`));
    labels.appendChild(l);
  }
  k.wrap.append(bar, labels);

  // Table view of the monthly numbers
  const t = html('table', 'ch-table'), head = html('tr');
  for (const h of [x.month, `${x.before} (${x.sar})`, `${x.after} (${x.sar})`, `${x.use} (${x.kwh})`, `${x.solar} (${x.kwh})`]) head.appendChild(html('th', '', h));
  t.appendChild(head);
  months.forEach((m, i) => {
    const tr = html('tr');
    for (const v of [cats[i], fmt(m.before), fmt(Math.max(0, m.after)), fmt(m.demand), fmt(m.pv)]) tr.appendChild(html('td', '', v));
    t.appendChild(tr);
  });
  table.appendChild(t);
  if (est.some(Boolean)) table.appendChild(html('p', 'ch-note', x.estNote));

  return {
    toggleTable() {
      table.hidden = !table.hidden;
      charts.hidden = !table.hidden;
      return table.hidden ? x.table : x.chartsView;
    },
    text: x,
  };
}
