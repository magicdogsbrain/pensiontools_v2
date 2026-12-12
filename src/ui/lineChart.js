/**
 * Two small inline SVG charts for the stress test result and "From here" (7.13.0), in the page's own chart style (the
 * same frame, grid, colours and hover points as index.html fanChartSvg: theme-aware, a hover point carries data-tip for
 * the page's tip). Pure: strings only.
 *
 *   lineChartSvg(series, { max, pct, valueFmt, tip, xLabel })   one line with a light area under it (October's chart,
 *                                                                restored for "Chance your plan is still going")
 *   barChartSvg(counts, { xLabel, tip, marks })                  one bar per year (how many futures first fell short in
 *                                                                that year); `marks` labels chosen years (the earliest,
 *                                                                the middle) with a dashed line and a word, so nothing
 *                                                                is read from colour alone
 */
const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function svgFrame(inner, w, h, label = '') {
  // width:100% + viewBox → the chart fills its tile and scales with the display
  return '<svg class="ichart" viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:auto;overflow:visible;display:block" role="img"' + (label ? ' aria-label="' + attr(label) + '"' : '') + '>' + inner + '</svg>';
}

const pounds = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');

/** One line from point 0 to point n − 1, with its area shaded; a percentage chart runs 0 to 100. '' with fewer than two points. */
export function lineChartSvg(series, { max = null, pct = false, valueFmt = pounds, tip = null, xLabel = (i) => 'Year ' + i, label = '' } = {}) {
  const w = 660, h = 200, padL = 56, padR = 14, padT = 14, padB = 26, n = Array.isArray(series) ? series.length : 0;
  if (n < 2) return '';
  const maxY = max != null ? max : (pct ? 100 : Math.max(1, ...series));
  const x = (i) => padL + (i / (n - 1)) * (w - padL - padR);
  const y = (v) => (h - padB) - (Math.max(0, Math.min(pct ? 100 : Infinity, +v || 0)) / maxY) * (h - padT - padB);
  const pts = series.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ');
  const area = padL + ',' + (h - padB).toFixed(1) + ' ' + pts + ' ' + x(n - 1).toFixed(1) + ',' + (h - padB).toFixed(1);
  const yTicks = pct ? [0, 50, 100] : [0, maxY / 2, maxY];
  const xTicks = [0, Math.floor((n - 1) / 2), n - 1];
  const tipOf = tip || ((v, i) => xLabel(i) + ': ' + valueFmt(v));
  return svgFrame(
    yTicks.map((t) => '<line x1="' + padL + '" y1="' + y(t).toFixed(1) + '" x2="' + (w - padR) + '" y2="' + y(t).toFixed(1) + '" stroke="var(--border,#8883)" opacity=".45"/><text x="' + (padL - 6) + '" y="' + (y(t) + 3).toFixed(1) + '" text-anchor="end" font-size="10" fill="var(--text-muted,#999)">' + attr(pct ? Math.round(t) + '%' : valueFmt(t)) + '</text>').join('')
    + '<polygon points="' + area + '" fill="rgba(96,165,250,.13)"/><polyline points="' + pts + '" fill="none" stroke="#60a5fa" stroke-width="2.5"/>'
    + series.map((v, i) => '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="8" fill="transparent" data-tip="' + attr(tipOf(v, i)) + '"></circle>').join('')
    // the last point's figure written beside it: the chart says its own end, not only by its height
    + '<text x="' + (x(n - 1) - 4).toFixed(1) + '" y="' + (y(series[n - 1]) - 6).toFixed(1) + '" text-anchor="end" font-size="11" font-weight="700" fill="var(--text,#ddd)">' + attr(valueFmt(series[n - 1])) + '</text>'
    + xTicks.map((i) => '<text x="' + x(i).toFixed(1) + '" y="' + (h - 8) + '" text-anchor="' + (i === n - 1 ? 'end' : i === 0 ? 'start' : 'middle') + '" font-size="10" fill="var(--text-muted,#999)">' + attr(xLabel(i)) + '</text>').join(''),
    w, h, label);
}

/**
 * (7.14.0, the Review) Several lines on one frame: `lines` [{ values, word, dash }]. Each line is told apart by its dash and
 * the word written at its end, never by colour alone. '' with fewer than two points.
 */
export function linesChartSvg(lines, { valueFmt = pounds, xLabel = (i) => 'Year ' + i, label = '', tip = null } = {}) {
  const L = (Array.isArray(lines) ? lines : []).filter((l) => l && Array.isArray(l.values) && l.values.length >= 2);
  if (!L.length) return '';
  const w = 660, h = 220, padL = 60, padR = 120, padT = 14, padB = 26;
  const n = Math.max(...L.map((l) => l.values.length));
  // the scale's top is a round figure above the highest point, so no axis figure reads as a line's own (the figures are the
  // sentence's: the lines are named in words only, fix round 7.14.0)
  const top = Math.max(1, ...L.flatMap((l) => l.values.map((v) => +v || 0)));
  const half = Math.pow(10, Math.floor(Math.log10(top))) / 2;
  const maxY = Math.ceil(top / half) * half;
  const x = (i) => padL + (i / (n - 1)) * (w - padL - padR);
  const y = (v) => (h - padB) - (Math.max(0, +v || 0) / maxY) * (h - padT - padB);
  const yTicks = [0, maxY / 2, maxY];
  const xTicks = [0, Math.floor((n - 1) / 2), n - 1];
  // the end words, kept apart when two lines end close together
  const ends = L.map((l) => ({ l, yy: y(l.values[l.values.length - 1]) })).sort((a, b) => a.yy - b.yy);
  for (let k = 1; k < ends.length; k++) if (ends[k].yy - ends[k - 1].yy < 12) ends[k].yy = ends[k - 1].yy + 12;
  return svgFrame(
    yTicks.map((t) => '<line x1="' + padL + '" y1="' + y(t).toFixed(1) + '" x2="' + (w - padR) + '" y2="' + y(t).toFixed(1) + '" stroke="var(--border,#8883)" opacity=".45"/><text x="' + (padL - 6) + '" y="' + (y(t) + 3).toFixed(1) + '" text-anchor="end" font-size="10" fill="var(--text-muted,#999)">' + attr(valueFmt(t)) + '</text>').join('')
    + L.map((l) => '<polyline points="' + l.values.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ') + '" fill="none" stroke="var(--text,#ddd)" stroke-width="' + (l.dash ? 1.6 : 2.6) + '"' + (l.dash ? ' stroke-dasharray="' + attr(l.dash) + '"' : '') + '/>'
      + l.values.map((v, i) => '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="6" fill="transparent" data-tip="' + attr(tip ? tip(v, i, l) : l.word + ', ' + xLabel(i) + ': ' + valueFmt(v)) + '"></circle>').join('')).join('')
    + ends.map((e) => '<text x="' + (w - padR + 6) + '" y="' + (e.yy + 3).toFixed(1) + '" font-size="10.5" fill="var(--text,#ddd)">' + attr(e.l.word) + '</text>').join('')
    + xTicks.map((i) => '<text x="' + x(i).toFixed(1) + '" y="' + (h - 8) + '" text-anchor="' + (i === n - 1 ? 'end' : i === 0 ? 'start' : 'middle') + '" font-size="10" fill="var(--text-muted,#999)">' + attr(xLabel(i)) + '</text>').join(''),
    w, h, label);
}

/**
 * One bar per year. Bars are one colour; the years named in `marks` ({ at, word }) carry a dashed line and their word
 * above the chart, so the earliest and the middle are read from words and shapes, never from a colour.
 */
export function barChartSvg(counts, { xLabel = (i) => 'Year ' + i, tip = null, marks = [], label = '' } = {}) {
  const w = 660, h = 210, padL = 40, padR = 14, padT = 30, padB = 26, n = Array.isArray(counts) ? counts.length : 0;
  if (n < 1) return '';
  const maxY = Math.max(1, ...counts);
  const slot = (w - padL - padR) / n;
  const x = (i) => padL + i * slot;
  const y = (v) => (h - padB) - ((+v || 0) / maxY) * (h - padT - padB);
  const tipOf = tip || ((v, i) => xLabel(i) + ': ' + v);
  const yTicks = [0, Math.round(maxY / 2), maxY].filter((t, i, a) => a.indexOf(t) === i);
  const xTicks = [0, Math.floor((n - 1) / 2), n - 1].filter((t, i, a) => a.indexOf(t) === i);
  return svgFrame(
    yTicks.map((t) => '<line x1="' + padL + '" y1="' + y(t).toFixed(1) + '" x2="' + (w - padR) + '" y2="' + y(t).toFixed(1) + '" stroke="var(--border,#8883)" opacity=".45"/><text x="' + (padL - 6) + '" y="' + (y(t) + 3).toFixed(1) + '" text-anchor="end" font-size="10" fill="var(--text-muted,#999)">' + t + '</text>').join('')
    + counts.map((v, i) => (v > 0 ? '<rect x="' + (x(i) + slot * 0.15).toFixed(1) + '" y="' + y(v).toFixed(1) + '" width="' + (slot * 0.7).toFixed(1) + '" height="' + ((h - padB) - y(v)).toFixed(1) + '" fill="#60a5fa" opacity=".85"></rect>' : '')
      + '<rect x="' + x(i).toFixed(1) + '" y="' + padT + '" width="' + slot.toFixed(1) + '" height="' + (h - padT - padB) + '" fill="transparent" data-tip="' + attr(tipOf(v, i)) + '"></rect>').join('')
    + marks.filter((m) => m && m.at != null && m.at >= 0 && m.at < n).map((m, k) => {
      const cx = (x(m.at) + slot / 2).toFixed(1);
      return '<line x1="' + cx + '" y1="' + (padT - 4) + '" x2="' + cx + '" y2="' + (h - padB) + '" stroke="var(--text,#ddd)" stroke-dasharray="3 3" opacity=".7"/>'
        + '<text x="' + cx + '" y="' + (padT - 8 - k * 11) + '" text-anchor="middle" font-size="10" fill="var(--text,#ddd)">' + attr(m.word) + '</text>';
    }).join('')
    + xTicks.map((i) => '<text x="' + (x(i) + slot / 2).toFixed(1) + '" y="' + (h - 8) + '" text-anchor="' + (i === n - 1 ? 'end' : i === 0 ? 'start' : 'middle') + '" font-size="10" fill="var(--text-muted,#999)">' + attr(xLabel(i)) + '</text>').join(''),
    w, h, label);
}
