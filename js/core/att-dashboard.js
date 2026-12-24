(function (w) {
  'use strict';

  const HR = w.HR;
  const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const TREND_STATE = {}; // containerId -> selected monthKey

  function r2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function fmtNum(n) {
    return Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 1 });
  }

  function fmtInr(n) {
    if (HR.rateAdvance?.fmtInr) return HR.rateAdvance.fmtInr(n);
    const num = Number(n) || 0;
    return (num < 0 ? '-' : '') + '\u20B9' + Math.abs(num).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  function fmtInrDec(n) {
    if (HR.rateAdvance?.fmtInrDec) return HR.rateAdvance.fmtInrDec(n);
    const num = Number(n) || 0;
    return (num < 0 ? '-' : '') + '\u20B9' + Math.abs(num).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function calcEst(present, otHrs, rate, supAdv, hoAdv, byMonth) {
    if (HR.rateAdvance?.calcEstimate) {
      return HR.rateAdvance.calcEstimate(present, otHrs, rate, supAdv, hoAdv, byMonth);
    }
    const p = Number(present) || 0;
    const ot = Number(otHrs) || 0;
    const r = Number(rate) || 0;
    const sa = Number(supAdv) || 0;
    const ha = Number(hoAdv) || 0;
    const hasRate = r > 0;
    const otDays = ot > 0 ? r2(ot / 12) : 0;
    const otRateHr = hasRate ? r2(r / 12) : 0;
    const basicAmt = hasRate ? Math.round(p * r) : 0;
    const otAmt = hasRate && ot > 0 ? Math.round((ot / 12) * r) : 0;
    const grossAmt = basicAmt + otAmt;
    let pfBase = 0, pfAmt = 0, ptAmt = 0, statMonths = 0;
    if (hasRate) {
      const mEntries = byMonth && typeof byMonth === 'object' ? Object.values(byMonth).filter(Boolean) : [];
      const list = mEntries.length ? mEntries : [{ p, ot }];
      list.forEach((rec) => {
        const mp = Number(rec.sum?.p ?? rec.p) || 0;
        const mot = Number(rec.sum?.ot ?? rec.ot) || 0;
        const mb = Math.round(mp * r);
        const mg = mb + (mot > 0 ? Math.round((mot / 12) * r) : 0);
        if (mb > 0 || mg > 0) statMonths++;
        const pb = mb > 0 ? Math.min(mb, 25000) : 0;
        pfBase += Math.round(pb);
        pfAmt += pb > 0 ? Math.round(pb * 0.12) : 0;
        ptAmt += mg >= 12000 ? 200 : 0;
      });
    }
    const totalStatDed = pfAmt + ptAmt;
    const totalAdv = Math.round(sa + ha);
    const totalDed = totalStatDed + totalAdv;
    const netAmt = grossAmt - totalDed;
    return { present: r2(p), otHrs: r2(ot), otDays, rate: r, otRateHr, hasRate, basicAmt, otAmt, grossAmt, pfBase, pfAmt, ptAmt, statMonths, totalStatDed, supAdv: Math.round(sa), hoAdv: Math.round(ha), totalAdv, totalDed, netAmt };
  }

  function buildEstimateCard(est, opts) {
    if (!est) return '';
    const {
      foodPh = 0,
      foodF = 0,
      hoCount = 0,
      dupTip = '',
      isDuplicate = false,
      title = 'Salary Estimation Breakdown',
      subtitle = 'Basic = Present × Rate · 12 hrs OT = 1 Present · PF 12% (cap ₹25k/mo) · PT ₹200 (Gross ≥ ₹12k/mo)'
    } = opts || {};
    const foodTotal = (Number(foodPh) || 0) + (Number(foodF) || 0);
    const isNeg = est.netAmt < 0;
    const rateTxt = est.hasRate ? fmtInr(est.rate) : 'No Rate';
    const otSub = est.hasRate
      ? `${fmtNum(est.otHrs)}h ÷ 12 = ${fmtNum(est.otDays)}d (${fmtInrDec(est.otRateHr)}/hr)`
      : `${fmtNum(est.otHrs)}h ÷ 12 = ${fmtNum(est.otDays)}d · No Rate`;
    const pfSub = est.hasRate
      ? `12% of ${fmtInr(est.pfBase)}${est.statMonths > 1 ? ` (${est.statMonths} mo)` : ' (cap ₹25k)'}`
      : '12% of Basic';
    const ptSub = est.hasRate
      ? (est.ptAmt > 0 ? `Gujarat slab (≥ ₹12k/mo)` : 'Gross < ₹12k/mo')
      : 'Gujarat slab';

    return `
      <section class="cd est-card" aria-label="Salary estimation calculation breakdown">
        <div class="est-hd">
          <div>
            <h4>${HR.E(title)}</h4>
            <small>${HR.E(subtitle)}</small>
          </div>
          <div class="est-food-sep" title="Fooding is tracked in days only. No rupee amount is added or deducted.">
            <span class="est-food-dot">F</span>
            <span>Fooding: <b>${HR.N(foodTotal)} ${foodTotal === 1 ? 'day' : 'days'}</b> <small>(P/H: ${HR.N(foodPh)} &middot; F: ${HR.N(foodF)} &middot; Days only)</small></span>
          </div>
        </div>
        <div class="est-strip">
          <div class="est-item">
            <span class="est-lbl">Basic Amount</span>
            <b class="est-val">${est.hasRate ? fmtInr(est.basicAmt) : '&mdash;'}</b>
            <small class="est-sub">${fmtNum(est.present)} P &times; ${HR.E(rateTxt)}</small>
          </div>
          <span class="est-op">+</span>
          <div class="est-item ot">
            <span class="est-lbl">OT Amount</span>
            <b class="est-val">${est.hasRate ? fmtInr(est.otAmt) : '&mdash;'}</b>
            <small class="est-sub">${HR.E(otSub)}</small>
          </div>
          <span class="est-op">=</span>
          <div class="est-item gross">
            <span class="est-lbl">Gross Est.</span>
            <b class="est-val">${est.hasRate ? fmtInr(est.grossAmt) : '&mdash;'}</b>
            <small class="est-sub">Basic + OT</small>
          </div>
          <span class="est-op minus">&minus;</span>
          <div class="est-item ded">
            <span class="est-lbl">PF (12%)</span>
            <b class="est-val">${est.hasRate ? fmtInr(est.pfAmt) : '&mdash;'}</b>
            <small class="est-sub">${HR.E(pfSub)}</small>
          </div>
          <span class="est-op minus">&minus;</span>
          <div class="est-item ded">
            <span class="est-lbl">PT (Prof. Tax)</span>
            <b class="est-val">${est.hasRate ? fmtInr(est.ptAmt) : '&mdash;'}</b>
            <small class="est-sub">${HR.E(ptSub)}</small>
          </div>
          <span class="est-op minus">&minus;</span>
          <div class="est-item ded${isDuplicate ? ' is-dup' : ''}"${dupTip ? ` title="${HR.E(dupTip)}"` : ''}>
            <span class="est-lbl">Supplier Adv.${isDuplicate ? ' *' : ''}</span>
            <b class="est-val">${est.supAdv > 0 ? fmtInr(est.supAdv) : fmtInr(0)}</b>
            <small class="est-sub">Rate/Adv Sheet</small>
          </div>
          <span class="est-op minus">&minus;</span>
          <div class="est-item ded">
            <span class="est-lbl">HO Advance</span>
            <b class="est-val">${est.hoAdv > 0 ? fmtInr(est.hoAdv) : fmtInr(0)}</b>
            <small class="est-sub">${hoCount > 0 ? `${hoCount} txn${hoCount === 1 ? '' : 's'} · Profile 360` : 'Profile 360 Sheet'}</small>
          </div>
          <span class="est-op">=</span>
          <div class="est-item net${isNeg ? ' is-neg' : ''}">
            <span class="est-lbl">${isNeg ? 'Recovery / Balance' : 'Net Est. Payable'}</span>
            <b class="est-val">${fmtInr(est.netAmt)}</b>
            <small class="est-sub">Gross &minus; Total Ded (${fmtInr(est.totalDed)})</small>
          </div>
        </div>
      </section>
    `;
  }

  function fmtCompact(n) {
    const num = Number(n) || 0;
    if (num >= 10000000) return (num / 10000000).toFixed(2) + ' Cr';
    if (num >= 100000) return (num / 100000).toFixed(2) + ' L';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'k';
    return String(Math.round(num));
  }

  // Crisp pure SVG icons (16x16)
  const IC = {
    users: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    cal: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 16 2 2 4-4"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/></svg>',
    utensil: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>',
    wallet: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg>',
    coins: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/></svg>'
  };

  function buildDonutSvg(segments, total, centerSub) {
    const size = 168;
    const stroke = 20;
    const radius = (size - stroke) / 2;
    const circ = 2 * Math.PI * radius;
    const safeTotal = total > 0 ? total : 1;

    let offset = 0;
    const arcs = segments
      .filter((s) => s.value > 0)
      .map((s) => {
        const frac = s.value / safeTotal;
        const len = Math.max(0, frac * circ);
        const dash = `${len.toFixed(2)} ${(circ - len).toFixed(2)}`;
        const rot = -90 + (offset / safeTotal) * 360;
        offset += s.value;
        const pct = total > 0 ? ((s.value / total) * 100).toFixed(1) : '0.0';
        return `<circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="${s.color}" stroke-width="${stroke}" stroke-dasharray="${dash}" transform="rotate(${rot.toFixed(2)} ${size / 2} ${size / 2})" class="adx-arc"><title>${HR.E(s.label)}: ${fmtNum(s.value)} (${pct}%)</title></circle>`;
      }).join('');

    return `
      <svg viewBox="0 0 ${size} ${size}" class="adx-donut-svg" role="img" aria-label="Attendance composition chart">
        <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="var(--ln)" stroke-width="${stroke}" opacity="0.45"/>
        ${arcs}
        <text x="${size / 2}" y="${size / 2 - 4}" text-anchor="middle" class="adx-donut-val">${fmtCompact(total)}</text>
        <text x="${size / 2}" y="${size / 2 + 14}" text-anchor="middle" class="adx-donut-sub">${HR.E(centerSub)}</text>
      </svg>
    `;
  }

  function buildDailyTrendSvg(monthData) {
    const dim = monthData.daysInMonth || 30;
    const emps = monthData.employees || [];
    const daily = [];
    let maxP = 0;
    let peakDay = 1;
    let sumP = 0;
    let activeDays = 0;

    for (let d = 1; d <= dim; d++) {
      let p = 0, ph = 0, ot = 0;
      for (const e of emps) {
        const rawC = e.days?.[d];
        if (rawC) {
          if (rawC === 'P' || rawC === 'PP') p += 1;
          else if (rawC === 'H/D' || rawC === 'HD') p += 0.5;
          else if (rawC === 'P/H' || rawC === 'H') ph += 1;
          else {
            const c = String(rawC).trim().toUpperCase();
            if (c === 'P' || c === 'PP') p += 1;
            else if (c === 'H/D' || c === 'HD') p += 0.5;
            else if (c === 'P/H' || c === 'H') ph += 1;
          }
        }
        const ov = e.ot?.[d];
        if (ov > 0) ot += +ov;
      }
      const isSun = new Date(monthData.year, monthData.monthIdx, d).getDay() === 0;
      daily.push({ d, p: r2(p), ph, ot: r2(ot), isSun });
      if (p + ph > maxP) { maxP = p + ph; peakDay = d; }
      if (p > 0) { sumP += p; activeDays++; }
    }

    const avgP = activeDays ? Math.round(sumP / activeDays) : 0;
    const W = 620, H = 176, padL = 34, padR = 8, padT = 14, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const yMax = Math.max(4, Math.ceil((maxP || 4) * 1.12));
    const slotW = plotW / dim;
    const barW = Math.max(4, Math.min(14, slotW * 0.66));

    // Horizontal grid lines (0, 50%, 100%)
    const grid = [0, 0.5, 1].map((t) => {
      const val = Math.round(yMax * t);
      const y = padT + plotH - t * plotH;
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--ln)" stroke-width="1" stroke-dasharray="${t === 0 ? '' : '3 3'}" opacity="0.65"/>
        <text x="${padL - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end" class="adx-axis-lbl">${fmtCompact(val)}</text>
      `;
    }).join('');

    const bars = daily.map((row, idx) => {
      const cx = padL + idx * slotW + slotW / 2;
      const x = cx - barW / 2;
      const pH = (row.p / yMax) * plotH;
      const phH = (row.ph / yMax) * plotH;
      const yP = padT + plotH - pH;
      const yPh = yP - phH;
      const wd = WEEKDAYS[new Date(monthData.year, monthData.monthIdx, row.d).getDay()];
      const tip = `${String(row.d).padStart(2, '0')} ${SHORT_MONTHS[monthData.monthIdx]} (${wd}) — Present: ${fmtNum(row.p)}, Fooding (P/H): ${row.ph}, OT: ${fmtNum(row.ot)}h`;
      const showLbl = dim <= 15 || row.d === 1 || row.d === dim || row.d % 5 === 0;
      const fillP = row.isSun ? '#64748b' : '#2563eb';
      return `
        <g class="adx-bar-g">
          <title>${HR.E(tip)}</title>
          <rect x="${(cx - slotW / 2).toFixed(1)}" y="${padT}" width="${slotW.toFixed(1)}" height="${plotH}" fill="transparent"/>
          ${row.p > 0 ? `<rect x="${x.toFixed(1)}" y="${yP.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, pH).toFixed(1)}" rx="2" fill="${fillP}" opacity="0.9"/>` : ''}
          ${row.ph > 0 ? `<rect x="${x.toFixed(1)}" y="${Math.max(padT, yPh).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, phH).toFixed(1)}" rx="1.5" fill="#ea580c" opacity="0.9"/>` : ''}
          ${showLbl ? `<text x="${cx.toFixed(1)}" y="${H - 7}" text-anchor="middle" class="adx-axis-lbl${row.isSun ? ' is-sun' : ''}">${row.d}</text>` : ''}
        </g>
      `;
    }).join('');

    return {
      avgP, peakDay, maxP: r2(maxP),
      svg: `
        <svg viewBox="0 0 ${W} ${H}" class="adx-trend-svg" role="img" aria-label="Daily manpower deployment chart">
          ${grid}
          ${bars}
        </svg>
      `
    };
  }

  function buildMonthCompareHtml(monthRows) {
    if (monthRows.length < 2) return '';
    const metrics = [
      { key: 'active', label: 'Active Workers', unit: '' },
      { key: 'p', label: 'Mandays (P)', unit: '' },
      { key: 'ot', label: 'OT Hours', unit: 'h' },
      { key: 'foodTotal', label: 'Fooding (P/H+F)', unit: '' }
    ];
    const palette = ['#2563eb', '#0d9488', '#7c3aed', '#ea580c'];

    return `
      <div class="adx-mom-grid">
        ${metrics.map((mt) => {
          const maxV = Math.max(1, ...monthRows.map((mr) => Number(mr[mt.key]) || 0));
          return `
            <div class="adx-mom-item">
              <div class="adx-mom-lbl">${HR.E(mt.label)}</div>
              <div class="adx-mom-bars">
                ${monthRows.map((mr, i) => {
                  const val = Number(mr[mt.key]) || 0;
                  const pct = Math.max(val > 0 ? 4 : 0, (val / maxV) * 100);
                  return `
                    <div class="adx-mom-row">
                      <span class="adx-mom-m">${HR.E(mr.shortLabel)}</span>
                      <div class="adx-mom-track"><i style="width:${pct.toFixed(1)}%;background:${palette[i % palette.length]}"></i></div>
                      <b>${fmtNum(val)}${mt.unit}</b>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function render(container, opts) {
    if (!container) return;
    const {
      monthKeys = [],
      monthsMap = {},
      list = [],
      getRateAdv = () => null,
      hasRateAdv = false,
      getHoAdv = () => ({ total: 0, count: 0 }),
      hasHoAdv = false,
      mode = 'calendar',
      getMonthEditCount = () => 0,
      getEmpEditCountInMonth = () => 0,
      totalEditedCells = 0,
      editedManCount = 0,
      selectedSup = '__ALL__',
      onSelectSup = null,
      supKeyFn = (s) => String(s || '').trim() || '(No Supplier)',
      hasActivityFn = () => false,
      empKeyFn = (e) => e.ep || e.name,
      query = ''
    } = opts || {};

    const isSearching = String(query || '').trim().length > 0;
    // Hide cleanly when no sheets loaded OR user is searching! (0ms early exit while typing)
    if (!monthKeys.length || isSearching) {
      if (!container.hidden) container.hidden = true;
      return;
    }

    container.hidden = false;

    const cid = container.id || 'default';
    if (!TREND_STATE[cid] || !monthsMap[TREND_STATE[cid]]) {
      TREND_STATE[cid] = monthKeys[monthKeys.length - 1];
    }
    const trendMk = TREND_STATE[cid];
    const seenHoIds = new Set(); // Guarantees zero double-counting of any HO Advance row!
    const hoMeta = HR.employee360?.getHoAdvanceMeta?.() || { totalAmount: 0, rowCount: 0, sheetCount: 0 };

    let totalMandays = 0, totalPaid = 0, totalOt = 0;
    let totalFoodPh = 0, totalFoodF = 0, totalWo = 0, totalAb = 0, totalLv = 0;
    let activeCount = 0, otManCount = 0, foodManCount = 0;
    let ratedCount = 0, rateSum = 0, advManCount = 0, hoAdvManCount = 0;
    let totalBasic = 0, totalOtAmt = 0, totalGross = 0, totalPf = 0, totalPt = 0, totalAdv = 0, totalHoAdv = 0, totalNet = 0, dupCount = 0;

    const supMap = new Map();

    list.forEach((emp) => {
      const sKey = supKeyFn(emp.sup);
      if (!supMap.has(sKey)) {
        supMap.set(sKey, {
          sup: sKey, count: 0, active: 0, edited: 0,
          p: 0, paid: 0, ot: 0, ph: 0, f: 0, foodTotal: 0,
          wo: 0, lv: 0, ab: 0,
          rated: 0, basic: 0, otAmt: 0, gross: 0, pf: 0, pt: 0, adv: 0, hoAdv: 0, net: 0
        });
      }
      const sp = supMap.get(sKey);
      sp.count++;

      let empP = 0, empPaid = 0, empOt = 0, empPh = 0, empF = 0, empWo = 0, empAb = 0, empLv = 0;
      let empHasAct = false;
      monthKeys.forEach((mk) => {
        const rec = emp.byMonth?.[mk];
        if (!rec) return;
        if (hasActivityFn(rec)) empHasAct = true;
        empP += Number(rec.sum?.p) || 0;
        empPaid += Number(rec.sum?.paid) || 0;
        empOt += Number(rec.sum?.ot) || 0;
        empPh += Number(rec.sum?.ph) || 0;
        empF += Number(rec.f) || 0;
        empWo += Number(rec.sum?.wo) || 0;
        empAb += Number(rec.sum?.ab) || 0;
        empLv += Number(rec.sum?.lv) || 0;
      });

      const empFood = empPh + empF;
      if (empHasAct || empFood > 0 || empP > 0 || empOt > 0) { activeCount++; sp.active++; }
      if (emp.hasEdits) sp.edited++;
      if (empOt > 0) otManCount++;
      if (empFood > 0) foodManCount++;

      totalMandays += empP;
      totalPaid += empPaid;
      totalOt += empOt;
      totalFoodPh += empPh;
      totalFoodF += empF;
      totalWo += empWo;
      totalLv += empLv;
      totalAb += empAb;

      sp.p += empP;
      sp.paid += empPaid;
      sp.ot += empOt;
      sp.ph += empPh;
      sp.f += empF;
      sp.foodTotal += empFood;
      sp.wo += empWo;
      sp.lv += empLv;
      sp.ab += empAb;

      const ra = getRateAdv(emp);
      const ho = getHoAdv(emp, seenHoIds) || { total: 0, count: 0 };
      const empRate = (ra && ra.rate !== null && ra.rate > 0) ? ra.rate : 0;
      const empSupAdv = (ra && ra.adv !== null && ra.adv > 0) ? ra.adv : 0;
      const empHoAdv = Number(ho.total) > 0 ? Number(ho.total) : 0;
      const est = calcEst(empP, empOt, empRate, empSupAdv, empHoAdv, emp.byMonth);

      if (ra?.isDuplicate) dupCount++;
      if (empRate > 0) {
        ratedCount++;
        rateSum += empRate;
        sp.rated++;
      }
      if (empSupAdv > 0) advManCount++;
      if (empHoAdv > 0) hoAdvManCount++;

      totalBasic += est.basicAmt;
      totalOtAmt += est.otAmt;
      totalGross += est.grossAmt;
      totalPf += est.pfAmt;
      totalPt += est.ptAmt;
      totalAdv += est.supAdv;
      totalHoAdv += est.hoAdv;
      totalNet += est.netAmt;

      sp.basic += est.basicAmt;
      sp.otAmt += est.otAmt;
      sp.gross += est.grossAmt;
      sp.pf += est.pfAmt;
      sp.pt += est.ptAmt;
      sp.adv += est.supAdv;
      sp.hoAdv += est.hoAdv;
      sp.net += est.netAmt;
    });

    const totalFood = totalFoodPh + totalFoodF;
    const totalMan = list.length;
    const blankCount = Math.max(0, totalMan - activeCount);
    const activePct = totalMan ? Math.round((activeCount / totalMan) * 100) : 0;
    const entryPct = totalMan ? Math.round((editedManCount / totalMan) * 100) : 0;
    const avgRate = ratedCount ? Math.round(rateSum / ratedCount) : 0;
    const avgOtPerWorker = otManCount ? r2(totalOt / otManCount) : 0;
    const showMoney = hasRateAdv || hasHoAdv || ratedCount > 0 || advManCount > 0 || hoAdvManCount > 0;
    const totalOtDays = totalOt > 0 ? r2(totalOt / 12) : 0;
    const totalStatDed = totalPf + totalPt;
    const totalAllAdv = totalAdv + totalHoAdv;
    const totalAllDed = totalStatDed + totalAllAdv;
    const isReg = mode === 'register';

    const monthRows = monthKeys.map((mk) => {
      const m = monthsMap[mk];
      const emps = m.employees || [];
      let p = 0, paid = 0, ot = 0, ph = 0, f = 0, wo = 0, ab = 0, lv = 0, mActive = 0, mEdEmp = 0;
      emps.forEach((e) => {
        if (hasActivityFn(e)) mActive++;
        if (isReg && getEmpEditCountInMonth(m, empKeyFn(e)) > 0) mEdEmp++;
        p += Number(e.sum?.p) || 0;
        paid += Number(e.sum?.paid) || 0;
        ot += Number(e.sum?.ot) || 0;
        ph += Number(e.sum?.ph) || 0;
        f += Number(e.f) || 0;
        wo += Number(e.sum?.wo) || 0;
        ab += Number(e.sum?.ab) || 0;
        lv += Number(e.sum?.lv) || 0;
      });
      return {
        mk,
        label: `${SHORT_MONTHS[m.monthIdx]} ${m.year}`,
        shortLabel: `${SHORT_MONTHS[m.monthIdx]} ${String(m.year).slice(-2)}`,
        fileName: m.fileName,
        total: emps.length,
        active: mActive,
        edEmp: mEdEmp,
        edCells: isReg ? getMonthEditCount(m) : 0,
        p: r2(p), paid: r2(paid), ot: r2(ot),
        ph, f, foodTotal: ph + f, wo, lv, ab
      };
    });

    const supList = Array.from(supMap.values()).sort((a, b) => b.p - a.p || b.active - a.active || a.sup.localeCompare(b.sup));
    const topSups = supList.slice(0, 8);
    const maxSupP = Math.max(1, ...topSups.map((s) => s.p || s.foodTotal || 0));

    // Donut composition segments
    const donutSegs = [
      { label: 'Present (P)', value: r2(totalMandays), color: '#16a34a' },
      { label: 'Fooding (P/H + F)', value: totalFood, color: '#ea580c' },
      { label: 'Weekoff (W/OFF)', value: totalWo, color: '#64748b' },
      { label: 'Leave (L)', value: totalLv, color: '#2563eb' },
      { label: 'Absent (AB)', value: totalAb, color: '#e11d48' }
    ];
    const donutTotal = donutSegs.reduce((s, x) => s + x.value, 0);
    const trendChart = buildDailyTrendSvg(monthsMap[trendMk]);
    const periodTag = monthRows.map((mr) => mr.shortLabel).join(' + ');

    container.innerHTML = `
      <div class="adx-shell">
        <div class="adx-head">
          <div class="adx-head-l">
            <h3>${monthKeys.length >= 2 ? 'Combined Attendance Dashboard' : 'Attendance Analytics Dashboard'}</h3>
            <p>${HR.E(periodTag)} &middot; ${monthKeys.length} payment sheet${monthKeys.length > 1 ? 's' : ''} &middot; ${supList.length} supplier${supList.length === 1 ? '' : 's'}</p>
          </div>
          <div class="adx-head-r">
            ${dupCount > 0 ? `<span class="adx-pill danger">${dupCount} Duplicate EP${dupCount === 1 ? '' : 's'}</span>` : ''}
            ${isReg && totalEditedCells > 0 ? `<span class="adx-pill amber">${HR.N(totalEditedCells)} Live Edits</span>` : ''}
            <span class="adx-pill info">Auto-hides while searching</span>
          </div>
        </div>

        <!-- Executive KPI Grid -->
        <div class="adx-kpi-grid">
          <div class="adx-kpi c-slate">
            <div class="adx-kpi-top"><span>Total Workforce</span><i class="adx-ico">${IC.users}</i></div>
            <b>${HR.N(totalMan)}</b>
            <small>${HR.N(activeCount)} active &middot; ${HR.N(blankCount)} blank</small>
          </div>

          <div class="adx-kpi c-green">
            <div class="adx-kpi-top"><span>Mandays (Present)</span><i class="adx-ico">${IC.cal}</i></div>
            <b>${HR.N(r2(totalMandays))}</b>
            <small>Total Paid Days: ${HR.N(r2(totalPaid))}</small>
          </div>

          <div class="adx-kpi c-blue">
            <div class="adx-kpi-top"><span>Overtime (OT)</span><i class="adx-ico">${IC.clock}</i></div>
            <b>${HR.N(r2(totalOt))}<span class="adx-unit"> hrs</span></b>
            <small>${HR.N(otManCount)} workers &middot; avg ${avgOtPerWorker}h</small>
          </div>

          <div class="adx-kpi c-violet">
            <div class="adx-kpi-top"><span>${isReg ? 'Entry Done' : 'Attendance Marked'}</span><i class="adx-ico">${IC.check}</i></div>
            <b>${HR.N(isReg ? editedManCount : activeCount)}<span class="adx-unit"> / ${HR.N(totalMan)}</span></b>
            <div class="adx-mini-bar"><i style="width:${isReg ? Math.min(100, entryPct) : activePct}%"></i></div>
            <small>${isReg ? `${HR.N(totalEditedCells)} cells edited &middot; ${activePct}% marked` : `${activePct}% workforce recorded`}</small>
          </div>

          <div class="adx-kpi c-orange">
            <div class="adx-kpi-top"><span>Fooding (P/H + F)</span><i class="adx-ico">${IC.utensil}</i></div>
            <b>${HR.N(totalFood)}<span class="adx-unit"> days</span></b>
            <small>P/H: ${HR.N(totalFoodPh)} &middot; F: ${HR.N(totalFoodF)} &middot; Days only</small>
          </div>

          ${showMoney ? `
            <div class="adx-kpi c-teal">
              <div class="adx-kpi-top"><span>Est. Net Payable</span><i class="adx-ico">${IC.wallet}</i></div>
              <b${totalNet < 0 ? ' class="est-neg-txt"' : ''}>${fmtInr(totalNet)}</b>
              <small>Gross ${fmtInr(totalGross)} &minus; Ded ${fmtInr(totalAllDed)}</small>
            </div>
            <div class="adx-kpi c-rose">
              <div class="adx-kpi-top"><span>PF &amp; PT Ded.</span><i class="adx-ico">${IC.coins}</i></div>
              <b>${fmtInr(totalStatDed)}</b>
              <small>PF ${fmtInr(totalPf)} &middot; PT ${fmtInr(totalPt)}</small>
            </div>
            <div class="adx-kpi c-rose">
              <div class="adx-kpi-top"><span>Supplier Advance</span><i class="adx-ico">${IC.coins}</i></div>
              <b>${fmtInr(totalAdv)}</b>
              <small>${HR.N(advManCount)} workers &middot; Rate/Adv Sheet</small>
            </div>
            ${(hasHoAdv || totalHoAdv > 0) ? `
            <div class="adx-kpi c-rose" title="Matched from Attendance: ${fmtInr(totalHoAdv)} | Total in uploaded HO Advance Sheet: ${fmtInr(hoMeta.totalAmount)} (${hoMeta.rowCount} rows)">
              <div class="adx-kpi-top"><span>HO Advance</span><i class="adx-ico">${IC.coins}</i></div>
              <b>${fmtInr(totalHoAdv)}</b>
              <small>${HR.N(hoAdvManCount)} workers${hoMeta.totalAmount > 0 && Math.abs(hoMeta.totalAmount - totalHoAdv) >= 1 ? ` &middot; Sheet ${fmtInr(hoMeta.totalAmount)}` : ' &middot; Profile 360'}</small>
            </div>
            ` : ''}
          ` : ''}
        </div>

        ${showMoney ? `
        <div class="adx-card est-dash-card">
          <div class="est-hd">
            <div>
              <h4>Combined Salary Estimation Formula</h4>
              <small>Basic = Present &times; Rate &middot; 12 hrs OT = 1 Present (${HR.N(totalOtDays)} OT days) &middot; PF 12% (cap ₹25k/mo) &middot; PT ₹200 (Gross &ge; ₹12k/mo)</small>
            </div>
            <div class="est-food-sep" title="Fooding is shown in days only — no rupee amount included in wages.">
              <span class="est-food-dot">F</span>
              <span>Fooding: <b>${HR.N(totalFood)} days</b> <small>(Days only &mdash; no amount)</small></span>
            </div>
          </div>
          <div class="est-strip">
            <div class="est-item">
              <span class="est-lbl">Basic (P &times; Rate)</span>
              <b class="est-val">${fmtInr(totalBasic)}</b>
              <small class="est-sub">${HR.N(r2(totalMandays))} Mandays (Avg ${fmtInr(avgRate)}/d)</small>
            </div>
            <span class="est-op">+</span>
            <div class="est-item ot">
              <span class="est-lbl">OT ((Hrs &divide; 12) &times; Rate)</span>
              <b class="est-val">${fmtInr(totalOtAmt)}</b>
              <small class="est-sub">${HR.N(r2(totalOt))} hrs = ${HR.N(totalOtDays)} days</small>
            </div>
            <span class="est-op">=</span>
            <div class="est-item gross">
              <span class="est-lbl">Gross Estimated</span>
              <b class="est-val">${fmtInr(totalGross)}</b>
              <small class="est-sub">Basic + OT</small>
            </div>
            <span class="est-op minus">&minus;</span>
            <div class="est-item ded">
              <span class="est-lbl">PF (12%)</span>
              <b class="est-val">${fmtInr(totalPf)}</b>
              <small class="est-sub">Cap ₹25k/mo Basic</small>
            </div>
            <span class="est-op minus">&minus;</span>
            <div class="est-item ded">
              <span class="est-lbl">PT (Prof. Tax)</span>
              <b class="est-val">${fmtInr(totalPt)}</b>
              <small class="est-sub">Gujarat slab (&ge; ₹12k/mo)</small>
            </div>
            <span class="est-op minus">&minus;</span>
            <div class="est-item ded">
              <span class="est-lbl">Supplier Advance</span>
              <b class="est-val">${fmtInr(totalAdv)}</b>
              <small class="est-sub">${HR.N(advManCount)} workers</small>
            </div>
            <span class="est-op minus">&minus;</span>
            <div class="est-item ded">
              <span class="est-lbl">HO Advance</span>
              <b class="est-val">${fmtInr(totalHoAdv)}</b>
              <small class="est-sub">${HR.N(hoAdvManCount)} workers</small>
            </div>
            <span class="est-op">=</span>
            <div class="est-item net${totalNet < 0 ? ' is-neg' : ''}">
              <span class="est-lbl">Est. Net Payable</span>
              <b class="est-val">${fmtInr(totalNet)}</b>
              <small class="est-sub">Total Ded: ${fmtInr(totalAllDed)}</small>
            </div>
          </div>
        </div>
        ` : ''}

        <!-- Graphical Analytics Row -->
        <div class="adx-chart-grid">
          <div class="adx-card">
            <div class="adx-card-hd">
              <div>
                <h4>Attendance Composition</h4>
                <small>Distribution of all recorded day entries</small>
              </div>
              <span class="adx-tag">Combined</span>
            </div>
            <div class="adx-donut-wrap">
              ${buildDonutSvg(donutSegs, donutTotal, 'Total Entries')}
              <div class="adx-legend">
                ${donutSegs.map((s) => {
                  const pct = donutTotal > 0 ? ((s.value / donutTotal) * 100).toFixed(1) : '0.0';
                  return `
                    <div class="adx-leg-row">
                      <span class="adx-dot" style="background:${s.color}"></span>
                      <span class="adx-leg-lbl">${HR.E(s.label)}</span>
                      <b>${HR.N(s.value)}</b>
                      <small>${pct}%</small>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>

          <div class="adx-card">
            <div class="adx-card-hd">
              <div>
                <h4>Daily Deployment Trend</h4>
                <small>Avg <b>${HR.N(trendChart.avgP)}</b>/day &middot; Peak <b>${HR.N(trendChart.maxP)}</b> on Day ${String(trendChart.peakDay).padStart(2, '0')}</small>
              </div>
              <div class="adx-seg" role="tablist">
                ${monthRows.map((mr) => `
                  <button type="button" class="adx-seg-btn${mr.mk === trendMk ? ' on' : ''}" data-adx-trend="${HR.E(mr.mk)}">${HR.E(mr.shortLabel)}</button>
                `).join('')}
              </div>
            </div>
            ${trendChart.svg}
            <div class="adx-trend-leg">
              <span><i style="background:#2563eb"></i> Present</span>
              <span><i style="background:#ea580c"></i> Fooding (P/H)</span>
              <span><i style="background:#64748b"></i> Sunday</span>
            </div>
          </div>

          <div class="adx-card">
            <div class="adx-card-hd">
              <div>
                <h4>Top Suppliers by Mandays</h4>
                <small>Showing top ${topSups.length} of ${supList.length} supplier${supList.length === 1 ? '' : 's'}</small>
              </div>
              ${onSelectSup ? '<span class="adx-tag">Click to filter</span>' : ''}
            </div>
            <div class="adx-sup-bars">
              ${topSups.map((sp) => {
                const metricVal = sp.p > 0 ? sp.p : sp.foodTotal;
                const pct = Math.max(metricVal > 0 ? 4 : 0, (metricVal / maxSupP) * 100);
                const isSel = selectedSup && selectedSup !== '__ALL__' && selectedSup === sp.sup;
                return `
                  <button type="button" class="adx-hbar-row${isSel ? ' on' : ''}" ${onSelectSup ? `data-adx-sup="${HR.E(sp.sup)}"` : 'disabled'}>
                    <div class="adx-hbar-meta">
                      <span class="adx-hbar-name">${HR.E(sp.sup)}</span>
                      <span class="adx-hbar-stats"><b>${HR.N(r2(sp.p))}</b> P &middot; ${sp.active} men${sp.ot ? ` &middot; ${HR.N(r2(sp.ot))}h` : ''}${sp.foodTotal ? ` &middot; ${sp.foodTotal}F` : ''}</span>
                    </div>
                    <div class="adx-hbar-track">
                      <i style="width:${pct.toFixed(1)}%"></i>
                    </div>
                  </button>
                `;
              }).join('')}
            </div>
          </div>

          <div class="adx-card">
            <div class="adx-card-hd">
              <div>
                <h4>${monthRows.length >= 2 ? 'Month-over-Month Comparison' : 'Rate &amp; Advance Coverage'}</h4>
                <small>${monthRows.length >= 2 ? 'Side-by-side summary across uploaded sheets' : 'Workforce coverage status for uploaded data'}</small>
              </div>
              <span class="adx-tag">${monthRows.length >= 2 ? `${monthRows.length} Months` : 'Coverage'}</span>
            </div>
            ${monthRows.length >= 2
              ? buildMonthCompareHtml(monthRows)
              : `
                <div class="adx-cov-list">
                  <div class="adx-cov-item">
                    <div class="adx-cov-top"><span>Active Attendance Marked</span><b>${HR.N(activeCount)} / ${HR.N(totalMan)} (${activePct}%)</b></div>
                    <div class="adx-cov-track"><i style="width:${activePct}%;background:#16a34a"></i></div>
                  </div>
                  <div class="adx-cov-item">
                    <div class="adx-cov-top"><span>Workers with Overtime (OT)</span><b>${HR.N(otManCount)} / ${HR.N(totalMan)} (${totalMan ? Math.round((otManCount / totalMan) * 100) : 0}%)</b></div>
                    <div class="adx-cov-track"><i style="width:${totalMan ? Math.round((otManCount / totalMan) * 100) : 0}%;background:#2563eb"></i></div>
                  </div>
                  <div class="adx-cov-item">
                    <div class="adx-cov-top"><span>Workers with Fooding (P/H + F)</span><b>${HR.N(foodManCount)} / ${HR.N(totalMan)} (${totalMan ? Math.round((foodManCount / totalMan) * 100) : 0}%)</b></div>
                    <div class="adx-cov-track"><i style="width:${totalMan ? Math.round((foodManCount / totalMan) * 100) : 0}%;background:#ea580c"></i></div>
                  </div>
                  <div class="adx-cov-item">
                    <div class="adx-cov-top"><span>Rate Sheet Coverage</span><b>${HR.N(ratedCount)} / ${HR.N(totalMan)} (${totalMan ? Math.round((ratedCount / totalMan) * 100) : 0}%)</b></div>
                    <div class="adx-cov-track"><i style="width:${totalMan ? Math.round((ratedCount / totalMan) * 100) : 0}%;background:#0d9488"></i></div>
                  </div>
                </div>
              `}
          </div>
        </div>

        <!-- Month-wise Summary Table -->
        <div class="adx-card adx-table-card">
          <div class="adx-card-hd">
            <div>
              <h4>Month-wise Summary</h4>
              <small>Standard breakdown for each uploaded payment sheet</small>
            </div>
          </div>
          <div class="tw adx-tw">
            <table class="adx-tbl">
              <thead>
                <tr>
                  <th>Month</th>
                  <th class="num">Workforce</th>
                  <th class="num">Active</th>
                  ${isReg ? '<th class="num">Entry Done</th>' : ''}
                  <th class="num">Mandays (P)</th>
                  <th class="num">Paid Days</th>
                  <th class="num">OT Hrs</th>
                  <th class="num">Fooding (P/H)</th>
                  <th class="num">Fooding (F)</th>
                  <th class="num">W/OFF</th>
                  <th class="num">Leave</th>
                  <th class="num">Absent</th>
                </tr>
              </thead>
              <tbody>
                ${monthRows.map((mr) => `
                  <tr>
                    <td><b>${HR.E(mr.label)}</b><span class="adx-file-sub">${HR.E(mr.fileName)}</span></td>
                    <td class="num">${HR.N(mr.total)}</td>
                    <td class="num">${HR.N(mr.active)}</td>
                    ${isReg ? `<td class="num">${mr.edEmp ? `<span class="pl ar-pl-ed">${mr.edEmp} &middot; ${mr.edCells}</span>` : '<span class="mu">0</span>'}</td>` : ''}
                    <td class="num"><b>${HR.N(mr.p)}</b></td>
                    <td class="num">${HR.N(mr.paid)}</td>
                    <td class="num">${mr.ot ? `${HR.N(mr.ot)}h` : '&mdash;'}</td>
                    <td class="num">${mr.ph ? `<span class="adx-fd-num">${HR.N(mr.ph)}</span>` : '0'}</td>
                    <td class="num">${mr.f ? `<span class="adx-fd-num">${HR.N(mr.f)}</span>` : '0'}</td>
                    <td class="num">${HR.N(mr.wo)}</td>
                    <td class="num">${HR.N(mr.lv)}</td>
                    <td class="num">${HR.N(mr.ab)}</td>
                  </tr>
                `).join('')}
              </tbody>
              ${monthRows.length >= 2 ? `
                <tfoot>
                  <tr class="ar-tot-row">
                    <td><b>COMBINED TOTAL</b></td>
                    <td class="num"><b>${HR.N(totalMan)}</b></td>
                    <td class="num"><b>${HR.N(activeCount)}</b></td>
                    ${isReg ? `<td class="num"><b>${HR.N(editedManCount)} &middot; ${HR.N(totalEditedCells)}</b></td>` : ''}
                    <td class="num"><b>${HR.N(r2(totalMandays))}</b></td>
                    <td class="num"><b>${HR.N(r2(totalPaid))}</b></td>
                    <td class="num"><b>${HR.N(r2(totalOt))}h</b></td>
                    <td class="num"><b>${HR.N(totalFoodPh)}</b></td>
                    <td class="num"><b>${HR.N(totalFoodF)}</b></td>
                    <td class="num"><b>${HR.N(totalWo)}</b></td>
                    <td class="num"><b>${HR.N(totalLv)}</b></td>
                    <td class="num"><b>${HR.N(totalAb)}</b></td>
                  </tr>
                </tfoot>
              ` : ''}
            </table>
          </div>
        </div>

        <!-- Supplier-wise Summary Table -->
        <div class="adx-card adx-table-card">
          <div class="adx-card-hd">
            <div>
              <h4>Supplier-wise Summary</h4>
              <small>${supList.length} supplier${supList.length === 1 ? '' : 's'} sorted by Mandays${onSelectSup ? ' &middot; click a row to select for export' : ''}</small>
            </div>
          </div>
          <div class="tw adx-tw" style="max-height:400px">
            <table class="adx-tbl">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Supplier</th>
                  <th class="num">Workforce</th>
                  <th class="num">Active</th>
                  ${isReg ? '<th class="num">Entry Done</th>' : ''}
                  <th class="num">Mandays (P)</th>
                  <th class="num">Paid Days</th>
                  <th class="num">OT Hrs</th>
                  <th class="num">Fooding (Days)</th>
                  ${showMoney ? '<th class="num">Rated</th><th class="num">Basic (P&times;R)</th><th class="num">OT Amt</th><th class="num">Gross</th><th class="num">PF (12%)</th><th class="num">PT</th><th class="num">Sup. Adv.</th><th class="num">HO Adv.</th><th class="num">Net Est.</th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${supList.map((sp, i) => {
                  const isSel = selectedSup && selectedSup !== '__ALL__' && selectedSup === sp.sup;
                  return `
                    <tr class="${onSelectSup ? 'ac-dash-sup-row' : ''}${isSel ? ' on' : ''}" ${onSelectSup ? `data-adx-sup="${HR.E(sp.sup)}"` : ''}>
                      <td class="mu">${i + 1}</td>
                      <td><b>${HR.E(sp.sup)}</b></td>
                      <td class="num">${HR.N(sp.count)}</td>
                      <td class="num">${HR.N(sp.active)}</td>
                      ${isReg ? `<td class="num">${sp.edited ? `<span class="pl ar-pl-ed">${sp.edited}</span>` : '<span class="mu">0</span>'}</td>` : ''}
                      <td class="num"><b>${HR.N(r2(sp.p))}</b></td>
                      <td class="num">${HR.N(r2(sp.paid))}</td>
                      <td class="num">${sp.ot ? `${HR.N(r2(sp.ot))}h` : '&mdash;'}</td>
                      <td class="num" title="P/H: ${sp.ph} · F: ${sp.f} (Days only)">${sp.foodTotal ? `<span class="adx-fd-num">${HR.N(sp.foodTotal)}d</span>` : '0'}</td>
                      ${showMoney ? `<td class="num">${sp.rated}/${sp.count}</td><td class="num">${sp.basic > 0 ? fmtInr(sp.basic) : '&mdash;'}</td><td class="num">${sp.otAmt > 0 ? fmtInr(sp.otAmt) : '&mdash;'}</td><td class="num">${sp.gross > 0 ? `<b>${fmtInr(sp.gross)}</b>` : '&mdash;'}</td><td class="num">${sp.pf > 0 ? fmtInr(sp.pf) : '&mdash;'}</td><td class="num">${sp.pt > 0 ? fmtInr(sp.pt) : '&mdash;'}</td><td class="num">${sp.adv > 0 ? `<span class="ra-adv-txt">${fmtInr(sp.adv)}</span>` : '&mdash;'}</td><td class="num">${sp.hoAdv > 0 ? `<span class="ra-adv-txt">${fmtInr(sp.hoAdv)}</span>` : '&mdash;'}</td><td class="num"><b${sp.net < 0 ? ' class="est-neg-txt"' : ''}>${(sp.gross || sp.adv || sp.hoAdv) ? fmtInr(sp.net) : '&mdash;'}</b></td>` : ''}
                    </tr>
                  `;
                }).join('')}
              </tbody>
              <tfoot>
                <tr class="ar-tot-row">
                  <td></td>
                  <td><b>TOTAL</b></td>
                  <td class="num"><b>${HR.N(totalMan)}</b></td>
                  <td class="num"><b>${HR.N(activeCount)}</b></td>
                  ${isReg ? `<td class="num"><b>${HR.N(editedManCount)}</b></td>` : ''}
                  <td class="num"><b>${HR.N(r2(totalMandays))}</b></td>
                  <td class="num"><b>${HR.N(r2(totalPaid))}</b></td>
                  <td class="num"><b>${HR.N(r2(totalOt))}h</b></td>
                  <td class="num"><b>${HR.N(totalFood)}d</b></td>
                  ${showMoney ? `<td class="num"><b>${HR.N(ratedCount)}/${HR.N(totalMan)}</b></td><td class="num"><b>${fmtInr(totalBasic)}</b></td><td class="num"><b>${fmtInr(totalOtAmt)}</b></td><td class="num"><b>${fmtInr(totalGross)}</b></td><td class="num"><b>${fmtInr(totalPf)}</b></td><td class="num"><b>${fmtInr(totalPt)}</b></td><td class="num"><b>${fmtInr(totalAdv)}</b></td><td class="num"><b>${fmtInr(totalHoAdv)}</b></td><td class="num"><b${totalNet < 0 ? ' class="est-neg-txt"' : ''}>${fmtInr(totalNet)}</b></td>` : ''}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    `;

    // Bind month switcher inside Daily Deployment Trend chart
    container.querySelectorAll('[data-adx-trend]').forEach((btn) => {
      btn.addEventListener('click', () => {
        TREND_STATE[cid] = btn.dataset.adxTrend;
        render(container, opts);
      });
    });

    // Bind supplier row / bar click filter
    if (onSelectSup) {
      container.querySelectorAll('[data-adx-sup]').forEach((el) => {
        el.addEventListener('click', () => {
          onSelectSup(el.dataset.adxSup);
        });
      });
    }
  }

  HR.attDashboard = { render, buildEstimateCard, calcEst };
})(window);
