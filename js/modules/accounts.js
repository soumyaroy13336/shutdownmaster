(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  let AXL = HR.loadLS('acc-v1', []);
  let AXS = null, AXV = null, AXQ = 0;

  const save = () => HR.saveLS('acc-v1', AXL, '#m15');

  HR.axN = (v) => {
    if (v == null || v === '') return null;
    const x = typeof v === 'number' ? v : +String(v).replace(/[,\u20B9\s]/g, '');
    return Number.isFinite(x) ? x : null;
  };

  function parseMonth(v) {
    if (v == null || v === '') return '';
    const s = String(v).trim();
    let m;
    if ((m = /^(\d{4})-(\d{1,2})/.exec(s))) return m[1] + '-' + m[2].padStart(2, '0');
    if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/.exec(s))) return m[3] + '-' + m[2].padStart(2, '0');
    if ((m = /([A-Za-z]{3,9})[\s'\u2019.\-\/]*(\d{4}|\d{2})\b/.exec(s))) {
      const i = HR.MN.findIndex((x) => x.toLowerCase() === m[1].slice(0, 3).toLowerCase());
      if (i >= 0) return (m[2].length === 2 ? '20' + m[2] : m[2]) + '-' + String(i + 1).padStart(2, '0');
    }
    return '';
  }

  const monLabel = (m) => (m ? HR.MN[+m.slice(5) - 1] + ' ' + m.slice(0, 4) : '-');

  async function readFile(f) {
    HR.say('#m15', 'Reading Wages Tracking file...');
    await HR.tick();
    try {
      const wb = new w.ExcelJS.Workbook();
      await wb.xlsx.load(await f.arrayBuffer());
      AXS = wb.worksheets.filter((ws) => ws.actualRowCount > 1).map((ws) => {
        const nc = ws.columnCount, rows = [];
        ws.eachRow((r) => {
          const x = [];
          for (let c = 1; c <= nc; c++) x.push(HR.nv(r.getCell(c).value));
          rows.push({ n: r.number, v: x });
        });
        return { name: ws.name, rows };
      });
      if (!AXS.length) throw new Error('No data rows found.');
      $('#axsh').innerHTML = AXS.map((s, i) => `<option value="${i}">${HR.E(s.name)} (${HR.N(s.rows.length)} rows)</option>`).join('');
      onSheetChange();
      if ($('#axmap')) $('#axmap').hidden = false;
      HR.expandUploadTile?.('axf');
      HR.reportUploadStatus?.('axf', `Read "${f.name}" — confirm column mapping below & click Import.`, '');
      HR.say('#m15', 'File read. Confirm column mapping in Upload Center and click Import.', 'ok');
    } catch (e) {
      HR.reportUploadStatus?.('axf', 'Could not read file: ' + (e && e.message || e), 'er');
      HR.say('#m15', 'Could not read file: ' + (e && e.message || e), 1);
    }
  }

  function onSheetChange() {
    const s = AXS[+$('#axsh').value];
    const kw = /supplier|contractor|vendor|gross|net|advance|commission|wage|month|payment/i;
    let b = 0, bn = -1;
    s.rows.slice(0, 25).forEach((r, i) => {
      const c = r.v.filter((x) => typeof x === 'string' && kw.test(x)).length;
      if (c > bn) { bn = c; b = i; }
    });
    $('#axh').value = s.rows[b].n;
    mapColumns();
  }

  function mapColumns() {
    const s = AXS[+$('#axsh').value];
    const hn = +$('#axh').value || 1;
    const hi = Math.max(0, s.rows.findIndex((r) => r.n >= hn));
    const hd = s.rows[hi].v.map((x, i) => String(x).trim() || 'Column ' + (i + 1));
    const opts = '<option value="-1">(none)</option>' + hd.map((h, i) => `<option value="${i}">${HR.E(h)}</option>`).join('');
    const pk = (id, re) => { $(id).innerHTML = opts; $(id).value = hd.findIndex((h) => re.test(h)); };
    pk('#axcs', /supplier|contractor|vendor|agency|party/i);
    pk('#axcm', /month|period|date/i);
    pk('#axcg', /gross/i);
    pk('#axcn', /net/i);
    pk('#axca', /advance|adv/i);
    pk('#axcc', /commission|comm/i);
    $('#axpv').textContent = `${HR.N(s.rows.length - hi - 1)} data rows below header`;
  }

  function importMapped() {
    const s = AXS[+$('#axsh').value];
    const hn = +$('#axh').value || 1;
    const hi = Math.max(0, s.rows.findIndex((r) => r.n >= hn));
    const c = (id) => +$(id).value;
    const cs = c('#axcs'), cm = c('#axcm'), cg = c('#axcg'), cn = c('#axcn'), ca = c('#axca'), cc = c('#axcc');
    const dm = $('#axmo').value;
    if (cs < 0 || (cg < 0 && cn < 0 && ca < 0 && cc < 0)) {
      return HR.say('#m15', 'Select supplier column and at least one amount column.', 1);
    }
    const mp = new Map();
    let used = 0, skip = 0;
    s.rows.slice(hi + 1).forEach((r) => {
      const sp = String(r.v[cs] ?? '').trim();
      if (!sp || /total/i.test(sp)) { skip++; return; }
      const g = cg < 0 ? null : HR.axN(r.v[cg]);
      const n = cn < 0 ? null : HR.axN(r.v[cn]);
      const a = ca < 0 ? null : HR.axN(r.v[ca]);
      const k = cc < 0 ? null : HR.axN(r.v[cc]);
      if ([g, n, a, k].every((x) => x == null)) { skip++; return; }
      const m = (cm < 0 ? '' : parseMonth(r.v[cm])) || dm;
      const id = HR.key(sp) + '|' + m;
      const o = mp.get(id) || { s: HR.key(sp), m, g: 0, n: 0, a: 0, c: null };
      o.g += g || 0;
      o.n += n || 0;
      o.a += a || 0;
      if (k != null) o.c = (o.c || 0) + k;
      mp.set(id, o);
      used++;
    });
    AXL = ($('#axr').checked ? [] : AXL).concat([...mp.values()]);
    save();
    refreshControls();
    HR.reportUploadStatus?.('axf', `Imported ${HR.N(used)} rows (${HR.N(mp.size)} supplier-month entries).`, 'ok');
    HR.say('#m15', `Imported ${HR.N(used)} rows as ${HR.N(mp.size)} supplier-month entries (${HR.N(skip)} skipped).`, 'ok');
  }

  function refreshControls() {
    const o = $('#axsu').value;
    const ks = [...new Set(AXL.map((e) => e.s))].sort(HR.ord);
    $('#axsu').innerHTML = '<option value="*">All suppliers</option>' +
      ks.map((k) => `<option value="${HR.E(k)}">${HR.E(HR.lab(k))}</option>`).join('');
    $('#axsu').value = ks.includes(o) || o === '*' ? o : '*';
    if ($('#axsu').selectedIndex < 0) $('#axsu').value = '*';

    $('#axdl').innerHTML = [...new Set([...ks, ...(HR.D ? [...HR.G.keys()] : [])])]
      .filter(Boolean).sort(HR.ord).map((k) => `<option value="${HR.E(k)}">`).join('');
    render();
  }

  function render() {
    const f = $('#axfr').value, t = $('#axto').value, p = +$('#axcp').value || 0;
    const ic = $('#axic').checked, su = $('#axsu').value || '*';
    const r2 = HR.r2;

    const L = AXL.map((e, i) => ({ ...e, i }))
      .filter((e) => (su === '*' || e.s === su) && (!f || !e.m || e.m >= f) && (!t || !e.m || e.m <= t))
      .map((e) => {
        const c = r2(e.c ?? (e.g * p) / 100);
        return { ...e, c, pay: r2(e.n + (ic ? c : 0) - e.a) };
      });

    const sum = (a, k) => r2(a.reduce((x, e) => x + e[k], 0));
    let hd, rows, title;

    if (su === '*') {
      const m = new Map();
      L.forEach((e) => {
        if (!m.has(e.s)) m.set(e.s, []);
        m.get(e.s).push(e);
      });
      hd = ['Supplier', 'Entries', 'Gross wage', 'Net payment', 'Advance', 'Commission', 'Payable'];
      rows = [...m.keys()].sort(HR.ord).map((k) => {
        const a = m.get(k);
        return [HR.lab(k), a.length, sum(a, 'g'), sum(a, 'n'), sum(a, 'a'), sum(a, 'c'), sum(a, 'pay')];
      });
      title = 'Supplier Accounts Summary';
    } else {
      hd = ['Month', 'Gross wage', 'Net payment', 'Advance', 'Commission', 'Payable', 'Running balance'];
      L.sort((a, b) => (a.m || '').localeCompare(b.m || '') || a.i - b.i);
      let bal = 0;
      rows = L.map((e) => [monLabel(e.m), e.g, e.n, e.a, e.c, e.pay, (bal = r2(bal + e.pay))]);
      title = 'Supplier Account Statement: ' + HR.lab(su);
    }

    const tot = su === '*'
      ? ['Total', rows.reduce((x, r) => x + r[1], 0), ...[2, 3, 4, 5, 6].map((j) => r2(rows.reduce((x, r) => x + r[j], 0)))]
      : ['Total', sum(L, 'g'), sum(L, 'n'), sum(L, 'a'), sum(L, 'c'), sum(L, 'pay'), ''];

    $('#ax-kpi').innerHTML = L.length
      ? [
          ['Gross Wage', HR.RS(sum(L, 'g'))],
          ['Net Payment', HR.RS(sum(L, 'n'))],
          ['Advance Paid', HR.RS(sum(L, 'a'))],
          ['Commission', HR.RS(sum(L, 'c'))],
          ['Balance Payable', HR.RS(sum(L, 'pay'))]
        ].map(([a, b]) => `<div class="k"><b>${b}</b><span>${a}</span></div>`).join('')
      : '';

    const fm = (v) => (typeof v === 'number' ? HR.axA(v) : HR.E(v));
    $('#axt').innerHTML = rows.length
      ? `<table><thead><tr>${hd.map((h, i) => `<th class="${i ? 'num' : ''}">${h}</th>`).join('')}${su === '*' ? '' : '<th></th>'}</tr></thead><tbody>` +
        rows.map((r, x) => `<tr>${r.map((v, i) => `<td class="${i ? 'num' : ''}">${i === 1 && su === '*' ? HR.N(v) : fm(v)}</td>`).join('')}${su === '*' ? '' : `<td><button class="bt g s" type="button" data-del="${L[x].i}">Delete</button></td>`}</tr>`).join('') +
        `</tbody><tfoot><tr>${tot.map((v, i) => `<td class="${i ? 'num' : ''}">${i === 1 && su === '*' ? HR.N(v) : fm(v)}</td>`).join('')}${su === '*' ? '' : '<td></td>'}</tr></tfoot></table>`
      : '';

    $('#axtt').textContent = rows.length
      ? `${su === '*' ? HR.N(rows.length) + ' suppliers' : HR.N(rows.length) + ' entries'} | Payable total ${HR.RS(tot[su === '*' ? 6 : 5])}`
      : 'No entries yet. Import the Wages Tracking sheet or add an entry above.';

    AXV = rows.length
      ? { title, sub: `Period: ${f || 'start'} to ${t || 'latest'} | Payable = Net ${ic ? '+ Commission ' : ''}- Advance | ${HR.meta()}`, hd, rows: [...rows, tot], su }
      : null;
    $('#axx').disabled = $('#axp').disabled = !AXV;

    // Cross-compare against Monthly Payroll when Master Sheet is loaded
    if ($('#ax-recon')) {
      if (HR.D && HR.payroll?.getApprovedTotalsBySupplier) {
        const payM = f || t || $('#pym')?.value || new Date().toISOString().slice(0, 7);
        const payMap = HR.payroll.getApprovedTotalsBySupplier(payM);
        const stmtBySup = new Map();
        L.forEach((e) => {
          const prev = stmtBySup.get(e.s) || { g: 0, pay: 0 };
          prev.g = r2(prev.g + e.g);
          prev.pay = r2(prev.pay + e.pay);
          stmtBySup.set(e.s, prev);
        });
        const allSups = [...new Set([...payMap.keys(), ...stmtBySup.keys()])].sort(HR.ord);
        const compRows = allSups
          .filter((k) => su === '*' || k === su)
          .map((k) => {
            const pRec = payMap.get(k) || { gross: 0, net: 0, ctc: 0 };
            const sRec = stmtBySup.get(k) || { g: 0, pay: 0 };
            const diff = r2(sRec.pay - pRec.net);
            return [HR.lab(k), pRec.gross, pRec.net, sRec.g, sRec.pay, diff];
          })
          .filter((x) => x[1] || x[2] || x[3] || x[4]);

        $('#ax-recon').innerHTML = compRows.length
          ? `<h3 style="margin-bottom:6px">Approved Payroll vs Supplier Statement Check (Payroll Month: ${HR.E(payM)})</h3>` +
            `<div class="tw"><table><thead><tr><th>Supplier</th><th class="num">Payroll Gross</th><th class="num">Payroll Net</th><th class="num">Statement Gross</th><th class="num">Statement Payable</th><th class="num">Difference (Stmt - Pay Net)</th></tr></thead><tbody>` +
            compRows.map(([sName, pg, pn, sg, sp, df]) =>
              `<tr><td><b>${HR.E(sName)}</b></td><td class="num">${HR.RS(pg)}</td><td class="num">${HR.RS(pn)}</td><td class="num">${HR.RS(sg)}</td><td class="num">${HR.RS(sp)}</td>` +
              `<td class="num"><span class="pl ${Math.abs(df) < 1 ? 'ok' : 'wn'}">${df > 0 ? '+' : ''}${HR.RS(df)}</span></td></tr>`
            ).join('') + '</tbody></table></div>'
          : '';
      } else {
        $('#ax-recon').innerHTML = '';
      }
    }
  }

  function init() {
    $('#axf').onchange = (e) => e.target.files[0] && readFile(e.target.files[0]);
    $('#axsh').onchange = onSheetChange;
    $('#axh').onchange = mapColumns;
    $('#axi').onclick = importMapped;
    $('#axa').onclick = () => {
      const s = $('#axs').value.trim();
      const n = (id) => ($(id).value === '' ? null : +$(id).value);
      if (!s) return HR.say('#m15', 'Enter the supplier name.', 1);
      AXL.push({ s: HR.key(s), m: $('#axmm').value, g: n('#axg') || 0, n: n('#axn') || 0, a: n('#axd') || 0, c: n('#axk') });
      save();
      ['#axg', '#axn', '#axd', '#axk'].forEach((i) => { $(i).value = ''; });
      refreshControls();
      HR.say('#m15', 'Entry added.', 'ok');
    };
    ['#axsu', '#axfr', '#axto', '#axic'].forEach((i) => { $(i).onchange = render; });
    $('#axcp').oninput = render;
    $('#axt').onclick = (e) => {
      const b = e.target.closest('[data-del]');
      if (!b) return;
      AXL.splice(+b.dataset.del, 1);
      save();
      refreshControls();
    };
    $('#axcl').onclick = () => {
      if (!AXQ) {
        AXQ = 1;
        $('#axcl').textContent = 'Click again to confirm';
        setTimeout(() => { AXQ = 0; $('#axcl').textContent = 'Clear all entries'; }, 4000);
        return;
      }
      AXQ = 0;
      $('#axcl').textContent = 'Clear all entries';
      AXL = [];
      save();
      refreshControls();
      HR.say('#m15', 'All entries cleared.');
    };
    const fileStem = (ext) => (AXV.su === '*' ? 'Supplier_Accounts_Summary' : 'Account_Statement_' + HR.slug(HR.lab(AXV.su))) + ext;
    $('#axx').onclick = () => AXV && HR.xo('#m15', fileStem('.xlsx'), () => HR.xl(AXV.hd, AXV.rows, 'Accounts'));
    $('#axp').onclick = () => AXV && HR.xo('#m15', fileStem('.pdf'), () => HR.pdf(AXV.title, AXV.sub, AXV.hd, AXV.rows.map((r) => r.map((v, i) => (typeof v === 'number' ? (AXV.su === '*' && i === 1 ? String(v) : HR.axA(v)) : v)))));
  }

  HR.accounts = {
    init,
    refresh: refreshControls,
    getData: () => AXL,
    setData: (arr) => { if (Array.isArray(arr)) { AXL = arr; save(); refreshControls(); } }
  };
})(window);
