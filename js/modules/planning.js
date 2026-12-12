(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  let savedPlans = HR.loadLS('plan-v1', {});
  let savedRates = HR.loadLS('budget-v1', {});
  let BU = [], PL = [];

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

  function refreshPlanningWorkOrders() {
    const D = HR.D;
    if (!D) return;
    const old = $('#pl-wo').value;
    const wos = HR.getActiveWorkOrders();
    $('#pl-wo').innerHTML = '<option value="*">All Work Orders</option>' +
      wos.map((wo) => `<option value="${HR.E(wo)}">${HR.E(wo)}</option>`).join('');
    $('#pl-wo').value = wos.includes(old) ? old : '*';
  }

  function renderPlanning() {
    if (!HR.D) return;
    const act = $('#pl-act').checked;
    const norm = $('#pl-norm').checked;
    const wo = $('#pl-wo').value || '*';
    const list = tradeCounts(act, norm, wo);

    $('#ptb').innerHTML = `<table><thead><tr><th>Trade</th><th class="num">Available</th><th class="num">Required</th><th class="num">Gap</th><th>Status</th></tr></thead><tbody>` +
      list.map(([t, c]) => {
        const savedVal = savedPlans[t] !== undefined ? savedPlans[t] : '';
        return `<tr data-t="${HR.E(t)}" data-c="${c}"><td><b>${HR.E(t)}</b></td><td class="num">${HR.N(c)}</td><td class="num"><input type="number" min="0" value="${HR.E(savedVal)}" placeholder="0" aria-label="Required ${HR.E(t)}"></td><td class="num"></td><td></td></tr>`;
      }).join('') +
      '</tbody><tfoot><tr><td>Total</td><td class="num"></td><td class="num"></td><td class="num"></td><td></td></tr></tfoot></table>';
    calcPlanning();
  }

  function calcPlanning() {
    let availTot = 0, reqTot = 0;
    PL = [];
    $('#ptb').querySelectorAll('tbody tr').forEach((r) => {
      const tr = r.dataset.t;
      const c = +r.dataset.c;
      const inpVal = r.querySelector('input').value;
      if (inpVal === '') delete savedPlans[tr];
      else savedPlans[tr] = +inpVal || 0;
      const req = +inpVal || 0;
      const gap = c - req;
      availTot += c;
      reqTot += req;
      PL.push([tr, c, inpVal === '' ? '' : req, inpVal === '' ? '' : gap]);
      r.cells[3].textContent = inpVal === '' ? '-' : (gap > 0 ? '+' : '') + gap;
      r.cells[4].innerHTML = inpVal === ''
        ? ''
        : gap < 0
          ? `<span class="pl no">Short by ${-gap}</span>`
          : gap > 0
            ? `<span class="pl ok">Surplus ${gap}</span>`
            : '<span class="pl in">Matched</span>';
    });
    HR.saveLS('plan-v1', savedPlans);
    const ft = $('#ptb').querySelector('tfoot tr');
    if (ft) {
      ft.cells[1].textContent = HR.N(availTot);
      ft.cells[2].textContent = HR.N(reqTot);
      ft.cells[3].textContent = (availTot - reqTot > 0 ? '+' : '') + (availTot - reqTot);
    }
    $('#pts').textContent = `Available ${HR.N(availTot)} | Required ${HR.N(reqTot)} | ${availTot >= reqTot ? 'Surplus' : 'Shortage'} ${HR.N(Math.abs(availTot - reqTot))}`;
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
  }

  function init() {
    refreshPlanningWorkOrders();
    ['#pl-wo', '#pl-act', '#pl-norm'].forEach((id) => { $(id).onchange = renderPlanning; });
    $('#ptb').addEventListener('input', calcPlanning);
    $('#pbx').onclick = () => HR.xo('#m9', HR.D.base + '_Manpower_Plan.xlsx', () => HR.xl(['Trade', 'Available', 'Required', 'Gap'], PL, 'Manpower_Plan'));
    $('#pbp').onclick = () => HR.xo('#m9', HR.D.base + '_Manpower_Plan.pdf', () => HR.pdf(HR.D.base + ' | Manpower Plan', $('#pts').textContent + ' | ' + HR.meta(), ['Trade', 'Available', 'Required', 'Gap'], PL));

    ['#bu-act', '#bu-norm'].forEach((id) => { $(id).onchange = renderBudget; });
    ['#nbd', '#nba', '#nb-ot', '#nb-gst'].forEach((id) => { $(id).addEventListener('input', calcBudget); });
    $('#ntb').addEventListener('input', calcBudget);
    $('#nbx').onclick = () => HR.xo('#m8', HR.D.base + '_Budget_Estimate.xlsx', () =>
      HR.xl(['Trade', 'Headcount', 'Rate/Day', 'Fooding Add-on/Day', 'Days', 'OT %', 'Service/GST %', 'Base Cost', 'Total Budget'], BU, 'Budget_Estimate'));
    $('#nbp').onclick = () => HR.xo('#m8', HR.D.base + '_Budget_Estimate.pdf', () =>
      HR.pdf(HR.D.base + ' | Manpower Budget Estimate', $('#nts').textContent, ['Trade', 'Headcount', 'Rate', 'Add-on', 'Days', 'OT %', 'GST %', 'Base Cost', 'Total Budget'],
        BU.map((r) => [r[0], r[1], r[2], r[3], r[4], r[5], r[6], HR.axA(r[7]), HR.axA(r[8])])));
  }

  HR.planning = {
    init,
    refreshPlan: () => { refreshPlanningWorkOrders(); renderPlanning(); },
    refreshBudget: renderBudget,
    getPlans: () => savedPlans,
    getRates: () => savedRates,
    setPlans: (p) => { if (p) { savedPlans = p; HR.saveLS('plan-v1', savedPlans); renderPlanning(); } },
    setRates: (r) => { if (r) { savedRates = r; HR.saveLS('budget-v1', savedRates); renderBudget(); } }
  };
})(window);
