/**
 * Roofwise — calculation engine (v2.7)
 *
 * Transparent, dependency-free 8,760-hour feasibility model:
 *   monthly bills → hourly home load → hourly PV output → import/export
 *   → monthly bills after solar → 25-year discounted cash flow.
 * No DOM access here; the same inputs always give the same outputs.
 */

// ─── Model assumptions ────────────────────────────────────────────────────────

/**
 * Saudi residential tariff (halala → SAR per kWh, before 15% VAT):
 *   billTier1Base / billTier2Base  tariff in force since 2018 (18 / 30 halala). Used to turn
 *                                  the bills the customer already paid back into kWh.
 *   tier1Base / tier2Base          tariff from 1 January 2027 (21 / 33 halala). Used for every
 *                                  saving from now on, because the system runs under it.
 * tier1 applies up to tierThreshold kWh per month, tier2 above it. Exports are credited at
 * exportPrice (SAR/kWh). The fixed monthly charge by breaker size does not change with
 * solar, so it is left out.
 */
const VAT = 0.15;
export const PARAMS = Object.freeze({
  vat: VAT, tierThreshold: 6000,
  billTier1Base: 0.18, billTier2Base: 0.3, billTier1: 0.18 * (1 + VAT), billTier2: 0.3 * (1 + VAT),
  tier1Base: 0.21, tier2Base: 0.33, tier1: 0.21 * (1 + VAT), tier2: 0.33 * (1 + VAT),
  exportPrice: 0.07, discount: 0.065, years: 25,
  pvDegrade: 0.007, omFraction: 0.015, inverterReplacementYear: 12.5,
  inverterReplacementFraction: 0.15, dcDerate: 0.95, systemEfficiency: 0.88, shading: 0.03,
  gamma: -0.0034, noct: 45, dcAc: 1.2, albedo: 0.2,
});

// ─── Calendar & constants ─────────────────────────────────────────────────────

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const DEG = Math.PI / 180, PI = Math.PI;
/** Perez diffuse-sky coefficients (f11 f12 f13 f21 f22 f23), one row per sky-clearness bin. */
const PEREZ = [
  [-0.0083117, 0.5877277, -0.0620636, -0.0596012, 0.0721249, -0.0220216],
  [0.1299457, 0.6825954, -0.1513752, -0.0189325, 0.065965, -0.0288748],
  [0.3296958, 0.4868735, -0.2210958, 0.055414, -0.0639588, -0.0260542],
  [0.5682053, 0.187499, -0.295129, 0.1088631, -0.1519229, -0.0139754],
  [0.873028, -0.3920403, -0.3616149, 0.2255647, -0.4620442, 0.0012448],
  [1.1326077, -1.2367284, -0.4118494, 0.2877813, -0.8230357, 0.0558225],
  [1.0601591, -1.5999137, -0.3589221, 0.2642124, -1.127234, 0.1310694],
  [0.677747, -0.3272588, -0.2504286, 0.1561313, -1.3765031, 0.2506212],
];

// ─── Household demand shapes (24 values, hour 0→23) ───────────────────────────

// Residential reference curves aligned with the user-provided summer/winter shapes.
// Summer is intentionally more pronounced because A/C contributes 75% of summer energy.
// This creates a clearer morning valley and late-afternoon peak in the home-demand plot.
export const SUMMER_WEEK = [
  72.0, 72.0, 71.5, 70.5, 69.0, 66.0, 62.0, 60.0, 62.0, 67.0, 74.0, 81.0, 86.0, 89.0, 92.0, 95.0, 102.0, 97.0,
  91.0, 84.0, 85.0, 83.0, 79.0, 75.0,
];
export const SUMMER_END = [
  68.0, 68.0, 68.0, 68.0, 67.0, 64.0, 61.0, 57.0, 60.0, 64.0, 71.0, 77.0, 81.0, 82.0, 85.0, 89.0, 96.9, 88.0,
  84.0, 77.0, 77.0, 76.0, 74.0, 72.0,
];
export const WINTER_WEEK = [
  33.0, 35.2, 34.2, 34.0, 34.5, 35.8, 37.5, 37.4, 38.8, 39.5, 39.8, 40.0, 41.2, 40.6, 43.0, 43.1, 43.0, 42.5,
  41.7, 40.5, 38.6, 36.7, 34.8, 33.3,
];
export const WINTER_END = [
  31.5, 32.4, 30.8, 31.5, 32.5, 34.0, 35.8, 37.3, 38.2, 38.7, 38.8, 38.9, 38.6, 39.3, 40.7, 40.8, 40.4, 39.8,
  39.2, 38.5, 37.3, 35.8, 34.0, 31.7,
];


// ─── Tariff ───────────────────────────────────────────────────────────────────

/** Monthly grid bill (SAR, incl. VAT) for a given kWh. Uses the 2027 tariff unless rates are given. */
export function bill(kwh, t1 = PARAMS.tier1, t2 = PARAMS.tier2) {
  if (!Number.isFinite(kwh) || kwh < 0) throw Error('Invalid monthly energy consumption.');
  return Math.min(kwh, PARAMS.tierThreshold) * t1 + Math.max(0, kwh - PARAMS.tierThreshold) * t2;
}
/** What the customer paid for this kWh under the current (pre-2027) tariff. */
export const paidBill = (kwh) => bill(kwh, PARAMS.billTier1, PARAMS.billTier2);
/** The kWh behind a bill the customer paid (SAR incl. VAT, current tariff). Inverse of paidBill(). */
export function kwhFromBill(sar) {
  const v = Math.max(0, Number(sar) || 0), edge = PARAMS.tierThreshold * PARAMS.billTier1;
  return v <= edge ? v / PARAMS.billTier1 : PARAMS.tierThreshold + (v - edge) / PARAMS.billTier2;
}

// ─── Estimating months the customer did not enter ─────────────────────────────

/** Cooling degree-days per day for each month: Σ max(0, T − 24 °C) / 24 / days. */
export function monthlyCooling(weather) {
  const out = new Array(12).fill(0), temp = weather.series.temp;
  for (let i = 0; i < 8760; i++) out[META[i].month] += Math.max(0, temp[i] - 24);
  return out.map((v, m) => v / 24 / DAYS[m]);
}
/** Riyadh's hottest month (≈ 14.4 cooling degree-days per day) — the "full A/C" reference. */
const REF_COOLING = 14.4;
/** Extra use per unit of cooling when the entered bills cannot show it (all winter bills). */
const DEFAULT_AC_FACTOR = 1.5;

/**
 * Fill the months after `monthCount` from the bills entered and the city's temperatures.
 * Daily use is modelled as base × (1 + k · heat), where heat = that month's cooling / REF_COOLING.
 *   - If the entered months span enough heat (some summer bills), base and k are fitted to them.
 *   - Otherwise (winter bills only) k = DEFAULT_AC_FACTOR and base is matched to the entered bills.
 * Returns { monthly: 12 kWh values, estimated: 12 booleans }.
 */
export function estimateMonths(monthly, monthCount, weather) {
  const heat = monthlyCooling(weather).map((v) => v / REF_COOLING);
  const idx = Array.from({ length: monthCount }, (_, m) => m);
  const perDay = idx.map((m) => Number(monthly[m]) / DAYS[m]), xs = idx.map((m) => heat[m]);
  let base = 0, k = DEFAULT_AC_FACTOR;
  const spread = Math.max(...xs) - Math.min(...xs);
  if (spread >= 0.25) {
    // Least squares: perDay = a + c · heat  →  base = a, k = c / a
    const n = xs.length, mx = xs.reduce((s, v) => s + v, 0) / n, my = perDay.reduce((s, v) => s + v, 0) / n;
    let sxy = 0, sxx = 0;
    for (let j = 0; j < n; j++) (sxy += (xs[j] - mx) * (perDay[j] - my)), (sxx += (xs[j] - mx) ** 2);
    const c = sxx > 0 ? sxy / sxx : 0, a = my - c * mx;
    if (a > 0 && c >= 0) (base = a), (k = Math.min(6, c / a));
  }
  if (!(base > 0)) {
    const used = perDay.reduce((s, v) => s + v, 0), weight = xs.reduce((s, x) => s + 1 + k * x, 0);
    base = weight > 0 ? used / weight : 0;
  }
  const estimated = Array.from({ length: 12 }, (_, m) => m >= monthCount);
  const out = Array.from({ length: 12 }, (_, m) =>
    estimated[m] ? Math.min(150000, base * (1 + k * heat[m]) * DAYS[m]) : Number(monthly[m]),
  );
  return { monthly: out, estimated };
}

// ─── Weather data ─────────────────────────────────────────────────────────────

/** Check a station file has 8,760 finite values for ghi, dni, dhi and temp. */
export function validateWeather(w) {
  if (!w || w.hours !== 8760 || !w.series || !Number.isFinite(w.lat) || !Number.isFinite(w.lon))
    throw Error('Invalid station profile.');
  for (const field of ['ghi', 'dni', 'dhi', 'temp']) {
    const arr = w.series[field];
    if (
      !Array.isArray(arr) ||
      arr.length !== 8760 ||
      !arr.every((v) => typeof v === 'number' && Number.isFinite(v))
    )
      throw Error(`Weather series ${field} is incomplete.`);
  }
  return w;
}

// ─── Hourly calendar ──────────────────────────────────────────────────────────

/** One entry per hour of the year: month, day, day-of-year, hour, warm season, weekend. */
function dateMeta() {
  const out = new Array(8760);
  let i = 0, dayCount = 0;
  for (let m = 0; m < 12; m++)
    for (let d = 1; d <= DAYS[m]; d++, dayCount++) {
      const warm = (m > 3 && m < 10) || (m === 3 && d >= 15) || (m === 10 && d <= 15);
      // Representative calendar weekdays: 2015 starts on Thursday; Saudi weekend Friday–Saturday.
      const weekday = (4 + dayCount) % 7, weekend = weekday === 5 || weekday === 6;
      for (let h = 0; h < 24; h++) out[i++] = { month: m, day: d, doy: dayCount + 1, h, warm, weekend };
    }
  return out;
}
export const META = dateMeta();

// ─── Hourly load model ────────────────────────────────────────────────────────

/** Spread each month's kWh across its hours using the season/weekday shapes. */
export function buildLoad(monthly) {
  if (
    !Array.isArray(monthly) ||
    monthly.length !== 12 ||
    monthly.some((x) => !Number.isFinite(x) || x < 0 || x > 150000)
  )
    throw Error('Enter valid monthly kWh for all twelve months.');
  const weights = new Float64Array(8760), sums = new Float64Array(12),
    load = new Float64Array(8760), hvac = new Float64Array(8760);
  for (let i = 0; i < 8760; i++) {
    const x = META[i],
      shape = x.warm ? (x.weekend ? SUMMER_END : SUMMER_WEEK) : x.weekend ? WINTER_END : WINTER_WEEK;
    const seasonal = x.warm ? 1.16 : 0.88;
    const w = (seasonal * shape[x.h]) / (x.warm ? 69 : 38);
    weights[i] = w;
    sums[x.month] += w;
  }
  let peak = 0, energy = 0;
  for (let i = 0; i < 8760; i++) {
    const x = META[i], v = (monthly[x.month] * weights[i]) / sums[x.month];
    load[i] = v;
    hvac[i] = v * (x.warm ? 0.75 : 0.1);
    peak = Math.max(peak, v);
    energy += v;
  }
  return { load, hvac, peak, energy };
}

// ─── Solar geometry & irradiance ──────────────────────────────────────────────

/** Sun direction (unit vector east/north/up) and extraterrestrial irradiance for an hour. */
export function solarPosition(lat, lon, doy, hour) {
  // NOAA approximation using Saudi Standard Time (UTC+3), hourly midpoint.
  const phi = lat * DEG, t = hour + 0.5;
  const gamma = ((2 * PI) / 365) * (doy - 1 + (t - 12) / 24);
  const eq =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const dec =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const H = ((t * 60 + eq + 4 * lon - 180) / 4 - 180) * DEG;
  const cosz = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H);
  return {
    up: cosz, east: -Math.cos(dec) * Math.sin(H),
    north: Math.cos(phi) * Math.sin(dec) - Math.sin(phi) * Math.cos(dec) * Math.cos(H),
    extraterrestrial: 1366.1 * (1 + 0.033 * Math.cos((2 * PI * doy) / 365)),
  };
}
/** Plane-of-array irradiance (W/m²): beam + Perez diffuse + ground reflection. */
export function poaIrradiance(weather, i, tilt, offset) {
  const x = META[i], ghi = weather.series.ghi[i], dni = weather.series.dni[i],
    dhi = weather.series.dhi[i];
  if (ghi <= 0 && dni <= 0 && dhi <= 0) return 0;
  const sol = solarPosition(weather.lat, weather.lon, x.doy, x.h);
  if (sol.up <= 0) return 0;
  const beta = tilt * DEG, azi = offset * DEG;
  // Southern hemisphere not relevant for packaged Saudi stations. Offset: negative=E, positive=W.
  const cosi =
    sol.east * (-Math.sin(beta) * Math.sin(azi)) +
    sol.north * (-Math.sin(beta) * Math.cos(azi)) +
    sol.up * Math.cos(beta);
  const a = Math.max(0, cosi), zen = Math.acos(Math.max(-1, Math.min(1, sol.up)));
  const zenDeg = zen / DEG;
  const beam = dni * a, ground = (ghi * PARAMS.albedo * (1 - Math.cos(beta))) / 2;
  let sky = 0;
  if (dhi > 0 && zenDeg < 87) {
    const am = 1 / (Math.max(sol.up, 0) + 0.50572 * Math.pow(Math.max(0.01, 96.07995 - zenDeg), -1.6364));
    const delta = (dhi * am) / sol.extraterrestrial;
    const epsilon = ((dhi + dni) / dhi + 1.041 * zen ** 3) / (1 + 1.041 * zen ** 3);
    const bins = [1.065, 1.23, 1.5, 1.95, 2.8, 4.5, 6.2];
    let b = 0;
    while (b < 7 && epsilon >= bins[b]) b++;
    const c = PEREZ[b], f1 = Math.max(0, c[0] + c[1] * delta + c[2] * zen),
      f2 = c[3] + c[4] * delta + c[5] * zen;
    const ratio = a / Math.max(Math.cos(85 * DEG), sol.up);
    sky = Math.max(0, dhi * (((1 - f1) * (1 + Math.cos(beta))) / 2 + f1 * ratio + f2 * Math.sin(beta)));
  } else sky = (dhi * (1 + Math.cos(beta))) / 2;
  return Math.max(0, beam + sky + ground);
}

// ─── PV production ────────────────────────────────────────────────────────────

/** Hourly output per 1 kWp (kW) after temperature, derate, efficiency and shading. */
export function buildPvBase(weather, tilt, offset) {
  validateWeather(weather);
  if (
    !Number.isFinite(tilt) ||
    tilt < 0 ||
    tilt > 90 ||
    !Number.isFinite(offset) ||
    offset < -45 ||
    offset > 45
  )
    throw Error('Invalid array orientation.');
  const raw = new Float64Array(8760);
  let poaTotal = 0;
  for (let i = 0; i < 8760; i++) {
    const poa = poaIrradiance(weather, i, tilt, offset), temp = weather.series.temp[i];
    const cell = temp + ((PARAMS.noct - 20) / 800) * poa;
    const thermal = Math.max(0, 1 + PARAMS.gamma * (cell - 25));
    raw[i] = (poa / 1000) * thermal * PARAMS.dcDerate * PARAMS.systemEfficiency * (1 - PARAMS.shading);
    poaTotal += poa / 1000;
  }
  return { raw, poaTotal };
}

// ─── Energy balance ───────────────────────────────────────────────────────────

/**
 * One year of hourly self-use / export / import, with monthly bills before and after solar.
 * `active[m] === false` removes month m completely (no load, no PV, no bill).
 */
export function annualFlow(load, pvRaw, dcKw, year = 1, collect = false, active = null) {
  const pct = Math.pow(1 - PARAMS.pvDegrade, year - 1), acLimit = dcKw / PARAMS.dcAc;
  const monthly = Array.from({ length: 12 }, () => ({
    demand: 0, pv: 0,
    import: 0,
    export: 0,
    self: 0, before: 0, after: 0, savings: 0,
  }));
  let gen = 0, self = 0, exp = 0, imp = 0;
  const solar = collect ? new Float64Array(8760) : null;
  for (let i = 0; i < 8760; i++) {
    const on = !active || active[META[i].month];
    const g = on ? Math.min(acLimit, dcKw * pvRaw[i] * pct) : 0, d = load[i], used = Math.min(d, g),
      exported = Math.max(0, g - d), imported = Math.max(0, d - g), m = monthly[META[i].month];
    if (solar) solar[i] = g;
    m.demand += d;
    m.pv += g;
    m.self += used;
    m.import += imported;
    m.export += exported;
    gen += g;
    self += used;
    exp += exported;
    imp += imported;
  }
  let annualBefore = 0, annualAfter = 0, credit = 0, savings = 0;
  for (const m of monthly) {
    m.before = bill(m.demand);
    m.after = bill(m.import) - PARAMS.exportPrice * m.export;
    m.savings = m.before - m.after;
    annualBefore += m.before;
    annualAfter += m.after;
    credit += PARAMS.exportPrice * m.export;
    savings += m.savings;
  }
  return { monthly, gen, self, exp, imp, annualBefore, annualAfter, credit, savings, solar };
}

// ─── Full project calculation ─────────────────────────────────────────────────

/** Size the system, run 25 years of energy and cash flow, and return every result the page shows. */
export function calculate(weather, settings) {
  validateWeather(weather);
  // Only the first `monthCount` months (Jan → …) are analysed; the rest are left out entirely.
  const monthCount = Math.min(12, Math.max(1, Math.round(Number(settings.monthCount) || 12)));
  const active = Array.from({ length: 12 }, (_, m) => m < monthCount);
  const monthly = settings.monthly.map((v, m) => (active[m] ? Number(v) : 0)), cons = buildLoad(monthly),
    pct = Number(settings.pvShare), cost = Number(settings.cost), tilt = Number(settings.tilt),
    az = Number(settings.azimuth);
  if (cons.peak <= 0) throw Error('Enter electricity consumption for at least one month.');
  if (!Number.isFinite(pct) || pct < 10 || pct > 150 || !Number.isFinite(cost) || cost < 1000 || cost > 3500)
    throw Error('PV size or installation price is outside the selected range.');
  const size = (cons.peak * pct) / 100, base = buildPvBase(weather, tilt, az), capex = size * cost,
    om = capex * PARAMS.omFraction, replacement = capex * PARAMS.inverterReplacementFraction;
  const current = annualFlow(cons.load, base.raw, size, 1, true, active), cashflows = [], month25 = [];
  let npv = -capex, cumulative = -capex, nominalNet = -capex, payback = null, pvCosts = capex,
    pvEnergy = 0;
  // Model equipment replacement at its actual 12.5-year date. Year 13's row
  // includes the nominal replacement expense, but its present value is discounted
  // by 12.5 years rather than incorrectly by 13 years.
  const replacementBookingYear = Math.ceil(PARAMS.inverterReplacementYear);
  const discountedReplacement = replacement / Math.pow(1 + PARAMS.discount, PARAMS.inverterReplacementYear);
  for (let year = 1; year <= PARAMS.years; year++) {
    const v = year === 1 ? current : annualFlow(cons.load, base.raw, size, year, false, active);
    const rep = year === replacementBookingYear ? replacement : 0;
    const operatingNet = v.savings - om;
    const net = operatingNet - rep, disc = 1 / Math.pow(1 + PARAMS.discount, year);
    const dcf = operatingNet * disc - (rep ? discountedReplacement : 0), prev = cumulative;
    cumulative += dcf;
    npv += dcf;
    nominalNet += net;
    pvCosts += om * disc + (rep ? discountedReplacement : 0);
    pvEnergy += v.gen * disc;
    if (payback === null && prev < 0 && cumulative >= 0) payback = year - 1 + -prev / Math.max(0.00001, dcf);
    cashflows.push({
      year, production: v.gen, selfConsumed: v.self, exports: v.exp, imports: v.imp,
      avoidedImport: v.savings - PARAMS.exportPrice * v.exp,
      exportCredit: PARAMS.exportPrice * v.exp, om, replacement: rep, net, discounted: dcf,
      cumulative,
    });
    if (year === PARAMS.years) month25.push(...v.monthly);
  }
  return {
    weatherLabel: weather.stationId, lat: weather.lat, lon: weather.lon, monthInput: monthly, cons,
    size, peak: cons.peak, acPower: size / PARAMS.dcAc, capex, om, replacement, tilt, azimuth: az,
    pvShare: pct, cost, poaTotal: base.poaTotal, current, cashflows, month25, npv, payback,
    lcoe: pvEnergy > 0 ? pvCosts / pvEnergy : null,
    roi: capex > 0 ? (100 * nominalNet) / capex : null,
    annualYield: size > 0 ? current.gen / size : 0, annualSaved: current.savings,
    selfRatio: current.gen > 0 ? current.self / current.gen : 0, monthCount, active,
  };
}

// ─── Automatic design ─────────────────────────────────────────────────────────

/**
 * Finds the best panel angle and direction for this site and household, then prices
 * every system size so the user can simply pick a goal.
 *
 *   settings     same object as calculate() (monthly, monthCount, cost, …)
 *   tiltMax      largest tilt allowed for the city (degrees)
 *   orientation  { tilt, azimuth } from a previous run to skip the angle search, or null
 *
 * Returns { tilt, azimuth, profitable, sizes, options: { budget, balanced, max } }
 *   max       size with the highest 25-year value (NPV)
 *   balanced  smallest size reaching 80% of that value
 *   budget    smallest size reaching 50% of that value
 */
export function optimizeDesign(weather, settings, tiltMax = 45, orientation = null) {
  const run = (o) => calculate(weather, { ...settings, ...o });
  let best = orientation;
  if (!best) {
    // Coarse grid, then refine around the winner.
    best = { tilt: 0, azimuth: 0, npv: -Infinity };
    const test = (tilt, azimuth) => {
      const r = run({ tilt, azimuth, pvShare: 50 });
      if (r.npv > best.npv) best = { tilt, azimuth, npv: r.npv };
    };
    for (let tilt = 0; tilt <= tiltMax; tilt += 5) for (let az = -45; az <= 45; az += 15) test(tilt, az);
    const t0 = best.tilt, a0 = best.azimuth;
    for (let tilt = Math.max(0, t0 - 4); tilt <= Math.min(tiltMax, t0 + 4); tilt++) test(tilt, a0);
    for (let az = Math.max(-45, a0 - 10); az <= Math.min(45, a0 + 10); az += 5) test(best.tilt, az);
  }
  const { tilt, azimuth } = best;
  const sizes = [];
  for (let pvShare = 10; pvShare <= 150; pvShare += 5) {
    const r = run({ tilt, azimuth, pvShare });
    sizes.push({ pvShare, size: r.size, capex: r.capex, npv: r.npv, payback: r.payback, annualSaved: r.annualSaved });
  }
  const max = sizes.reduce((a, b) => (b.npv > a.npv ? b : a));
  const profitable = max.npv > 0;
  const first = (f) => sizes.find((s) => s.npv >= f * max.npv) || max;
  const at = (p) => sizes.find((s) => s.pvShare === p);
  const options = profitable
    ? { budget: first(0.5), balanced: first(0.8), max }
    : { budget: at(30), balanced: at(50), max: at(100) };
  return { tilt, azimuth, profitable, sizes, options };
}
