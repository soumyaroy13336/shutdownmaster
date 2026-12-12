(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  const JS = [
    ['Personal', ['Emp name', 'Father name', 'Mother name', 'DOB:date', 'Marital status', 'Wife name', 'Marriage date:date', 'Sons', 'Daughters', 'Mobile 1', 'Mobile 2', 'Permanent address', 'Present address', 'Caste', 'ID mark', 'Blood group', 'Qualification', 'Height / Weight']],
    ['Work', ['Worker type', 'EIC name', 'Plant name', 'Work Order', 'Reference 1 name', 'Reference 1 mobile', 'Reference 2 name', 'Reference 2 mobile']],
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
    const n = new Date(d + 'T23:59:59') - Date.now();
    return n < 0 ? 'Expired' : n < 16 * 864e5 ? 'Expiring soon' : 'Issued';
  }

  function save() {
    return HR.saveLS('join-v1', JN, '#m14');
  }

  function render() {
    const q = ($('#jnq')?.value || '').trim().toLowerCase();
    const list = q ? JN.filter((r) => [r['Emp name'], r['Plant name'], r['Aadhaar no'], r['Work Order'], r['Mobile 1']].join('|').toLowerCase().includes(q)) : JN;
    $('#jnx').disabled = $('#jn-pdf').disabled = !JN.length;

    $('#jnt').innerHTML = list.length
      ? `<table><thead><tr><th>Name</th><th>Plant / WO</th><th>Mobile</th><th>Pass Status</th><th>Expiry</th><th>Pending items</th><th>Actions</th></tr></thead><tbody>` +
        list.map((r) => {
          const x = jnX(r);
          const cls = x === 'Issued' ? 'ok' : (x === 'Expired' || x === 'Rejected') ? 'no' : x === 'Expiring soon' ? 'wn' : 'in';
          return `<tr><td><b>${HR.E(r['Emp name'])}</b></td><td>${HR.E(r['Plant name'] || '-')}${r['Work Order'] ? ` <small class="mu">(${HR.E(r['Work Order'])})</small>` : ''}</td><td>${HR.E(r['Mobile 1'] || '-')}</td><td><span class="pl ${cls}">${HR.E(x)}</span></td><td>${HR.E(r['Expiry date'] || '-')}</td><td>${HR.E(jnM(r) || 'Complete')}</td><td class="row"><button class="bt g s" type="button" data-edit-id="${HR.E(r.id)}">Edit</button><button class="bt g s" type="button" data-del-id="${HR.E(r.id)}">Delete</button></td></tr>`;
        }).join('') + '</tbody></table>'
      : '<p class="mu" style="padding:14px">No joining records yet. Fill and save the form above to add one.</p>';
  }

  function init() {
    $('#jnf').innerHTML =
      JS.map(([h, f]) => `<fieldset class="jf"><legend>${h}</legend><div class="jg">${f.map((x) => jfl(...x.split(':'))).join('')}</div></fieldset>`).join('') +
      `<fieldset class="jf"><legend>Documents received</legend><div class="jg">${JD.map((d) => `<label class="ck"><input type="checkbox" data-j="${HR.E(d)}">${HR.E(d)}</label>`).join('')}</div></fieldset>` +
      `<fieldset class="jf"><legend>Gate pass</legend><div class="jg">${JP.map(([n, o]) => `<label class="fl">${HR.E(n)}<select data-j="${HR.E(n)}">${o.map((x) => `<option>${HR.E(x)}</option>`).join('')}</select></label>`).join('')}${jfl('Issue date', 'date')}${jfl('Expiry date', 'date')}${jfl('Remarks')}</div></fieldset>`;

    $('#jns').onclick = () => {
      const r = jnG();
      if (!r['Emp name']) return HR.say('#m14', 'Enter the employee name.', 1);
      r['Aadhaar no'] = (r['Aadhaar no'] || '').replace(/\s/g, '');
      r['IFSC code'] = (r['IFSC code'] || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      r['PAN no'] = (r['PAN no'] || '').toUpperCase();

      const wList = [['Aadhaar no', /^\d{12}$/], ['IFSC code', /^[A-Z]{4}0[A-Z0-9]{6}$/], ['PAN no', /^[A-Z]{5}\d{4}[A-Z]$/], ['Mobile 1', /^\d{10}$/]]
        .filter(([k, re]) => r[k] && !re.test(r[k]))
        .map((x) => 'check ' + x[0]);

      if (r['Aadhaar no'] && JN.some((y) => y.id !== JE && y['Aadhaar no'] === r['Aadhaar no'])) {
        wList.push('Aadhaar already exists in Joining Register');
      }
      if (r['Aadhaar no'] && HR.D && HR.D.fa >= 0) {
        const hit = HR.D.rows.find((row) => String(row[HR.D.fa] ?? '').replace(/\D/g, '') === r['Aadhaar no']);
        if (hit) wList.push(`Aadhaar already in Master Sheet (${hit[HR.D.fn] || ''} / ${hit[HR.D.sc] || ''})`);
      }

      r.id = JE || String(Date.now());
      const i = JN.findIndex((y) => y.id === r.id);
      i < 0 ? JN.push(r) : (JN[i] = r);
      if (!save()) return;
      JE = r.id;
      render();
      HR.say('#m14', 'Saved' + (wList.length ? ' (Warnings: ' + wList.join('; ') + ')' : '.'), wList.length ? 1 : 'ok');
      HR.toast('Joining record saved', wList.length ? '' : 'ok');
    };

    $('#jnn').onclick = () => { JE = null; jnW(); HR.say('#m14', ''); };
    $('#jnq').oninput = render;

    $('#jnt').onclick = (e) => {
      const editId = e.target.dataset.editId;
      if (editId) {
        JE = editId;
        jnW(JN.find((r) => r.id === editId));
        $('#jnf').scrollIntoView({ behavior: 'smooth' });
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
      HR.pdf('New Joining & Gate Pass Register', `${HR.N(JN.length)} records | ${HR.meta()}`, ['Sr', 'Emp Name', 'Plant', 'WO', 'Mobile', 'Aadhaar', 'Pass Status', 'Expiry', 'Pending'],
        JN.map((r, i) => [i + 1, r['Emp name'] || '', r['Plant name'] || '', r['Work Order'] || '', r['Mobile 1'] || '', r['Aadhaar no'] || '', jnX(r), r['Expiry date'] || '', jnM(r)]))
    );
  }

  HR.joining = {
    init,
    render,
    getData: () => JN,
    setData: (arr) => { if (Array.isArray(arr)) { JN = arr; save(); render(); } }
  };
})(window);
