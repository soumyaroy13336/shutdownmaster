(function (w) {
  'use strict';

  const HR = w.HR;
  HR.D = null;
  HR.S = null;
  HR.G = new Map();
  HR.selS = new Set();
  HR.selC = new Set();
  HR.rawWorkbook = null;

  HR.nv = function (v) {
    if (v == null) return '';
    if (v instanceof Date) {
      const p = (n) => String(n).padStart(2, '0');
      return p(v.getUTCDate()) + '-' + p(v.getUTCMonth() + 1) + '-' + v.getUTCFullYear();
    }
    if (typeof v === 'object') {
      if ('error' in v) return String(v.error || '#N/A');
      if ('result' in v) return HR.nv(v.result);
      if (v.richText) return v.richText.map((t) => t.text).join('').trim();
      if ('text' in v) return HR.nv(v.text);
      return '';
    }
    if (typeof v === 'number') {
      return Number.isInteger(v) && Math.abs(v) >= 1e10 ? String(v) : v;
    }
    return String(v).trim();
  };

  HR.fx = (a, b) => (HR.D ? HR.D.headers.findIndex((h) => a.test(h) && !(b && b.test(h))) : -1);

  HR.detectColumns = function (headers) {
    const ix = (a, b) => headers.findIndex((h) => a.test(h) && !(b && b.test(h)));
    let sc = ix(/^supplier$/i);
    if (sc < 0) sc = ix(/supplier|contractor|vendor/i);

    let tc = ix(/^(trade|designation)$/i);
    if (tc < 0) tc = ix(/trade|designation|skill|category/i);

    let fn = ix(/^emp(loyee)?\s*name$/i);
    if (fn < 0) fn = ix(/name/i, /father|bank|supplier/i);

    return {
      sc,
      tc,
      fg: tc,
      fe: ix(/^ep\b|ep\s*(no|num)/i),
      fn,
      ff: ix(/father/i),
      fdb: ix(/d\.?o\.?b|birth/i),
      fa: ix(/aadh?ar/i),
      fc: ix(/contact|mobile|phone/i),
      fu: ix(/uan/i),
      fo: ix(/^doj$|joining/i),
      fw: ix(/work\s*order|^wo\b/i),
      bp: ix(/as per bank/i),
      ba: ix(/a\/c|account|acct/i, /check|ifsc|name|contact/i),
      bf: ix(/ifsc/i),
      bn: ix(/^bank\s*name$/i),
      fg_st: ix(/gate\s*pass/i),
      ac: ix(/account\s*check/i),
      fr: ix(/^remarks?$/i),
      es: ix(/esic/i),
      dr: ix(/(day|daily)\s*(rate|wage)|rate\s*(per|\/)\s*day|^rate$/i),
      gp_exp: ix(/(pass|gp).*exp|expiry\s*date/i),
      gp_iss: ix(/(pass|gp).*iss|issue\s*date/i)
    };
  };

  HR.computeFingerprint = (name, headers, rows) => {
    const sample = rows.slice(0, 5).map((r) => r.slice(0, 6).join('|')).join('~');
    return `${String(name || '')}::${headers.join(',')}::${rows.length}::${sample}`;
  };

  HR.assignRowUids = function (D) {
    const pid = D.projectId || HR.getProjectId() || 'default';
    const epSeen = new Map();
    const nmSeen = new Map();
    let dupEpCount = 0;
    let blankEpCount = 0;
    const uids = [];
    const uidMap = new Map();

    D.rows.forEach((r, idx) => {
      const ep = D.fe >= 0 ? String(r[D.fe] ?? '').trim() : '';
      let uid;
      if (ep) {
        const occ = (epSeen.get(ep) || 0) + 1;
        epSeen.set(ep, occ);
        if (occ > 1) dupEpCount++;
        uid = occ === 1 ? `${pid}::ep:${ep}` : `${pid}::ep:${ep}#${occ}`;
      } else {
        blankEpCount++;
        const nmk = [D.fn >= 0 ? r[D.fn] : '', D.sc >= 0 ? r[D.sc] : ''].map((x) => HR.key(x ?? '')).join('|') || ('ROW' + idx);
        const occ = (nmSeen.get(nmk) || 0) + 1;
        nmSeen.set(nmk, occ);
        uid = `${pid}::nm:${nmk}#${occ}`;
      }
      uids.push(uid);
      uidMap.set(uid, r);
      try {
        Object.defineProperty(r, '_uid', { value: uid, writable: true, configurable: true, enumerable: false });
      } catch (e) {
        r._uid = uid;
      }
    });

    D.uids = uids;
    D.uidMap = uidMap;
    D.epStats = { dupEpCount, blankEpCount };
    return D;
  };

  HR.buildDataset = function (fileName, headers, rows, sheetNames = ['MASTER'], activeSheetIdx = 0, isSample = false, colOverride = null, projMeta = {}) {
    const cleanHeaders = headers.map((h, i) => String(h || '').trim() || ('Column ' + (i + 1)));
    const detected = HR.detectColumns(cleanHeaders);
    const cols = colOverride ? { ...detected, ...colOverride } : detected;
    if (cols.tc >= 0 && cols.fg !== cols.tc) cols.fg = cols.tc;
    const base = fileName.replace(/\.[^.]+$/, '');
    const projectId = projMeta.projectId || (isSample ? 'demo-sample' : ('proj-' + (base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'default')));
    const projectName = projMeta.projectName || (isSample ? 'Demo Shutdown Project' : base);

    const D = {
      name: fileName,
      base,
      headers: cleanHeaders,
      rows,
      sheetNames,
      activeSheetIdx,
      isSample,
      projectId,
      projectName,
      fingerprint: HR.computeFingerprint(fileName, cleanHeaders, rows),
      ...cols
    };
    D._bi = null;
    D._epMap = null;
    D.cs = null;
    D.ct = null;
    HR.D = D;
    HR.S = null;
    HR.selC = new Set(cleanHeaders.keys());
    HR.setActiveProject(projectId, projectName, {
      fileName,
      sheetName: sheetNames[activeSheetIdx] || 'MASTER',
      rowCount: rows.length,
      fingerprint: D.fingerprint
    });
    HR.assignRowUids(D);
    HR.groupSuppliers();
    return D;
  };

  HR.groupSuppliers = function (activeOnly = false) {
    const D = HR.D;
    if (!D) return;
    D._bi = null;
    D._epMap = null;
    HR.G = new Map();
    const list = activeOnly ? D.rows.filter((r) => !HR.isExitedRow(r, D)) : D.rows;
    list.forEach((r) => {
      const k = HR.key(D.sc >= 0 ? r[D.sc] : '');
      if (!HR.G.has(k)) HR.G.set(k, []);
      HR.G.get(k).push(r);
    });
    HR.selS = new Set(HR.G.keys());
  };

  /**
   * Centralized Master Sheet (#1 Priority Source of Truth) lookup strictly by EP Number.
   * Cached O(1) Map on HR.D._epMap, invalidated automatically whenever HR.D changes.
   */
  HR.normEpKey = function (v) {
    return String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  };

  HR.getMasterMap = function () {
    const D = HR.D;
    if (!D || !Array.isArray(D.rows) || D.fe < 0) return null;
    if (D._epMap) return D._epMap;
    const map = new Map();
    const cell = (r, i) => (i >= 0 ? String(r[i] ?? '').replace(/\s+/g, ' ').trim() : '');
    const fmtDate = (v) => {
      if (v === null || v === undefined || v === '') return '';
      if (v instanceof Date && !isNaN(v.getTime())) {
        const p = (n) => String(n).padStart(2, '0');
        return `${p(v.getUTCDate())}-${p(v.getUTCMonth() + 1)}-${v.getUTCFullYear()}`;
      }
      if (typeof v === 'number' && v > 20000 && v < 80000) {
        const d = HR.parseDateSmart ? HR.parseDateSmart(v) : null;
        if (d && !isNaN(d.getTime())) {
          const p = (n) => String(n).padStart(2, '0');
          return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`;
        }
      }
      return String(v).replace(/\s+/g, ' ').trim();
    };
    for (let i = 0; i < D.rows.length; i++) {
      const r = D.rows[i];
      if (!r) continue;
      const epRaw = cell(r, D.fe);
      const ek = HR.normEpKey(epRaw);
      if (!ek || map.has(ek)) continue;
      map.set(ek, {
        ep: epRaw,
        uan: cell(r, D.fu),
        name: cell(r, D.fn),
        desig: cell(r, D.tc),
        sup: cell(r, D.sc),
        doj: D.fo >= 0 ? fmtDate(r[D.fo]) : '',
        mob: cell(r, D.fc),
        ac: cell(r, D.ba),
        ifsc: cell(r, D.bf).toUpperCase(),
        bank: cell(r, D.bn),
        bp: cell(r, D.bp),
        wo: cell(r, D.fw),
        gp: cell(r, D.fg_st),
        aadhaar: cell(r, D.fa),
        remarks: cell(r, D.fr)
      });
    }
    D._epMap = map;
    return map;
  };

  HR.getMasterByEp = function (ep) {
    const map = HR.getMasterMap();
    if (!map) return null;
    const ek = HR.normEpKey(ep);
    return ek ? (map.get(ek) || null) : null;
  };

  /**
   * Enrich any employee record so MASTER SHEET (HR.D) is ALWAYS #1 Priority
   * for identity & metadata (Name, UAN, Designation, Supplier, DOJ, Mobile, Bank).
   * Secondary sheet values are used ONLY if Master Sheet is missing or that field is blank.
   */
  HR.enrichWithMaster = function (emp) {
    if (!emp) return emp;
    const m = HR.getMasterByEp(emp.ep);
    if (!m) return emp;
    return {
      ...emp,
      uan: m.uan || emp.uan || '',
      name: m.name || emp.name || '',
      desig: m.desig || emp.desig || '',
      sup: m.sup || emp.sup || '',
      doj: m.doj || emp.doj || '',
      mob: m.mob || emp.mob || '',
      inMaster: true
    };
  };

  HR.getActiveWorkOrders = function () {
    const D = HR.D;
    if (!D || D.fw < 0) return [];
    const set = new Set();
    D.rows.forEach((r) => {
      const v = String(r[D.fw] ?? '').trim();
      if (v) set.add(v);
    });
    return [...set].sort();
  };

  HR.applyParsedSheetToUI = async function (persistIDB = true) {
    const D = HR.D;
    if (!D) return;
    if (HR.$('#fn')) HR.$('#fn').textContent = D.name + ` (${HR.N(D.rows.length)} rows)`;
    if (HR.$('#idb-clear')) HR.$('#idb-clear').hidden = D.isSample && !persistIDB;
    if (HR.$('#sheet-pick-wrap')) {
      const showPick = D.sheetNames && D.sheetNames.length > 1;
      HR.$('#sheet-pick-wrap').hidden = !showPick;
      if (showPick) {
        HR.$('#sheet-pick').innerHTML = D.sheetNames.map((nm, idx) => `<option value="${idx}"${idx === D.activeSheetIdx ? ' selected' : ''}>${HR.E(nm)}</option>`).join('');
      }
    }
    if (HR.$('#chip')) {
      HR.$('#chip').textContent = `${D.name} | ${HR.N(D.rows.length)} records`;
      HR.$('#chip').className = 'chip ok';
    }
    HR.refreshUploadHub?.();

    // Default month across modules based on max DOJ
    let mx = null;
    if (D.fo >= 0) {
      D.rows.forEach((r) => {
        const d = HR.parseDateSmart(r[D.fo]);
        if (d && (!mx || d > mx)) mx = d;
      });
    }
    mx = mx || new Date();
    const ym = mx.getFullYear() + '-' + String(mx.getMonth() + 1).padStart(2, '0');
    if (HR.$('#fd-m') && !HR.$('#fd-m').value) HR.$('#fd-m').value = ym;

    if (persistIDB && !D.isSample) {
      await HR.idbSet('masterWorkbook', {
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
        projectId: D.projectId,
        projectName: D.projectName,
        datePref: HR.datePref,
        fingerprint: D.fingerprint,
        sheetNames: D.sheetNames,
        activeSheetIdx: D.activeSheetIdx,
        savedAt: Date.now()
      });
      if (HR.$('#idb-clear')) HR.$('#idb-clear').hidden = false;
    }

    // Trigger all listeners / modules safely
    HR.onMasterLoaded?.();
  };

  HR.persistCurrentMaster = async function () {
    const D = HR.D;
    if (!D) return;
    HR.groupSuppliers();
    HR.assignRowUids(D);
    if (!D.isSample) {
      await HR.idbSet('masterWorkbook', {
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
        projectId: D.projectId,
        projectName: D.projectName,
        datePref: HR.datePref,
        fingerprint: D.fingerprint,
        sheetNames: D.sheetNames,
        activeSheetIdx: D.activeSheetIdx,
        savedAt: Date.now()
      });
    }
    HR.onMasterLoaded?.();
  };

  HR.syncJoiningRecord = async function (jn) {
    const D = HR.D;
    if (!D || !jn || !jn['Emp name']) return { linked: false, reason: 'Load a Master Sheet first or upload one to link workforce.' };
    const cleanNum = (s) => String(s || '').replace(/\D/g, '');
    const aad = cleanNum(jn['Aadhaar no']);
    const ep = String(jn['EP no'] || '').trim();

    let hitIdx = -1;
    if (ep && D.fe >= 0) {
      hitIdx = D.rows.findIndex((r) => String(r[D.fe] ?? '').trim().toLowerCase() === ep.toLowerCase());
    }
    if (hitIdx < 0 && aad && D.fa >= 0) {
      hitIdx = D.rows.findIndex((r) => cleanNum(r[D.fa]) === aad);
    }

    const ensureCol = (key, label) => {
      if (D[key] != null && D[key] >= 0) return D[key];
      const idx = D.headers.length;
      D.headers.push(label);
      D[key] = idx;
      D.rows.forEach((r) => r.push(''));
      HR.selC.add(idx);
      return idx;
    };

    const gCol = ensureCol('fg_st', 'GATE PASS STATUS');
    const expCol = ensureCol('gp_exp', 'Gate Pass Expiry');
    const issCol = ensureCol('gp_iss', 'Gate Pass Issue Date');
    const gpVal = jn['Pass status'] === 'Issued' ? 'Valid' : (jn['Pass status'] || 'Pending');

    const applyFields = (row) => {
      const setIf = (idx, val) => { if (idx >= 0 && val) row[idx] = val; };
      setIf(D.fn, jn['Emp name']);
      setIf(D.ff, jn['Father name']);
      setIf(D.fdb, jn['DOB']);
      setIf(D.fa, jn['Aadhaar no']);
      setIf(D.fc, jn['Mobile 1']);
      setIf(D.fu, jn['UAN no']);
      setIf(D.es, jn['ESIC no']);
      setIf(D.fw, jn['Work Order']);
      setIf(D.tc, jn['Worker type']);
      if (jn['Supplier']) setIf(D.sc, jn['Supplier']);
      setIf(D.ba, jn['Bank account no']);
      setIf(D.bf, jn['IFSC code']);
      setIf(D.bn, jn['Bank name']);
      row[gCol] = gpVal;
      if (jn['Issue date']) row[issCol] = jn['Issue date'];
      if (jn['Expiry date']) row[expCol] = jn['Expiry date'];
    };

    if (hitIdx >= 0) {
      const target = D.rows[hitIdx];
      const prevStatus = target[gCol] || '';
      applyFields(target);
      HR.audit('JOINING_SYNC_UPDATE', `${jn['Emp name']} (Row ${hitIdx + 1})`, prevStatus, gpVal, 'Synced from Joining & Gate Pass');
      await HR.persistCurrentMaster();
      return { linked: true, mode: 'updated', rowIdx: hitIdx, uid: HR.getRowUid(target, hitIdx) };
    }

    const row = Array(D.headers.length).fill('');
    if (D.fe >= 0) row[D.fe] = ep || ('JN' + String(D.rows.length + 1).padStart(4, '0'));
    if (D.fo >= 0) row[D.fo] = jn['Issue date'] || HR.fmtDate(new Date());
    if (D.sc >= 0 && !row[D.sc]) row[D.sc] = jn['Supplier'] || jn['Plant name'] || 'DIRECT / SITE JOINING';
    applyFields(row);
    row.rn = D.rows.length + 2;
    D.rows.push(row);
    HR.audit('JOINING_SYNC_ADD', `${jn['Emp name']}`, 'New Joining', gpVal, 'Added active worker from Joining Register');
    await HR.persistCurrentMaster();
    return { linked: true, mode: 'added', rowIdx: D.rows.length - 1, uid: HR.getRowUid(row, D.rows.length - 1) };
  };

  HR.parseWorksheetAt = function (wb, idx) {
    const sheets = wb.worksheets.filter((w) => w.actualRowCount > 1);
    const ws = sheets[idx] || sheets[0];
    if (!ws) throw new Error('No data rows were found in this workbook.');
    const nc = ws.columnCount;
    const raw = [];
    ws.eachRow((r) => {
      const row = [];
      for (let c = 1; c <= nc; c++) row.push(HR.nv(r.getCell(c).value));
      row.rn = r.number;
      raw.push(row);
    });
    const hd = raw.shift().map(String);
    const rows = raw.filter((r) => r.some((v) => v !== ''));
    const keep = hd.map((h, i) => (h.trim() || rows.some((r) => r[i] !== '') ? i : -1)).filter((i) => i >= 0);
    const headers = keep.map((i) => hd[i].trim() || ('Column ' + (i + 1)));
    const projected = rows.map((r) => {
      const y = keep.map((i) => r[i]);
      y.rn = r.rn;
      return y;
    });
    return { headers, rows: projected, sheetNames: sheets.map((s) => s.name) };
  };

  let PENDING_IMPORT = null;

  const IMPORT_MAP_FIELDS = [
    ['sc', 'Supplier *', true],
    ['fn', 'Emp Name *', true],
    ['fe', 'EP Number', false],
    ['tc', 'Designation / Trade', false],
    ['fw', 'Work Order', false],
    ['fo', 'Date of Joining (DOJ)', false],
    ['fdb', 'Date of Birth (DOB)', false],
    ['fa', 'Aadhaar No', false],
    ['fu', 'UAN No', false],
    ['es', 'ESIC No', false],
    ['fc', 'Contact No', false],
    ['dr', 'Daily Rate', false],
    ['ba', 'Bank Account No', false],
    ['bf', 'IFSC Code', false],
    ['bn', 'Bank Name', false],
    ['bp', 'Name as per Bank', false],
    ['fg_st', 'Gate Pass Status', false],
    ['fr', 'Remarks / Exit Status', false]
  ];

  function analyzeImportPreview(fileName, headers, rows, cols, datePref, targetProjId) {
    const diagnostics = {
      missingReq: IMPORT_MAP_FIELDS.filter(([k, , req]) => req && (cols[k] == null || cols[k] < 0)).map((x) => x[1]),
      blankEp: 0,
      dupEp: 0,
      sciIds: 0,
      badDates: 0
    };
    const epSeen = new Map();
    const idCols = [cols.fe, cols.fa, cols.fu, cols.ba].filter((c) => c >= 0);

    rows.forEach((r) => {
      const ep = cols.fe >= 0 ? String(r[cols.fe] ?? '').trim() : '';
      if (!ep) diagnostics.blankEp++;
      else {
        const occ = (epSeen.get(ep) || 0) + 1;
        epSeen.set(ep, occ);
        if (occ > 1) diagnostics.dupEp++;
      }
      idCols.forEach((ci) => {
        const val = String(r[ci] ?? '').trim();
        if (/e\+\d+/i.test(val) || (ci === cols.fa && /^\d{12,16}$/.test(val) && /0000$/.test(val))) diagnostics.sciIds++;
      });
      if (cols.fo >= 0 && r[cols.fo] && !HR.parseDateSmart(r[cols.fo], datePref)) diagnostics.badDates++;
    });

    // Diff against existing dataset if same project
    let diff = null;
    if (HR.D && !HR.D.isSample && HR.D.projectId === targetProjId) {
      const curEps = new Set(HR.D.rows.map((r) => HR.D.fe >= 0 ? String(r[HR.D.fe] ?? '').trim() : '').filter(Boolean));
      const newEps = new Set(rows.map((r) => cols.fe >= 0 ? String(r[cols.fe] ?? '').trim() : '').filter(Boolean));
      let added = 0, kept = 0, removed = 0;
      newEps.forEach((e) => (curEps.has(e) ? kept++ : added++));
      curEps.forEach((e) => { if (!newEps.has(e)) removed++; });
      diff = { added, kept, removed, curTotal: HR.D.rows.length, newTotal: rows.length };
    }
    return { diagnostics, diff };
  }

  function renderImportPreviewModal() {
    if (!PENDING_IMPORT) return;
    const { fileName, wb, parsed, sheetIdx, cols, datePref, projId, linkExisting } = PENDING_IMPORT;
    const $ = HR.$;
    const headers = parsed.headers;
    const rows = parsed.rows;
    const targetPid = linkExisting && $('#imp-link-pid')?.value ? $('#imp-link-pid').value : projId;
    const { diagnostics, diff } = analyzeImportPreview(fileName, headers, rows, cols, datePref, targetPid);

    $('#imp-meta').textContent = `${fileName} \u00B7 ${HR.N(rows.length)} rows \u00B7 ${headers.length} columns`;

    const selSh = $('#imp-sheet');
    if (selSh) {
      selSh.innerHTML = parsed.sheetNames.map((nm, i) => `<option value="${i}"${i === sheetIdx ? ' selected' : ''}>${HR.E(nm)}</option>`).join('');
    }
    if ($('#imp-datefmt')) $('#imp-datefmt').value = datePref;

    // Project selector
    const projects = Object.values(HR.getProjects()).filter((p) => p.id && p.id !== 'demo-sample');
    if ($('#imp-link-pid')) {
      $('#imp-link-pid').innerHTML = projects.length
        ? projects.map((p) => `<option value="${HR.E(p.id)}">${HR.E(p.name || p.id)} (${p.id})</option>`).join('')
        : '<option value="default">Default Project (default)</option>';
    }
    if ($('#imp-proj-name') && !$('#imp-proj-name').dataset.edited) {
      $('#imp-proj-name').value = PENDING_IMPORT.projName;
    }
    $('#imp-link-wrap').hidden = !linkExisting;
    $('#imp-new-wrap').hidden = !!linkExisting;

    // Column mapper selects
    const optHtml = '<option value="-1">(Not Mapped)</option>' + headers.map((h, i) => `<option value="${i}">${HR.E(h)} (Col ${i + 1})</option>`).join('');
    $('#imp-map-grid').innerHTML = IMPORT_MAP_FIELDS.map(([key, label, req]) => {
      const val = cols[key] ?? -1;
      const bad = req && val < 0;
      return `<label class="fl" style="${bad ? 'color:var(--er)' : ''}">${HR.E(label)}${bad ? ' [MISSING]' : ''}<select data-imp-col="${key}" style="${bad ? 'border-color:var(--er)' : ''}">${optHtml}</select></label>`;
    }).join('');
    IMPORT_MAP_FIELDS.forEach(([key]) => {
      const el = $(`[data-imp-col="${key}"]`);
      if (el) {
        el.value = String(cols[key] ?? -1);
        el.onchange = () => {
          PENDING_IMPORT.cols[key] = +el.value;
          renderImportPreviewModal();
        };
      }
    });

    // Diagnostics & diff alerts
    const alerts = [];
    if (diagnostics.missingReq.length) alerts.push(`<span class="pl no">Missing required: ${HR.E(diagnostics.missingReq.join(', '))}</span>`);
    if (diagnostics.dupEp) alerts.push(`<span class="pl wn">${diagnostics.dupEp} Duplicate EP rows (isolated per assignment ID)</span>`);
    if (diagnostics.blankEp) alerts.push(`<span class="pl wn">${diagnostics.blankEp} Blank EP rows</span>`);
    if (diagnostics.sciIds) alerts.push(`<span class="pl no">${diagnostics.sciIds} IDs in scientific notation / lost digits &mdash; format Aadhaar/A/C as Text in Excel!</span>`);
    if (diagnostics.badDates) alerts.push(`<span class="pl wn">${diagnostics.badDates} dates could not be parsed with ${datePref}</span>`);
    if (!alerts.length) alerts.push('<span class="pl ok">All required columns &amp; ID formats look clean</span>');
    if (diff) alerts.push(`<span class="pl in">Diff vs current project: +${diff.added} new \u00B7 ${diff.kept} matched \u00B7 ${diff.removed} removed</span>`);
    $('#imp-alerts').innerHTML = alerts.join(' ');

    // First 5 rows preview with parsed Date preview
    const previewCols = ['sc', 'fe', 'fn', 'tc', 'fw', 'fo', 'fdb', 'fa', 'ba', 'bf']
      .map((k) => [k, cols[k], IMPORT_MAP_FIELDS.find((x) => x[0] === k)?.[1] || k])
      .filter((x) => x[1] >= 0);
    const sampleRows = rows.slice(0, 5);
    $('#imp-preview').innerHTML = previewCols.length && sampleRows.length
      ? `<table><thead><tr><th>#</th>${previewCols.map(([, , lbl]) => `<th>${HR.E(lbl.replace(' *', ''))}</th>`).join('')}</tr></thead><tbody>` +
        sampleRows.map((r, ri) => `<tr><td>${ri + 1}</td>${previewCols.map(([k, ci]) => {
          const raw = String(r[ci] ?? '');
          if (k === 'fo' || k === 'fdb') {
            const parsedDt = HR.fmtDateReadable(r[ci], datePref);
            return `<td>${HR.E(raw)}${parsedDt ? ` <br><small style="color:var(--ok)">&rarr; ${HR.E(parsedDt)}</small>` : (raw ? ' <small style="color:var(--er)">(Invalid)</small>' : '')}</td>`;
          }
          return `<td>${HR.E(raw)}</td>`;
        }).join('')}</tr>`).join('') + '</tbody></table>'
      : '<p class="mu" style="padding:10px">Map at least Supplier and Employee Name to preview rows.</p>';

    $('#imp-confirm').disabled = diagnostics.missingReq.length > 0 || (linkExisting && !$('#imp-link-confirm')?.checked);
  }

  HR.openImportPreview = function (fileName, wb, sheetIdx) {
    const $ = HR.$;
    const parsed = HR.parseWorksheetAt(wb, sheetIdx);
    const cols = HR.detectColumns(parsed.headers);
    const base = fileName.replace(/\.[^.]+$/, '');
    const defaultPid = 'proj-' + (base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'default');
    const existsSame = !!(HR.D && !HR.D.isSample && (HR.D.projectId === defaultPid || HR.D.name === fileName));

    PENDING_IMPORT = {
      fileName,
      wb,
      parsed,
      sheetIdx,
      cols,
      datePref: HR.datePref || 'auto',
      projId: defaultPid,
      projName: base,
      linkExisting: existsSame && HR.D?.projectId !== defaultPid
    };

    if (!$('#imp-modal')) return false;
    $('#imp-mode-new').checked = !PENDING_IMPORT.linkExisting;
    $('#imp-mode-link').checked = !!PENDING_IMPORT.linkExisting;
    if ($('#imp-link-confirm')) $('#imp-link-confirm').checked = false;
    if ($('#imp-proj-name')) delete $('#imp-proj-name').dataset.edited;

    renderImportPreviewModal();
    $('#imp-modal').hidden = false;
    return true;
  };

  HR.bindImportModal = function () {
    const $ = HR.$;
    if (!$('#imp-modal')) return;
    $('#imp-close').onclick = $('#imp-cancel').onclick = () => {
      $('#imp-modal').hidden = true;
      PENDING_IMPORT = null;
    };
    $('#imp-sheet').onchange = () => {
      if (!PENDING_IMPORT) return;
      const idx = +$('#imp-sheet').value;
      PENDING_IMPORT.sheetIdx = idx;
      PENDING_IMPORT.parsed = HR.parseWorksheetAt(PENDING_IMPORT.wb, idx);
      PENDING_IMPORT.cols = HR.detectColumns(PENDING_IMPORT.parsed.headers);
      renderImportPreviewModal();
    };
    $('#imp-datefmt').onchange = () => {
      if (!PENDING_IMPORT) return;
      PENDING_IMPORT.datePref = $('#imp-datefmt').value;
      renderImportPreviewModal();
    };
    $('#imp-mode-new').onchange = $('#imp-mode-link').onchange = () => {
      if (!PENDING_IMPORT) return;
      PENDING_IMPORT.linkExisting = $('#imp-mode-link').checked;
      renderImportPreviewModal();
    };
    if ($('#imp-link-confirm')) $('#imp-link-confirm').onchange = renderImportPreviewModal;
    if ($('#imp-link-pid')) $('#imp-link-pid').onchange = renderImportPreviewModal;
    if ($('#imp-proj-name')) {
      $('#imp-proj-name').oninput = () => {
        if (!PENDING_IMPORT) return;
        $('#imp-proj-name').dataset.edited = '1';
        PENDING_IMPORT.projName = $('#imp-proj-name').value.trim() || PENDING_IMPORT.fileName.replace(/\.[^.]+$/, '');
        PENDING_IMPORT.projId = 'proj-' + (PENDING_IMPORT.projName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'default');
      };
    }
    $('#imp-confirm').onclick = async () => {
      if (!PENDING_IMPORT) return;
      const P = PENDING_IMPORT;
      HR.setDatePref(P.datePref);
      const pid = P.linkExisting ? ($('#imp-link-pid').value || 'default') : P.projId;
      const pname = P.linkExisting ? (HR.getProjects()[pid]?.name || pid) : P.projName;
      HR.rawWorkbook = P.wb;
      HR.buildDataset(P.fileName, P.parsed.headers, P.parsed.rows, P.parsed.sheetNames, P.sheetIdx, false, P.cols, { projectId: pid, projectName: pname });
      $('#imp-modal').hidden = true;
      PENDING_IMPORT = null;
      HR.audit('MASTER_IMPORT', `${HR.D.name} (${pid})`, '', `${HR.D.rows.length} rows (${HR.D.epStats.dupEpCount} dup EP, ${HR.D.epStats.blankEpCount} blank EP)`, `Date format: ${HR.datePref}`);
      await HR.applyParsedSheetToUI(true);
      HR.reportUploadStatus?.('fi', `Imported ${HR.N(HR.D.rows.length)} records into "${pname}".`, 'ok');
      HR.say('#m1', `Loaded ${HR.N(HR.D.rows.length)} records (${HR.N(HR.G.size)} suppliers) into project "${pname}".`, 'ok');
      HR.toast(`Imported ${HR.N(HR.D.rows.length)} records into ${pname}`, 'ok');
    };
  };

  HR.loadWorkbookFile = async function (file, opts = {}) {
    if (!/\.xls[xm]$/i.test(file.name)) {
      return HR.say('#m1', 'Please choose an .xlsx or .xlsm file.', 1);
    }
    if (HR.$('#fn')) HR.$('#fn').textContent = file.name;
    HR.say('#m1', 'Reading Excel workbook in browser, please wait...');
    await HR.tick();
    try {
      const wb = new w.ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const sheets = wb.worksheets.filter((ws) => ws.actualRowCount > 1);
      if (!sheets.length) throw new Error('No worksheets with data rows were found.');
      let idx = sheets.findIndex((s) => /^master$/i.test(s.name.trim()));
      if (idx < 0) idx = 0;

      if (!opts.skipPreview && HR.$('#imp-modal')) {
        HR.openImportPreview(file.name, wb, idx);
        HR.say('#m1', 'Preview ready — verify column mapping, date format & project scope to confirm import.');
        return;
      }

      HR.rawWorkbook = wb;
      const parsed = HR.parseWorksheetAt(wb, idx);
      HR.buildDataset(file.name, parsed.headers, parsed.rows, parsed.sheetNames, idx, false);
      await HR.applyParsedSheetToUI(true);
      HR.say('#m1', `Loaded ${HR.N(HR.D.rows.length)} records across ${HR.N(HR.G.size)} suppliers (${HR.D.headers.length} columns) from "${parsed.sheetNames[idx]}".`, 'ok');
      HR.toast(`Loaded ${HR.N(HR.D.rows.length)} employee records`, 'ok');
    } catch (e) {
      HR.say('#m1', 'Could not read file: ' + (e && e.message ? e.message : e), 1);
    }
  };

  HR.switchWorksheet = async function (idx) {
    if (!HR.rawWorkbook || !HR.D) return;
    try {
      const parsed = HR.parseWorksheetAt(HR.rawWorkbook, idx);
      HR.buildDataset(HR.D.name, parsed.headers, parsed.rows, parsed.sheetNames, idx, false, null, { projectId: HR.D.projectId, projectName: HR.D.projectName });
      await HR.applyParsedSheetToUI(true);
      HR.say('#m1', `Switched to "${parsed.sheetNames[idx]}" (${HR.N(HR.D.rows.length)} records).`, 'ok');
    } catch (e) {
      HR.say('#m1', 'Could not switch sheet: ' + e.message, 1);
    }
  };

  HR.restoreCachedMaster = async function () {
    const cached = await HR.idbGet('masterWorkbook');
    if (!cached || !cached.headers || !cached.rows) return false;
    if (cached.datePref) HR.setDatePref(cached.datePref);
    const rows = cached.rows.map((r, i) => {
      const a = [...r];
      a.rn = i + 2;
      return a;
    });
    HR.buildDataset(
      cached.name, cached.headers, rows,
      cached.sheetNames || ['MASTER'], cached.activeSheetIdx || 0, false,
      cached.cols || null,
      { projectId: cached.projectId, projectName: cached.projectName }
    );
    await HR.applyParsedSheetToUI(false);
    HR.say('#m1', `Restored "${cached.name}" (${HR.D.projectName}) from browser cache (${HR.N(rows.length)} records). Upload a new file anytime to replace.`, 'ok');
    return true;
  };

  HR.loadSampleMaster = async function () {
    const headers = [
      'SNO', 'EP NO', 'Emp Name', 'Father Name', 'D.O.B', 'Aadhar No', 'Contact No',
      'UAN .NO ', 'DESIGNATION', 'DOJ', 'SUPPLIER', 'Work Order',
      'Employee Name as per Bank', 'Bank A/c.no', 'IFSC CODE', 'Bank name',
      'GATE PASS STATUS', 'ACCOUNT  CHECK', 'Remarks'
    ];
    const suppliers = [
      'APEX MECH CONTRACTORS', 'ALPHA PIPING WORKS  ', 'NOVA STEEL ERECTORS  ',
      'VERTEX INDUSTRIAL SERVICES', 'ZENITH RIGGING CO', 'ORBIT PLANT MAINT', 'PRIME WELD TECH'
    ];
    const trades = [
      'FITTER', 'Static Fitter', 'Fabrication Fitter', 'RIGGER', 'WELDER',
      'ARC WELDER', 'HELPER', 'SAFETY SUPERVISOR', 'Safety Supervisor', 'FOREMAN', 'SCAFFOLDER', 'ELECTRICIAN'
    ];
    const workOrders = ['WO-DEMO-101', 'WO-DEMO-102', 'WO-DEMO-103', 'WO-DEMO-104', 'WO-DEMO-105'];
    const banks = [
      ['SBIN', 'STATE BANK OF INDIA'], ['PUNB', 'PUNJAB NATIONAL BANK'],
      ['BARB', 'BANK OF BARODA'], ['UBIN', 'UNION BANK OF INDIA'],
      ['HDFC', 'HDFC BANK'], ['ICIC', 'ICICI BANK'], ['FINO', 'FINO PAYMENTS BANK']
    ];
    const firstNames = ['AARAV', 'VIVAAN', 'REYANS', 'ISHAAN', 'KABIR', 'DEVANSH', 'NIHAL', 'RYAN', 'TANMAY', 'SUYASH', 'PARTH', 'KUSHAL', 'CHIRAG'];
    const lastNames = ['KULKARNI', 'DESHMUKH', 'BANSAL', 'CHOPRA', 'MALHOTRA', 'SHETTY', 'HEGDE', 'KAMAT', 'GADGIL', 'PHADKE', 'GOKHALE', 'BHATNAGAR'];

    const rows = [];
    for (let i = 1; i <= 90; i++) {
      const fn = firstNames[i % firstNames.length] + ' ' + lastNames[(i * 3) % lastNames.length];
      const fth = i === 14 ? '#N/A' : (firstNames[(i + 5) % firstNames.length] + ' ' + lastNames[(i * 3) % lastNames.length]);
      const sup = suppliers[i % suppliers.length];
      const trd = trades[i % trades.length];
      const wo = i % 19 === 0 ? '' : workOrders[i % workOrders.length];
      const bk = banks[i % banks.length];
      const dob = i === 18 ? '02-04-199' : `${String((i % 27) + 1).padStart(2, '0')}-${String((i % 12) + 1).padStart(2, '0')}-${1978 + (i % 24)}`;
      const doj = i % 3 === 0 ? `10/${String((i % 28) + 1).padStart(2, '0')}/2026` : `${String((i % 27) + 1).padStart(2, '0')}.11.2026`;
      const ep = 'DM' + String(10000 + i);
      const aadhar = i % 23 === 0 ? '9876543210' : String(450011220000 + i * 137).slice(0, 12);
      const uan = i % 13 === 0 ? '' : String(101200300000 + i * 71).slice(0, 12);
      const phone = i % 15 === 0 ? '+9198200100' + String(i % 100).padStart(2, '0') : '98' + String(10000000 + i * 12345).slice(0, 8);
      const acNo = i % 25 === 0 ? '203040506070' : i === 7 ? '' : String(300010002000 + i * 97);
      let ifsc = bk[0] + '000' + String(1000 + i);
      if (i === 11) ifsc = 'SBIN0009999\'';
      if (i === 22) ifsc = 'FINO-0000001';
      const gp = i % 7 === 0 ? 'Applied' : i % 11 === 0 ? '' : 'Valid';
      const acChk = gp === 'Valid' && acNo ? 'CHECK' : 'DOC MISSING';
      let rem = '';
      if (i % 14 === 0) rem = 'LEFT';
      else if (i === 29) rem = 'TERMINATED';
      else if (!acNo) rem = 'NO BANK DETAIL';
      const r = [i, ep, fn, fth, dob, aadhar, phone, uan, trd, doj, sup, wo, fn, acNo, ifsc, bk[1], gp, acChk, rem];
      r.rn = i + 1;
      rows.push(r);
    }

    HR.buildDataset('Sample_Shutdown_Master.xlsx', headers, rows, ['MASTER'], 0, true);
    await HR.applyParsedSheetToUI(false);
    HR.say('#m1', 'Loaded 90-record Sample Shutdown Master Sheet (with work orders, suppliers & intentional data quirks for testing).', 'ok');
    HR.toast('Sample Master Sheet ready', 'ok');
  };
})(window);
