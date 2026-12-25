(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  const IFRE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
  const isoD = (v) => {
    const dt = HR.parseDateSmart(v);
    if (dt) return HR.isoFromDate(dt);
    const m = /(\d{1,2})\D+(\d{1,2})\D+(\d{4})/.exec(String(v ?? ''));
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
  };
  const fD = (s) => (s ? s.split('-').reverse().join('-') : '');
  const todayU = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  const dLeft = (s) => (s ? Math.round((Date.parse(s) - todayU()) / 864e5) : null);

  let RR = HR.loadLS('room-v1', []).map((r, i) => ({ id: r.id || ('RR-' + (i + 1) + '-' + HR.slug(r.vendor || 'V').slice(0, 8)), ...r }));
  let CB = HR.loadLS('cash-v1', []);
  let RRV = [], CBV = [], CBS = [], CBQ = 0, RQ = 0;

  async function rdWb(f) {
    const wb = new w.ExcelJS.Workbook();
    await wb.xlsx.load(await f.arrayBuffer());
    return wb.worksheets.filter((ws) => ws.actualRowCount > 0).map((ws) => {
      const nc = ws.columnCount, rows = [];
      ws.eachRow((r) => {
        const x = [];
        for (let c = 1; c <= nc; c++) {
          const k = r.getCell(c);
          x.push(k.type === 1 ? '' : HR.nv(k.value));
        }
        rows.push({ n: r.number, v: x });
      });
      return { name: ws.name, hid: ws.state !== 'visible', rows };
    });
  }

  // ROOM RENT
  const RRF = [
    ['sr', /^sr/i], ['site', /^site/i], ['vendor', /vendor/i], ['nature', /nature/i],
    ['start', /start/i], ['end', /^end/i], ['cap', /capacity/i], ['type', /room type/i],
    ['rooms', /no\.?\s*of\s*room/i], ['months', /months/i], ['price', /price/i], ['total', /^total amount/i],
    ['elec', /electric/i], ['broker', /broker charges/i], ['tds', /^tds/i], ['dep', /deposit|advance/i],
    ['rent', /room rent amt/i], ['brk', /brok.*amt/i], ['net', /net payable/i], ['bn', /beneficiary.*name/i],
    ['ac', /a\/c no|account no/i], ['bank', /bank name/i], ['ifsc', /ifs/i], ['pan', /^pan no/i],
    ['aad', /aadhar|aadhaar/i], ['pst', /status/i], ['pd', /payment date/i], ['rem', /remark/i]
  ];

  function rrParse(rows, old) {
    const hi = rows.findIndex((r) => r.v.some((c) => /net payable/i.test(c)));
    if (hi < 0) throw new Error('A header row with "Net Payable" was not found.');
    const hd = rows[hi].v.map((x) => String(x).trim());
    const ix = {};
    RRF.forEach(([k, re]) => { ix[k] = hd.findIndex((h) => re.test(h)); });
    const g = (r, k) => (ix[k] < 0 ? '' : r.v[ix[k]]);
    const t = (r, k) => String(g(r, k) ?? '').trim();
    const n = (r, k) => HR.axN(g(r, k));
    const L = [];
    let skip = 0;

    rows.slice(hi + 1).forEach((r) => {
      const v = t(r, 'vendor'), b = t(r, 'bn');
      if ((!v && !b) || /total/i.test(v)) { skip++; return; }
      const o = {
        sr: t(r, 'sr'), site: t(r, 'site'), vendor: v || b, nature: t(r, 'nature'),
        start: isoD(g(r, 'start')), end: isoD(g(r, 'end')), cap: n(r, 'cap'), type: t(r, 'type'),
        rooms: n(r, 'rooms'), months: n(r, 'months'), price: n(r, 'price'), total: n(r, 'total'),
        elec: n(r, 'elec'), broker: n(r, 'broker'), tds: n(r, 'tds'), dep: n(r, 'dep'),
        rent: n(r, 'rent') || 0, brk: n(r, 'brk') || 0, net: n(r, 'net') || 0,
        bn: b, ac: t(r, 'ac').replace(/\s/g, ''), bank: t(r, 'bank'),
        ifsc: t(r, 'ifsc').toUpperCase().replace(/\s/g, ''), pan: t(r, 'pan').toUpperCase(),
        aad: t(r, 'aad').replace(/\s/g, ''), pst: t(r, 'pst'), pd: isoD(g(r, 'pd')), rem: t(r, 'rem')
      };
      o.id = 'RR-' + (L.length + 1) + '-' + HR.slug(o.vendor || 'V').slice(0, 8);
      o.pd = o.pd || old.get(o.ac + '|' + o.vendor + '|' + o.start) || '';
      L.push(o);
    });
    return { L, skip };
  }

  async function rrRead(f) {
    HR.say('#m16', 'Reading Room Rent file...');
    await HR.tick();
    try {
      const ss = (await rdWb(f)).filter((s) => !s.hid);
      const s = ss.find((x) => x.rows.some((r) => r.v.some((c) => /net payable/i.test(c)) && r.v.some((c) => /vendor/i.test(c))));
      if (!s) throw new Error('No sheet with Vendor and Net Payable columns was found.');
      const R = rrParse(s.rows, new Map(RR.filter((r) => r.pd).map((r) => [r.ac + '|' + r.vendor + '|' + r.start, r.pd])));
      RR = R.L;
      HR.saveLS('room-v1', RR, '#m16');
      rrInitUI();
      HR.say('#m16', `Imported ${HR.N(RR.length)} records from "${s.name}". ${HR.N(R.skip)} rows skipped.`, 'ok');
    } catch (e) {
      HR.say('#m16', 'Could not read file: ' + (e && e.message || e), 1);
    }
  }

  function rrChk(r, dup) {
    const k = [];
    if (!r.ac) k.push('Account missing');
    else if (!/^\d{9,18}$/.test(r.ac)) k.push('Account format');
    if (!r.ifsc) k.push('IFSC missing');
    else if (!IFRE.test(r.ifsc)) k.push('IFSC invalid');
    else if (r.bank && HR.bmatch(r.ifsc.slice(0, 4), r.bank) === false) k.push('Bank/IFSC mismatch');
    if (!r.pan) k.push('PAN missing');
    else if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(r.pan)) k.push('PAN invalid');
    if (!/^\d{12}$/.test(r.aad)) k.push('Aadhaar not 12 digits');
    if (r.pst && !/^yes$/i.test(r.pst)) k.push('PAN/Aadhaar status: ' + r.pst);
    if (dup > 1) k.push('Account in ' + dup + ' rows');
    return k;
  }

  const rrCt = (dl) => (dl == null ? '' : dl < 0 ? 'Expired' : dl <= 15 ? 'Ends in ' + dl + 'd' : 'Active');

  function rrInitUI() {
    const o = $('#rrs').value;
    const ss = [...new Set(RR.map((r) => r.site).filter(Boolean))].sort();
    $('#rrs').innerHTML = '<option value="">All sites</option>' + ss.map((s) => `<option value="${HR.E(s)}">${HR.E(s)}</option>`).join('');
    $('#rrs').value = ss.includes(o) ? o : '';
    if ($('#rrn')) $('#rrn').textContent = RR.length ? `${HR.N(RR.length)} records loaded` : 'No data loaded';
    HR.refreshUploadHub?.();
    rrRender();
    populateCashLinks();
  }

  function rrRender() {
    const q = $('#rrq').value.trim().toLowerCase(), sf = $('#rrs').value, cf = $('#rrc').value;
    const dc = new Map();
    RR.forEach((r) => { if (r.ac) dc.set(r.ac, (dc.get(r.ac) || 0) + 1); });
    const A = RR.map((r, i) => ({ r, i, k: rrChk(r, dc.get(r.ac) || 0), dl: dLeft(r.end) }));
    const L = A.filter(({ r, k, dl }) =>
      (!q || [r.id, r.vendor, r.bn, r.ac, r.rem, r.site].join('|').toLowerCase().includes(q)) &&
      (!sf || r.site === sf) &&
      (cf === '' || (cf === 'p' && !r.pd) || (cf === 'd' && r.pd) || (cf === 'e' && dl != null && dl < 0) || (cf === 's' && dl != null && dl >= 0 && dl <= 15) || (cf === 'i' && k.length))
    );
    const S = (a, f) => a.reduce((t, x) => t + f(x), 0);
    const pd = A.filter((x) => x.r.pd);
    RRV = L;

    $('#rrk').innerHTML = [
      ['Records', HR.N(A.length)],
      ['Net payable', HR.RS(S(A, (x) => x.r.net))],
      ['Paid', HR.RS(S(pd, (x) => x.r.net))],
      ['Pending', HR.RS(S(A, (x) => x.r.net) - S(pd, (x) => x.r.net))],
      ['Ending <=15d', HR.N(A.filter((x) => x.dl != null && x.dl >= 0 && x.dl <= 15).length)],
      ['With check issues', HR.N(A.filter((x) => x.k.length).length)]
    ].map(([a, b]) => `<div class="k"><b>${b}</b><span>${a}</span></div>`).join('');

    $('#rrt').innerHTML = A.length
      ? `<table><thead><tr><th>Bill ID / Sr</th><th>Vendor</th><th>Site</th><th>Start</th><th>End</th><th class="num">Room rent</th><th class="num">Brokerage</th><th class="num">Net payable</th><th>Payment date / Link</th><th>Contract</th><th>Checks</th></tr></thead><tbody>` +
        L.map(({ r, i, k, dl }) => `<tr><td><small><b>${HR.E(r.id || '')}</b></small> ${HR.E(r.sr)}</td><td><b>${HR.E(r.vendor)}</b></td><td>${HR.E(r.site)}</td><td>${fD(r.start)}</td><td>${fD(r.end)}</td><td class="num">${HR.axA(r.rent)}</td><td class="num">${HR.axA(r.brk)}</td><td class="num"><b>${HR.axA(r.net)}</b></td><td><input type="date" data-pd="${i}" value="${r.pd}">${r.linkedCashRef ? '<br><span class="pl ok">Paid via Cash Book</span>' : ''}</td><td>${dl == null ? '' : `<span class="pl ${dl < 0 ? 'no' : dl <= 15 ? 'wn' : 'ok'}">${rrCt(dl)}</span>`}</td><td>${k.length ? `<span class="pl no" title="${HR.E(k.join('; '))}">${k.length} issue${k.length > 1 ? 's' : ''}</span>` : '<span class="pl ok">OK</span>'}</td></tr>`).join('') +
        `</tbody><tfoot><tr><td></td><td>Total (${HR.N(L.length)})</td><td></td><td></td><td></td><td class="num">${HR.axA(S(L, (x) => x.r.rent))}</td><td class="num">${HR.axA(S(L, (x) => x.r.brk))}</td><td class="num">${HR.axA(S(L, (x) => x.r.net))}</td><td></td><td></td><td></td></tr></tfoot></table>`
      : '<p class="mu" style="padding:14px">Import the Room Rent master sheet to start.</p>';

    $('#rrx').disabled = $('#rrp').disabled = $('#rra').disabled = !L.length;
  }

  function populateCashLinks() {
    if ($('#cb-rr')) {
      const old = $('#cb-rr').value;
      $('#cb-rr').innerHTML = '<option value="">None (Regular Expense)</option>' +
        RR.map((r) => `<option value="${HR.E(r.id)}">${HR.E(r.id)} | ${HR.E(r.vendor)} (${HR.RS(r.net)})${r.pd ? ' [PAID]' : ' [UNPAID]'}</option>`).join('');
      if (RR.some((r) => r.id === old)) $('#cb-rr').value = old;
    }
    if ($('#cb-wo-dl')) {
      $('#cb-wo-dl').innerHTML = (HR.getActiveWorkOrders ? HR.getActiveWorkOrders() : []).map((wo) => `<option value="${HR.E(wo)}">`).join('');
    }
  }

  // CASH BOOK
  const cbD = (v) => {
    if (v === '' || v == null) return '';
    if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10);
    return isoD(v);
  };

  function cbParse(rows) {
    const hi = rows.findIndex((r) => r.v.some((c) => /^date/i.test(String(c).trim())) && r.v.some((c) => /^amount/i.test(String(c).trim())));
    if (hi < 0) throw new Error('Header row with Date and Amount not found.');
    const hd = rows[hi].v.map((x) => String(x).trim());
    const f = (re) => hd.findIndex((h) => re.test(h));
    const c = { d: f(/^date/i), h: f(/budg/i), s: f(/^site/i), p: f(/paid\s*to/i), c: f(/classif/i), n: f(/particular/i), a: f(/^amount/i), r: f(/remark/i) };
    const L = [];
    let site = '', skip = 0;

    rows.slice(hi + 1).forEach((r) => {
      const g = (k) => (c[k] < 0 ? '' : r.v[c[k]]);
      const lab = [g('p'), g('c'), g('n')].map((x) => String(x).trim()).join(' ');
      if (c.s >= 0 && String(g('s')).trim()) site = String(g('s')).trim();
      if (/rec(ei|ie)ved|from\s*ho/i.test(lab)) {
        const nums = r.v.map(HR.axN).filter((x) => x != null && x > 0);
        if (nums.length) L.push({ t: 'rec', d: '', h: '', s: '', p: 'Head Office', c: '', n: lab.trim(), a: nums[nums.length - 1], r: '' });
        else skip++;
        return;
      }
      if (/total|balance/i.test(lab) && !String(g('d')).trim()) { skip++; return; }
      const a = HR.axN(g('a'));
      if (!a || a <= 0) { skip++; return; }
      const cl = String(g('c')).trim() || String(g('h')).trim();
      L.push({ t: 'exp', d: cbD(g('d')), h: String(g('h')).trim(), s: site, p: String(g('p')).trim(), c: cl, n: String(g('n')).trim(), a, r: String(g('r')).trim() });
    });
    return { L, skip };
  }

  async function cbRead(f) {
    HR.say('#m17', 'Reading Cash Book file...');
    await HR.tick();
    try {
      CBS = (await rdWb(f)).filter((s) => s.rows.some((r) => r.v.some((c) => /^amount/i.test(String(c).trim()))));
      if (!CBS.length) throw new Error('No sheet with Date and Amount columns found.');
      $('#cbsh').innerHTML = CBS.map((s, i) => `<option value="${i}">${HR.E(s.name)}${s.hid ? ' (hidden)' : ''} | ${HR.N(s.rows.length)} rows</option>`).join('');
      $('#cbsh').value = Math.max(0, CBS.findIndex((s) => !s.hid));
      if ($('#cbm')) $('#cbm').hidden = false;
      HR.expandUploadTile?.('cbf');
      HR.reportUploadStatus?.('cbf', `Read "${f.name}" — choose sheet below & click Import.`, '');
      HR.say('#m17', 'File read. Confirm sheet in Upload Center and click Import.', 'ok');
    } catch (e) {
      HR.reportUploadStatus?.('cbf', 'Could not read file: ' + (e && e.message || e), 'er');
      HR.say('#m17', 'Could not read file: ' + (e && e.message || e), 1);
    }
  }

  function cbImport() {
    try {
      const R = cbParse(CBS[+$('#cbsh').value].rows);
      const sg = (e) => [e.t, e.d, e.p, e.n, e.a].join('|');
      if ($('#cbr').checked) CB = [];
      const have = new Set(CB.map(sg));
      let add = 0, dup = 0;
      R.L.forEach((e) => {
        if (have.has(sg(e))) dup++;
        else { CB.push(e); have.add(sg(e)); add++; }
      });
      HR.saveLS('cash-v1', CB, '#m17');
      cbInitUI();
      HR.reportUploadStatus?.('cbf', `Imported ${HR.N(add)} entries (${HR.N(dup)} duplicates skipped).`, 'ok');
      HR.say('#m17', `Imported ${HR.N(add)} entries (${HR.N(dup)} duplicates, ${HR.N(R.skip)} blank/total skipped).`, 'ok');
    } catch (e) {
      HR.say('#m17', e.message, 1);
    }
  }

  const axL = (m) => (m ? HR.MN[+m.slice(5) - 1] + ' ' + m.slice(0, 4) : '');

  function cbInitUI() {
    const o = [$('#cbs').value, $('#cbc').value];
    const u = (k) => [...new Set(CB.map((e) => e[k]).filter(Boolean))].sort();
    const ss = u('s'), cs = u('c');
    $('#cbs').innerHTML = '<option value="">All sites</option>' + ss.map((s) => `<option value="${HR.E(s)}">${HR.E(s)}</option>`).join('');
    $('#cbc').innerHTML = '<option value="">All classifications</option>' + cs.map((s) => `<option value="${HR.E(s)}">${HR.E(s)}</option>`).join('');
    $('#cbs').value = ss.includes(o[0]) ? o[0] : '';
    $('#cbc').value = cs.includes(o[1]) ? o[1] : '';
    $('#cbdl').innerHTML = ss.map((s) => `<option value="${HR.E(s)}">`).join('');
    $('#cbdc').innerHTML = cs.map((s) => `<option value="${HR.E(s)}">`).join('');
    populateCashLinks();
    cbRender();
  }

  function cbRender() {
    const f = $('#cbfr').value, t = $('#cbto').value, sf = $('#cbs').value, cf = $('#cbc').value, q = $('#cbq').value.trim().toLowerCase();
    const L = CB.map((e, i) => ({ ...e, i })).filter((e) =>
      (!f || (e.d && e.d >= f)) && (!t || (e.d && e.d <= t)) && (!sf || e.s === sf) && (!cf || e.c === cf) && (!q || [e.p, e.n, e.h, e.wo, e.rrId].join('|').toLowerCase().includes(q))
    ).sort((a, b) => (a.d || '9999').localeCompare(b.d || '9999') || a.i - b.i);

    const rec = HR.r2(L.filter((e) => e.t === 'rec').reduce((x, e) => x + e.a, 0));
    const exp = HR.r2(L.filter((e) => e.t === 'exp').reduce((x, e) => x + e.a, 0));
    const bal = HR.r2(rec - exp);
    let run = 0;
    CBV = L.map((e, k) => {
      run = HR.r2(run + (e.t === 'rec' ? e.a : -e.a));
      return [k + 1, fD(e.d), e.h, e.s, e.p, e.c, e.n, e.t === 'exp' ? e.a : '', e.t === 'rec' ? e.a : '', run, [e.r, e.wo ? 'WO:' + e.wo : '', e.rrId ? 'Bill:' + e.rrId : ''].filter(Boolean).join(' | ')];
    });
    CBV.tot = [exp, rec, bal];

    $('#cbk').innerHTML = [['Entries', HR.N(L.length)], ['Received', HR.RS(rec)], ['Expenses', HR.RS(exp)], ['Balance', HR.RS(bal)]].map(([a, b]) => `<div class="k"><b>${b}</b><span>${a}</span></div>`).join('');

    const gp = (f2, h) => {
      const m = new Map();
      L.forEach((e) => {
        const k = f2(e) || '(blank)', o = m.get(k) || [0, 0];
        if (e.t === 'exp') { o[0] += e.a; o[1]++; }
        m.set(k, o);
      });
      const rs = [...m].filter((x) => x[1][1]).sort((a, b) => b[1][0] - a[1][0]);
      return rs.length
        ? `<table><thead><tr><th>${h}</th><th class="num">Count</th><th class="num">Expenses</th></tr></thead><tbody>${rs.map(([k, o]) => `<tr><td>${HR.E(k)}</td><td class="num">${HR.N(o[1])}</td><td class="num">${HR.axA(HR.r2(o[0]))}</td></tr>`).join('')}</tbody></table>`
        : '';
    };
    $('#cbb1').innerHTML = gp((e) => e.c, 'By classification');
    $('#cbb2').innerHTML = gp((e) => e.s, 'By site');
    $('#cbb3').innerHTML = gp((e) => (e.d ? axL(e.d.slice(0, 7)) : ''), 'By month');

    $('#cbt').innerHTML = L.length
      ? `<table><thead><tr><th>Sr</th><th>Date</th><th>Budget</th><th>Site / WO</th><th>Paid to / from</th><th>Classification</th><th>Particular / Linked Bill</th><th class="num">Expense</th><th class="num">Receipt</th><th class="num">Balance</th><th></th></tr></thead><tbody>` +
        L.map((e, k) => `<tr><td>${k + 1}</td><td>${fD(e.d)}</td><td>${HR.E(e.h)}</td><td>${HR.E(e.s)}${e.wo ? `<br><small class="mu">${HR.E(e.wo)}</small>` : ''}</td><td>${HR.E(e.p)}</td><td>${HR.E(e.c)}</td><td>${HR.E(e.n)}${e.rrId ? `<br><span class="pl ok">Linked ${HR.E(e.rrId)}</span>` : ''}</td><td class="num">${e.t === 'exp' ? HR.axA(e.a) : ''}</td><td class="num">${e.t === 'rec' ? HR.axA(e.a) : ''}</td><td class="num"><b>${HR.axA(CBV[k][9])}</b></td><td><button class="bt g s" type="button" data-cd="${e.i}">Delete</button></td></tr>`).join('') +
        `</tbody><tfoot><tr><td></td><td colspan="6">Total</td><td class="num">${HR.axA(exp)}</td><td class="num">${HR.axA(rec)}</td><td class="num">${HR.axA(bal)}</td><td></td></tr></tfoot></table>`
      : '<p class="mu" style="padding:14px">No entries yet. Import a cash book sheet or add an entry above.</p>';

    $('#cbx').disabled = $('#cbpd').disabled = !L.length;
    HR.planning?.refreshBudget?.();
  }

  function init() {
    // Room Rent bindings
    $('#rrf').onchange = (e) => e.target.files[0] && rrRead(e.target.files[0]);
    ['#rrs', '#rrc'].forEach((i) => { $(i).onchange = rrRender; });
    $('#rrq').oninput = rrRender;
    $('#rrt').onchange = (e) => {
      const i = e.target.dataset.pd;
      if (i == null) return;
      RR[+i].pd = e.target.value;
      HR.saveLS('room-v1', RR, '#m16');
      rrRender();
      populateCashLinks();
      HR.planning?.refreshBudget?.();
    };
    const rrX = (fn) => RRV.map(({ r, k, dl }) => fn(r, k, dl));
    $('#rrx').onclick = () => HR.xo('#m16', 'Room_Rent_Register.xlsx', () => HR.xl(
      ['Sr', 'Site / job', 'Vendor', 'Nature', 'Start date', 'End date', 'Room capacity', 'Room type', 'No. of rooms', 'Months', 'Price', 'Total amount', 'Electricity', 'Broker charges', 'TDS', 'Deposit / advance', 'Room rent amt', 'Brokerage amt', 'Net payable', 'Beneficiary name', 'Account no', 'Bank', 'IFSC', 'PAN', 'Aadhaar', 'PAN/Aadhaar status', 'Payment date', 'Remark', 'Contract', 'Checks'],
      rrX((r, k, dl) => [r.sr, r.site, r.vendor, r.nature, fD(r.start), fD(r.end), r.cap ?? '', r.type, r.rooms ?? '', r.months ?? '', r.price ?? '', r.total ?? '', r.elec ?? '', r.broker ?? '', r.tds ?? '', r.dep ?? '', r.rent, r.brk, r.net, r.bn, r.ac, r.bank, r.ifsc, r.pan, r.aad, r.pst, fD(r.pd), r.rem, rrCt(dl), k.join('; ')]),
      'Room_Rent'
    ));
    $('#rrp').onclick = () => HR.xo('#m16', 'Room_Rent_Register.pdf', () => HR.pdf(
      'Room Rent Register',
      `${HR.N(RRV.length)} records | ${HR.meta()}`,
      ['Sr', 'Vendor', 'Site', 'Start', 'End', 'Room rent', 'Brokerage', 'Net payable', 'Payment date', 'Contract', 'Checks'],
      rrX((r, k, dl) => [r.sr, r.vendor, r.site, fD(r.start), fD(r.end), HR.axA(r.rent), HR.axA(r.brk), HR.axA(r.net), fD(r.pd), rrCt(dl), k.join('; ')])
    ));
    $('#rra').onclick = () => {
      const L = RRV.filter((x) => !x.r.pd);
      if (!L.length) return HR.say('#m16', 'No pending payments in current view.', 1);
      HR.xo('#m16', 'Room_Rent_Payment_Advice.xlsx', () => HR.xl(['Sr', 'Beneficiary name', 'Account number', 'Bank', 'IFSC', 'Net payable', 'Vendor', 'Site', 'Remark'],
        L.map(({ r }) => [r.sr, r.bn || r.vendor, r.ac, r.bank, r.ifsc, r.net, r.vendor, r.site, r.rem]), 'Pending_Advice'));
    };
    $('#rrcl').onclick = () => {
      if (!RQ) {
        RQ = 1;
        $('#rrcl').textContent = 'Click again to confirm';
        setTimeout(() => { RQ = 0; $('#rrcl').textContent = 'Clear data'; }, 4000);
        return;
      }
      RQ = 0;
      $('#rrcl').textContent = 'Clear data';
      RR = [];
      HR.saveLS('room-v1', RR, '#m16');
      rrInitUI();
      HR.say('#m16', 'Room rent data cleared.');
    };

    // Cash Book bindings
    $('#cbf').onchange = (e) => e.target.files[0] && cbRead(e.target.files[0]);
    $('#cbi').onclick = cbImport;
    ['#cbfr', '#cbto', '#cbs', '#cbc'].forEach((i) => { $(i).onchange = cbRender; });
    $('#cbq').oninput = cbRender;
    $('#cbad').onclick = () => {
      const a = +$('#cba').value;
      if (!(a > 0)) return HR.say('#m17', 'Enter an amount above zero.', 1);
      const v = (id) => ($(id)?.value || '').trim();
      const rrId = $('#cb-rr')?.value || '';
      const dt = $('#cbd').value || new Date().toISOString().slice(0, 10);
      const refId = 'CB-' + Date.now();
      const entry = {
        id: refId, t: $('#cby').value, d: dt, h: v('#cbh'), s: v('#cbst'),
        p: v('#cbp'), c: v('#cbcl'), n: v('#cbn'), a, wo: v('#cb-wo'),
        rrId: $('#cby').value === 'exp' ? rrId : '', r: v('#cbre')
      };
      CB.push(entry);
      if (entry.rrId) {
        const bill = RR.find((r) => r.id === entry.rrId);
        if (bill) {
          bill.pd = dt;
          bill.linkedCashRef = refId;
          bill.linkedCashAmt = a;
          HR.saveLS('room-v1', RR);
          HR.audit('ROOM_RENT_CASH_LINK', `${bill.id} (${bill.vendor})`, 'Unpaid', `Paid ${HR.RS(a)} via Cash Book`, 'Linked bill settled without double-counting');
          rrRender();
        }
      }
      HR.saveLS('cash-v1', CB, '#m17');
      ['#cba', '#cbn', '#cbre', '#cb-wo'].forEach((i) => { if ($(i)) $(i).value = ''; });
      if ($('#cb-rr')) $('#cb-rr').value = '';
      cbInitUI();
      HR.say('#m17', entry.rrId ? `Entry added & Room Rent bill ${entry.rrId} marked PAID (no double-counting).` : 'Entry added.', 'ok');
    };
    $('#cbt').onclick = (e) => {
      const b = e.target.closest('[data-cd]');
      if (!b) return;
      const removed = CB[+b.dataset.cd];
      if (removed && removed.rrId) {
        const bill = RR.find((r) => r.id === removed.rrId && r.linkedCashRef === removed.id);
        if (bill) { delete bill.linkedCashRef; delete bill.linkedCashAmt; HR.saveLS('room-v1', RR); rrRender(); }
      }
      CB.splice(+b.dataset.cd, 1);
      HR.saveLS('cash-v1', CB, '#m17');
      cbInitUI();
    };
    $('#cbcx').onclick = () => {
      if (!CBQ) {
        CBQ = 1;
        $('#cbcx').textContent = 'Click again to confirm';
        setTimeout(() => { CBQ = 0; $('#cbcx').textContent = 'Clear all entries'; }, 4000);
        return;
      }
      CBQ = 0;
      $('#cbcx').textContent = 'Clear all entries';
      CB = [];
      HR.saveLS('cash-v1', CB, '#m17');
      cbInitUI();
      HR.say('#m17', 'All entries cleared.');
    };

    const cbH = ['Sr No', 'Date', 'Budget', 'Site', 'Paid to / received from', 'Classification', 'Particular', 'Expense', 'Receipt', 'Balance', 'Remarks'];
    const cbRows = () => [...CBV, ['', '', '', '', '', 'Total', '', ...CBV.tot, '']];
    $('#cbx').onclick = () => HR.xo('#m17', 'Cash_Book.xlsx', () => HR.xl(cbH, cbRows(), 'Cash_Book'));
    $('#cbpd').onclick = () => HR.xo('#m17', 'Cash_Book.pdf', () => HR.pdf('Cash Book', `${HR.N(CBV.length)} entries | ${HR.meta()}`, cbH, cbRows().map((r) => r.map((v, i) => (typeof v === 'number' && i >= 7 && i <= 9 ? HR.axA(v) : v)))));
  }

  function getSiteCostSummary() {
    const r2 = HR.r2;
    const roomTotal = r2(RR.reduce((s, r) => s + (+r.net || 0), 0));
    const roomPaidViaCash = r2(RR.filter((r) => r.linkedCashRef).reduce((s, r) => s + (+r.net || 0), 0));
    const roomPaidDirect = r2(RR.filter((r) => r.pd && !r.linkedCashRef).reduce((s, r) => s + (+r.net || 0), 0));
    const roomUnpaid = r2(RR.filter((r) => !r.pd).reduce((s, r) => s + (+r.net || 0), 0));
    const cashReceipts = r2(CB.filter((e) => e.t === 'rec').reduce((s, e) => s + (+e.a || 0), 0));
    const cashExpenses = r2(CB.filter((e) => e.t === 'exp').reduce((s, e) => s + (+e.a || 0), 0));
    const cashLinkedToRoom = r2(CB.filter((e) => e.t === 'exp' && e.rrId).reduce((s, e) => s + (+e.a || 0), 0));
    const cashOtherExpenses = r2(cashExpenses - cashLinkedToRoom);
    // Cash-linked Room Rent is already inside cashExpenses; add only direct non-cash Room Rent!
    const totalActualRoomAndCash = r2(cashExpenses + roomPaidDirect);
    return {
      roomTotal, roomPaidViaCash, roomPaidDirect, roomUnpaid,
      cashReceipts, cashExpenses, cashLinkedToRoom, cashOtherExpenses,
      totalActualRoomAndCash
    };
  }

  HR.project = {
    init,
    refreshRooms: rrInitUI,
    refreshCash: cbInitUI,
    getSiteCostSummary,
    getRooms: () => RR,
    getCash: () => CB,
    setRooms: (arr) => {
      if (Array.isArray(arr)) {
        RR = arr.map((r, i) => ({ id: r.id || ('RR-' + (i + 1) + '-' + HR.slug(r.vendor || 'V').slice(0, 8)), ...r }));
        HR.saveLS('room-v1', RR);
        rrInitUI();
      }
    },
    setCash: (arr) => { if (Array.isArray(arr)) { CB = arr; HR.saveLS('cash-v1', CB); cbInitUI(); } }
  };
})(window);
