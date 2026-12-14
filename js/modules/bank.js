(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  let AU = null;

  function buildIndex() {
    const D = HR.D;
    if (!D) return new Map();
    if (D._bi) return D._bi;
    const m = new Map();
    if (D.ba < 0) return (D._bi = m);
    D.rows.forEach((r) => {
      const a = String(r[D.ba] ?? '').replace(/\D/g, '');
      if (a) {
        if (!m.has(a)) m.set(a, []);
        m.get(a).push(r);
      }
    });
    return (D._bi = m);
  }

  function checkSingle() {
    const D = HR.D;
    if (!D) return;
    const a = $('#ba').value.replace(/[\s'-]/g, '');
    const f = $('#bi').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!a && !f) {
      $('#bo').innerHTML = '<p class="ms e">Please enter an account number, an IFSC code or both.</p>';
      return;
    }

    const R = [];
    const P = (c, t) => `<span class="pl ${c}">${t}</span>`;
    const g = (r, i) => (i >= 0 ? HR.E(r[i] || '-') : '-');
    let nm = '';

    if (!f) R.push(['IFSC format', P('in', 'Not entered'), '']);
    else if (/^[A-Z]{4}0[A-Z0-9]{6}$/.test(f)) R.push(['IFSC format', P('ok', 'Valid'), '11 characters with 0 as 5th character']);
    else {
      const fx = /^[A-Z]{4}O[A-Z0-9]{6}$/.test(f) ? f.slice(0, 4) + '0' + f.slice(5) : '';
      R.push(['IFSC format', P('no', 'Invalid'), (f.length !== 11 ? `Expected 11 characters, found ${f.length}` : 'Expected 4 letters, 0, then 6 alphanumeric') + (fx ? `. Did you mean <b>${fx}</b>?` : '')]);
    }

    if (f.length >= 4) {
      const bn = HR.BK[f.slice(0, 4)];
      R.push(['Bank (from IFSC prefix)', bn ? P('ok', HR.E(bn)) : P('in', 'Unknown prefix'), bn ? 'Sponsor bank code may differ for Gramin / Co-op banks' : `Prefix ${f.slice(0, 4)} not in built-in list`]);
    }

    if (!a) R.push(['Account number format', P('in', 'Not entered'), '']);
    else {
      const ok = /^\d{9,18}$/.test(a);
      R.push(['Account number format', ok ? P('ok', 'Valid') : P('no', 'Check'), ok ? `${a.length} digits` : /\D/.test(a) ? 'Contains non-digit characters' : a.length < 9 ? 'Fewer than 9 digits' : 'More than 18 digits']);
    }

    if (a) {
      if (D.ba < 0) R.push(['Master sheet lookup', P('in', 'N/A'), 'No bank account column detected']);
      else {
        const m = buildIndex().get(a.replace(/\D/g, '')) || [];
        if (!m.length) R.push(['Master sheet lookup', P('in', 'Not found'), 'No employee has this account number']);
        else {
          R.push(['Master sheet lookup', m.length > 1 ? P('no', 'Shared') : P('ok', 'Found'), m.length > 1 ? `Shared by ${m.length} records` : '1 matching record']);
          m.forEach((r, i) => {
            const t = m.length > 1 ? ` (record ${i + 1})` : '';
            nm = nm || r[D.fn];
            R.push(['Employee' + t, '', `<b>${g(r, D.fn)}</b> | EP ${g(r, D.fe)} | Supplier ${g(r, D.sc)}`]);
            if (D.bp >= 0 && r[D.bp] !== r[D.fn]) R.push(['Name as per bank' + t, P('no', 'Different'), g(r, D.bp)]);
            if (D.bf >= 0 && f) {
              const s = String(r[D.bf] ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
              R.push(['IFSC on sheet' + t, s === f ? P('ok', 'Matches') : P('no', 'Different'), s === f ? 'Exact match' : `Sheet has ${g(r, D.bf)}`]);
            }
            if (D.bn >= 0) R.push(['Bank name on sheet' + t, '', g(r, D.bn)]);
          });
        }
      }
    }

    const bad = R.some((x) => x[1].includes('pl no'));
    $('#bo').innerHTML = `<div class="vb ${bad ? 'no' : ''}"><b>${bad ? 'Issues found' : 'Details are well-formed'}</b><span>${bad ? 'Fix items marked Invalid, Check, Different or Shared before processing payout.' : 'Format and master records check passed (not a live bank penny-drop).'}</span></div>` +
      `<div class="bn">Beneficiary name: <b>${nm ? HR.E(nm) : 'Not available'}</b> <small>${nm ? '(from master sheet)' : '(not matched on sheet)'}</small></div>` +
      `<div class="tw"><table><tbody>${R.map(([l, p, d]) => `<tr><td><b>${l}</b></td><td>${p}</td><td class="mu">${d}</td></tr>`).join('')}</tbody></table></div>`;
  }

  const AK = [
    ['am', 'Account number missing'],
    ['af', 'Account number invalid format'],
    ['im', 'IFSC missing'],
    ['ii', 'IFSC invalid'],
    ['bm', 'Bank name missing'],
    ['mm', 'Bank name and IFSC mismatch'],
    ['sh', 'Account shared by different names'],
    ['dp', 'Account repeated for same name'],
    ['nd', 'Name as per bank differs']
  ];

  function scanAudit(targetRows) {
    const D = HR.D;
    const rowsToCheck = targetRows || (D ? D.rows : []);
    const nn = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '');
    const idx = buildIndex();
    const T = (r, i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
    const IF = /^[A-Z]{4}0[A-Z0-9]{6}$/;

    return rowsToCheck.map((r, n) => {
      const k = {}, nt = [];
      const ac = T(r, D.ba), ifr = T(r, D.bf), bk = T(r, D.bn);
      const ifc = ifr.toUpperCase().replace(/[^A-Z0-9]/g, '');
      let fix = '';

      if (D.ba >= 0) {
        if (!ac) { k.am = 1; nt.push('Account number missing'); }
        else if (!/^\d{9,18}$/.test(ac)) {
          k.af = 1;
          nt.push(/\D/.test(ac) ? 'Non-digit characters in A/C' : ac.length < 9 ? 'Fewer than 9 digits' : 'More than 18 digits');
        }
      } else {
        k.am = 1;
        nt.push('Bank A/C column not mapped');
      }
      if (D.bf >= 0) {
        if (!ifr) { k.im = 1; nt.push('IFSC missing'); }
        else if (!IF.test(ifr)) {
          k.ii = 1;
          nt.push(ifc.length !== 11 ? `IFSC has ${ifc.length} valid chars (need 11)` : 'Wrong IFSC format');
          if (IF.test(ifc)) fix = ifc;
          else if (/^[A-Z]{4}O[A-Z0-9]{6}$/.test(ifc)) fix = ifc.slice(0, 4) + '0' + ifc.slice(5);
        }
      } else {
        k.im = 1;
        nt.push('IFSC column not mapped');
      }
      if (D.bn >= 0 && !bk) { k.bm = 1; nt.push('Bank name missing'); }
      if (bk && ifc.length >= 4 && HR.bmatch(ifc.slice(0, 4), bk) === false) {
        k.mm = 1;
        nt.push(`Sheet bank "${bk}" vs IFSC "${ifc.slice(0, 4)}" (${HR.BK[ifc.slice(0, 4)] || 'other bank'})`);
      }
      const gr = ac ? idx.get(ac.replace(/\D/g, '')) : null;
      if (gr && gr.length > 1) {
        const o = gr.filter((x) => x !== r);
        k[o.some((x) => nn(x[D.fn]) !== nn(r[D.fn])) ? 'sh' : 'dp'] = 1;
        nt.push('Account shared with: ' + o.slice(0, 3).map((x) => `${D.fe >= 0 ? (x[D.fe] || '-') : '-'} ${D.fn >= 0 ? (x[D.fn] || '') : ''}`).join(', '));
      }
      if (D.bp >= 0 && r[D.bp] && nn(r[D.bp]) !== nn(r[D.fn])) {
        k.nd = 1;
        nt.push('Bank name mismatch: ' + r[D.bp]);
      }
      return { r, n, k, nt, fix, ac, ifr, bk };
    });
  }

  function checkPayoutReadiness(rows) {
    const D = HR.D;
    if (!D || !rows || !rows.length) return new Map();
    D._bi = null;
    const audited = scanAudit(rows);
    const map = new Map();
    audited.forEach((res) => {
      const reasons = [];
      AK.forEach(([code, label]) => {
        if (res.k[code]) reasons.push(label);
      });
      // Ready only if no blocking bank audit flags
      const holdFlags = ['am', 'af', 'im', 'ii', 'mm', 'sh', 'dp', 'nd'].filter((c) => res.k[c]);
      const ready = holdFlags.length === 0;
      map.set(res.r, {
        ready,
        issues: res.k,
        reasons: reasons.join('; '),
        details: res.nt.join(' | '),
        suggestedIfsc: res.fix
      });
    });
    return map;
  }

  function runWholeAudit() {
    const D = HR.D;
    if (!D || (D.ba < 0 && D.bf < 0)) {
      $('#au').innerHTML = '<p class="ms e">No bank account or IFSC column was found in this sheet.</p>';
      return;
    }
    const res = scanAudit();
    const tot = res.length;
    const bad = res.filter((x) => Object.keys(x.k).length);
    const ct = AK.map(([c, l]) => [l, res.filter((x) => x.k[c]).length]);
    const g = (r, i) => (i >= 0 ? (r[i] ?? '') : '');
    const sp = new Map();
    res.forEach((x) => {
      const s = HR.key(x.r[D.sc]);
      if (!sp.has(s)) sp.set(s, []);
      sp.get(s).push(x);
    });

    AU = {
      sum: [['Total records', tot], ['Records with issues', bad.length], ['Records clean', tot - bad.length], ...ct],
      supH: ['Supplier', 'Records', 'With Issues', ...AK.map((a) => a[1])],
      sup: [...sp.keys()].sort(HR.ord).map((s) => {
        const q = sp.get(s);
        return [HR.lab(s), q.length, q.filter((x) => Object.keys(x.k).length).length, ...AK.map(([c]) => q.filter((x) => x.k[c]).length)];
      }),
      hd: ['Sheet row', 'Ep Number', 'Emp Name', 'Supplier', 'Bank account', 'IFSC', 'Bank name', 'Account check', 'Issues', 'Details', 'Suggested IFSC', ...AK.map((a) => a[1])],
      rows: bad.sort((a, b) => HR.ord(HR.key(a.r[D.sc]), HR.key(b.r[D.sc])) || a.n - b.n).map((x) => [
        x.r.rn || x.n + 2, g(x.r, D.fe), g(x.r, D.fn), HR.lab(HR.key(x.r[D.sc])), x.ac, x.ifr, x.bk, g(x.r, D.ac),
        AK.filter(([c]) => x.k[c]).map((a) => a[1]).join('; '), x.nt.join(' | '), x.fix, ...AK.map(([c]) => (x.k[c] ? 'Yes' : ''))
      ])
    };

    $('#au').innerHTML = `<div class="kp">${[['Records checked', tot], ['With issues', bad.length], ['Clean records', tot - bad.length]].map(([a, b]) => `<div class="k"><b>${HR.N(b)}</b><span>${a}</span></div>`).join('')}</div>` +
      `<div class="tw" style="margin-top:14px"><table><thead><tr><th>Audit Check</th><th class="num">Flagged Records</th></tr></thead><tbody>` +
      ct.map(([l, v]) => `<tr><td>${l}</td><td class="num"><span class="pl ${v ? 'no' : 'ok'}">${HR.N(v)}</span></td></tr>`).join('') +
      '</tbody></table></div>';
    $('#ad').hidden = $('#adp').hidden = false;
    HR.say('#m5', 'Audit complete. Download Excel (full row details) or PDF summary.', 'ok');
  }

  function init() {
    $('#bc').onclick = checkSingle;
    $('#ar').onclick = runWholeAudit;
    $('#ad').onclick = () => AU && HR.xo('#m5', HR.D.base + '_Bank_Audit.xlsx', () => HR.xlMulti([
      { name: 'Summary', headers: ['Check', 'Records'], rows: AU.sum },
      { name: 'By_Supplier', headers: AU.supH, rows: AU.sup },
      { name: 'Issues', headers: AU.hd, rows: AU.rows }
    ]));
    $('#adp').onclick = () => AU && HR.xo('#m5', HR.D.base + '_Bank_Audit_Summary.pdf', () =>
      HR.pdf(HR.D.base + ' | Bank Audit Summary', HR.meta(), ['Check', 'Count'], AU.sum));
    ['#ba', '#bi'].forEach((s) => $(s).addEventListener('keydown', (e) => { if (e.key === 'Enter') checkSingle(); }));
  }

  HR.bank = {
    init,
    scanAudit,
    checkPayoutReadiness,
    reset: () => { $('#bo').innerHTML = ''; $('#au').innerHTML = ''; $('#ad').hidden = $('#adp').hidden = true; AU = null; },
    prefill: (ac, ifsc) => {
      $('#ba').value = ac || '';
      $('#bi').value = ifsc || '';
      checkSingle();
    }
  };
})(window);
