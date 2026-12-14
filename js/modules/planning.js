(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  function normalizePlans(raw) {
    if (!raw || typeof raw !== 'object') return { byShift: {}, customTrades: {} };
    if (raw.byShift) {
      if (!raw.customTrades) raw.customTrades = {};
      return raw;
    }
    const migrated = {};
    Object.entries(raw).forEach(([k, v]) => { if (typeof v === 'number') migrated[k] = v; });
    return { byShift: Object.keys(migrated).length ? { 'default|*|All': migrated } : {}, customTrades: {} };
  }

  let savedPlans = normalizePlans(HR.loadLS('plan-v1', {}));
  let savedRates = HR.loadLS('budget-v1', {});
  let BU = [], PL = [], LAST_FOLLOWUP = null;

  const pid = () => HR.getProjectId();
  const planKey = () => `${pid()}|${$('#pl-wo')?.value || '*'}|${$('#pl-shift')?.value || 'All'}`;

  function getPlanMap() {
    const k = planKey();
    if (!savedPlans.byShift[k]) {
      savedPlans.byShift[k] = pid() === 'default' && savedPlans.byShift['default|*|All'] && k === 'default|*|All'
        ? savedPlans.byShift['default|*|All']
        : {};
    }
    return savedPlans.byShift[k];
  }

  function tradeCounts(activeOnly, normalize, woFilter) {
    const D = HR.D;
    if (!D) return [];
    const m = new Map();
    D.rows.forEach((r) => {
      if (activeOnly && HR.isExitedRow(r, D)) return;
      if (woFilter && woFilter !== '*' && D.fw >= 0 && (String(r[D.fw] ?? '').trim() || '(Blank)') !== woFilter) return;
      const t = normalize ? HR.normalizeTrade(r[D.tc]) : (HR.key(r[D.tc]) || '(BLANK)');
      m.set(t, (m.get(t) || 0) + 1);
    });
    return [...m].sort((a, b) => b[1] - a[1]);
  }

  function shiftTradeBreakdown(activeOnly, normalize, woFilter, dateStr, shiftFilter) {
    const D = HR.D;
    if (!D) return [];
    const map = new Map();
    const ym = dateStr ? dateStr.slice(0, 7) : new Date().toISOString().slice(0, 7);

    const ensureTrade = (t) => {
      if (!map.has(t)) map.set(t, { trade: t, rostered: 0, gpValid: 0, presentRaw: 0, validPresent: 0, workers: [] });
      return map.get(t);
    };

    (savedPlans.customTrades?.[pid()] || []).forEach((ct) => ensureTrade(normalize ? HR.normalizeTrade(ct) : ct));
    Object.keys(getPlanMap()).forEach((pt) => ensureTrade(pt));

    D.rows.forEach((r, idx) => {
      if (activeOnly && HR.isExitedBeforeMonth(r, D, ym)) return;
      if (woFilter && woFilter !== '*' && D.fw >= 0 && (String(r[D.fw] ?? '').trim() || '(Blank)') !== woFilter) return;
      const t = normalize ? HR.normalizeTrade(D.tc >= 0 ? r[D.tc] : '') : (HR.key(D.tc >= 0 ? r[D.tc] : '') || '(BLANK)');
      const rec = ensureTrade(t);
      const sup = HR.lab(HR.key(D.sc >= 0 ? r[D.sc] : ''));
      const ep = D.fe >= 0 ? String(r[D.fe] ?? '').trim() : '-';
      const nm = D.fn >= 0 ? String(r[D.fn] ?? '').trim() : '-';
      const gpOk = HR.isWorkerCurrentlyValidGatePass(r, D);
      const mk = dateStr && HR.attendance?.getRowMark ? HR.attendance.getRowMark(r, idx, dateStr) : null;
      const st = mk ? mk[0] : '';
      const mkShift = mk && mk[2] ? mk[2] : 'General';
      const isPresStatus = st === 'P' || st === 'HD';
      const matchShift = shiftFilter === 'All' || mkShift === shiftFilter;
      const presentOnShift = isPresStatus && matchShift;

      rec.rostered++;
      if (gpOk) rec.gpValid++;
      if (presentOnShift) rec.presentRaw++;
      if (gpOk && presentOnShift) rec.validPresent++;
      rec.workers.push({ sup, ep, name: nm, gpOk, st: st || 'Unmarked', shift: mkShift, validPresent: gpOk && presentOnShift });
    });

    return [...map.values()].sort((a, b) => b.rostered - a.rostered || a.trade.localeCompare(b.trade));
  }

  function refreshPlanningWorkOrders() {
    const D = HR.D;
    if (!D) return;
    const old = $('#pl-wo').value;
    const wos = HR.getActiveWorkOrders();
    $('#pl-wo').innerHTML = '<option value="*">All Work Orders</option>' +
      wos.map((wo) => `<option value="${HR.E(wo)}">${HR.E(wo)}</option>`).join('');
    $('#pl-wo').value = wos.includes(old) ? old : '*';
  }

  let LAST_BREAKDOWN = new Map();

  function renderPlanning() {
    if (!HR.D) return;
    if ($('#pl-date') && !$('#pl-date').value) $('#pl-date').value = $('#atd')?.value || new Date().toISOString().slice(0, 10);
    const act = $('#pl-act').checked;
    const norm = $('#pl-norm').checked;
    const wo = $('#pl-wo').value || '*';
    const ds = $('#pl-date')?.value || new Date().toISOString().slice(0, 10);
    const sh = $('#pl-shift')?.value || 'All';

    const list = shiftTradeBreakdown(act, norm, wo, ds, sh);
    LAST_BREAKDOWN = new Map(list.map((x) => [x.trade, x]));
    const pMap = getPlanMap();

    $('#ptb').innerHTML = `<table><thead><tr><th>Trade</th><th class="num">Rostered</th><th class="num">Gate Pass Valid</th><th class="num">Valid &amp; Present (${HR.E(sh)})</th><th class="num">Required</th><th class="num">Shortage / Gap</th><th>Status &amp; Supplier Action</th></tr></thead><tbody>` +
      list.map((rec) => {
        const savedVal = pMap[rec.trade] !== undefined ? pMap[rec.trade] : '';
        const customBadge = rec.rostered === 0 ? ' <span class="pl wn">Custom</span>' : '';
        return `<tr data-t="${HR.E(rec.trade)}" data-rost="${rec.rostered}" data-gp="${rec.gpValid}" data-vp="${rec.validPresent}">` +
          `<td><b>${HR.E(rec.trade)}</b>${customBadge}</td>` +
          `<td class="num">${HR.N(rec.rostered)}</td>` +
          `<td class="num">${HR.N(rec.gpValid)}</td>` +
          `<td class="num"><b>${HR.N(rec.validPresent)}</b>${rec.presentRaw > rec.validPresent ? ` <small class="mu">(${rec.presentRaw} total)</small>` : ''}</td>` +
          `<td class="num"><input type="number" min="0" value="${HR.E(savedVal)}" placeholder="0" aria-label="Required ${HR.E(rec.trade)}"></td>` +
          `<td class="num"></td><td></td></tr>`;
      }).join('') +
      '</tbody><tfoot><tr><td><b>Total (Trade-Isolated)</b></td><td class="num"></td><td class="num"></td><td class="num"></td><td class="num"></td><td class="num"></td><td></td></tr></tfoot></table>';
    calcPlanning();
  }

  function calcPlanning() {
    let rosTot = 0, gpTot = 0, vpTot = 0, reqTot = 0, trueShort = 0, otherSurplus = 0;
    const pMap = getPlanMap();
    PL = [];

    $('#ptb').querySelectorAll('tbody tr').forEach((r) => {
      const tr = r.dataset.t;
      const ros = +r.dataset.rost, gp = +r.dataset.gp, vp = +r.dataset.vp;
      const inpVal = r.querySelector('input').value;
      if (inpVal === '') delete pMap[tr];
      else pMap[tr] = +inpVal || 0;

      const req = +inpVal || 0;
      const short = inpVal === '' ? 0 : Math.max(0, req - vp);
      const surp = inpVal === '' ? 0 : Math.max(0, vp - req);
      rosTot += ros; gpTot += gp; vpTot += vp; reqTot += req;
      trueShort += short;
      otherSurplus += surp;

      PL.push([tr, ros, gp, vp, inpVal === '' ? '' : req, inpVal === '' ? '' : (vp - req)]);
      r.cells[5].innerHTML = inpVal === '' ? '-' : (short > 0 ? `<b style="color:var(--er)">-${short}</b>` : `<span style="color:var(--ok)">+${surp}</span>`);
      const followBtn = `<button type="button" class="bt g s" data-follow-trade="${HR.E(tr)}">Suppliers</button>`;
      const badge = inpVal === ''
        ? '<span class="mu">-</span>'
        : short > 0
          ? `<span class="pl no" style="white-space:nowrap">${short} ${HR.E(tr.toLowerCase())} kam / short</span>`
          : surp > 0
            ? `<span class="pl ok" style="white-space:nowrap">Surplus +${surp}</span>`
            : '<span class="pl in" style="white-space:nowrap">Matched</span>';
      r.cells[6].innerHTML = `<span class="row" style="gap:6px;flex-wrap:wrap;align-items:center">${badge}${followBtn}</span>`;
    });

    HR.saveLS('plan-v1', savedPlans);
    const ft = $('#ptb').querySelector('tfoot tr');
    if (ft) {
      ft.cells[1].textContent = HR.N(rosTot);
      ft.cells[2].textContent = HR.N(gpTot);
      ft.cells[3].textContent = HR.N(vpTot);
      ft.cells[4].textContent = HR.N(reqTot);
      ft.cells[5].innerHTML = trueShort > 0 ? `<b style="color:var(--er)">${HR.N(trueShort)} Short</b>` : `<span style="color:var(--ok)">0 Short</span>`;
      ft.cells[6].textContent = otherSurplus ? `Excess surplus in other trades: +${HR.N(otherSurplus)} (never offsets shortages)` : '';
    }
    $('#pts').textContent = `Roster ${HR.N(rosTot)} | Valid Pass ${HR.N(gpTot)} | Valid & Present ${HR.N(vpTot)} | Required ${HR.N(reqTot)} | Trade-Isolated Total Shortage: ${HR.N(trueShort)}${otherSurplus ? ` (+${otherSurplus} surplus in covered trades)` : ''}`;
  }

  function openFollowUpModal(trade) {
    const rec = LAST_BREAKDOWN.get(trade);
    if (!rec || !$('#sup-followup-modal')) return;
    const req = getPlanMap()[trade] || 0;
    const short = Math.max(0, req - rec.validPresent);
    const bySup = new Map();

    rec.workers.forEach((wkr) => {
      if (!bySup.has(wkr.sup)) bySup.set(wkr.sup, { sup: wkr.sup, rostered: 0, gpFail: 0, absent: 0, validPres: 0 });
      const s = bySup.get(wkr.sup);
      s.rostered++;
      if (!wkr.gpOk) s.gpFail++;
      if (wkr.st !== 'P' && wkr.st !== 'HD') s.absent++;
      if (wkr.validPresent) s.validPres++;
    });

    const supRows = [...bySup.values()].sort((a, b) => (b.gpFail + b.absent) - (a.gpFail + a.absent));
    LAST_FOLLOWUP = {
      trade,
      rows: supRows.map((s) => [s.sup, s.rostered, s.validPres, s.gpFail, s.absent])
    };

    $('#sfu-title').textContent = `Supplier Follow-Up: ${trade}`;
    $('#sfu-sub').textContent = `Date: ${$('#pl-date')?.value || ''} \u00B7 Shift: ${$('#pl-shift')?.value || 'All'} \u00B7 Required: ${req} \u00B7 Valid & Present: ${rec.validPresent} \u00B7 Shortage: ${short}`;
    $('#sfu-tbl').innerHTML = supRows.length
      ? `<table><thead><tr><th>Supplier</th><th class="num">Rostered</th><th class="num">Valid &amp; Present</th><th class="num">Pass Invalid / Pending</th><th class="num">Absent / Unmarked</th></tr></thead><tbody>` +
        supRows.map((s) => `<tr><td><b>${HR.E(s.sup)}</b></td><td class="num">${s.rostered}</td><td class="num"><span class="pl ok">${s.validPres}</span></td>` +
          `<td class="num">${s.gpFail ? `<span class="pl no">${s.gpFail}</span>` : '0'}</td><td class="num">${s.absent ? `<span class="pl wn">${s.absent}</span>` : '0'}</td></tr>`).join('') + '</tbody></table>'
      : '<p class="mu" style="padding:14px">No workers assigned to this custom trade yet \u2014 contact suppliers to mobilize.</p>';
    $('#sup-followup-modal').hidden = false;
  }

  function renderBudget() {
    if (!HR.D) return;
    const list = tradeCounts($('#bu-act').checked, $('#bu-norm').checked, '*');
    $('#ntb').innerHTML = `<table><thead><tr><th>Trade</th><th class="num">Headcount</th><th class="num">Day Rate (INR)</th><th class="num">Base Cost</th><th class="num">Total incl. OT &amp; GST</th></tr></thead><tbody>` +
      list.map(([t, c]) => {
        const rate = savedRates[t] || 0;
        return `<tr data-t="${HR.E(t)}" data-c="${c}"><td><b>${HR.E(t)}</b></td><td class="num">${HR.N(c)}</td><td class="num"><input type="number" min="0" value="${rate}" aria-label="Rate for ${HR.E(t)}"></td><td class="num">${HR.RS(0)}</td><td class="num">${HR.RS(0)}</td></tr>`;
      }).join('') +
      '</tbody><tfoot><tr><td>Total</td><td class="num"></td><td></td><td class="num"></td><td class="num"></td></tr></tfoot></table>';
    calcBudget();
  }

  function calcBudget() {
    const d = +$('#nbd').value || 0;
    const addOn = +$('#nba').value || 0;
    const otPct = +$('#nb-ot').value || 0;
    const gstPct = +$('#nb-gst').value || 0;

    let headTot = 0, baseTot = 0, grandTot = 0;
    BU = [];
    $('#ntb').querySelectorAll('tbody tr').forEach((r) => {
      const tr = r.dataset.t;
      const c = +r.dataset.c;
      const rate = +r.querySelector('input').value || 0;
      savedRates[tr] = rate;
      const base = HR.r2(c * (rate + addOn) * d);
      const withOt = HR.r2(base * (1 + otPct / 100));
      const grand = HR.r2(withOt * (1 + gstPct / 100));
      headTot += c;
      baseTot += base;
      grandTot += grand;
      r.cells[3].textContent = HR.RS(base);
      r.cells[4].textContent = HR.RS(grand);
      BU.push([tr, c, rate, addOn, d, otPct, gstPct, base, grand]);
    });
    HR.saveLS('budget-v1', savedRates);

    const ft = $('#ntb').querySelector('tfoot tr');
    if (ft) {
      ft.cells[1].textContent = HR.N(headTot);
      ft.cells[3].textContent = HR.RS(baseTot);
      ft.cells[4].textContent = HR.RS(grandTot);
    }
    $('#nts').textContent = `Base cost ${HR.RS(baseTot)} | With ${otPct}% OT & ${gstPct}% GST: ${HR.RS(grandTot)} (${HR.N(headTot)} workers x ${d} days)`;
    renderBudgetReconciliation(grandTot);
  }

  let LAST_RECON = [];

  function renderBudgetReconciliation(plannedBudget) {
    if (!$('#bu-recon-tbl')) return;
    const buM = $('#bu-m')?.value || $('#pym')?.value || $('#fd-m')?.value || new Date().toISOString().slice(0, 7);
    if ($('#bu-m') && !$('#bu-m').value) $('#bu-m').value = buM;

    const r2 = HR.r2;
    const payMap = HR.payroll?.getApprovedTotalsBySupplier ? HR.payroll.getApprovedTotalsBySupplier(buM) : new Map();
    const payLocked = HR.payroll?.isMonthLocked ? HR.payroll.isMonthLocked(buM) : false;
    let payGross = 0, payNet = 0, payCtc = 0;
    payMap.forEach((v) => { payGross = r2(payGross + v.gross); payNet = r2(payNet + v.net); payCtc = r2(payCtc + v.ctc); });

    const foodSum = HR.fooding?.getActualCostSummary ? HR.fooding.getActualCostSummary(buM) : { actual: 0, totalCost: 0, mealRate: 0 };
    const siteCost = HR.project?.getSiteCostSummary ? HR.project.getSiteCostSummary() : {
      roomTotal: 0, roomPaidViaCash: 0, roomPaidDirect: 0, roomUnpaid: 0,
      cashExpenses: 0, cashLinkedToRoom: 0, cashOtherExpenses: 0, totalActualRoomAndCash: 0
    };

    const totalActualSpend = r2(payCtc + foodSum.totalCost + siteCost.totalActualRoomAndCash);
    const variance = r2((plannedBudget || 0) - totalActualSpend);
    const unpaidLiab = r2(siteCost.roomUnpaid);

    $('#bu-recon-kpi').innerHTML = [
      ['Planned Budget', HR.RS(plannedBudget || 0), 'Estimator target'],
      ['Payroll Cost (CTC)', HR.RS(payCtc), payLocked ? `Locked (${buM})` : `Draft (${buM})`],
      ['Fooding + Cash + Room (Paid)', HR.RS(r2(foodSum.totalCost + siteCost.totalActualRoomAndCash)), 'Zero double-count on cash-paid rent'],
      ['Total Actual Spend', HR.RS(totalActualSpend), variance >= 0 ? `Under budget by ${HR.RS(variance)}` : `Over budget by ${HR.RS(-variance)}`],
      ['Unpaid Room Liabilities', HR.RS(unpaidLiab), 'Pending bills not yet disbursed']
    ].map(([l, v, s]) => `<div class="k"><b>${v}</b><span>${l}</span><small>${s}</small></div>`).join('');

    LAST_RECON = [
      ['Planned Manpower Budget Estimate', plannedBudget || 0, 'Target for plan days & GST/OT'],
      [`Payroll Cost - Gross Wages (${buM})`, payGross, payLocked ? 'Approved / Locked Snapshot' : 'Live Payroll Draft'],
      [`Payroll Cost - Employer PF + ESIC`, r2(payCtc - payGross), 'Employer Statutory burden'],
      [`Total Payroll CTC (${buM})`, payCtc, `Net payable to workers: ${HR.RS(payNet)}`],
      [`Fooding Actual Cost (${buM})`, foodSum.totalCost, `${HR.N(foodSum.actual)} meals @ ${HR.RS(foodSum.mealRate)}/meal`],
      ['Cash Book: Room Rent Bills Paid', siteCost.cashLinkedToRoom, `Settled linked Room Rent bill(s) cleanly without double-counting`],
      ['Cash Book: Other Site Expenses', siteCost.cashOtherExpenses, 'Regular site cash expenses'],
      ['Room Rent: Paid Direct (Outside Cash)', siteCost.roomPaidDirect, 'Bank/direct paid rent not in Cash Book'],
      ['TOTAL ACTUAL SITE SPEND', totalActualSpend, 'Payroll CTC + Fooding + Cash Book + Direct Room Rent'],
      ['Budget Variance (Planned - Actual)', variance, variance >= 0 ? 'Under Budget' : 'Over Budget'],
      ['Unpaid Room Rent Liabilities', unpaidLiab, `Of total Room Rent bills ${HR.RS(siteCost.roomTotal)}`]
    ];

    $('#bu-recon-tbl').innerHTML = `<table><thead><tr><th>Cost Head</th><th class="num">Amount (INR)</th><th>Basis &amp; Audit Note</th></tr></thead><tbody>` +
      LAST_RECON.map(([h, amt, note]) => {
        const bold = h.startsWith('TOTAL') || h.startsWith('Budget');
        return `<tr><td>${bold ? `<b>${HR.E(h)}</b>` : HR.E(h)}</td><td class="num">${bold ? `<b>${HR.RS(amt)}</b>` : HR.RS(amt)}</td><td><small class="mu">${HR.E(note)}</small></td></tr>`;
      }).join('') + '</tbody></table>';
  }

  function init() {
    refreshPlanningWorkOrders();
    if ($('#pl-date') && !$('#pl-date').value) $('#pl-date').value = $('#atd')?.value || new Date().toISOString().slice(0, 10);
    ['#pl-wo', '#pl-act', '#pl-norm', '#pl-date', '#pl-shift'].forEach((id) => { if ($(id)) $(id).onchange = renderPlanning; });
    $('#ptb').addEventListener('input', calcPlanning);
    $('#ptb').addEventListener('click', (e) => {
      const tr = e.target.dataset.followTrade;
      if (tr) openFollowUpModal(tr);
    });
    if ($('#pl-add-btn')) $('#pl-add-btn').onclick = () => {
      const raw = ($('#pl-add-trade')?.value || '').trim();
      if (!raw) return;
      const tr = $('#pl-norm').checked ? HR.normalizeTrade(raw) : raw.toUpperCase();
      const p = pid();
      if (!savedPlans.customTrades[p]) savedPlans.customTrades[p] = [];
      if (!savedPlans.customTrades[p].includes(tr)) savedPlans.customTrades[p].push(tr);
      HR.saveLS('plan-v1', savedPlans);
      $('#pl-add-trade').value = '';
      renderPlanning();
      HR.toast(`Added custom trade "${tr}" to shift plan`, 'ok');
    };
    if ($('#sfu-close')) $('#sfu-close').onclick = $('#sfu-done').onclick = () => { $('#sup-followup-modal').hidden = true; };
    if ($('#sup-followup-modal')) $('#sup-followup-modal').onclick = (e) => { if (e.target.id === 'sup-followup-modal') $('#sup-followup-modal').hidden = true; };
    if ($('#sfu-xl')) $('#sfu-xl').onclick = () => {
      if (!LAST_FOLLOWUP) return;
      HR.xo('#m9', `FollowUp_${HR.slug(LAST_FOLLOWUP.trade)}.xlsx`, () => HR.xl(
        `Supplier Follow-Up (${LAST_FOLLOWUP.trade})`,
        $('#sfu-sub').textContent,
        ['Supplier', 'Rostered', 'Valid & Present', 'Gate Pass Invalid/Pending', 'Absent / Unmarked'],
        LAST_FOLLOWUP.rows
      ));
    };

    $('#pbx').onclick = () => HR.xo('#m9', HR.D.base + '_Manpower_Plan.xlsx', () => HR.xl(['Trade', 'Rostered', 'Gate Pass Valid', 'Valid & Present', 'Required', 'Gap'], PL, 'Manpower_Plan'));
    $('#pbp').onclick = () => HR.xo('#m9', HR.D.base + '_Manpower_Plan.pdf', () => HR.pdf(HR.D.base + ' | Shift Manpower Plan', $('#pts').textContent + ' | ' + HR.meta(), ['Trade', 'Rostered', 'Valid GP', 'Present', 'Required', 'Gap'], PL));

    ['#bu-act', '#bu-norm'].forEach((id) => { $(id).onchange = renderBudget; });
    if ($('#bu-m')) $('#bu-m').onchange = renderBudget;
    ['#nbd', '#nba', '#nb-ot', '#nb-gst'].forEach((id) => { $(id).addEventListener('input', calcBudget); });
    $('#ntb').addEventListener('input', calcBudget);
    $('#nbx').onclick = () => HR.xo('#m8', HR.D.base + '_Budget_Estimate.xlsx', () =>
      HR.xl(['Trade', 'Headcount', 'Rate/Day', 'Fooding Add-on/Day', 'Days', 'OT %', 'Service/GST %', 'Base Cost', 'Total Budget'], BU, 'Budget_Estimate'));
    $('#nbp').onclick = () => HR.xo('#m8', HR.D.base + '_Budget_Estimate.pdf', () =>
      HR.pdf(HR.D.base + ' | Manpower Budget Estimate', $('#nts').textContent, ['Trade', 'Headcount', 'Rate', 'Add-on', 'Days', 'OT %', 'GST %', 'Base Cost', 'Total Budget'],
        BU.map((r) => [r[0], r[1], r[2], r[3], r[4], r[5], r[6], HR.axA(r[7]), HR.axA(r[8])])));
    if ($('#nb-recon-xl')) $('#nb-recon-xl').onclick = () => HR.xo('#m8', (HR.D?.base || 'Site') + '_Budget_vs_Actual.xlsx', () =>
      HR.xl('Site Budget vs Actual Cost Reconciliation', HR.meta(), ['Cost Head', 'Amount (INR)', 'Notes'], LAST_RECON));
  }

  HR.planning = {
    init,
    refreshPlan: () => { refreshPlanningWorkOrders(); renderPlanning(); },
    refreshBudget: renderBudget,
    getPlans: () => savedPlans,
    getRates: () => savedRates,
    setPlans: (p, mode = 'replace') => {
      if (!p) return;
      const norm = normalizePlans(p);
      if (mode === 'replace') savedPlans = norm;
      else {
        Object.entries(norm.byShift || {}).forEach(([k, m]) => { if (!savedPlans.byShift[k]) savedPlans.byShift[k] = m; });
      }
      HR.saveLS('plan-v1', savedPlans);
      renderPlanning();
    },
    setRates: (r) => { if (r) { savedRates = r; HR.saveLS('budget-v1', savedRates); renderBudget(); } }
  };
})(window);
