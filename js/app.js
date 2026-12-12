(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  const MV = {
    home: 'v-home', analyzer: 'v-an', summary: 'v-an', export: 'v-an',
    farmate: 'v-fm', fooding: 'v-fd', directory: 'v-dir', joining: 'v-jn',
    attendance: 'v-at', payroll: 'v-py', register: 'v-reg', accounts: 'v-sa',
    payslip: 'v-ps', planning: 'v-pl', budget: 'v-bu', compliance: 'v-cp',
    cleaner: 'v-cl', bank: 'v-bk', audit: 'v-bk', rooms: 'v-rr', cashbook: 'v-cb'
  };

  const TT = {
    home: 'Dashboard', analyzer: 'Supplier Master Analyzer', summary: 'Summary Generator',
    export: 'Excel, PDF & Work Order Packs', farmate: 'FARMATE & Custom Report Studio',
    fooding: 'Fooding Sheet Generator', directory: 'Employee Directory 360\u00B0',
    joining: 'Joining and Gate Pass', attendance: 'Attendance Register',
    payroll: 'Monthly Payroll', register: 'Statutory Payroll Register',
    accounts: 'Supplier Accounts', payslip: 'Payslip Generator',
    planning: 'Manpower Planning', budget: 'Budget Estimator',
    compliance: 'Onboarding and Compliance', cleaner: 'Data Quality & Auto-Cleaner',
    bank: 'Bank Account Check', audit: 'Bank Details Audit',
    rooms: 'Room Rent', cashbook: 'Cash Book'
  };

  const NO_MASTER_REQUIRED = new Set(['home', 'payslip', 'joining', 'accounts', 'rooms', 'cashbook']);

  function closeSide() {
    $('#side')?.classList.remove('open');
    const bd = $('#side-backdrop');
    if (bd) bd.hidden = true;
  }

  function route(v) {
    if (!MV[v]) v = 'home';
    if (!NO_MASTER_REQUIRED.has(v) && !HR.D) {
      v = 'home';
      HR.say('#m1', 'Please upload your Excel Master Sheet (or load Sample Demo) first to use "' + TT[location.hash.slice(1)] + '".', 1);
      try { w.location.hash = 'home'; } catch (e) {}
    }

    HR.$$('.view').forEach((x) => { x.hidden = x.id !== MV[v]; });
    HR.$$('.nv[data-go]').forEach((a) => a.classList.toggle('on', a.dataset.go === v));
    $('#pt').textContent = TT[v];
    closeSide();
    w.scrollTo(0, 0);

    if (v === 'summary' || v === 'export') {
      if (!HR.S && HR.selS.size && HR.selC.size) HR.analyzer.ensureGenerated();
      const target = $(v === 'summary' ? '#res' : '#dls');
      if (target && !target.hidden) target.scrollIntoView({ behavior: 'smooth' });
    } else if (v === 'audit') {
      $('#audh')?.scrollIntoView({ behavior: 'smooth' });
    }

    const actions = {
      home: () => HR.home.render(),
      farmate: () => HR.farmate.refresh(),
      fooding: () => HR.fooding.refresh(),
      directory: () => HR.directory.refresh(),
      joining: () => HR.joining.render(),
      attendance: () => HR.attendance.refresh(),
      payroll: () => HR.payroll.refresh(),
      register: () => HR.payroll.refresh(),
      accounts: () => HR.accounts.refresh(),
      payslip: () => HR.payslip.refresh(),
      planning: () => HR.planning.refreshPlan(),
      budget: () => HR.planning.refreshBudget(),
      compliance: () => HR.compliance.refresh(),
      cleaner: () => HR.cleaner.refresh(),
      rooms: () => HR.project.refreshRooms(),
      cashbook: () => HR.project.refreshCash()
    };
    actions[v]?.();
  }

  HR.onMasterLoaded = function () {
    HR.home.render();
    HR.analyzer.refresh();
    HR.farmate.refresh();
    HR.fooding.refresh();
    HR.directory.refresh();
    HR.attendance.refresh();
    HR.payroll.refresh();
    HR.payslip.refresh();
    HR.planning.refreshPlan();
    HR.planning.refreshBudget();
    HR.compliance.refresh();
    HR.bank.reset();
    if (HR.D) {
      $('#sel').hidden = false;
      $('#res').hidden = true;
      $('#dls').hidden = true;
    }
  };

  // Employee 360 Slide-Over Drawer
  HR.openEmployeeDrawer = function (rowIdx) {
    const D = HR.D;
    if (!D || !D.rows[rowIdx]) return;
    const r = D.rows[rowIdx];
    const g = (i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
    const nm = g(D.fn) || 'Employee';
    const ep = g(D.fe) || '-';
    const sup = HR.lab(HR.key(r[D.sc]));
    const tr = g(D.tc) || '-';
    const wo = g(D.fw) || '-';
    const age = HR.calcAge(g(D.fdb));
    const exited = HR.isExitedRow(r, D);

    $('#ed-title').textContent = nm;
    $('#ed-sub').textContent = `EP: ${ep} \u00B7 ${tr} \u00B7 ${sup}`;

    const checks = [
      ['Aadhaar (12d)', /^\d{12}$/.test(g(D.fa).replace(/\D/g, ''))],
      ['UAN (12d)', /^\d{12}$/.test(g(D.fu).replace(/\D/g, ''))],
      ['Contact', g(D.fc).replace(/\D/g, '').length >= 10],
      ['Bank A/C', /^\d{9,18}$/.test(g(D.ba).replace(/\D/g, ''))],
      ['IFSC Valid', /^[A-Z]{4}0[A-Z0-9]{6}$/.test(g(D.bf).toUpperCase().replace(/[^A-Z0-9]/g, ''))],
      ['Gate Pass', HR.isValidGatePass(g(D.fg_st))],
      ['Work Order', !!wo && wo !== '-']
    ];

    const kv = (lbl, val) => `<tr><td style="width:42%;color:var(--mu)">${HR.E(lbl)}</td><td><b>${HR.E(val || '-')}</b></td></tr>`;

    $('#ed-body').innerHTML = `
      <div class="tb" style="margin-bottom:14px">
        <span class="pl ${exited ? 'no' : 'ok'}">${exited ? 'Exited (' + HR.E(g(D.fr)) + ')' : 'Active Workforce'}</span>
        ${checks.map(([lbl, ok]) => `<span class="pl ${ok ? 'ok' : 'no'}">${ok ? '\u2713 ' : '\u2717 '}${lbl}</span>`).join('')}
      </div>
      <div class="pn" style="margin-bottom:14px">
        <strong>All Master Sheet Attributes</strong>
        <table style="margin-top:8px"><tbody>
          ${kv('EP Number', ep)}
          ${kv('Full Name', nm)}
          ${kv('Father Name', g(D.ff))}
          ${kv('Date of Birth', g(D.fdb) + (age ? ` (Age ${age} yrs)` : ''))}
          ${kv('Aadhaar No', g(D.fa))}
          ${kv('UAN No', g(D.fu))}
          ${kv('Contact No', g(D.fc))}
          ${kv('Designation', tr)}
          ${kv('Date of Joining', g(D.fo))}
          ${kv('Supplier', sup)}
          ${kv('Work Order', wo)}
          ${kv('Bank Beneficiary Name', g(D.bp))}
          ${kv('Bank Account No', g(D.ba))}
          ${kv('IFSC Code', g(D.bf))}
          ${kv('Bank Name', g(D.bn))}
          ${kv('Gate Pass Status', g(D.fg_st))}
          ${kv('Account Check', g(D.ac))}
          ${kv('Remarks', g(D.fr))}
        </tbody></table>
      </div>
      <div class="row">
        <button type="button" class="bt" id="ed-ps">Open in Payslip</button>
        <button type="button" class="bt o" id="ed-bk">Verify Bank / IFSC</button>
        <button type="button" class="bt g" id="ed-pdf">Profile Card PDF</button>
      </div>`;

    $('#ed-ps').onclick = () => {
      $('#emp-drawer').hidden = true;
      HR.payslip.prefillEmployee(HR.key(r[D.sc]), r);
      w.location.hash = 'payslip';
    };
    $('#ed-bk').onclick = () => {
      $('#emp-drawer').hidden = true;
      w.location.hash = 'bank';
      HR.bank.prefill(g(D.ba), g(D.bf));
    };
    $('#ed-pdf').onclick = () => {
      HR.xo('#m6', `Profile_${HR.slug(nm)}_${HR.slug(ep)}.pdf`, async () => {
        const d = new w.jspdf.jsPDF();
        d.setFont('helvetica', 'bold');
        d.setFontSize(14);
        d.text(HR.CO.n || 'Employee 360 Profile', 105, 14, { align: 'center' });
        d.setFontSize(10);
        d.setFont('helvetica', 'normal');
        d.text(HR.CO.n ? 'Employee 360 Profile Record' : 'Workforce Directory Extract', 105, 20, { align: 'center' });
        d.autoTable({
          startY: 25,
          theme: 'grid',
          styles: { fontSize: 9, cellPadding: 2 },
          columnStyles: { 0: { cellWidth: 60, fontStyle: 'bold' } },
          body: D.headers.map((h, i) => [h, String(r[i] ?? '')])
        });
        return d.output('blob');
      });
    };
    $('#emp-drawer').hidden = false;
  };

  // Command Palette
  function openCmd() {
    $('#cmd-modal').hidden = false;
    $('#cmd-input').value = '';
    renderCmdList('');
    setTimeout(() => $('#cmd-input').focus(), 20);
  }

  function renderCmdList(q) {
    const term = q.trim().toLowerCase();
    const mods = Object.entries(TT).filter(([k, t]) => !term || t.toLowerCase().includes(term) || k.includes(term));
    let html = mods.map(([k, t]) =>
      `<button type="button" class="cmd-item" data-cmd-go="${k}"><span><b>${HR.E(t)}</b></span><small>#${k}</small></button>`
    ).join('');

    if (HR.D && term.length >= 2) {
      const D = HR.D;
      const hits = [];
      for (let i = 0; i < D.rows.length && hits.length < 10; i++) {
        const r = D.rows[i];
        const nm = String(D.fn >= 0 ? (r[D.fn] ?? '') : '');
        const ep = String(D.fe >= 0 ? (r[D.fe] ?? '') : '');
        if (nm.toLowerCase().includes(term) || ep.toLowerCase().includes(term)) hits.push([i, nm, ep, HR.lab(HR.key(r[D.sc]))]);
      }
      if (hits.length) {
        html += '<div class="ng" style="margin:10px 6px 4px;color:var(--mu)">Matching Employees</div>' +
          hits.map(([idx, nm, ep, sup]) => `<button type="button" class="cmd-item" data-cmd-emp="${idx}"><span><b>${HR.E(nm)}</b> (${HR.E(ep)})</span><small>${HR.E(sup)}</small></button>`).join('');
      }
    }
    $('#cmd-list').innerHTML = html || '<p class="mu" style="padding:12px">No matching module or employee.</p>';
  }

  function initModals() {
    $('#ed-close').onclick = () => { $('#emp-drawer').hidden = true; };
    $('#emp-drawer').onclick = (e) => { if (e.target.id === 'emp-drawer') $('#emp-drawer').hidden = true; };

    $('#cmd-open').onclick = openCmd;
    $('#cmd-close').onclick = () => { $('#cmd-modal').hidden = true; };
    $('#cmd-modal').onclick = (e) => { if (e.target.id === 'cmd-modal') $('#cmd-modal').hidden = true; };
    $('#cmd-input').oninput = (e) => renderCmdList(e.target.value);
    $('#cmd-list').onclick = (e) => {
      const mBtn = e.target.closest('[data-cmd-go]');
      if (mBtn) { $('#cmd-modal').hidden = true; w.location.hash = mBtn.dataset.cmdGo; return; }
      const eBtn = e.target.closest('[data-cmd-emp]');
      if (eBtn) { $('#cmd-modal').hidden = true; HR.openEmployeeDrawer(+eBtn.dataset.cmdEmp); }
    };

    $('#cfg-open').onclick = () => {
      $('#cfg-co-n').value = HR.CO.n;
      $('#cfg-co-a').value = HR.CO.a;
      $('#cfg-modal').hidden = false;
    };
    $('#cfg-close').onclick = () => { $('#cfg-modal').hidden = true; };
    $('#cfg-modal').onclick = (e) => { if (e.target.id === 'cfg-modal') $('#cfg-modal').hidden = true; };
    $('#cfg-save').onclick = () => {
      HR.saveCO($('#cfg-co-n').value, $('#cfg-co-a').value);
      HR.payslip.refresh();
      HR.toast('Company settings updated', 'ok');
      $('#cfg-modal').hidden = true;
    };
    $('#cfg-reset').onclick = () => {
      HR.saveCO('', '');
      $('#cfg-co-n').value = '';
      $('#cfg-co-a').value = '';
      HR.payslip.refresh();
      HR.toast('Company details cleared');
    };
    $('#cfg-clear-idb').onclick = async () => {
      await HR.idbDel('masterWorkbook');
      HR.toast('Cleared cached Master Sheet from IndexedDB');
    };

    $('#cfg-export-all').onclick = () => {
      const bundle = {
        exportedAt: new Date().toISOString(),
        co: HR.CO,
        att: HR.attendance.getAll(),
        pay: HR.payroll.getData(),
        join: HR.joining.getData(),
        acc: HR.accounts.getData(),
        room: HR.project.getRooms(),
        cash: HR.project.getCash(),
        plan: HR.planning.getPlans(),
        budget: HR.planning.getRates()
      };
      HR.saveBlob('Shutdown_HR_Workspace_Backup.json', new Blob([JSON.stringify(bundle)], { type: 'application/json' }));
    };

    $('#cfg-import-all').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const j = JSON.parse(await f.text());
        if (j.co) HR.saveCO(j.co.n, j.co.a);
        if (j.att) HR.attendance.setAll(j.att);
        if (j.pay) HR.payroll.mergeData(j.pay);
        if (j.join) HR.joining.setData(j.join);
        if (j.acc) HR.accounts.setData(j.acc);
        if (j.room) HR.project.setRooms(j.room);
        if (j.cash) HR.project.setCash(j.cash);
        if (j.plan) HR.planning.setPlans(j.plan);
        if (j.budget) HR.planning.setRates(j.budget);
        HR.toast('Workspace backup restored!', 'ok');
        $('#cfg-modal').hidden = true;
      } catch (err) {
        HR.toast('Invalid workspace JSON backup', 'er');
      }
      e.target.value = '';
    };

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCmd();
      } else if (e.key === 'Escape') {
        closeSide();
        $('#emp-drawer').hidden = true;
        $('#cmd-modal').hidden = true;
        $('#cfg-modal').hidden = true;
        $('#pin-modal').hidden = true;
      }
    });
  }

  async function boot() {
    $('#mb').onclick = (e) => {
      e.stopPropagation();
      const open = $('#side').classList.toggle('open');
      const bd = $('#side-backdrop');
      if (bd) bd.hidden = !open;
    };
    const bd = $('#side-backdrop');
    if (bd) bd.onclick = closeSide;
    $('#side').addEventListener('click', (e) => {
      if (e.target.closest('a')) closeSide();
    });
    document.addEventListener('click', (e) => {
      const side = $('#side');
      if (side && side.classList.contains('open') && !side.contains(e.target) && !e.target.closest('#mb')) {
        closeSide();
      }
    });
    $('#tdy').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    $('#th').onclick = () => {
      const r = document.documentElement;
      const dark = r.dataset.theme ? r.dataset.theme === 'dark' : w.matchMedia('(prefers-color-scheme:dark)').matches;
      const next = dark ? 'light' : 'dark';
      r.dataset.theme = next;
      try { localStorage.setItem('theme-v1', next); } catch (e) {}
    };
    const savedTheme = localStorage.getItem('theme-v1');
    if (savedTheme === 'light' || savedTheme === 'dark') document.documentElement.dataset.theme = savedTheme;

    // Initialize every module
    HR.home.init();
    HR.analyzer.init();
    HR.farmate.init();
    HR.fooding.init();
    HR.directory.init();
    HR.joining.init();
    HR.attendance.init();
    HR.payroll.init();
    HR.payslip.init();
    HR.accounts.init();
    HR.planning.init();
    HR.compliance.init();
    HR.cleaner.init();
    HR.bank.init();
    HR.project.init();
    initModals();

    w.addEventListener('hashchange', () => route(w.location.hash.slice(1)));

    // Auto-restore cached Master Sheet from IndexedDB if present
    await HR.restoreCachedMaster();
    route(w.location.hash.slice(1) || 'home');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
