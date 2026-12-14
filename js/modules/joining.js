(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  const JS = [
    ['Personal', ['Emp name', 'Father name', 'Mother name', 'DOB:date', 'Marital status', 'Wife name', 'Marriage date:date', 'Sons', 'Daughters', 'Mobile 1', 'Mobile 2', 'Permanent address', 'Present address', 'Caste', 'ID mark', 'Blood group', 'Qualification', 'Height / Weight']],
    ['Work', ['EP no', 'Supplier', 'Worker type', 'EIC name', 'Plant name', 'Work Order', 'Reference 1 name', 'Reference 1 mobile', 'Reference 2 name', 'Reference 2 mobile']],
    ['Bank and statutory', ['Bank name', 'Bank account no', 'IFSC code', 'PAN no', 'Aadhaar no', 'UAN no', 'ESIC no']]
  ];
  const JD = ['Aadhaar card (2 copies)', 'PAN card (1)', 'Photos (2)', 'Bank account proof (1)', 'PCC', 'Medical fitness', 'Safety induction'];
  const JP = [['Pass type', ['Temporary', 'Permanent']], ['Pass status', ['Pending', 'Submitted', 'Issued', 'Rejected']]];
  const JF = JS.flatMap((g) => g[1].map((x) => x.split(':')[0]));

  let JN = HR.loadLS('join-v1', []);
  let JE = null;

  const jfl = (n, t = 'text') => `<label class="fl">${HR.E(n)}<input type="${t}" data-j="${HR.E(n)}"></label>`;
  const jnE = () => [...document.querySelectorAll('#jnf [data-j]')];
  const jnG = () => Object.fromEntries(jnE().map((e) => [e.dataset.j, e.type === 'checkbox' ? e.checked : e.value.trim()]));
  const jnW = (r) => jnE().forEach((e) => {
    const v = r?.[e.dataset.j];
    if (e.type === 'checkbox') e.checked = !!v;
    else if (e.tagName === 'SELECT') e.selectedIndex = Math.max(0, [...e.options].findIndex((o) => o.value === v));
    else e.value = v || '';
  });

  const jnM = (r) => [...JD.filter((d) => !r[d]), ...['UAN no', 'ESIC no'].filter((x) => !r[x])].join(', ');

  function jnX(r) {
    const d = r['Expiry date'];
    if (r['Pass status'] !== 'Issued' || !d) return r['Pass status'] || 'Pending';
    const dt = HR.parseDateSmart(d);
    if (!dt) return r['Pass status'] || 'Pending';
    const n = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 23, 59, 59) - Date.now();
    return n < 0 ? 'Expired' : n < 16 * 864e5 ? 'Expiring soon' : 'Issued';
  }

  function save() {
    return HR.saveLS('join-v1', JN, '#m14');
  }

  function buildRadarRows() {
    const mode = $('#jn-radar-filter')?.value || 'attention';
    const supQ = ($('#jn-radar-sup')?.value || '').trim().toLowerCase();
    const out = [];

    JN.forEach((r) => {
      const st = jnX(r);
      const missing = jnM(r);
      const sup = r['Supplier'] || r['Plant name'] || '-';
      if (supQ && !sup.toLowerCase().includes(supQ)) return;
      if (mode === 'expired' && st !== 'Expired') return;
      if (mode === 'soon' && st !== 'Expiring soon') return;
      if (mode === 'docs' && !missing) return;
      if (mode === 'attention' && st === 'Issued' && !missing) return;
      out.push({
        source: 'Joining',
        id: r.id,
        name: r['Emp name'],
        ep: r['EP no'] || '-',
        supplier: sup,
        wo: r['Work Order'] || '-',
        status: st,
        expiry: r['Expiry date'] || '-',
        missing: missing || 'Complete',
        synced: !!r.syncedAt
      });
    });

    const D = HR.D;
    if (D) {
      D.rows.forEach((r, idx) => {
        if (HR.isExitedRow(r, D)) return;
        const sup = HR.lab(HR.key(D.sc >= 0 ? r[D.sc] : ''));
        if (supQ && !sup.toLowerCase().includes(supQ)) return;
        const okGp = HR.isWorkerCurrentlyValidGatePass(r, D);
        const expRaw = D.gp_exp >= 0 ? String(r[D.gp_exp] ?? '').trim() : '';
        const expDt = expRaw ? HR.parseDateSmart(expRaw) : null;
        let st = okGp ? 'Issued' : (expDt && expDt < new Date() ? 'Expired' : (D.fg_st >= 0 ? String(r[D.fg_st] || 'Pending') : 'Pending'));
        if (okGp && expDt) {
          const daysLeft = (expDt - Date.now()) / 864e5;
          if (daysLeft <= 15) st = 'Expiring soon';
        }
        const miss = [];
        if (D.fa >= 0 && !String(r[D.fa] ?? '').trim()) miss.push('Aadhaar');
        if (D.fu >= 0 && !String(r[D.fu] ?? '').trim()) miss.push('UAN');
        if (D.ba >= 0 && !String(r[D.ba] ?? '').trim()) miss.push('Bank A/C');
        const missing = miss.join(', ');
        const ep = D.fe >= 0 ? String(r[D.fe] ?? '') : '';
        // Skip duplicate entry if already listed via synced Joining record
        if (ep && out.some((x) => x.source === 'Joining' && x.ep === ep)) return;

        if (mode === 'expired' && st !== 'Expired') return;
        if (mode === 'soon' && st !== 'Expiring soon') return;
        if (mode === 'docs' && !missing) return;
        if (mode === 'attention' && st === 'Issued' && !missing) return;

        out.push({
          source: 'Master',
          rowIdx: idx,
          name: D.fn >= 0 ? String(r[D.fn] || '-') : '-',
          ep: ep || '-',
          supplier: sup,
          wo: D.fw >= 0 ? String(r[D.fw] || '-') : '-',
          status: st,
          expiry: expRaw || '-',
          missing: missing || 'Complete',
          synced: true
        });
      });
    }
    return out;
  }

  function renderRadar() {
    if (!$('#jn-radar-tbl')) return;
    const rows = buildRadarRows();
    if ($('#jn-radar-xl')) $('#jn-radar-xl').disabled = !rows.length;
    $('#jn-radar-tbl').innerHTML = rows.length
      ? `<table><thead><tr><th>Source</th><th>EP No</th><th>Worker Name</th><th>Supplier</th><th>WO</th><th>Gate Pass</th><th>Expiry</th><th>Pending Docs</th><th>Action</th></tr></thead><tbody>` +
        rows.slice(0, 120).map((r) => {
          const cls = r.status === 'Issued' ? 'ok' : (r.status === 'Expired' || r.status === 'Rejected') ? 'no' : r.status === 'Expiring soon' ? 'wn' : 'in';
          const act = r.source === 'Joining'
            ? `<button class="bt g s" type="button" data-edit-id="${HR.E(r.id)}">Renew / Edit</button>`
            : `<button class="bt g s" type="button" data-prefill-idx="${r.rowIdx}">Open Renew</button>`;
          return `<tr><td><span class="pl in">${r.source}</span></td><td>${HR.E(r.ep)}</td><td><b>${HR.E(r.name)}</b></td><td>${HR.E(r.supplier)}</td><td>${HR.E(r.wo)}</td>` +
            `<td><span class="pl ${cls}">${HR.E(r.status)}</span></td><td>${HR.E(r.expiry)}</td><td>${HR.E(r.missing)}</td><td>${act}</td></tr>`;
        }).join('') + '</tbody></table>' + (rows.length > 120 ? `<p class="mu" style="padding:8px">Showing first 120 of ${HR.N(rows.length)} radar items.</p>` : '')
      : '<p class="mu" style="padding:14px">No gate pass expiries or missing document alerts in this filter.</p>';
  }

  function render() {
    const q = ($('#jnq')?.value || '').trim().toLowerCase();
    const list = q ? JN.filter((r) => [r['Emp name'], r['Supplier'], r['Plant name'], r['Aadhaar no'], r['Work Order'], r['Mobile 1'], r['EP no']].join('|').toLowerCase().includes(q)) : JN;
    $('#jnx').disabled = $('#jn-pdf').disabled = !JN.length;

    $('#jnt').innerHTML = list.length
      ? `<table><thead><tr><th>Name</th><th>Supplier / Plant / WO</th><th>EP</th><th>Pass Status</th><th>Expiry</th><th>Pending items</th><th>Actions</th></tr></thead><tbody>` +
        list.map((r) => {
          const x = jnX(r);
          const cls = x === 'Issued' ? 'ok' : (x === 'Expired' || x === 'Rejected') ? 'no' : x === 'Expiring soon' ? 'wn' : 'in';
          const syncTag = r.syncedAt ? '<span class="pl ok">Synced</span>' : '<span class="pl wn">Local Only</span>';
          return `<tr><td><b>${HR.E(r['Emp name'])}</b></td><td>${HR.E(r['Supplier'] || r['Plant name'] || '-')}${r['Work Order'] ? ` <small class="mu">(${HR.E(r['Work Order'])})</small>` : ''}</td><td>${HR.E(r['EP no'] || '-')}</td>` +
            `<td><span class="pl ${cls}">${HR.E(x)}</span> ${syncTag}</td><td>${HR.E(r['Expiry date'] || '-')}</td><td>${HR.E(jnM(r) || 'Complete')}</td>` +
            `<td class="row"><button class="bt o s" type="button" data-sync-id="${HR.E(r.id)}">Sync Workforce</button><button class="bt g s" type="button" data-edit-id="${HR.E(r.id)}">Edit</button><button class="bt g s" type="button" data-del-id="${HR.E(r.id)}">Delete</button></td></tr>`;
        }).join('') + '</tbody></table>'
      : '<p class="mu" style="padding:14px">No joining records yet. Fill and save the form above to add one.</p>';

    renderRadar();
  }

  function saveCurrentRecord() {
    const r = jnG();
    if (!r['Emp name']) { HR.say('#m14', 'Enter the employee name.', 1); return null; }
    r['Aadhaar no'] = (r['Aadhaar no'] || '').replace(/\s/g, '');
    r['IFSC code'] = (r['IFSC code'] || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    r['PAN no'] = (r['PAN no'] || '').toUpperCase();

    const wList = [['Aadhaar no', /^\d{12}$/], ['IFSC code', /^[A-Z]{4}0[A-Z0-9]{6}$/], ['PAN no', /^[A-Z]{5}\d{4}[A-Z]$/], ['Mobile 1', /^\d{10}$/]]
      .filter(([k, re]) => r[k] && !re.test(r[k]))
      .map((x) => 'check ' + x[0]);

    if (r['Aadhaar no'] && JN.some((y) => y.id !== JE && y['Aadhaar no'] === r['Aadhaar no'])) {
      wList.push('Aadhaar already exists in Joining Register');
    }

    const oldRec = JE ? JN.find((y) => y.id === JE) : null;
    r.id = JE || String(Date.now());
    if (oldRec?.syncedAt) r.syncedAt = oldRec.syncedAt;
    const i = JN.findIndex((y) => y.id === r.id);
    i < 0 ? JN.push(r) : (JN[i] = r);
    if (!save()) return null;
    JE = r.id;
    render();
    HR.say('#m14', 'Saved' + (wList.length ? ' (Warnings: ' + wList.join('; ') + ')' : '.'), wList.length ? 1 : 'ok');
    HR.toast('Joining record saved', wList.length ? '' : 'ok');
    return r;
  }

  async function syncOne(rec) {
    if (!rec) return;
    const res = await HR.syncJoiningRecord(rec);
    if (!res.linked) {
      HR.say('#m14', res.reason, 1);
      HR.toast(res.reason, 'er');
      return;
    }
    rec.syncedAt = new Date().toISOString();
    save();
    render();
    HR.say('#m14', `Synced "${rec['Emp name']}" (${res.mode === 'added' ? 'added as active worker' : 'updated existing Master worker'}) across Home, Directory & Planning!`, 'ok');
    HR.toast('Workforce & Gate Pass synced live!', 'ok');
  }

  function prefillFromMasterRow(rowIdx) {
    const D = HR.D;
    if (!D || !D.rows[rowIdx]) return;
    const r = D.rows[rowIdx];
    const g = (i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
    JE = null;
    jnW({
      'Emp name': g(D.fn),
      'Father name': g(D.ff),
      'EP no': g(D.fe),
      'Supplier': HR.lab(HR.key(D.sc >= 0 ? r[D.sc] : '')),
      'Worker type': g(D.tc),
      'Work Order': g(D.fw),
      'Mobile 1': g(D.fc),
      'Aadhaar no': g(D.fa),
      'UAN no': g(D.fu),
      'ESIC no': g(D.es),
      'Bank name': g(D.bn),
      'Bank account no': g(D.ba),
      'IFSC code': g(D.bf),
      'Pass status': 'Issued',
      'Issue date': g(D.gp_iss),
      'Expiry date': g(D.gp_exp)
    });
    $('#jnf').scrollIntoView({ behavior: 'smooth' });
    HR.say('#m14', 'Prefilled from Master Sheet for Gate Pass renewal — update Expiry & click Save & Sync to Workforce.');
  }

  function init() {
    $('#jnf').innerHTML =
      JS.map(([h, f]) => `<fieldset class="jf"><legend>${h}</legend><div class="jg">${f.map((x) => jfl(...x.split(':'))).join('')}</div></fieldset>`).join('') +
      `<fieldset class="jf"><legend>Documents received</legend><div class="jg">${JD.map((d) => `<label class="ck"><input type="checkbox" data-j="${HR.E(d)}">${HR.E(d)}</label>`).join('')}</div></fieldset>` +
      `<fieldset class="jf"><legend>Gate pass</legend><div class="jg">${JP.map(([n, o]) => `<label class="fl">${HR.E(n)}<select data-j="${HR.E(n)}">${o.map((x) => `<option>${HR.E(x)}</option>`).join('')}</select></label>`).join('')}${jfl('Issue date', 'date')}${jfl('Expiry date', 'date')}${jfl('Remarks')}</div></fieldset>`;

    $('#jns').onclick = () => saveCurrentRecord();
    if ($('#jns-sync')) $('#jns-sync').onclick = async () => {
      const rec = saveCurrentRecord();
      if (rec) await syncOne(rec);
    };

    $('#jnn').onclick = () => { JE = null; jnW(); HR.say('#m14', ''); };
    $('#jnq').oninput = render;
    if ($('#jn-radar-filter')) $('#jn-radar-filter').onchange = renderRadar;
    if ($('#jn-radar-sup')) $('#jn-radar-sup').oninput = renderRadar;
    if ($('#jn-radar-xl')) $('#jn-radar-xl').onclick = () => {
      const rows = buildRadarRows();
      if (!rows.length) return;
      HR.xo('#m14', 'Gate_Pass_Expiry_Radar.xlsx', () => HR.xl(
        'Gate Pass Expiry & Pending Onboarding Radar',
        HR.meta(),
        ['Source', 'EP No', 'Emp Name', 'Supplier', 'Work Order', 'Pass Status', 'Expiry Date', 'Pending Docs'],
        rows.map((x) => [x.source, x.ep, x.name, x.supplier, x.wo, x.status, x.expiry, x.missing])
      ));
    };

    const handleTableClick = async (e) => {
      const syncId = e.target.dataset.syncId;
      if (syncId) {
        const rec = JN.find((r) => r.id === syncId);
        if (rec) await syncOne(rec);
        return;
      }
      const editId = e.target.dataset.editId;
      if (editId) {
        JE = editId;
        jnW(JN.find((r) => r.id === editId));
        $('#jnf').scrollIntoView({ behavior: 'smooth' });
        return;
      }
      const pfIdx = e.target.dataset.prefillIdx;
      if (pfIdx != null) {
        prefillFromMasterRow(+pfIdx);
        return;
      }
      const delId = e.target.dataset.delId;
      if (delId) {
        JN = JN.filter((r) => r.id !== delId);
        if (JE === delId) JE = null;
        save();
        render();
        HR.toast('Record deleted');
      }
    };

    $('#jnt').onclick = handleTableClick;
    if ($('#jn-radar-tbl')) $('#jn-radar-tbl').onclick = handleTableClick;

    $('#jnp').onclick = () => {
      const r = jnG();
      HR.xo('#m14', 'Joining_Form_' + HR.slug(r['Emp name'] || 'Blank') + '.pdf', async () => {
        const d = new w.jspdf.jsPDF();
        d.setFontSize(14);
        d.setFont('helvetica', 'bold');
        d.text(HR.CO.n || 'New Joining & Gate Pass Form', 105, 12, { align: 'center' });
        d.setFontSize(10);
        d.setFont('helvetica', 'normal');
        d.text(HR.CO.n ? 'New Joining & Gate Pass Verification Form' : 'Workforce Onboarding Record', 105, 18, { align: 'center' });
        d.autoTable({
          startY: 22,
          theme: 'grid',
          styles: { fontSize: 8, cellPadding: 1.3 },
          columnStyles: { 0: { cellWidth: 55, fontStyle: 'bold' } },
          body: JF.map((k) => [k, r[k] || ''])
        });
        const y = Math.min((d.lastAutoTable?.finalY || 220) + 7, 285);
        d.setFontSize(8);
        d.text('Docs checklist received: ' + (JD.filter((doc) => r[doc]).join(', ') || 'None ticked'), 14, y);
        return d.output('blob');
      });
    };

    const expKeys = [...JF, 'Pass type', 'Pass status', 'Issue date', 'Expiry date', 'Remarks'];
    $('#jnx').onclick = () => HR.xo('#m14', 'Joining_Register.xlsx', () =>
      HR.xl(['Sr No', ...expKeys, 'Pending items'], JN.map((r, i) => [i + 1, ...expKeys.map((x) => r[x] || ''), jnM(r)]), 'Joining_Register')
    );
    $('#jn-pdf').onclick = () => HR.xo('#m14', 'Joining_Register.pdf', () =>
      HR.pdf('New Joining & Gate Pass Register', `${HR.N(JN.length)} records | ${HR.meta()}`, ['Sr', 'Emp Name', 'Supplier', 'WO', 'Mobile', 'Aadhaar', 'Pass Status', 'Expiry', 'Pending'],
        JN.map((r, i) => [i + 1, r['Emp name'] || '', r['Supplier'] || r['Plant name'] || '', r['Work Order'] || '', r['Mobile 1'] || '', r['Aadhaar no'] || '', jnX(r), r['Expiry date'] || '', jnM(r)]))
    );
  }

  HR.joining = {
    init,
    render: () => { render(); },
    getData: () => JN,
    setData: (arr) => { if (Array.isArray(arr)) { JN = arr; save(); render(); } }
  };
})(window);
