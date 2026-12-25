(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  const MV = {
    home: 'v-home', analyzer: 'v-an', summary: 'v-an', export: 'v-an',
    farmate: 'v-fm', fooding: 'v-fd', directory: 'v-dir', employee360: 'v-e360', joining: 'v-jn',
    attendance: 'v-at', 'att-calendar': 'v-ac', payroll: 'v-py', register: 'v-reg', accounts: 'v-sa',
    payslip: 'v-ps', planning: 'v-pl', budget: 'v-bu', compliance: 'v-cp',
    cleaner: 'v-cl', bank: 'v-bk', audit: 'v-bk', rooms: 'v-rr', cashbook: 'v-cb', uan: 'v-uan', 'qr-audit': 'v-qa'
  };

  const TT = {
    home: 'Dashboard', analyzer: 'Supplier Master Analyzer', summary: 'Summary Generator',
    export: 'Excel, PDF & Work Order Packs', farmate: 'FARMATE & Custom Report Studio',
    fooding: 'Fooding Sheet Generator', directory: 'Employee Directory 360\u00B0', employee360: 'Employee Profile 360\u00B0',
    joining: 'Joining and Gate Pass', attendance: 'Attendance Register', 'att-calendar': 'Attendance Calendar',
    payroll: 'Monthly Payroll', register: 'Statutory Payroll Register',
    accounts: 'Supplier Accounts', payslip: 'Payslip Generator',
    planning: 'Manpower Planning', budget: 'Budget Estimator',
    compliance: 'Onboarding and Compliance', cleaner: 'Data Quality & Auto-Cleaner',
    bank: 'Bank Account Check', audit: 'Bank Details Audit',
    rooms: 'Room Rent', cashbook: 'Cash Book', uan: 'UAN & Aadhar Directory', 'qr-audit': 'Account QR & Bank Audit'
  };

  const NO_MASTER_REQUIRED = new Set(['home', 'employee360', 'attendance', 'att-calendar', 'payslip', 'joining', 'accounts', 'rooms', 'cashbook', 'uan', 'qr-audit']);

  function closeSide() {
    $('#side')?.classList.remove('open');
    const bd = $('#side-backdrop');
    if (bd) bd.hidden = true;
  }

  const ROLE_ACCESS = {
    admin: null, // Full access to every module
    hr: new Set(['home', 'employee360', 'directory', 'uan', 'joining', 'attendance', 'att-calendar', 'payroll', 'register', 'accounts', 'qr-audit', 'payslip', 'fooding', 'compliance']),
    planning: new Set(['home', 'analyzer', 'summary', 'export', 'farmate', 'fooding', 'directory', 'employee360', 'attendance', 'att-calendar', 'planning', 'budget', 'compliance', 'cleaner']),
    user: new Set(['home', 'employee360', 'directory', 'att-calendar'])
  };

  function isViewAllowedForRole(v) {
    const role = HR.getRole ? HR.getRole() : 'user';
    const allow = ROLE_ACCESS[role];
    if (allow === null) return true;
    return allow ? allow.has(v) : v === 'home';
  }

  function renderSidebarProfile() {
    const prof = HR.getUserProfile?.();
    const role = HR.getRole ? HR.getRole() : 'user';
    const roleLabel = HR.ROLES?.[role] || 'User';
    const name = prof?.name || 'Guest User';
    const rawContact = prof?.email || prof?.phone || '';
    const contact = rawContact.endsWith('@shutdown.local') ? `User ID: ${rawContact.split('@')[0]}` : rawContact;
    const desig = prof?.designation || contact || roleLabel;
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'U';
    const loginTime = prof?.loginAt ? new Date(prof.loginAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Active session';
    const projName = HR.D?.projectName || 'Local Workspace';

    if ($('#sd-prof-initials')) $('#sd-prof-initials').textContent = initials;
    if ($('#sd-prof-name')) $('#sd-prof-name').textContent = name;
    if ($('#sd-prof-role')) $('#sd-prof-role').textContent = roleLabel;
    if ($('#sd-prof-desig')) $('#sd-prof-desig').textContent = contact ? contact : 'Online';
    if ($('#sd-menu-name')) $('#sd-menu-name').textContent = name;
    if ($('#sd-menu-desig')) $('#sd-menu-desig').textContent = `${roleLabel} \u00B7 ${desig}`;
    if ($('#sd-menu-time')) $('#sd-menu-time').textContent = `Signed in: ${loginTime}`;
    if ($('#sd-menu-proj')) $('#sd-menu-proj').textContent = `Project: ${projName}`;

    // Also mirror into Settings Account box
    if ($('#cfg-acct-name')) $('#cfg-acct-name').textContent = name;
    if ($('#cfg-acct-id')) $('#cfg-acct-id').textContent = contact || 'Signed in';
    if ($('#cfg-acct-role')) $('#cfg-acct-role').textContent = roleLabel;
  }

  const DIRTY_VIEWS = new Set();
  let ACTIVE_VIEW = 'home';

  function refreshView(v) {
    const actions = {
      home: () => HR.home.render(),
      farmate: () => HR.farmate.refresh(),
      fooding: () => HR.fooding.refresh(),
      directory: () => HR.directory.refresh(),
      employee360: () => HR.employee360?.refresh?.(),
      joining: () => HR.joining.render(),
      attendance: () => HR.attendance.refresh(),
      'att-calendar': () => HR.attCalendar?.refresh?.(),
      payroll: () => HR.payroll.refresh(),
      register: () => HR.payroll.refresh(),
      accounts: () => HR.accounts.refresh(),
      payslip: () => HR.payslip.refresh(),
      planning: () => HR.planning.refreshPlan(),
      budget: () => HR.planning.refreshBudget(),
      compliance: () => HR.compliance.refresh(),
      cleaner: () => HR.cleaner.refresh(),
      rooms: () => HR.project.refreshRooms(),
      cashbook: () => HR.project.refreshCash(),
      uan: () => HR.uan?.refresh?.(),
      'qr-audit': () => HR.qrAudit?.refresh?.()
    };
    actions[v]?.();
    DIRTY_VIEWS.delete(v);
  }

  function applyRoleUI(role) {
    if ($('#role-view')) $('#role-view').value = role;
    const allow = ROLE_ACCESS[role];
    const maskPii = role === 'user' || role === 'planning';

    HR.$$('.nv[data-go]').forEach((a) => {
      const target = a.dataset.go;
      const ok = allow === null || (allow && allow.has(target));
      a.classList.toggle('role-hidden', !ok);
    });
    // Hide empty sidebar section headers when all links under them are hidden
    HR.$$('.sd-scroll .ng').forEach((hd) => {
      let el = hd.nextElementSibling;
      let anyVisible = false;
      while (el && !el.classList.contains('ng')) {
        if (el.classList.contains('nv') && !el.classList.contains('role-hidden')) anyVisible = true;
        el = el.nextElementSibling;
      }
      hd.classList.toggle('role-hidden', !anyVisible);
    });

    if ($('#dir-mask')) {
      if (maskPii) $('#dir-mask').checked = true;
      $('#dir-mask').disabled = maskPii;
    }
    if ($('#e360-mask')) {
      if (maskPii) $('#e360-mask').checked = true;
      $('#e360-mask').disabled = maskPii;
    }
    if ($('#fm-mask')) {
      if (maskPii) $('#fm-mask').checked = true;
      $('#fm-mask').disabled = maskPii;
    }
    renderSidebarProfile();
    if (ACTIVE_VIEW === 'directory') HR.directory?.refresh?.();
    else DIRTY_VIEWS.add('directory');
    if (ACTIVE_VIEW === 'employee360') HR.employee360?.refresh?.();
    else DIRTY_VIEWS.add('employee360');
  }

  function applyPrivacyUI() {
    const on = !!HR.sessionOnly;
    if ($('#cfg-session-only')) $('#cfg-session-only').checked = on;
    if ($('#cfg-save-status')) {
      $('#cfg-save-status').innerHTML = on
        ? 'Current Mode: <b style="color:var(--wn)">Private Session Only</b> (Local Save is disabled)'
        : 'Current Mode: <b style="color:var(--ok)">Local Save Enabled</b> (data persists in this browser)';
    }
  }

  function route(v) {
    if (!MV[v]) v = 'home';
    if (!isViewAllowedForRole(v)) {
      const rLabel = HR.ROLES?.[HR.getRole?.()] || 'User';
      HR.toast(`"${TT[v] || v}" is restricted for role: ${rLabel}`, 'er');
      HR.say('#m1', `"${TT[v] || v}" is restricted for your account role (${rLabel}).`, 1);
      v = 'home';
      try { w.location.hash = 'home'; } catch (e) {}
    } else if (!NO_MASTER_REQUIRED.has(v) && !HR.D) {
      v = 'home';
      HR.say('#m1', 'Please upload your Excel Master Sheet (or load Sample Demo) first to use "' + TT[location.hash.slice(1)] + '".', 1);
      try { w.location.hash = 'home'; } catch (e) {}
    }

    const prevView = ACTIVE_VIEW;
    ACTIVE_VIEW = v;
    if (prevView && prevView !== v) {
      // Prune heavy inactive table DOM nodes to prevent 15,000+ DOM node lag on large sheets!
      if (prevView === 'payroll' && $('#pyt')) { $('#pyt').innerHTML = ''; DIRTY_VIEWS.add('payroll'); }
      if (prevView === 'register' && $('#reg-tbl')) { $('#reg-tbl').innerHTML = ''; DIRTY_VIEWS.add('register'); }
      if (prevView === 'directory' && $('#dt')) { $('#dt').innerHTML = ''; DIRTY_VIEWS.add('directory'); }
      if (prevView === 'cleaner' && $('#cl-tbl')) { $('#cl-tbl').innerHTML = ''; DIRTY_VIEWS.add('cleaner'); }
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

    refreshView(v);
  }

  HR.onMasterLoaded = function () {
    // Only refresh the active visible view immediately; lazily refresh others on navigation
    // (cuts boot & Master Sheet upload blocking time by ~5-10x on large workbooks!)
    ['home', 'summary', 'export', 'farmate', 'fooding', 'directory', 'employee360', 'joining',
     'attendance', 'att-calendar', 'payroll', 'register', 'payslip', 'planning', 'budget',
     'compliance', 'cleaner', 'qr-audit'].forEach((v) => DIRTY_VIEWS.add(v));
    HR.bank.reset();
    HR.analyzer.refresh();
    refreshView(ACTIVE_VIEW);
    renderSidebarProfile();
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

    const roleCur = HR.getRole ? HR.getRole() : 'user';
    const maskDef = roleCur === 'user' || roleCur === 'planning' || $('#dir-mask')?.checked;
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
          ${kv('Aadhaar No', maskDef ? HR.maskAadhaar(g(D.fa)) : g(D.fa))}
          ${kv('UAN No', maskDef && g(D.fu) ? 'XXXXXXXX' + g(D.fu).slice(-4) : g(D.fu))}
          ${kv('Contact No', g(D.fc))}
          ${kv('Designation', tr)}
          ${kv('Date of Joining', g(D.fo))}
          ${kv('Supplier', sup)}
          ${kv('Work Order', wo)}
          ${kv('Bank Beneficiary Name', maskDef ? '(Masked)' : g(D.bp))}
          ${kv('Bank Account No', maskDef ? HR.maskBank(g(D.ba)) : g(D.ba))}
          ${kv('IFSC Code', maskDef ? '(Masked)' : g(D.bf))}
          ${kv('Bank Name', g(D.bn))}
          ${kv('Gate Pass Status', g(D.fg_st))}
          ${kv('Account Check', g(D.ac))}
          ${kv('Remarks', g(D.fr))}
        </tbody></table>
      </div>
      <div class="tb" style="margin-bottom:10px">
        <label class="ck"><input type="checkbox" id="ed-mask" ${maskDef ? 'checked' : ''} ${isSup ? 'disabled' : ''}> Mask PII (Aadhaar, UAN, Bank A/C, Daily Rate) on Profile PDF</label>
      </div>
      <div class="row">
        <button type="button" class="bt" id="ed-360">Open Full 360&deg;</button>
        <button type="button" class="bt" id="ed-ps" ${isSup ? 'hidden' : ''}>Open in Payslip</button>
        <button type="button" class="bt o" id="ed-bk" ${isSup ? 'hidden' : ''}>Verify Bank / IFSC</button>
        <button type="button" class="bt g" id="ed-pdf">Profile Card PDF</button>
      </div>`;

    $('#ed-360').onclick = () => {
      $('#emp-drawer').hidden = true;
      HR.employee360?.openEmployee?.(rowIdx);
      w.location.hash = 'employee360';
    };

    $('#ed-ps').onclick = () => {
      $('#emp-drawer').hidden = true;
      HR.payslip.prefillEmployee(HR.key(D.sc >= 0 ? r[D.sc] : ''), r);
      w.location.hash = 'payslip';
    };
    $('#ed-bk').onclick = () => {
      $('#emp-drawer').hidden = true;
      w.location.hash = 'bank';
      HR.bank.prefill(g(D.ba), g(D.bf));
    };
    $('#ed-pdf').onclick = () => {
      const maskPdf = isSup || $('#ed-mask')?.checked;
      HR.xo('#m6', `Profile_${HR.slug(nm)}_${HR.slug(ep)}${maskPdf ? '_Masked' : ''}.pdf`, async () => {
        const d = new w.jspdf.jsPDF();
        d.setFont('helvetica', 'bold');
        d.setFontSize(14);
        d.text(HR.CO.n || 'Employee 360 Profile', 105, 14, { align: 'center' });
        d.setFontSize(10);
        d.setFont('helvetica', 'normal');
        d.text(maskPdf ? 'Workforce Profile Extract (PII Masked)' : (HR.CO.n ? 'Employee 360 Profile Record' : 'Workforce Directory Extract'), 105, 20, { align: 'center' });
        const bodyRows = D.headers.map((h, i) => {
          const val = String(r[i] ?? '');
          if (!maskPdf) return [h, val];
          if (i === D.fa) return [h, HR.maskAadhaar(val)];
          if (i === D.ba) return [h, HR.maskBank(val)];
          if (i === D.fu && val) return [h, 'XXXXXXXX' + val.slice(-4)];
          if (i === D.bf || i === D.bn || i === D.bp || i === D.dr) return [h, val ? '(Redacted — Restricted PII)' : ''];
          return [h, val];
        });
        d.autoTable({
          startY: 25,
          theme: 'grid',
          styles: { fontSize: 9, cellPadding: 2 },
          columnStyles: { 0: { cellWidth: 60, fontStyle: 'bold' } },
          body: bodyRows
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
      renderAuditTable();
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

    $('#cfg-export-all').onclick = async () => {
      const incMaster = $('#cfg-inc-master')?.checked && HR.D && !HR.D.isSample;
      const pass = ($('#cfg-bak-pass')?.value || '').trim();
      const bundle = {
        version: 2,
        exportedAt: new Date().toISOString(),
        projectId: HR.getProjectId(),
        projects: HR.exportProjects(),
        datePref: HR.datePref,
        role: HR.getRole(),
        co: HR.CO,
        sourceFileMeta: HR.D ? {
          name: HR.D.name,
          sheetName: HR.D.sheetNames?.[HR.D.activeSheetIdx] || 'MASTER',
          rowCount: HR.D.rows.length,
          fingerprint: HR.D.fingerprint,
          projectId: HR.D.projectId,
          projectName: HR.D.projectName
        } : null,
        att: HR.attendance.getAll(),
        attDrafts: HR.attendance.getDrafts ? HR.attendance.getDrafts() : [],
        attBatches: HR.attendance.getBatches ? HR.attendance.getBatches() : [],
        pay: HR.payroll.getData(),
        join: HR.joining.getData(),
        acc: HR.accounts.getData(),
        room: HR.project.getRooms(),
        cash: HR.project.getCash(),
        plan: HR.planning.getPlans(),
        budget: HR.planning.getRates(),
        audit: HR.getAuditLog()
      };
      if (incMaster) {
        const D = HR.D;
        bundle.masterWorkbook = {
          name: D.name,
          headers: D.headers,
          rows: D.rows.map((r) => [...r]),
          uids: D.uids ? [...D.uids] : null,
          cols: {
            sc: D.sc, tc: D.tc, fg: D.fg, fe: D.fe, fn: D.fn, ff: D.ff, fdb: D.fdb,
            fa: D.fa, fc: D.fc, fu: D.fu, fo: D.fo, fw: D.fw, bp: D.bp, ba: D.ba,
            bf: D.bf, bn: D.bn, fg_st: D.fg_st, ac: D.ac, fr: D.fr, es: D.es, dr: D.dr,
            gp_exp: D.gp_exp, gp_iss: D.gp_iss
          },
          sheetNames: D.sheetNames,
          activeSheetIdx: D.activeSheetIdx,
          projectId: D.projectId,
          projectName: D.projectName,
          fingerprint: D.fingerprint
        };
      }
      try {
        const outObj = pass ? await HR.encryptJSON(bundle, pass) : bundle;
        const fname = `Shutdown_HR_Backup_v2_${HR.slug(HR.getProjectId())}${pass ? '_Encrypted' : ''}.json`;
        HR.saveBlob(fname, new Blob([JSON.stringify(outObj)], { type: 'application/json' }));
        HR.audit('BACKUP_EXPORT', fname, '', `Master included: ${!!incMaster}, Encrypted: ${!!pass}`, 'Exported Workspace Backup v2');
        HR.toast(pass ? 'Encrypted Backup v2 exported' : 'Workspace Backup v2 exported', 'ok');
      } catch (err) {
        HR.toast('Export failed: ' + err.message, 'er');
      }
    };

    let PENDING_RESTORE = null;
    let PENDING_ENCRYPTED = null;

    function countAttDays(attObj) {
      if (!attObj || typeof attObj !== 'object') return 0;
      if (attObj.byProject) {
        return Object.values(attObj.byProject).reduce((a, p) => a + Object.keys(p || {}).length, 0);
      }
      return Object.keys(attObj).length;
    }

    function countLocks(payObj) {
      const locks = payObj?.locked || {};
      return Object.values(locks).reduce((a, x) => a + (x && x.lockedAt ? 1 : Object.keys(x || {}).filter((k) => x[k]?.lockedAt).length), 0);
    }

    function renderRestorePreview(j) {
      PENDING_RESTORE = j;
      $('#res-pass-wrap').hidden = true;
      $('#res-body').hidden = false;

      const meta = j.sourceFileMeta;
      const curMeta = HR.D ? { name: HR.D.name, rowCount: HR.D.rows.length, fingerprint: HR.D.fingerprint } : null;
      $('#res-meta').textContent = `Backup v${j.version || 1} \u00B7 Exported ${j.exportedAt ? j.exportedAt.slice(0, 16).replace('T', ' ') : 'unknown'} \u00B7 Project: ${j.projectId || 'default'}`;

      let masterMsg = '';
      if (j.masterWorkbook) {
        masterMsg = `<div class="vb"><b>Embedded Master Workbook Found</b><span>"${HR.E(j.masterWorkbook.name)}" (${HR.N(j.masterWorkbook.rows.length)} rows) will be restored straight into this browser.</span></div>`;
      } else if (meta) {
        const match = curMeta && curMeta.fingerprint === meta.fingerprint;
        masterMsg = `<div class="vb ${match ? '' : 'no'}"><b>${match ? 'Original Master Excel Matched' : 'Master Excel Required After Restore'}</b><span>${match ? `Current sheet matches "${HR.E(meta.name)}" (${HR.N(meta.rowCount)} rows).` : `This backup references "${HR.E(meta.name)}" (${HR.N(meta.rowCount)} rows, sheet "${HR.E(meta.sheetName || '')}"). Please upload that file on Home so names & rows link properly.`}</span></div>`;
      } else {
        masterMsg = '<div class="vb"><b>Legacy v1 Backup</b><span>No source Master file metadata embedded; current Master Sheet will stay loaded.</span></div>';
      }
      $('#res-master-alert').innerHTML = masterMsg;

      const curCashBal = HR.project.getCash().reduce((s, r) => s + (r.t === 'rec' ? r.a : -r.a), 0);
      const bakCashBal = Array.isArray(j.cash) ? j.cash.reduce((s, r) => s + (r.t === 'rec' ? r.a : -r.a), 0) : 0;
      const rows = [
        ['Project Scope', HR.getProjectId(), j.projectId || 'default (legacy)'],
        ['Master Rows', curMeta ? HR.N(curMeta.rowCount) : '0', j.masterWorkbook ? HR.N(j.masterWorkbook.rows.length) : (meta ? HR.N(meta.rowCount) + ' (ref)' : 'N/A')],
        ['Attendance Days Logged', HR.N(countAttDays(HR.attendance.getAll())), HR.N(countAttDays(j.att))],
        ['Locked Payroll Months', HR.N(countLocks(HR.payroll.getData())), HR.N(countLocks(j.pay))],
        ['Joining Records', HR.N(HR.joining.getData().length), HR.N((j.join || []).length)],
        ['Supplier Accounts Rows', HR.N(HR.accounts.getData().length), HR.N((j.acc || []).length)],
        ['Room Rent Bills', HR.N(HR.project.getRooms().length), HR.N((j.room || []).length)],
        ['Cash Book Balance', HR.RS(curCashBal), HR.RS(bakCashBal) + ` (${(j.cash || []).length} entries)`],
        ['Audit Log Entries', HR.N(HR.getAuditLog().length), HR.N((j.audit || []).length)]
      ];
      $('#res-diff-tbl').innerHTML = `<table><thead><tr><th>Section</th><th>Current Browser</th><th>Incoming Backup</th></tr></thead><tbody>${rows.map(([k, c, b]) => `<tr><td><b>${HR.E(k)}</b></td><td>${HR.E(c)}</td><td><b>${HR.E(b)}</b></td></tr>`).join('')}</tbody></table>`;
    }

    HR.openRestoreFile = async function (file) {
      try {
        const j = JSON.parse(await file.text());
        $('#res-modal').hidden = false;
        if (j && j.encrypted) {
          PENDING_ENCRYPTED = j;
          PENDING_RESTORE = null;
          $('#res-meta').textContent = file.name + ' (Encrypted AES-256-GCM)';
          $('#res-pass-wrap').hidden = false;
          $('#res-body').hidden = true;
          $('#res-pass-in').value = '';
          HR.say('#res-pass-msg', '');
          setTimeout(() => $('#res-pass-in').focus(), 20);
        } else {
          renderRestorePreview(j);
        }
      } catch (err) {
        HR.toast('Invalid workspace JSON backup', 'er');
      }
    };

    $('#res-decrypt-btn').onclick = async () => {
      if (!PENDING_ENCRYPTED) return;
      const pass = $('#res-pass-in').value;
      if (!pass) return HR.say('#res-pass-msg', 'Enter the backup passphrase.', 1);
      try {
        const plain = await HR.decryptJSON(PENDING_ENCRYPTED, pass);
        PENDING_ENCRYPTED = null;
        renderRestorePreview(plain);
      } catch (e) {
        HR.say('#res-pass-msg', 'Incorrect passphrase or corrupted backup file.', 1);
      }
    };

    $('#res-close').onclick = $('#res-cancel').onclick = () => {
      $('#res-modal').hidden = true;
      PENDING_RESTORE = PENDING_ENCRYPTED = null;
    };
    $('#res-modal').onclick = (e) => { if (e.target.id === 'res-modal') $('#res-modal').hidden = true; };

    $('#res-confirm').onclick = async () => {
      if (!PENDING_RESTORE) return;
      const j = PENDING_RESTORE;
      const mode = $('#res-merge')?.checked ? 'merge' : 'replace';
      if (j.co && (mode === 'replace' || (!HR.CO.n && !HR.CO.a))) HR.saveCO(j.co.n, j.co.a);
      if (j.datePref) HR.setDatePref(j.datePref);
      if (j.projects && mode === 'replace') HR.replaceProjects(j.projects);
      if (j.projectId && mode === 'replace') HR.setActiveProject(j.projectId, j.sourceFileMeta?.projectName || j.projectId);
      if (j.att) HR.attendance.setAll(j.att, mode);
      if (j.attDrafts && HR.attendance.setDrafts) HR.attendance.setDrafts(j.attDrafts, mode);
      if (j.attBatches && HR.attendance.setBatches) HR.attendance.setBatches(j.attBatches, mode);
      if (j.pay) (HR.payroll.setData ? HR.payroll.setData(j.pay, mode) : HR.payroll.mergeData(j.pay));
      if (j.join) HR.joining.setData(mode === 'merge' ? [...HR.joining.getData(), ...j.join.filter((x) => !HR.joining.getData().some((y) => y.id === x.id))] : j.join);
      if (j.acc) HR.accounts.setData(j.acc, mode);
      if (j.room) HR.project.setRooms(j.room, mode);
      if (j.cash) HR.project.setCash(j.cash, mode);
      if (j.plan) HR.planning.setPlans(j.plan, mode);
      if (j.budget) HR.planning.setRates(j.budget, mode);
      if (j.audit && mode === 'replace') HR.setAuditLog(j.audit);

      if (j.masterWorkbook && j.masterWorkbook.headers && j.masterWorkbook.rows) {
        const m = j.masterWorkbook;
        const rows = m.rows.map((r, i) => { const a = [...r]; a.rn = i + 2; return a; });
        HR.buildDataset(m.name, m.headers, rows, m.sheetNames || ['MASTER'], m.activeSheetIdx || 0, false, m.cols || null, { projectId: m.projectId || j.projectId, projectName: m.projectName });
        await HR.applyParsedSheetToUI(true);
      } else {
        HR.onMasterLoaded?.();
      }
      HR.audit('WORKSPACE_RESTORE', `Backup v${j.version || 1}`, '', `Mode: ${mode}, Project: ${j.projectId || 'default'}`, 'Restored via preview modal');
      $('#res-modal').hidden = true;
      $('#cfg-modal').hidden = true;
      PENDING_RESTORE = null;
      HR.toast(`Workspace backup restored (${mode})!`, 'ok');
    };

    $('#cfg-import-all').onchange = async (e) => {
      const f = e.target.files[0];
      if (f) await HR.openRestoreFile(f);
      e.target.value = '';
    };

    // Session Only Privacy Toggle & Full Browser Wipe
    if ($('#session-pill')) {
      $('#session-pill').onclick = () => {
        $('#cfg-modal').hidden = false;
        $('#cfg-session-only').focus();
      };
    }
    $('#cfg-session-only').onchange = async (e) => {
      const on = e.target.checked;
      await HR.setSessionOnly(on, on);
      applyPrivacyUI();
      HR.audit('PRIVACY_MODE', 'Session Only', String(!on), String(on), on ? 'Enabled Private Session Mode & cleared persisted disk copies' : 'Returned to standard browser storage');
      HR.toast(on ? 'Private Session Mode ON — disk storage cleared; edits stay in RAM only' : 'Standard Local Save restored', on ? '' : 'ok');
    };
    $('#cfg-wipe-all').onclick = async () => {
      await HR.wipeAllLocalData();
      applyPrivacyUI();
      HR.toast('All localStorage & IndexedDB data wiped from this browser', 'ok');
      setTimeout(() => w.location.reload(), 450);
    };

    // Unified Upload Center Hub (Standalone — upload, settings & mapping inside each tile)
    const setUhMsg = (text, kind = '') => {
      const el = $('#uh-live-msg');
      if (!el) return;
      el.textContent = text || '';
      el.className = 'uh-live-msg' + (kind ? ' ' + kind : '');
      el.hidden = !text;
    };

    const expandUploadTile = (targetId, open = true) => {
      const body = document.querySelector(`[data-uh-body="${targetId}"]`);
      const card = document.querySelector(`[data-uh-card="${targetId}"]`);
      const btn = document.querySelector(`[data-uh-expand="${targetId}"]`);
      if (body) body.hidden = !open;
      if (card) card.classList.toggle('expanded', !!open);
      if (btn) btn.classList.toggle('on', !!open);
      const hub = $('#upload-hub-modal');
      if (open && hub && hub.hidden) {
        hub.hidden = false;
      }
      if (open && card) {
        setTimeout(() => card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 40);
      }
    };

    const SHORT_M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    const renderTileMonthChips = (wrapSel, monthsMap, attr) => {
      const wrap = $(wrapSel);
      if (!wrap) return;
      const keys = Object.keys(monthsMap || {}).sort();
      if (!keys.length) {
        wrap.innerHTML = '<span class="mu" style="font-size:11px">No months loaded.</span>';
        return;
      }
      wrap.innerHTML = keys.map((k) => {
        const m = monthsMap[k];
        const lbl = `${SHORT_M[m.monthIdx] || k} ${String(m.year || '').slice(-2)}`;
        return `<span class="ac-mchip"><b>${HR.E(lbl)}</b><small>${HR.N(m.activeCount || 0)}</small><button type="button" class="ac-m-del" ${attr}="${HR.E(k)}" title="Remove ${HR.E(lbl)}">&times;</button></span>`;
      }).join('');
    };

    const refreshUploadHubStatuses = () => {
      const setStat = (key, text, ok) => {
        const el = document.querySelector(`[data-uh-stat="${key}"]`);
        if (!el) return;
        el.textContent = text;
        el.className = 'uh-stat' + (ok ? ' ok' : '');
      };

      // Master sheet
      if (HR.D && HR.D.rows?.length) {
        setStat('fi', `${HR.N(HR.D.rows.length)} rows`, true);
        if ($('#idb-clear')) $('#idb-clear').hidden = !!HR.D.isSample;
        if ($('#sheet-pick-wrap')) {
          const showPick = HR.D.sheetNames && HR.D.sheetNames.length > 1;
          $('#sheet-pick-wrap').hidden = !showPick;
          if (showPick && $('#sheet-pick')) {
            $('#sheet-pick').innerHTML = HR.D.sheetNames.map((nm, idx) => `<option value="${idx}"${idx === HR.D.activeSheetIdx ? ' selected' : ''}>${HR.E(nm)}</option>`).join('');
          }
        }
      } else {
        setStat('fi', 'Not loaded', false);
        if ($('#idb-clear')) $('#idb-clear').hidden = true;
        if ($('#sheet-pick-wrap')) $('#sheet-pick-wrap').hidden = true;
      }

      // Attendance Register (Live Excel)
      const arMap = HR.attRegisterCal?.getStore?.()?.months || {};
      const arMonths = Object.keys(arMap);
      setStat('ar-file', arMonths.length ? `${arMonths.length} month${arMonths.length > 1 ? 's' : ''}` : 'Not loaded', arMonths.length > 0);
      renderTileMonthChips('#uh-ar-months', arMap, 'data-uh-del-ar');

      // Attendance sheet (Attendance Calendar)
      const acMap = HR.attCalendar?.getStore?.()?.months || {};
      const acMonths = Object.keys(acMap);
      setStat('ac-file', acMonths.length ? `${acMonths.length} month${acMonths.length > 1 ? 's' : ''}` : 'Not loaded', acMonths.length > 0);
      renderTileMonthChips('#uh-ac-months', acMap, 'data-uh-del-ac');

      // Rate sheet & Supplier Advance
      if (HR.rateAdvance?.hasData?.()) {
        const rm = HR.rateAdvance.getMeta();
        setStat('ar-ra-file', `${HR.N(rm.uniqueEpCount)} EPs`, true);
        if ($('#uh-ra-info')) {
          $('#uh-ra-info').textContent = `${rm.fileName || 'Loaded'} · ${HR.N(rm.uniqueEpCount)} EPs · ${HR.N(rm.ratedCount)} rated · ${HR.N(rm.advCount)} adv${rm.duplicateEpCount ? ` · ${rm.duplicateEpCount} dup` : ''}`;
        }
        if ($('#uh-ra-summary')) $('#uh-ra-summary').hidden = false;
        if ($('#uh-ra-clear')) $('#uh-ra-clear').hidden = false;
      } else {
        setStat('ar-ra-file', 'Not loaded', false);
        if ($('#uh-ra-info')) $('#uh-ra-info').textContent = 'No file loaded.';
        if ($('#uh-ra-summary')) $('#uh-ra-summary').hidden = true;
        if ($('#uh-ra-clear')) $('#uh-ra-clear').hidden = true;
      }

      // HO Advance sheet (Profile 360)
      const e360Cnt = +(document.getElementById('e360-sheet-cnt')?.textContent || 0);
      setStat('e360-file', e360Cnt > 0 ? `${e360Cnt} sheet${e360Cnt > 1 ? 's' : ''}` : 'Not loaded', e360Cnt > 0);

      // Other optional modules
      const accCnt = HR.accounts?.getData?.()?.length || 0;
      setStat('axf', accCnt ? `${accCnt} entries` : 'Optional', accCnt > 0);
      const rrCnt = HR.project?.getRooms?.()?.length || 0;
      setStat('rrf', rrCnt ? `${rrCnt} records` : 'Optional', rrCnt > 0);
      const cbCnt = HR.project?.getCash?.()?.length || 0;
      setStat('cbf', cbCnt ? `${cbCnt} entries` : 'Optional', cbCnt > 0);
    };

    const openUploadHub = () => {
      const m = $('#upload-hub-modal');
      if (!m) return;
      Promise.resolve(HR.rateAdvance?.load?.()).finally(refreshUploadHubStatuses);
      m.hidden = false;
      refreshUploadHubStatuses();
    };
    const closeUploadHub = () => {
      const m = $('#upload-hub-modal');
      if (m) m.hidden = true;
    };
    $('#upload-hub-open')?.addEventListener('click', openUploadHub);
    $('#uh-close')?.addEventListener('click', closeUploadHub);

    $('#upload-hub-modal')?.addEventListener('click', (e) => {
      if (e.target.id === 'upload-hub-modal') { closeUploadHub(); return; }

      // Never trigger file picker when interacting inside inline settings/mapping drawer
      if (e.target.closest('.uh-tile-body')) {
        const delAc = e.target.closest('[data-uh-del-ac]');
        if (delAc) { HR.attCalendar?.removeMonth?.(delAc.dataset.uhDelAc); refreshUploadHubStatuses(); }
        const delAr = e.target.closest('[data-uh-del-ar]');
        if (delAr) { HR.attRegisterCal?.removeMonth?.(delAr.dataset.uhDelAr); refreshUploadHubStatuses(); }
        return;
      }

      // Expand / collapse tile settings & mapping panel
      const expBtn = e.target.closest('[data-uh-expand]');
      if (expBtn) {
        e.stopPropagation();
        const tid = expBtn.dataset.uhExpand;
        const body = document.querySelector(`[data-uh-body="${tid}"]`);
        const nextOpen = body ? body.hidden : false;
        expandUploadTile(tid, nextOpen);
        refreshUploadHubStatuses();
        return;
      }

      // Trigger file upload directly from tile header or Upload button
      const trig = e.target.closest('[data-uh-target]');
      if (!trig) return;
      const targetId = trig.dataset.uhTarget;
      const card = document.querySelector(`[data-uh-card="${targetId}"]`);
      const label = card?.querySelector('strong')?.textContent?.trim() || 'Sheet';
      const inp = document.getElementById(targetId);
      if (!inp) {
        setUhMsg(`Could not open file picker for ${label}.`, 'er');
        return;
      }

      const onPicked = () => {
        inp.removeEventListener('change', onPicked);
        if (inp.files?.length) {
          const names = Array.from(inp.files).map((f) => f.name).join(', ');
          setUhMsg(`Processing ${label}: ${names}...`, '');
          [350, 1200, 2400].forEach((ms) => setTimeout(refreshUploadHubStatuses, ms));
        }
      };
      inp.addEventListener('change', onPicked, { once: true });
      inp.click();
    });

    $('#uh-ac-clear')?.addEventListener('click', () => {
      HR.attCalendar?.clearAll?.();
      setUhMsg('Cleared Attendance sheets.', '');
      refreshUploadHubStatuses();
    });
    $('#uh-ar-clear')?.addEventListener('click', async () => {
      await HR.attRegisterCal?.clearAll?.();
      setUhMsg('Cleared Attendance Register sheets.', '');
      refreshUploadHubStatuses();
    });
    $('#uh-ra-summary')?.addEventListener('click', () => HR.rateAdvance?.openSummaryModal?.());
    $('#uh-ra-clear')?.addEventListener('click', async () => {
      await HR.rateAdvance?.clear?.();
      setUhMsg('Cleared Rate sheet & Supplier Advance.', '');
      refreshUploadHubStatuses();
    });

    HR.expandUploadTile = expandUploadTile;
    HR.refreshUploadHub = refreshUploadHubStatuses;
    HR.reportUploadStatus = (targetId, text, kind) => {
      setUhMsg(text, kind === 'er' ? 'er' : (kind === 'ok' ? 'ok' : ''));
      refreshUploadHubStatuses();
      if (kind === 'ok' && targetId && document.querySelector(`[data-uh-body="${targetId}"]`)) {
        expandUploadTile(targetId, true);
      }
    };
    HR.rateAdvance?.onChange?.(() => refreshUploadHubStatuses());
    $('#uh-demo-master')?.addEventListener('click', () => {
      closeUploadHub();
      w.location.hash = 'home';
      setTimeout(() => $('#demo-load')?.click(), 40);
    });
    $('#uh-demo-cal')?.addEventListener('click', () => {
      closeUploadHub();
      w.location.hash = 'att-calendar';
      setTimeout(() => $('#ac-demo')?.click(), 60);
    });

    // Role View Switcher (removed from topbar; kept guarded if re-added)
    if ($('#role-view')) {
      $('#role-view').onchange = (e) => {
        HR.setRole(e.target.value);
      };
    }
    HR.onRoleChange = applyRoleUI;
    HR.onPrivacyChange = applyPrivacyUI;

    // Audit Log inside Settings (<details id="cfg-audit-details">)
    function renderAuditTable() {
      const tbl = $('#audit-tbl');
      if (!tbl) return;
      const q = ($('#audit-q')?.value || '').trim().toLowerCase();
      const rows = HR.getAuditLog().filter((a) => !q || [a.action, a.entity, a.reason, a.before, a.after, a.role].join('|').toLowerCase().includes(q));
      tbl.innerHTML = rows.length
        ? `<table><thead><tr><th>Time</th><th>Role</th><th>Action</th><th>Entity</th><th>Before &rarr; After</th><th>Reason</th></tr></thead><tbody>` +
          rows.slice(0, 200).map((a) => `<tr><td><small>${HR.E(a.ts.slice(0, 19).replace('T', ' '))}</small></td><td><span class="pl in">${HR.E(a.role)}</span></td><td><b>${HR.E(a.action)}</b></td><td>${HR.E(a.entity)}</td><td><small>${HR.E(a.before || '-')} &rarr; ${HR.E(a.after || '-')}</small></td><td>${HR.E(a.reason || '-')}</td></tr>`).join('') + '</tbody></table>'
        : '<p class="mu" style="padding:12px">No audit entries yet.</p>';
    }
    $('#cfg-audit-details')?.addEventListener('toggle', () => {
      if ($('#cfg-audit-details')?.open) renderAuditTable();
    });
    if ($('#audit-q')) $('#audit-q').oninput = renderAuditTable;
    if ($('#audit-xl')) $('#audit-xl').onclick = () => {
      const list = HR.getAuditLog();
      if (!list.length) return HR.toast('No audit entries to export');
      HR.xo('#m1', 'Workspace_Audit_Log.xlsx', () => HR.xl(
        'Workspace Change Audit Log',
        HR.meta(),
        ['Timestamp', 'Project ID', 'Role View', 'Action', 'Entity', 'Before', 'After', 'Reason'],
        list.map((a) => [a.ts, a.projectId, a.role, a.action, a.entity, a.before, a.after, a.reason])
      ));
    };

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCmd();
      } else if (e.key === 'Escape') {
        closeSide();
        if ($('#sd-prof-menu')) $('#sd-prof-menu').hidden = true;
        if ($('#sd-prof-btn')) $('#sd-prof-btn').setAttribute('aria-expanded', 'false');
        ['#emp-drawer', '#cmd-modal', '#cfg-modal', '#pin-modal', '#imp-modal', '#res-modal', '#upload-hub-modal', '#lock-modal', '#at-imp-modal', '#draft-modal', '#sup-followup-modal', '#qa-modal', '#ar-diff-modal', '#ra-dup-modal'].forEach((s) => {
          if ($(s)) $(s).hidden = true;
        });
      }
    });
  }

  let lwMode = 'signin';
  let lwMethod = 'password';
  let lwOtpSent = false;
  let lwResendTimer = null;

  function setAuthMsg(msg, isErr = 0) {
    HR.say('#lw-msg', msg, isErr);
  }

  function applyAuthUser(res, toastLabel) {
    const p = res?.profile || {};
    const u = res?.user || {};
    const role = HR.ROLES?.[p.role] ? p.role : 'user';
    const name = p.full_name || u.user_metadata?.full_name || u.email?.split('@')[0] || u.phone || 'User';
    HR.setUserProfile({
      name,
      email: p.email || u.email || '',
      phone: p.phone || u.phone || '',
      designation: p.designation || '',
      role,
      loginAt: new Date().toISOString()
    });
    if ($('#login-wizard')) $('#login-wizard').hidden = true;
    applyRoleUI(role);
    const curView = w.location.hash.slice(1) || 'home';
    route(isViewAllowedForRole(curView) ? curView : 'home');
    if (toastLabel) HR.toast(`${toastLabel}: ${name} (${HR.ROLES[role]})`, 'ok');
  }

  function openLoginWizard(prefillOnly = false) {
    const wiz = $('#login-wizard');
    if (!wiz) return;
    setAuthMsg('');
    lwOtpSent = false;
    if ($('#lw-otp-verify-row')) $('#lw-otp-verify-row').hidden = true;
    if ($('#lw-otp-send-row')) $('#lw-otp-send-row').hidden = false;
    if ($('#lw-otp-code')) $('#lw-otp-code').value = '';
    if ($('#lw-submit')) $('#lw-submit').textContent = lwMethod === 'otp' ? 'Verify & Sign In' : 'Sign In';
    wiz.hidden = false;
    if (!prefillOnly) closeSide();
    setTimeout(() => $('#lw-id')?.focus(), 40);
  }

  function initLoginAndProfile() {
    const syncAuthMode = () => {
      const isUp = lwMode === 'signup';
      $('#lw-tab-in')?.classList.toggle('on', !isUp);
      $('#lw-tab-up')?.classList.toggle('on', isUp);
      if ($('#lw-form')) $('#lw-form').hidden = isUp;
      if ($('#lw-signup-form')) $('#lw-signup-form').hidden = !isUp;
      if ($('#lw-title')) $('#lw-title').textContent = isUp ? 'Create Account' : 'Welcome Back';
      if ($('#lw-sub')) $('#lw-sub').textContent = isUp
        ? 'Register securely with your Mobile Number, Gmail ID & Role.'
        : 'Sign in with your Mobile Number or Gmail ID.';
      setAuthMsg('');
    };

    const syncMethod = () => {
      const isOtp = lwMethod === 'otp';
      $('#lw-m-pw')?.classList.toggle('on', !isOtp);
      $('#lw-m-otp')?.classList.toggle('on', isOtp);
      if ($('#lw-pw-wrap')) $('#lw-pw-wrap').hidden = isOtp;
      if ($('#lw-otp-wrap')) $('#lw-otp-wrap').hidden = !isOtp;
      if ($('#lw-submit')) {
        $('#lw-submit').hidden = isOtp && !lwOtpSent;
        $('#lw-submit').textContent = isOtp ? 'Verify & Sign In' : 'Sign In';
      }
      setAuthMsg('');
    };

    const startResendCountdown = () => {
      const btn = $('#lw-otp-resend');
      if (!btn) return;
      clearInterval(lwResendTimer);
      let secs = 30;
      btn.disabled = true;
      btn.textContent = `Resend (${secs}s)`;
      lwResendTimer = setInterval(() => {
        secs--;
        if (secs <= 0) {
          clearInterval(lwResendTimer);
          btn.disabled = false;
          btn.textContent = 'Resend OTP';
        } else {
          btn.textContent = `Resend (${secs}s)`;
        }
      }, 1000);
    };

    $('#lw-tab-in')?.addEventListener('click', () => { lwMode = 'signin'; syncAuthMode(); syncMethod(); });
    $('#lw-tab-up')?.addEventListener('click', () => { lwMode = 'signup'; syncAuthMode(); });
    $('#lw-m-pw')?.addEventListener('click', () => { lwMethod = 'password'; syncMethod(); });
    $('#lw-m-otp')?.addEventListener('click', () => { lwMethod = 'otp'; syncMethod(); });

    // Live identifier type badge (User ID vs Phone vs Gmail/Email)
    $('#lw-id')?.addEventListener('input', () => {
      const b = $('#lw-id-badge');
      if (!b || !HR.auth) return;
      const info = HR.auth.normalizeIdentifier($('#lw-id').value);
      if (info.isCode) { b.textContent = `ID ${info.code || info.value.split('@')[0]}`; b.hidden = false; }
      else if (info.type === 'email') { b.textContent = 'Email'; b.hidden = false; }
      else if (info.type === 'phone') { b.textContent = info.value; b.hidden = false; }
      else { b.hidden = true; }
    });

    // Show/hide password toggles
    [['#lw-pw-eye', '#lw-pw'], ['#su-pw-eye', '#su-pw']].forEach(([btnSel, inpSel]) => {
      $(btnSel)?.addEventListener('click', () => {
        const inp = $(inpSel);
        if (!inp) return;
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        $(btnSel).textContent = show ? 'Hide' : 'Show';
      });
    });

    // Send OTP (Email or Phone)
    const doSendOtp = async () => {
      const rawId = $('#lw-id')?.value || '';
      const rem = !!$('#lw-rem')?.checked;
      const btn = $('#lw-otp-send');
      if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
      setAuthMsg('Sending OTP code...', 0);
      try {
        const sentTo = await HR.auth.sendOtp(rawId, rem);
        lwOtpSent = true;
        if ($('#lw-otp-send-row')) $('#lw-otp-send-row').hidden = true;
        if ($('#lw-otp-verify-row')) $('#lw-otp-verify-row').hidden = false;
        if ($('#lw-submit')) { $('#lw-submit').hidden = false; $('#lw-submit').textContent = 'Verify & Sign In'; }
        startResendCountdown();
        setAuthMsg(
          sentTo.type === 'email'
            ? `OTP code sent to ${sentTo.value}. Check your Gmail inbox (and Spam).`
            : `SMS OTP sent to ${sentTo.value}.`,
          0
        );
        $('#lw-otp-code')?.focus();
      } catch (err) {
        setAuthMsg(err.message || 'Could not send OTP.', 1);
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Send OTP'; }
      }
    };
    $('#lw-otp-send')?.addEventListener('click', doSendOtp);
    $('#lw-otp-resend')?.addEventListener('click', doSendOtp);

    // Forgot Password (Email)
    $('#lw-forgot')?.addEventListener('click', async () => {
      const rawId = $('#lw-id')?.value || '';
      setAuthMsg('Sending password reset link...', 0);
      try {
        const email = await HR.auth.resetPassword(rawId);
        setAuthMsg(`Password reset email sent to ${email}. Check your inbox.`, 0);
      } catch (err) {
        setAuthMsg(err.message || 'Could not send reset email.', 1);
      }
    });

    // Sign In Form submit (Password or Verify OTP)
    const form = $('#lw-form');
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const rawId = $('#lw-id')?.value || '';
        const rem = !!$('#lw-rem')?.checked;
        const subBtn = $('#lw-submit');
        if (subBtn) { subBtn.disabled = true; subBtn.textContent = 'Please wait...'; }
        setAuthMsg('');
        try {
          let res;
          if (lwMethod === 'otp') {
            res = await HR.auth.verifyOtp(rawId, $('#lw-otp-code')?.value || '', rem);
          } else {
            res = await HR.auth.signInWithPassword(rawId, $('#lw-pw')?.value || '', rem);
          }
          if ($('#lw-pw')) $('#lw-pw').value = '';
          applyAuthUser(res, 'Signed in');
        } catch (err) {
          setAuthMsg(err.message || 'Sign in failed.', 1);
        } finally {
          if (subBtn) {
            subBtn.disabled = false;
            subBtn.textContent = lwMethod === 'otp' ? 'Verify & Sign In' : 'Sign In';
          }
        }
      };
    }

    // Sign Up Form submit
    const suForm = $('#lw-signup-form');
    if (suForm) {
      suForm.onsubmit = async (e) => {
        e.preventDefault();
        const btn = $('#su-submit');
        if (btn) { btn.disabled = true; btn.textContent = 'Creating...'; }
        setAuthMsg('');
        try {
          const res = await HR.auth.signUp({
            name: $('#su-name')?.value || '',
            phone: $('#su-phone')?.value || '',
            email: $('#su-email')?.value || '',
            password: $('#su-pw')?.value || '',
            role: $('#su-role')?.value || 'user',
            remember: !!$('#lw-rem')?.checked
          });
          if (res.needsConfirm) {
            setAuthMsg(`Account created! Please verify ${res.email} from your Gmail inbox, then sign in.`, 0);
            lwMode = 'signin';
            syncAuthMode();
            syncMethod();
            if ($('#lw-id')) $('#lw-id').value = res.email;
          } else {
            applyAuthUser(res, 'Account created');
          }
        } catch (err) {
          setAuthMsg(err.message || 'Could not create account.', 1);
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = 'Create Account'; }
        }
      };
    }

    const doSignOut = async () => {
      if (profMenu) profMenu.hidden = true;
      if (profBtn) profBtn.setAttribute('aria-expanded', 'false');
      if ($('#cfg-modal')) $('#cfg-modal').hidden = true;
      await HR.auth?.signOut?.();
      HR.logoutUser?.();
      renderSidebarProfile();
      openLoginWizard(false);
      HR.toast('Signed out securely', 'ok');
    };

    const profBtn = $('#sd-prof-btn');
    const profMenu = $('#sd-prof-menu');
    if (profBtn && profMenu) {
      profBtn.onclick = (e) => {
        e.stopPropagation();
        const nextHidden = !profMenu.hidden;
        profMenu.hidden = nextHidden;
        profBtn.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
        if (!nextHidden) renderSidebarProfile();
      };
      document.addEventListener('click', (e) => {
        if (!e.target.closest('#sd-profile-wrap')) {
          profMenu.hidden = true;
          profBtn.setAttribute('aria-expanded', 'false');
        }
      });
    }

    $('#sd-prof-edit')?.addEventListener('click', () => {
      if (profMenu) profMenu.hidden = true;
      if (profBtn) profBtn.setAttribute('aria-expanded', 'false');
      $('#cfg-open')?.click();
    });
    $('#sd-prof-audit')?.addEventListener('click', () => {
      if (profMenu) profMenu.hidden = true;
      if (profBtn) profBtn.setAttribute('aria-expanded', 'false');
      $('#cfg-open')?.click();
      const det = $('#cfg-audit-details');
      if (det) {
        det.open = true;
        setTimeout(() => det.scrollIntoView({ block: 'start', behavior: 'smooth' }), 40);
      }
    });
    $('#sd-prof-logout')?.addEventListener('click', doSignOut);
    $('#cfg-signout')?.addEventListener('click', doSignOut);
    $('#cfg-pw-save')?.addEventListener('click', async () => {
      const inp = $('#cfg-new-pw');
      const btn = $('#cfg-pw-save');
      const pw = inp?.value || '';
      if (btn) btn.disabled = true;
      HR.say('#cfg-pw-msg', 'Updating password...', 0);
      try {
        await HR.auth.changePassword(pw);
        if (inp) inp.value = '';
        HR.say('#cfg-pw-msg', 'Password updated successfully!', 0);
        HR.toast('Password updated', 'ok');
      } catch (err) {
        HR.say('#cfg-pw-msg', err.message || 'Could not update password.', 1);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    syncAuthMode();
    syncMethod();
  }

  const FONT_STACKS = {
    inter: '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif',
    jakarta: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
    poppins: '"Poppins", "Inter", system-ui, sans-serif',
    roboto: '"Roboto", system-ui, -apple-system, Arial, sans-serif',
    system: 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace',
    serif: 'Georgia, "Times New Roman", serif'
  };

  function applyDisplayPrefs(prefs) {
    const fontKey = FONT_STACKS[prefs.font] ? prefs.font : 'inter';
    const fs = Math.min(18, Math.max(11, Number(prefs.size) || 12.5));
    const root = document.documentElement;
    root.style.setProperty('--app-font', FONT_STACKS[fontKey]);
    root.style.setProperty('--app-fs', fs + 'px');
    root.style.fontSize = fs + 'px';
    if ($('#disp-font')) $('#disp-font').value = fontKey;
    if ($('#disp-fs')) $('#disp-fs').value = String(fs);
    if ($('#disp-fs-val')) $('#disp-fs-val').textContent = fs + 'px';
    HR.$$('.disp-chip[data-disp-fs]').forEach((b) => {
      b.classList.toggle('on', Number(b.dataset.dispFs) === fs);
    });
  }

  function initDisplayAndSidebarPrefs() {
    // Strip any legacy wallpaper attributes from earlier theme-studio versions
    delete document.documentElement.dataset.wallpaper;
    delete document.documentElement.dataset.wpTheme;
    try { localStorage.removeItem('theme-studio-v4'); } catch (e) {}

    // Display Typography Preferences (Poppins default matching Prouple 3D theme)
    const loadDisp = () => {
      try { return { font: 'poppins', size: 12.5, ...(JSON.parse(localStorage.getItem('display-prefs-v1') || '{}')) }; }
      catch (e) { return { font: 'poppins', size: 12.5 }; }
    };
    const saveDisp = (p) => { try { localStorage.setItem('display-prefs-v1', JSON.stringify(p)); } catch (e) {} };
    let disp = loadDisp();
    applyDisplayPrefs(disp);

    $('#disp-font')?.addEventListener('change', (e) => {
      disp = { ...disp, font: e.target.value || 'poppins' };
      saveDisp(disp);
      applyDisplayPrefs(disp);
    });
    $('#disp-fs')?.addEventListener('input', (e) => {
      disp = { ...disp, size: Number(e.target.value) || 12.5 };
      saveDisp(disp);
      applyDisplayPrefs(disp);
    });
    HR.$$('.disp-chip[data-disp-fs]').forEach((b) => {
      b.addEventListener('click', () => {
        disp = { ...disp, size: Number(b.dataset.dispFs) || 12.5 };
        saveDisp(disp);
        applyDisplayPrefs(disp);
      });
    });
    $('#disp-reset')?.addEventListener('click', () => {
      disp = { font: 'poppins', size: 12.5 };
      saveDisp(disp);
      applyDisplayPrefs(disp);
      HR.toast('Display settings reset', 'ok');
    });

    // Sidebar Hide / Unhide (Desktop collapse + Mobile drawer)
    const applySidebarPref = (hidden) => {
      if (hidden) document.documentElement.dataset.sidebar = 'hidden';
      else delete document.documentElement.dataset.sidebar;
      const btn = $('#sb-toggle');
      if (btn) {
        btn.setAttribute('aria-pressed', hidden ? 'true' : 'false');
        btn.title = hidden ? 'Show Sidebar' : 'Hide Sidebar';
      }
    };
    let sbHidden = false;
    try { sbHidden = localStorage.getItem('sb-hidden-v1') === '1'; } catch (e) {}
    applySidebarPref(sbHidden);

    $('#sb-toggle')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (w.innerWidth <= 980) {
        const open = $('#side')?.classList.toggle('open');
        const bd = $('#side-backdrop');
        if (bd) bd.hidden = !open;
      } else {
        sbHidden = !sbHidden;
        try { localStorage.setItem('sb-hidden-v1', sbHidden ? '1' : '0'); } catch (err) {}
        applySidebarPref(sbHidden);
      }
    });
  }

  async function boot() {
    initDisplayAndSidebarPrefs();
    const bd = $('#side-backdrop');
    if (bd) bd.onclick = closeSide;
    $('#side')?.addEventListener('click', (e) => {
      if (e.target.closest('a')) closeSide();
    });
    document.addEventListener('click', (e) => {
      const side = $('#side');
      if (side && side.classList.contains('open') && !side.contains(e.target) && !e.target.closest('#sb-toggle')) {
        closeSide();
      }
    });
    w.addEventListener('resize', () => {
      if (w.innerWidth > 980) closeSide();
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
    HR.employee360?.init?.();
    HR.joining.init();
    HR.attendance.init();
    HR.rateAdvance?.load?.();
    HR.attRegisterCal?.bindEvents?.();
    HR.attCalendar?.bindEvents?.();
    HR.payroll.init();
    HR.payslip.init();
    HR.accounts.init();
    HR.planning.init();
    HR.compliance.init();
    HR.cleaner.init();
    HR.bank.init();
    HR.project.init();
    HR.uan?.init?.();
    HR.qrAudit?.init?.();
    HR.bindImportModal?.();
    initModals();
    initLoginAndProfile();
    applyRoleUI(HR.getRole());
    applyPrivacyUI();

    w.addEventListener('hashchange', () => route(w.location.hash.slice(1)));

    // Restore cached Master Sheet & Supabase Auth session in parallel (faster startup!)
    let authed = null;
    await Promise.all([
      HR.restoreCachedMaster().catch(() => null),
      (async () => {
        try {
          if (HR.auth?.restoreSession) authed = await HR.auth.restoreSession();
        } catch (e) {}
      })()
    ]);

    if (authed) {
      applyAuthUser(authed, '');
    } else {
      route('home');
      openLoginWizard(false);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
