// رسوم بيانية SVG خفيفة بدون مكتبات (تعمل دون إنترنت)
import { fmt } from './util.js';
const W = 340, PADL = 38, PADR = 10, PADT = 12, PADB = 26;
const niceStep = v => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; };
const nice = max => niceStep(max / 4) * 4;
const COL = ['#2f6b3a', '#e0a526', '#2d6a8f', '#c0392b', '#7a5230'];

function frame(h, ymax, yFmt = v => fmt(v, v < 10 && v % 1 ? 1 : 0)) {
  let g = '';
  for (let i = 0; i <= 4; i++) {
    const y = PADT + ((h - PADT - PADB) * i) / 4; const v = ymax * (1 - i / 4);
    g += `<line x1="${PADL}" x2="${W - PADR}" y1="${y}" y2="${y}" class="grid"/><text x="${PADL - 5}" y="${y + 3}" class="ax" text-anchor="end">${yFmt(v)}</text>`;
  }
  return g;
}
const empty = h => `<div class="muted center" style="padding:28px 0">لا توجد بيانات كافية للرسم بعد</div>`;

export function lineChart({ labels = [], series, height = 170, yFmt, ymax }) {
  const n = labels.length; if (!n || !series.some(s => s.values.some(v => v > 0))) return empty();
  const max = ymax || nice(Math.max(...series.flatMap(s => s.values), 0)); const h = height; const iw = W - PADL - PADR, ih = h - PADT - PADB;
  const X = i => PADL + (n === 1 ? iw / 2 : (iw * i) / (n - 1)), Y = v => PADT + ih - (v / max) * ih;
  let svg = frame(h, max, yFmt);
  const step = Math.ceil(n / 6);
  labels.forEach((l, i) => { if (i % step === 0 || i === n - 1) svg += `<text x="${X(i)}" y="${h - 8}" class="ax" text-anchor="middle">${l}</text>`; });
  series.forEach((s, k) => {
    const c = s.color || COL[k % COL.length];
    const pts = s.values.map((v, i) => `${X(i)},${Y(v)}`).join(' ');
    svg += `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
    if (n <= 16 && !s.dash) s.values.forEach((v, i) => { svg += `<circle cx="${X(i)}" cy="${Y(v)}" r="3" fill="${c}"/>`; });
  });
  return wrap(svg, h, series);
}

export function barChart({ labels, values, color = COL[0], height = 170, yFmt }) {
  return groupedBars({ labels, series: [{ values, color }], height, yFmt, legend: false });
}
export function groupedBars({ labels, series, height = 170, yFmt, legend = true }) {
  const n = labels.length; if (!n || !series.some(s => s.values.some(v => v > 0))) return empty();
  const max = nice(Math.max(...series.flatMap(s => s.values), 0)); const h = height; const iw = W - PADL - PADR, ih = h - PADT - PADB;
  const slot = iw / n, bw = Math.min(26, (slot * 0.8) / series.length);
  let svg = frame(h, max, yFmt); const step = Math.ceil(n / 8);
  labels.forEach((l, i) => {
    const cx = PADL + slot * i + slot / 2;
    series.forEach((s, k) => {
      const v = s.values[i] || 0; const bh = (v / max) * ih; const x = cx - (bw * series.length) / 2 + k * bw;
      svg += `<rect x="${x}" y="${PADT + ih - bh}" width="${bw - 1.5}" height="${Math.max(bh, 0)}" rx="2" fill="${s.color || COL[k % COL.length]}"/>`;
    });
    if (i % step === 0 || i === n - 1) svg += `<text x="${cx}" y="${h - 8}" class="ax" text-anchor="middle">${l}</text>`;
  });
  return wrap(svg, h, legend ? series : []);
}

// مخطط س/ص (للوزن مقابل العمر)
export function xyChart({ series, height = 200, xLabel = 'العمر (يوم)', yFmt }) {
  const pts = series.flatMap(s => s.points); if (!pts.length) return empty();
  const xmax = Math.max(...pts.map(p => p[0]), 1), ymax = nice(Math.max(...pts.map(p => p[1]), 1)); const h = height; const iw = W - PADL - PADR, ih = h - PADT - PADB;
  const X = v => PADL + (v / xmax) * iw, Y = v => PADT + ih - (v / ymax) * ih;
  let svg = frame(h, ymax, yFmt || (v => fmt(v)));
  for (let i = 0; i <= 4; i++) svg += `<text x="${X((xmax * i) / 4)}" y="${h - 8}" class="ax" text-anchor="middle">${fmt((xmax * i) / 4)}</text>`;
  svg += `<text x="${W - PADR}" y="${PADT - 2}" class="ax" text-anchor="end">${xLabel}</text>`;
  series.forEach((s, k) => {
    const c = s.color || COL[k % COL.length]; const sorted = s.points.slice().sort((a, b) => a[0] - b[0]);
    svg += `<polyline points="${sorted.map(p => `${X(p[0])},${Y(p[1])}`).join(' ')}" fill="none" stroke="${c}" stroke-width="2.4" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
    if (!s.dash) sorted.forEach(p => { svg += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="3.2" fill="${c}"/>`; });
  });
  return wrap(svg, h, series);
}

function wrap(svg, h, series) {
  const lg = series.filter(s => s.name).map((s, k) => `<span><i style="background:${s.color || COL[k % COL.length]}"></i>${s.name}</span>`).join('');
  return `<div class="chart"><svg viewBox="0 0 ${W} ${h}" role="img" dir="ltr">${svg}</svg>${lg ? `<div class="legend">${lg}</div>` : ''}</div>`;
}

export function progress(pct, cls = '') {
  const p = Math.max(0, Math.min(100, pct || 0));
  return `<div class="bar ${cls}"><i style="width:${p}%"></i></div>`;
}
