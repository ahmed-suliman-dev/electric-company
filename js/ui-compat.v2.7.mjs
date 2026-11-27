/**
 * Roofwise — UI safety helpers (v2.7)
 */

// ─── Energy summary cards ─────────────────────────────────────────────────────

// Pages and browser caches can temporarily mix an older HTML document with
// the newest script. Repair the optional v2.4 summary cards before rendering.
// Recreates the "Solar used on-site" / "Solar exported" cards if they are missing.
export function ensureEnergySummary(doc = document) {
  const $ = (id) => doc.getElementById(id);
  const panel = doc.querySelector('.metrics');
  if (!panel) return;
  for (const detail of [
    {
      kind: 'self', heading: 'Solar used on-site', icon: '⌂', quantity: 'metricSelfKwh',
      percent: 'metricSelfPercent', bar: 'metricSelfBar',
    },
    {
      kind: 'export', heading: 'Solar exported', icon: '↗', quantity: 'metricExportKwh',
      percent: 'metricExportPercent', bar: 'metricExportBar',
    },
  ]) {
    if ($(detail.quantity) && $(detail.percent) && $(detail.bar)) continue;
    // If an older partially rendered card exists, do not create duplicate ids.
    const existing = $(detail.quantity)?.closest('.energy-kpi');
    if (existing) existing.remove();
    const article = doc.createElement('article');
    article.className = `metric energy-kpi ${detail.kind}-kpi`;
    const top = doc.createElement('div');
    top.className = 'metric-top';
    const heading = doc.createElement('span');
    heading.textContent = detail.heading;
    const symbol = doc.createElement('span');
    symbol.className = 'metric-icon';
    symbol.textContent = detail.icon;
    top.append(heading, symbol);
    const quantity = doc.createElement('div');
    quantity.className = 'metric-value';
    quantity.id = detail.quantity;
    quantity.textContent = '—';
    const percent = doc.createElement('p');
    percent.id = detail.percent;
    percent.textContent = 'Share of solar production';
    const track = doc.createElement('div');
    track.className = 'energy-kpi-track';
    const bar = doc.createElement('span');
    bar.id = detail.bar;
    track.appendChild(bar);
    article.append(top, quantity, percent, track);
    panel.appendChild(article);
  }
}

// ─── Safe DOM writers ─────────────────────────────────────────────────────────

// Display-only fields must not prevent a valid engineering calculation.
export function setText(id, value, doc = document) {
  const el = doc.getElementById(id);
  if (el) el.textContent = value;
}
export function setWidth(id, value, doc = document) {
  const el = doc.getElementById(id);
  if (el) el.style.width = value;
}
