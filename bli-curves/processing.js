/* Optional, transparent BLI curve processing, summary stats, and exploratory 1:1 Langmuir estimation. */
(function (root) {
  "use strict";

  const PALETTES = Object.freeze({
    okabe: ["#0072B2", "#D55E00", "#009E73", "#CC79A7", "#E69F00", "#56B4E9", "#000000", "#999999"],
    dilutionTeal: ["#133C3B", "#1F5A57", "#327A75", "#519B94", "#7DBBB4", "#A8D2CC", "#2F5957", "#6E8E8B"],
    dilutionBlue: ["#1A355B", "#295287", "#3F72B0", "#6595CC", "#94B9E0", "#BDD5EC", "#2E4A6F", "#7089A8"],
    peacock: ["#0B3D2E", "#0F796C", "#1C9BB8", "#3B5FD9", "#2A1E7A", "#5A7D8C", "#155E63", "#4F6D9A"],
  });

  const finite = (v) => typeof v === "number" && Number.isFinite(v);

  function paletteColour(paletteName, index) {
    const pal = PALETTES[paletteName] || PALETTES.okabe;
    return pal[((index % pal.length) + pal.length) % pal.length];
  }

  function parseConcNm(text) {
    const s = String(text ?? "");
    const m = s.match(/(\d+(?:\.\d+)?)\s*(pM|nM|uM|µM|μM|mM)\b/i);
    if (!m) return null;
    const val = Number(m[1]);
    if (!Number.isFinite(val) || val < 0) return null;
    const unit = m[2].toLowerCase();
    if (unit === "pm") return val * 1e-3;
    if (unit === "nm") return val;
    if (unit === "um" || unit === "µm" || unit === "μm") return val * 1e3;
    if (unit === "mm") return val * 1e6;
    return null;
  }

  function interpolateAt(points, xTarget) {
    if (!points.length || !finite(xTarget)) return null;
    let lo = 0, hi = points.length - 1;
    if (xTarget <= points[0].x) return points[0].y;
    if (xTarget >= points[hi].x) return points[hi].y;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (points[mid].x <= xTarget) lo = mid;
      else hi = mid;
    }
    const p0 = points[lo], p1 = points[hi];
    if (p1.x === p0.x) return p0.y;
    const frac = (xTarget - p0.x) / (p1.x - p0.x);
    return p0.y + frac * (p1.y - p0.y);
  }

  function smoothValues(values, win) {
    const w = Math.max(1, Math.floor(Number(win) || 1));
    if (w <= 1) return values;
    const half = Math.floor(w / 2);
    return values.map((v, i) => {
      if (!finite(v)) return v;
      let sum = 0, cnt = 0;
      for (let k = Math.max(0, i - half); k <= Math.min(values.length - 1, i + half); k++) {
        if (finite(values[k])) { sum += values[k]; cnt++; }
      }
      return cnt ? sum / cnt : v;
    });
  }

  function processSeries(series, opts = {}) {
    const zeroBaseline = Boolean(opts.zeroBaseline);
    const baselineWindow = Number.isFinite(Number(opts.baselineWindow)) ? Number(opts.baselineWindow) : 5;
    const refCurveId = opts.refCurveId || "";
    const smoothWindow = Number(opts.smoothWindow) || 1;
    const active = zeroBaseline || Boolean(refCurveId) || smoothWindow > 1;
    if (!active) return series;

    const refItem = refCurveId ? series.find((s) => s.id === refCurveId) : null;
    const refPts = refItem
      ? refItem.points.filter((p) => p && finite(p.x) && finite(p.y)).sort((a, b) => a.x - b.x)
      : null;

    return series
      .filter((s) => !(refItem && s.id === refItem.id && opts.hideRef !== false))
      .map((item) => {
        let ys = item.points.map((p) => (p && finite(p.y) ? p.y : null));
        if (refPts && refPts.length) {
          ys = item.points.map((p, i) => {
            if (!p || !finite(p.x) || !finite(ys[i])) return ys[i];
            const ry = interpolateAt(refPts, p.x);
            return finite(ry) ? ys[i] - ry : ys[i];
          });
        }
        if (zeroBaseline) {
          const finiteXs = item.points.filter((p, i) => p && finite(p.x) && finite(ys[i]));
          if (finiteXs.length) {
            const t0 = finiteXs[0].x;
            const baseVals = item.points
              .map((p, i) => (p && finite(p.x) && finite(ys[i]) && p.x <= t0 + baselineWindow ? ys[i] : null))
              .filter(finite);
            const offset = baseVals.length
              ? baseVals.reduce((a, b) => a + b, 0) / baseVals.length
              : finiteXs[0].y;
            ys = ys.map((v) => (finite(v) ? v - offset : v));
          }
        }
        if (smoothWindow > 1) ys = smoothValues(ys, smoothWindow);

        return {
          ...item,
          points: item.points.map((p, i) => (p ? { ...p, y: ys[i] } : p)),
        };
      });
  }

  function summarizeSeries(series) {
    return series.map((item) => {
      const valid = item.points.filter((p) => p && finite(p.x) && finite(p.y));
      let peak = null, min = null, end = null, tMin = null, tMax = null;
      if (valid.length) {
        peak = -Infinity; min = Infinity; tMin = Infinity; tMax = -Infinity;
        for (const p of valid) {
          if (p.y > peak) peak = p.y;
          if (p.y < min) min = p.y;
          if (p.x < tMin) tMin = p.x;
          if (p.x > tMax) tMax = p.x;
        }
        end = valid[valid.length - 1].y;
      }
      return {
        id: item.id,
        name: item.name,
        colour: item.colour,
        concNm: item.concNm ?? parseConcNm(item.name),
        peak,
        min,
        end,
        tMin,
        tMax,
        count: valid.length,
      };
    });
  }

  function estimateLangmuir1to1(series, dissocTime) {
    const td = Number(dissocTime);
    if (!Number.isFinite(td) || td <= 0) return null;

    const binding = series
      .map((s) => ({
        ...s,
        concNm: finite(s.concNm) ? s.concNm : parseConcNm(s.name),
        pts: s.points.filter((p) => p && finite(p.x) && finite(p.y)),
      }))
      .filter((s) => finite(s.concNm) && s.concNm > 0 && s.pts.length >= 6);

    if (!binding.length) return null;

    const t0 = Math.min(...binding.map((b) => b.pts[0].x));
    const tdRel = td - t0;
    if (tdRel <= 0) return null;

    const koffs = [];
    for (const c of binding) {
      const pts = [];
      for (const p of c.pts) {
        if (p.x >= td && p.y > 0.02) pts.push([p.x - td, Math.log(p.y)]);
      }
      if (pts.length >= 4) {
        const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
        const my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
        const num = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0);
        const den = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
        if (den > 0 && -num / den > 1e-6) koffs.push(-num / den);
      }
    }
    if (!koffs.length) return null;
    const koff = koffs.reduce((a, b) => a + b, 0) / koffs.length;

    let best = { sse: Infinity, kon: 1e5, rmax: 1 };
    for (let exp = 2.5; exp <= 7.5; exp += 0.05) {
      const kon = Math.pow(10, exp);
      let num = 0, den = 0;
      const shapes = binding.map((c) => {
        const C = c.concNm * 1e-9;
        const kobs = kon * C + koff;
        const frac = (kon * C) / kobs;
        const fd = frac * (1 - Math.exp(-kobs * tdRel));
        return c.pts.map((p) => {
          const dt = p.x - t0;
          if (dt < 0) return 0;
          return p.x <= td ? frac * (1 - Math.exp(-kobs * dt)) : fd * Math.exp(-koff * (p.x - td));
        });
      });
      binding.forEach((c, ci) => {
        c.pts.forEach((p, i) => { num += p.y * shapes[ci][i]; den += shapes[ci][i] * shapes[ci][i]; });
      });
      const rmax = den > 0 ? Math.max(0.001, num / den) : 1;
      let sse = 0;
      binding.forEach((c, ci) => c.pts.forEach((p, i) => {
        const d = p.y - rmax * shapes[ci][i];
        sse += d * d;
      }));
      if (sse < best.sse) best = { sse, kon, rmax };
    }

    const fitMap = new Map();
    const allY = [];
    let totalSse = 0;
    for (const c of binding) {
      const C = c.concNm * 1e-9;
      const kobs = best.kon * C + koff;
      const req = best.rmax * ((best.kon * C) / kobs);
      const rd = req * (1 - Math.exp(-kobs * tdRel));
      const fitPoints = c.pts.map((p) => {
        const dt = p.x - t0;
        const y = dt < 0 ? 0 : (p.x <= td ? req * (1 - Math.exp(-kobs * dt)) : rd * Math.exp(-koff * (p.x - td)));
        return { x: p.x, y };
      });
      const meanY = c.pts.reduce((a, p) => a + p.y, 0) / c.pts.length;
      const sst = c.pts.reduce((a, p) => a + (p.y - meanY) ** 2, 0);
      const sse = c.pts.reduce((a, p, i) => a + (p.y - fitPoints[i].y) ** 2, 0);
      const r2 = sst > 0 ? Math.max(0, 1 - sse / sst) : 0;
      fitMap.set(c.id, { points: fitPoints, r2 });
      for (const p of c.pts) allY.push(p.y);
      totalSse += sse;
    }

    const gMean = allY.reduce((a, y) => a + y, 0) / allY.length;
    const gSst = allY.reduce((a, y) => a + (y - gMean) ** 2, 0);
    const globalR2 = gSst > 0 ? Math.max(0, 1 - totalSse / gSst) : 0;
    const kdNm = (koff / best.kon) * 1e9;
    return { kon: best.kon, koff, kdNm, rmax: best.rmax, globalR2, fitMap };
  }

  root.BliProcessing = Object.freeze({
    PALETTES,
    paletteColour,
    parseConcNm,
    processSeries,
    summarizeSeries,
    estimateLangmuir1to1,
  });
})(typeof window === "object" ? window : globalThis);
