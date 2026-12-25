(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  const AC = ['P', 'HD', 'A', 'WO', 'H', 'L'];
  const SHIFTS = ['General', 'Day', 'Night'];

  function normalizeStore(raw) {
    if (!raw || typeof raw !== 'object') return { byProject: {} };
    if (raw.byProject && typeof raw.byProject === 'object') return raw;
    // Migrate legacy flat date map into 'default' project scope
    const byProject = { default: {} };
    Object.entries(raw).forEach(([k, v]) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v && typeof v === 'object') byProject.default[k] = v;
    });
    return { byProject };
  }

  let AT = normalizeStore(HR.loadLS('att-v1', {}));
  let DRAFTS = HR.loadLS('att-drafts-v1', []);
  if (!Array.isArray(DRAFTS)) DRAFTS = [];
  let BATCHES = HR.loadLS('att-batches-v1', {});
  if (!BATCHES || typeof BATCHES !== 'object') BATCHES = {};

  let gridPage = 1;
  let fieldPage = 1;
  let PENDING_IMPORT = null;

  const pid = () => HR.getProjectId();

  function curMap() {
    const p = pid();
    if (!AT.byProject[p]) AT.byProject[p] = {};
    return AT.byProject[p];
  }

  function save() {
    return HR.saveLS('att-v1', AT, '#m12');
  }

  function saveDrafts() {
    HR.saveLS('att-drafts-v1', DRAFTS, '#m12');
    updateDraftBadge();
  }

  function saveBatches() {
    HR.saveLS('att-batches-v1', BATCHES, '#m12');
    updateUndoButton();
  }

  function legacyRowKey(r) {
    const D = HR.D;
    if (!D || !r) return '';
    return String(D.fe >= 0 ? (r[D.fe] ?? '') : '').trim() || [D.fn >= 0 ? r[D.fn] : '', D.sc >= 0 ? r[D.sc] : ''].map((x) => HR.key(x ?? '')).join('|');
  }

  function getRowMark(r, rowIdx, dateStr) {
    const dayMap = curMap()[dateStr];
    if (!dayMap || !r) return null;
    const uid = HR.getRowUid(r, rowIdx);
    if (uid && dayMap[uid]) return dayMap[uid];
    if (pid() === 'default') {
      const leg = legacyRowKey(r);
      if (leg && dayMap[leg]) return dayMap[leg];
    }
    return null;
  }

  function setRowMark(r, rowIdx, st, ot, dateStr, shiftVal) {
    const m = dateStr.slice(0, 7);
    if (HR.payroll?.isMonthLocked?.(m)) {
      HR.say('#m12', `Month ${m} is Locked in Payroll. Reopen it with a correction reason before modifying attendance.`, 1);
      HR.toast(`Locked month ${m} cannot be edited`, 'er');
      return false;
    }
    const uid = HR.getRowUid(r, rowIdx);
    const map = curMap();
    if (!map[dateStr]) map[dateStr] = {};
    if (!st && !ot) delete map[dateStr][uid];
    else map[dateStr][uid] = [st || '', ot === '' || ot == null ? '' : (+ot || 0), shiftVal || 'General'];
    if (!Object.keys(map[dateStr]).length) delete map[dateStr];
    return save();
  }

  function atList(monthOverride) {
    const D = HR.D;
    if (!D) return [];
    const s = $('#ats')?.value || '*';
    const act = $('#at-act')?.checked ?? true;
    const ym = monthOverride || ($('#at-grid-m')?.value || $('#atd')?.value?.slice(0, 7) || $('#atm')?.value || new Date().toISOString().slice(0, 7));
    const end = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0);
    let L = s === '*' ? D.rows : (HR.G.get(s) || []);
    return L.filter((r) => {
      if (D.fo >= 0 && r[D.fo]) {
        const d = HR.parseDateSmart(r[D.fo]);
        if (d && d > end) return false;
      }
      if (!act) return true;
      return !HR.isExitedBeforeMonth(r, D, ym);
    });
  }

  function updateDraftBadge() {
    const p = pid();
    const list = DRAFTS.filter((d) => d.projectId === p);
    const cnt = list.length;
    if ($('#at-draft-badge')) {
      $('#at-draft-badge').hidden = cnt === 0;
      $('#at-draft-badge').textContent = `${cnt} Field Draft${cnt === 1 ? '' : 's'} Pending`;
    }
    if ($('#at-review-drafts')) $('#at-review-drafts').hidden = cnt === 0;
  }

  function updateUndoButton() {
    const p = pid();
    const stack = BATCHES[p] || [];
    if ($('#at-undo')) {
      $('#at-undo').hidden = stack.length === 0;
      if (stack.length) {
        const last = stack[stack.length - 1];
        $('#at-undo').textContent = `Undo Last Import (${last.count})`;
      }
    }
  }

  function renderDaily() {
    const D = HR.D;
    if (!D) return;
    if (!$('#atd').value) $('#atd').value = new Date().toISOString().slice(0, 10);
    const ds = $('#atd').value;
    const L = atList(ds.slice(0, 7));

    const mk = L.filter((r) => {
      const m = getRowMark(r, D.rows.indexOf(r), ds);
      return m && m[0];
    }).length;
    $('#atc').textContent = `${HR.N(L.length)} workers | ${HR.N(mk)} marked on ${ds}${HR.payroll?.isMonthLocked?.(ds.slice(0, 7)) ? ' (LOCKED MONTH)' : ''}`;

    const locked = !!HR.payroll?.isMonthLocked?.(ds.slice(0, 7));
    if (!L.length) {
      $('#att').innerHTML = '<p class="mu" style="padding:14px">No employees match current supplier / active filter.</p>';
      return;
    }

    const showRA = !!HR.rateAdvance?.hasData?.();
    const fmtInr = HR.rateAdvance?.fmtInr || ((n) => '₹' + Number(n || 0).toLocaleString('en-IN'));
    const slice = L.slice(0, 200);
    $('#att').innerHTML = `<table><thead><tr><th>EP No</th><th>Emp Name</th><th>Trade</th>${showRA ? '<th class="num">Rate</th><th class="num">Sup. Adv</th>' : ''}<th>Shift</th><th>Status</th><th>OT Hrs</th></tr></thead><tbody>` +
      slice.map((r) => {
        const rIdx = D.rows.indexOf(r);
        const v = getRowMark(r, rIdx, ds) || ['', '', 'General'];
        const sh = v[2] || 'General';
        const epVal = D.fe >= 0 ? (r[D.fe] || '-') : '-';
        const nmVal = D.fn >= 0 ? r[D.fn] : '-';
        const supVal = D.sc >= 0 ? (r[D.sc] || '') : '';
        const ra = showRA ? HR.rateAdvance.lookup(epVal, supVal, nmVal) : null;
        const raCells = showRA
          ? `<td class="num">${ra?.rate !== null && ra?.rate !== undefined ? fmtInr(ra.rate) : '&mdash;'}</td><td class="num">${ra?.adv !== null && ra?.adv !== undefined ? `<span class="ra-adv-txt">${fmtInr(ra.adv)}</span>` : '&mdash;'}</td>`
          : '';
        return `<tr data-ridx="${rIdx}"><td>${HR.E(epVal)}</td><td>${HR.E(nmVal)}</td><td>${HR.E(D.tc >= 0 ? r[D.tc] : '')}</td>${raCells}` +
          `<td><select class="as" data-f="sh"${locked ? ' disabled' : ''}>${SHIFTS.map((x) => `<option${x === sh ? ' selected' : ''}>${x}</option>`).join('')}</select></td>` +
          `<td><select class="as" data-f="st"${locked ? ' disabled' : ''}><option value="">-</option>${AC.map((x) => `<option${x === v[0] ? ' selected' : ''}>${x}</option>`).join('')}</select></td>` +
          `<td><input class="ao" data-f="ot" type="number" min="0" max="16" step="0.5" value="${HR.E(v[1])}" placeholder="0"${locked ? ' disabled' : ''}></td></tr>`;
      }).join('') + '</tbody></table>' + (L.length > 200 ? `<p class="mu" style="margin-top:8px">Showing first 200 of ${HR.N(L.length)} workers in Daily View (use Supplier filter or Monthly Grid paging for more).</p>` : '');
  }

  function calcRowGridSummary(r, rIdx, gm, dim) {
    let pCnt = 0, hdCnt = 0;
    for (let d = 1; d <= dim; d++) {
      const ds = `${gm}-${String(d).padStart(2, '0')}`;
      const mk = getRowMark(r, rIdx, ds);
      const st = mk ? mk[0] : '';
      if (st === 'P') pCnt++;
      else if (st === 'HD') hdCnt++;
    }
    return { pCnt, hdCnt, paid: pCnt + hdCnt * 0.5 };
  }

  function renderGrid() {
    const D = HR.D;
    if (!D) return;
    const gm = $('#at-grid-m').value || $('#atd').value?.slice(0, 7) || new Date().toISOString().slice(0, 7);
    if (!$('#at-grid-m').value) $('#at-grid-m').value = gm;
    const [y, m] = gm.split('-').map(Number);
    const dim = new Date(y, m, 0).getDate();

    const q = ($('#at-grid-q')?.value || '').trim().toLowerCase();
    const unmarkedOnly = !!$('#at-grid-unmarked')?.checked;
    const pageSize = +( $('#at-grid-size')?.value || 50 );

    let L = atList(gm).map((r) => {
      const rIdx = D.rows.indexOf(r);
      return { r, rIdx, uid: HR.getRowUid(r, rIdx) };
    });

    if (q) {
      L = L.filter(({ r }) => [D.fe >= 0 ? r[D.fe] : '', D.fn >= 0 ? r[D.fn] : '', D.tc >= 0 ? r[D.tc] : ''].join('|').toLowerCase().includes(q));
    }
    if (unmarkedOnly) {
      L = L.filter(({ r, rIdx }) => {
        for (let d = 1; d <= dim; d++) {
          const mk = getRowMark(r, rIdx, `${gm}-${String(d).padStart(2, '0')}`);
          if (!mk || !mk[0]) return true;
        }
        return false;
      });
    }

    const total = L.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    if (gridPage > totalPages) gridPage = totalPages;
    const startIdx = (gridPage - 1) * pageSize;
    const slice = L.slice(startIdx, startIdx + pageSize);

    const daysArr = Array.from({ length: dim }, (_, i) => i + 1);
    const locked = !!HR.payroll?.isMonthLocked?.(gm);

    $('#at-grid-wrap').innerHTML = slice.length
      ? `<table class="att-grid"><thead><tr><th>EP No</th><th>Emp Name</th>${daysArr.map((d) => `<th>${d}</th>`).join('')}<th>P</th><th>HD</th><th>Paid</th></tr></thead><tbody>` +
        slice.map(({ r, rIdx }) => {
          const sum = calcRowGridSummary(r, rIdx, gm, dim);
          return `<tr data-ridx="${rIdx}"><td>${HR.E(D.fe >= 0 ? r[D.fe] || '-' : '-')}</td><td><b>${HR.E(D.fn >= 0 ? r[D.fn] : '-')}</b></td>` +
            daysArr.map((d) => {
              const ds = `${gm}-${String(d).padStart(2, '0')}`;
              const mk = getRowMark(r, rIdx, ds);
              const val = mk ? mk[0] : '';
              return `<td><button type="button" class="att-cell ${val}" data-ds="${ds}"${locked ? ' disabled' : ''}>${val || '-'}</button></td>`;
            }).join('') +
            `<td data-tot="P"><b>${sum.pCnt}</b></td><td data-tot="HD">${sum.hdCnt}</td><td data-tot="Paid"><b>${sum.paid}</b></td></tr>`;
        }).join('') + '</tbody></table>'
      : '<p class="mu" style="padding:14px">No workers match current filters.</p>';

    if ($('#at-grid-pager')) {
      $('#at-grid-pager').innerHTML = `<span>Showing ${total ? startIdx + 1 : 0}&ndash;${Math.min(startIdx + slice.length, total)} of ${HR.N(total)} workers (Page ${gridPage} of ${totalPages})${locked ? ' &middot; LOCKED' : ''}</span>
        <span class="row">
          <button type="button" class="bt g s" id="at-g-prev" ${gridPage <= 1 ? 'disabled' : ''}>&larr; Prev</button>
          <button type="button" class="bt g s" id="at-g-next" ${gridPage >= totalPages ? 'disabled' : ''}>Next &rarr;</button>
        </span>`;
    }
  }

  function renderFieldMode() {
    const D = HR.D;
    if (!D || !$('#at-fld-list')) return;
    if (!$('#atd').value) $('#atd').value = new Date().toISOString().slice(0, 10);
    const ds = $('#atd').value;
    const q = ($('#at-fld-q')?.value || '').trim().toLowerCase();
    const p = pid();
    const pageSize = 30;

    let L = atList(ds.slice(0, 7)).map((r) => {
      const rIdx = D.rows.indexOf(r);
      return { r, rIdx, uid: HR.getRowUid(r, rIdx) };
    });
    if (q) {
      L = L.filter(({ r }) => [D.fe >= 0 ? r[D.fe] : '', D.fn >= 0 ? r[D.fn] : '', D.tc >= 0 ? r[D.tc] : ''].join('|').toLowerCase().includes(q));
    }

    const total = L.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    if (fieldPage > totalPages) fieldPage = totalPages;
    const startIdx = (fieldPage - 1) * pageSize;
    const slice = L.slice(startIdx, startIdx + pageSize);

    const draftByUid = new Map();
    DRAFTS.filter((d) => d.projectId === p && d.date === ds).forEach((d) => draftByUid.set(d.uid, d));

    $('#at-fld-list').innerHTML = slice.length
      ? slice.map(({ r, rIdx, uid }) => {
          const conf = getRowMark(r, rIdx, ds);
          const draft = draftByUid.get(uid);
          const curSt = draft ? draft.status : (conf ? conf[0] : '');
          const curOt = draft ? draft.ot : (conf ? conf[1] : '');
          const badge = draft
            ? `<span class="pl wn">Pending Draft</span>`
            : (conf && conf[0] ? `<span class="pl ok">Confirmed: ${HR.E(conf[0])}</span>` : `<span class="pl in">Unmarked</span>`);
          const ep = D.fe >= 0 ? r[D.fe] || '-' : '-';
          const nm = D.fn >= 0 ? r[D.fn] : '-';
          const tr = D.tc >= 0 ? r[D.tc] : '-';
          return `<div class="field-card ${draft ? 'draft' : ''}" data-ridx="${rIdx}" data-uid="${HR.E(uid)}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
              <div><b>${HR.E(nm)}</b><small class="mu" style="display:block">EP: ${HR.E(ep)} &middot; ${HR.E(tr)}</small></div>
              ${badge}
            </div>
            <div class="field-btns">
              ${['P', 'HD', 'A', 'WO'].map((st) => `<button type="button" class="fbtn ${st} ${curSt === st ? 'on' : ''}" data-fst="${st}">${st}</button>`).join('')}
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              <label class="mu" style="font-size:12px">OT Hrs:</label>
              <input type="number" class="ao" data-fot="1" min="0" max="16" step="0.5" value="${HR.E(curOt)}" placeholder="0" style="width:76px">
              <small class="mu" style="margin-left:auto">${ds}</small>
            </div>
          </div>`;
        }).join('')
      : '<p class="mu" style="padding:14px">No workers match.</p>';

    if ($('#at-fld-pager')) {
      $('#at-fld-pager').innerHTML = `<span>Showing ${total ? startIdx + 1 : 0}&ndash;${Math.min(startIdx + slice.length, total)} of ${HR.N(total)}</span>
        <span class="row">
          <button type="button" class="bt g s" id="at-f-prev" ${fieldPage <= 1 ? 'disabled' : ''}>&larr; Prev</button>
          <button type="button" class="bt g s" id="at-f-next" ${fieldPage >= totalPages ? 'disabled' : ''}>Next &rarr;</button>
        </span>`;
    }
  }

  function upsertDraft(r, rIdx, status, ot) {
    const D = HR.D;
    const ds = $('#atd').value || new Date().toISOString().slice(0, 10);
    const shift = $('#at-fld-shift')?.value || 'General';
    const uid = HR.getRowUid(r, rIdx);
    const p = pid();
    const conf = getRowMark(r, rIdx, ds);

    const idx = DRAFTS.findIndex((d) => d.projectId === p && d.uid === uid && d.date === ds);
    const existingBaseSt = idx >= 0 ? DRAFTS[idx].baseStatus : (conf ? conf[0] : '');
    const existingBaseOt = idx >= 0 ? DRAFTS[idx].baseOt : (conf ? conf[1] : '');

    const rec = {
      id: idx >= 0 ? DRAFTS[idx].id : (Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
      projectId: p,
      uid,
      ep: D.fe >= 0 ? String(r[D.fe] ?? '') : '',
      name: D.fn >= 0 ? String(r[D.fn] ?? '') : '',
      supplier: HR.lab(HR.key(D.sc >= 0 ? r[D.sc] : '')),
      date: ds,
      shift,
      status: status !== undefined ? status : (idx >= 0 ? DRAFTS[idx].status : (conf ? conf[0] : '')),
      ot: ot !== undefined ? ot : (idx >= 0 ? DRAFTS[idx].ot : (conf ? conf[1] : '')),
      baseStatus: existingBaseSt,
      baseOt: existingBaseOt,
      updatedAt: new Date().toISOString()
    };

    if (idx >= 0) DRAFTS[idx] = rec;
    else DRAFTS.push(rec);
    saveDrafts();
  }

  function openDraftConflictModal() {
    if (!$('#draft-modal')) return;
    const p = pid();
    const list = DRAFTS.filter((d) => d.projectId === p);
    const map = curMap();

    $('#draft-tbl').innerHTML = list.length
      ? `<table><thead><tr><th>Worker / EP</th><th>Date (Shift)</th><th>Confirmed Mark (Now)</th><th>Field Draft</th><th>Status</th><th>Resolution</th></tr></thead><tbody>` +
        list.map((d) => {
          const conf = map[d.date]?.[d.uid] || ['', ''];
          const confSt = conf[0] || '';
          const confOt = conf[1] ?? '';
          const conflict = (confSt !== (d.baseStatus || '') || String(confOt) !== String(d.baseOt ?? '')) && (confSt !== d.status || String(confOt) !== String(d.ot ?? ''));
          return `<tr data-did="${HR.E(d.id)}">
            <td><b>${HR.E(d.name)}</b><small class="mu" style="display:block">EP: ${HR.E(d.ep || '-')}</small></td>
            <td>${HR.E(d.date)} <small class="mu">(${HR.E(d.shift)})</small></td>
            <td>${confSt ? `<span class="pl ok">${HR.E(confSt)}${confOt ? ' + ' + confOt + 'h' : ''}</span>` : '<span class="mu">(Empty)</span>'}</td>
            <td><span class="pl wn">${HR.E(d.status || '-')}${d.ot ? ' + ' + d.ot + 'h' : ''}</span></td>
            <td>${conflict ? '<span class="pl no">CONFLICT (Modified externally)</span>' : '<span class="pl in">Clean Draft</span>'}</td>
            <td>
              <label class="ck"><input type="radio" name="dr-${HR.E(d.id)}" value="draft" ${conflict ? '' : 'checked'}> Apply Draft</label>
              <label class="ck"><input type="radio" name="dr-${HR.E(d.id)}" value="keep" ${conflict ? 'checked' : ''}> Keep Confirmed</label>
              <label class="ck"><input type="radio" name="dr-${HR.E(d.id)}" value="defer"> Defer</label>
            </td>
          </tr>`;
        }).join('') + '</tbody></table>'
      : '<p class="mu" style="padding:14px">No pending mobile drafts for this project.</p>';
    $('#draft-modal').hidden = false;
  }

  function commitDraftResolutions() {
    const p = pid();
    const list = DRAFTS.filter((d) => d.projectId === p);
    const keepIds = new Set();
    let applied = 0, keptConf = 0;

    list.forEach((d) => {
      const sel = document.querySelector(`input[name="dr-${d.id}"]:checked`)?.value || 'defer';
      if (sel === 'defer') {
        keepIds.add(d.id);
        return;
      }
      if (sel === 'draft') {
        if (HR.payroll?.isMonthLocked?.(d.date.slice(0, 7))) {
          keepIds.add(d.id);
          return;
        }
        const map = curMap();
        if (!map[d.date]) map[d.date] = {};
        map[d.date][d.uid] = [d.status || '', d.ot === '' || d.ot == null ? '' : (+d.ot || 0), d.shift || 'General'];
        applied++;
      } else {
        keptConf++;
      }
    });

    save();
    DRAFTS = DRAFTS.filter((d) => d.projectId !== p || keepIds.has(d.id));
    saveDrafts();
    HR.audit('FIELD_DRAFT_SYNC', `${applied} drafts applied, ${keptConf} kept confirmed`, '', `${keepIds.size} deferred`, 'Resolved mobile field attendance drafts');
    $('#draft-modal').hidden = true;
    renderDaily();
    renderGrid();
    renderFieldMode();
    HR.payroll?.refresh?.();
    HR.planning?.refreshPlan?.();
    HR.toast(`Draft review complete: ${applied} applied, ${keptConf} kept confirmed`, 'ok');
  }

  function buildMonthlyTable(m) {
    const D = HR.D;
    const L = atList(m);
    const [y, mn] = m.split('-').map(Number);
    const dn = new Date(y, mn, 0).getDate();
    const hd = ['EP No', 'Emp Name', 'Supplier', 'Trade', ...Array.from({ length: dn }, (_, i) => String(i + 1)), 'P', 'HD', 'A', 'OT'];
    const rows = L.map((r) => {
      const rIdx = D.rows.indexOf(r);
      const C = { P: 0, HD: 0, A: 0 };
      let ot = 0;
      const dCells = [];
      for (let d = 1; d <= dn; d++) {
        const ds = `${m}-${String(d).padStart(2, '0')}`;
        const v = getRowMark(r, rIdx, ds);
        if (v) {
          if (C[v[0]] != null) C[v[0]]++;
          ot += +v[1] || 0;
          dCells.push(v[0] + (v[1] ? `+${v[1]}` : ''));
        } else dCells.push('');
      }
      return [D.fe >= 0 ? (r[D.fe] ?? '') : '', D.fn >= 0 ? (r[D.fn] ?? '') : '', HR.lab(HR.key(D.sc >= 0 ? r[D.sc] : '')), D.tc >= 0 ? (r[D.tc] ?? '') : '', ...dCells, C.P, C.HD, C.A, ot];
    });
    return { hd, rows };
  }

  async function prepareImportPreview(f) {
    const D = HR.D;
    if (!D) return HR.say('#m12', 'Upload the master sheet first.', 1);
    HR.say('#m12', 'Analyzing attendance Excel for diff preview (non-blocking)...');
    await HR.tick();

    try {
      const wb = new w.ExcelJS.Workbook();
      await wb.xlsx.load(await f.arrayBuffer());
      const ws = wb.worksheets.find((s) => s.actualRowCount > 1);
      if (!ws) throw new Error('No attendance rows found.');
      const nc = ws.columnCount, raw = [];
      ws.eachRow((r) => {
        const a = [];
        for (let c = 1; c <= nc; c++) a.push(HR.nv(r.getCell(c).value));
        raw.push(a);
      });
      const hd = raw.shift().map((x) => String(x || '').trim());
      const epCol = hd.findIndex((h) => /^ep\b|ep\s*(no|num)/i.test(h));
      const otCol = hd.findIndex((h) => /^ot\b|overtime/i.test(h));
      if (epCol < 0) throw new Error('Could not find "EP No" column for matching employees.');

      const m = $('#atm').value || new Date().toISOString().slice(0, 7);
      if (HR.payroll?.isMonthLocked?.(m)) {
        throw new Error(`Month ${m} is Locked in Payroll. Reopen it before importing attendance.`);
      }
      const dim = HR.daysInMonth(m);
      const validDayCols = [];
      const invalidDayCols = [];

      hd.forEach((h, i) => {
        const num = +h;
        if (/^\d{1,2}$/.test(h) && num >= 1 && num <= 31) {
          if (num <= dim) validDayCols.push([num, i]);
          else invalidDayCols.push(num);
        }
      });
      if (!validDayCols.length) throw new Error('No day columns (1..' + dim + ') found in header.');

      // Map EP -> list of matching master rows (first EP match for EP-based matrix import)
      const epMap = new Map();
      D.rows.forEach((r, idx) => {
        const ep = D.fe >= 0 ? String(r[D.fe] ?? '').trim() : '';
        if (ep && !epMap.has(ep)) epMap.set(ep, { r, idx, uid: HR.getRowUid(r, idx) });
      });

      const ops = [];
      const unmatched = [];
      let changed = 0, added = 0, unchanged = 0, preservedOt = 0, skippedBlank = 0;

      for (let i = 0; i < raw.length; i++) {
        if (i > 0 && i % 150 === 0) {
          HR.say('#m12', `Scanning row ${HR.N(i)} of ${HR.N(raw.length)}...`);
          await HR.tick();
        }
        const r = raw[i];
        const ep = String(r[epCol] ?? '').trim();
        if (!ep || /total/i.test(ep)) { skippedBlank++; continue; }
        const target = epMap.get(ep);
        if (!target) {
          unmatched.push(ep);
          continue;
        }
        const explicitOt = otCol >= 0 && r[otCol] !== '' && r[otCol] != null ? (+r[otCol] || 0) : null;
        validDayCols.forEach(([dNum, ci]) => {
          const rawCell = String(r[ci] ?? '').trim().toUpperCase();
          if (!rawCell) return;
          // Support "P" or "P+2" without losing prior OT when status-only!
          const mCell = /^([A-Z]+)(?:\+(\d+(?:\.\d+)?))?$/.exec(rawCell);
          const val = mCell ? mCell[1] : rawCell;
          if (!AC.includes(val)) return;
          const ds = `${m}-${String(dNum).padStart(2, '0')}`;
          const prev = getRowMark(target.r, target.idx, ds);
          const prevSt = prev ? prev[0] : '';
          const prevOt = prev ? prev[1] : '';
          const nextOt = mCell && mCell[2] != null ? (+mCell[2] || 0) : (validDayCols.length === 1 && explicitOt != null ? explicitOt : prevOt);
          if (prevOt !== '' && prevOt != null && !(mCell && mCell[2] != null)) preservedOt++;

          if (prevSt === val && String(prevOt) === String(nextOt)) {
            unchanged++;
            return;
          }
          if (!prevSt) added++;
          else changed++;
          ops.push({
            uid: target.uid,
            ep,
            name: D.fn >= 0 ? String(target.r[D.fn] ?? '') : '',
            ds,
            prev: prev ? [...prev] : null,
            next: [val, nextOt, (prev && prev[2]) || 'General']
          });
        });
      }

      PENDING_IMPORT = { fileName: f.name, m, ops, unmatched, invalidDayCols, changed, added, unchanged, preservedOt, skippedBlank };

      if (!$('#at-imp-modal')) {
        await applyPendingAttendanceImport();
        return;
      }

      $('#at-imp-meta').textContent = `${f.name} \u00B7 Target Month: ${m} (${dim} calendar days)`;
      $('#at-imp-kpi').innerHTML = [
        ['New Marks', HR.N(added)],
        ['Modified Marks', HR.N(changed)],
        ['OT Preserved', HR.N(preservedOt)],
        ['Unmatched EPs', HR.N(unmatched.length)],
        ['Out-of-Month Cols Skipped', HR.N(invalidDayCols.length)]
      ].map(([l, v]) => `<div class="k"><b>${v}</b><span>${l}</span></div>`).join('');

      const notes = [];
      if (invalidDayCols.length) notes.push(`Skipped day column(s) [${invalidDayCols.join(', ')}] (outside ${dim}-day calendar for ${m}).`);
      if (preservedOt) notes.push(`Preserved existing OT on ${HR.N(preservedOt)} status-only cell(s).`);
      if (unmatched.length) notes.push(`Unmatched EP numbers (${unmatched.length}): ${unmatched.slice(0, 8).join(', ')}${unmatched.length > 8 ? '...' : ''}`);
      $('#at-imp-note').textContent = notes.join(' ') || 'Ready to apply attendance changes cleanly.';

      $('#at-imp-tbl').innerHTML = ops.length
        ? `<table><thead><tr><th>EP No</th><th>Name</th><th>Date</th><th>Previous Mark</th><th>New Mark (with OT)</th></tr></thead><tbody>` +
          ops.slice(0, 120).map((o) =>
            `<tr><td>${HR.E(o.ep)}</td><td>${HR.E(o.name)}</td><td>${HR.E(o.ds)}</td>` +
            `<td>${o.prev ? `${HR.E(o.prev[0])}${o.prev[1] ? ' +' + o.prev[1] + 'h' : ''}` : '<span class="mu">(Empty)</span>'}</td>` +
            `<td><span class="pl ok">${HR.E(o.next[0])}${o.next[1] ? ' +' + o.next[1] + 'h' : ''}</span></td></tr>`
          ).join('') + '</tbody></table>' + (ops.length > 120 ? `<p class="mu" style="padding:8px">Showing first 120 of ${HR.N(ops.length)} changes.</p>` : '')
        : '<p class="mu" style="padding:14px">No cell differences found (all matching values already identical).</p>';

      $('#at-imp-confirm').disabled = ops.length === 0;
      $('#at-imp-modal').hidden = false;
      HR.say('#m12', 'Review Import Diff Preview and click Apply Import.');
    } catch (err) {
      HR.say('#m12', 'Could not import attendance: ' + (err && err.message || err), 1);
    }
  }

  async function applyPendingAttendanceImport() {
    if (!PENDING_IMPORT) return;
    const { fileName, m, ops } = PENDING_IMPORT;
    const p = pid();
    const map = curMap();
    const before = [];

    for (let i = 0; i < ops.length; i++) {
      const o = ops[i];
      if (!map[o.ds]) map[o.ds] = {};
      before.push({ ds: o.ds, uid: o.uid, prev: o.prev });
      map[o.ds][o.uid] = o.next;
      if (i > 0 && i % 200 === 0) await HR.tick();
    }

    save();
    if (!BATCHES[p]) BATCHES[p] = [];
    BATCHES[p].push({
      batchId: 'ATT-' + Date.now(),
      month: m,
      fileName,
      importedAt: new Date().toISOString(),
      count: ops.length,
      before
    });
    if (BATCHES[p].length > 15) BATCHES[p].shift();
    saveBatches();

    HR.audit('ATTENDANCE_IMPORT', `${fileName} (${m})`, '', `${ops.length} cell(s) updated`, 'Confirmed via Diff Preview modal');
    if ($('#at-imp-modal')) $('#at-imp-modal').hidden = true;
    PENDING_IMPORT = null;

    if ($('#atm').value) $('#at-grid-m').value = $('#atm').value;
    renderDaily();
    renderGrid();
    renderFieldMode();
    HR.payroll?.refresh?.();
    HR.planning?.refreshPlan?.();
    HR.say('#m12', `Applied ${HR.N(ops.length)} attendance updates for ${m} (1-Click Undo available).`, 'ok');
    HR.toast(`Imported ${HR.N(ops.length)} attendance entries`, 'ok');
  }

  function undoLastImport() {
    const p = pid();
    const stack = BATCHES[p] || [];
    if (!stack.length) return;
    const batch = stack.pop();
    if (HR.payroll?.isMonthLocked?.(batch.month)) {
      stack.push(batch);
      return HR.say('#m12', `Cannot undo ${batch.month}: Payroll is locked. Reopen month first.`, 1);
    }
    const map = curMap();
    batch.before.forEach(({ ds, uid, prev }) => {
      if (!prev) {
        if (map[ds]) {
          delete map[ds][uid];
          if (!Object.keys(map[ds]).length) delete map[ds];
        }
      } else {
        if (!map[ds]) map[ds] = {};
        map[ds][uid] = prev;
      }
    });
    save();
    saveBatches();
    HR.audit('ATTENDANCE_IMPORT_UNDO', `${batch.fileName} (${batch.month})`, `${batch.count} marks`, 'Reverted', '1-Click Undo Last Attendance Import');
    renderDaily();
    renderGrid();
    renderFieldMode();
    HR.payroll?.refresh?.();
    HR.planning?.refreshPlan?.();
    HR.say('#m12', `Undid last import "${batch.fileName}" (${HR.N(batch.count)} cells restored cleanly).`, 'ok');
    HR.toast('Last attendance import undone', 'ok');
  }

  function refresh() {
    if ($('#at-cal-pane') && !$('#at-cal-pane').hidden) {
      HR.attRegisterCal?.refresh?.();
    }
    if (!HR.D) return;
    const old = $('#ats').value;
    $('#ats').innerHTML = '<option value="*">All suppliers</option>' +
      [...HR.G.keys()].sort(HR.ord).map((k) => `<option value="${HR.E(k)}">${HR.E(HR.lab(k))} (${HR.N(HR.G.get(k).length)})</option>`).join('');
    $('#ats').value = old === '*' || HR.G.has(old) ? old : '*';
    if (!$('#atd').value) $('#atd').value = new Date().toISOString().slice(0, 10);
    if (!$('#atm').value) $('#atm').value = $('#fd-m')?.value || new Date().toISOString().slice(0, 7);
    if (!$('#at-grid-m').value) $('#at-grid-m').value = $('#atm').value;
    updateDraftBadge();
    updateUndoButton();
    if ($('#at-daily-pane') && !$('#at-daily-pane').hidden) renderDaily();
    if ($('#at-grid-pane') && !$('#at-grid-pane').hidden) renderGrid();
    if ($('#at-field-pane') && !$('#at-field-pane').hidden) renderFieldMode();
  }

  function init() {
    if (!$('#atd').value) $('#atd').value = new Date().toISOString().slice(0, 10);
    if (!$('#atm').value) $('#atm').value = $('#fd-m')?.value || new Date().toISOString().slice(0, 7);
    if (!$('#at-grid-m').value) $('#at-grid-m').value = $('#atm').value;

    const setTab = (mode) => {
      const isCal = mode === 'cal';
      if ($('#at-tab-cal')) $('#at-tab-cal').classList.toggle('on', isCal);
      $('#at-tab-daily').classList.toggle('on', mode === 'daily');
      $('#at-tab-grid').classList.toggle('on', mode === 'grid');
      if ($('#at-tab-field')) $('#at-tab-field').classList.toggle('on', mode === 'field');

      if ($('#at-cal-pane')) $('#at-cal-pane').hidden = !isCal;
      if ($('#at-master-wrap')) $('#at-master-wrap').hidden = isCal;
      if ($('#at-master-top-ctrls')) $('#at-master-top-ctrls').hidden = isCal;
      if ($('#at-master-empty')) $('#at-master-empty').hidden = isCal || !!HR.D;

      $('#at-daily-pane').hidden = mode !== 'daily';
      $('#at-grid-pane').hidden = mode !== 'grid';
      if ($('#at-field-pane')) $('#at-field-pane').hidden = mode !== 'field';
      $('#at-date-wrap').hidden = mode === 'grid';
      $('#at-grid-m-wrap').hidden = mode !== 'grid';

      if (isCal) {
        HR.attRegisterCal?.refresh?.();
      } else if (!HR.D) {
        if ($('#at-master-empty')) $('#at-master-empty').hidden = false;
      } else if (mode === 'grid') {
        renderGrid();
      } else if (mode === 'field') {
        renderFieldMode();
      } else {
        renderDaily();
      }
    };

    if ($('#at-tab-cal')) $('#at-tab-cal').onclick = () => setTab('cal');
    $('#at-tab-daily').onclick = () => setTab('daily');
    $('#at-tab-grid').onclick = () => setTab('grid');
    if ($('#at-tab-field')) $('#at-tab-field').onclick = () => setTab('field');

    $('#ats').onchange = $('#at-act').onchange = () => {
      gridPage = 1;
      fieldPage = 1;
      renderDaily();
      if (!$('#at-grid-pane').hidden) renderGrid();
      if ($('#at-field-pane') && !$('#at-field-pane').hidden) renderFieldMode();
    };
    $('#atd').onchange = () => {
      renderDaily();
      if ($('#at-field-pane') && !$('#at-field-pane').hidden) renderFieldMode();
    };
    $('#at-grid-m').onchange = () => { $('#atm').value = $('#at-grid-m').value; gridPage = 1; renderGrid(); };
    if ($('#at-grid-q')) $('#at-grid-q').oninput = () => { gridPage = 1; renderGrid(); };
    if ($('#at-grid-unmarked')) $('#at-grid-unmarked').onchange = () => { gridPage = 1; renderGrid(); };
    if ($('#at-grid-size')) $('#at-grid-size').onchange = () => { gridPage = 1; renderGrid(); };
    if ($('#at-grid-pager')) $('#at-grid-pager').onclick = (e) => {
      if (e.target.id === 'at-g-prev' && gridPage > 1) { gridPage--; renderGrid(); }
      if (e.target.id === 'at-g-next') { gridPage++; renderGrid(); }
    };

    if ($('#at-fld-q')) $('#at-fld-q').oninput = () => { fieldPage = 1; renderFieldMode(); };
    if ($('#at-fld-pager')) $('#at-fld-pager').onclick = (e) => {
      if (e.target.id === 'at-f-prev' && fieldPage > 1) { fieldPage--; renderFieldMode(); }
      if (e.target.id === 'at-f-next') { fieldPage++; renderFieldMode(); }
    };

    $('#att').onchange = (e) => {
      const tr = e.target.closest('tr[data-ridx]');
      if (!tr || !HR.D) return;
      const rIdx = +tr.dataset.ridx;
      const r = HR.D.rows[rIdx];
      const ds = $('#atd').value;
      const st = tr.querySelector('[data-f="st"]').value;
      const ot = tr.querySelector('[data-f="ot"]').value;
      const sh = tr.querySelector('[data-f="sh"]')?.value || 'General';
      if (setRowMark(r, rIdx, st, ot, ds, sh)) {
        renderDaily();
        HR.payroll?.refresh?.();
        HR.planning?.refreshPlan?.();
      } else {
        renderDaily();
      }
    };

    $('#at-grid-wrap').onclick = (e) => {
      const btn = e.target.closest('.att-cell');
      if (!btn || !HR.D) return;
      const tr = btn.closest('tr[data-ridx]');
      const rIdx = +tr.dataset.ridx;
      const r = HR.D.rows[rIdx];
      const ds = btn.dataset.ds;
      const cur = getRowMark(r, rIdx, ds);
      const order = ['', ...AC];
      const next = order[(order.indexOf(cur ? cur[0] : '') + 1) % order.length];
      if (!setRowMark(r, rIdx, next, cur ? cur[1] : '', ds, cur?.[2] || 'General')) return;

      btn.textContent = next || '-';
      btn.className = 'att-cell ' + next;

      // Immediate in-place row total update without rebuilding table!
      const gm = ds.slice(0, 7);
      const sum = calcRowGridSummary(r, rIdx, gm, HR.daysInMonth(gm));
      const tdP = tr.querySelector('[data-tot="P"]');
      const tdHd = tr.querySelector('[data-tot="HD"]');
      const tdPd = tr.querySelector('[data-tot="Paid"]');
      if (tdP) tdP.innerHTML = `<b>${sum.pCnt}</b>`;
      if (tdHd) tdHd.textContent = String(sum.hdCnt);
      if (tdPd) tdPd.innerHTML = `<b>${sum.paid}</b>`;
      HR.payroll?.refresh?.();
      HR.planning?.refreshPlan?.();
    };

    if ($('#at-fld-list')) {
      $('#at-fld-list').onclick = (e) => {
        const btn = e.target.closest('[data-fst]');
        if (!btn || !HR.D) return;
        const card = btn.closest('.field-card');
        const rIdx = +card.dataset.ridx;
        const r = HR.D.rows[rIdx];
        const st = btn.dataset.fst;
        const ot = card.querySelector('[data-fot]')?.value || '';
        upsertDraft(r, rIdx, st, ot);
        renderFieldMode();
      };
      $('#at-fld-list').oninput = (e) => {
        if (!e.target.dataset.fot || !HR.D) return;
        const card = e.target.closest('.field-card');
        const rIdx = +card.dataset.ridx;
        const r = HR.D.rows[rIdx];
        const activeBtn = card.querySelector('.fbtn.on');
        const st = activeBtn ? activeBtn.dataset.fst : undefined;
        upsertDraft(r, rIdx, st, e.target.value);
      };
    }

    if ($('#at-review-drafts')) $('#at-review-drafts').onclick = openDraftConflictModal;
    if ($('#at-fld-sync')) $('#at-fld-sync').onclick = openDraftConflictModal;
    if ($('#draft-close')) $('#draft-close').onclick = $('#draft-cancel').onclick = () => { $('#draft-modal').hidden = true; };
    if ($('#draft-modal')) $('#draft-modal').onclick = (e) => { if (e.target.id === 'draft-modal') $('#draft-modal').hidden = true; };
    if ($('#draft-apply')) $('#draft-apply').onclick = commitDraftResolutions;
    if ($('#draft-clear-all')) $('#draft-clear-all').onclick = () => {
      const p = pid();
      DRAFTS = DRAFTS.filter((d) => d.projectId !== p);
      saveDrafts();
      $('#draft-modal').hidden = true;
      renderFieldMode();
      HR.toast('Pending field drafts discarded');
    };

    const bulkFill = (onlyBlank) => {
      if (!HR.D) return;
      const ds = $('#atd').value;
      if (HR.payroll?.isMonthLocked?.(ds.slice(0, 7))) return HR.say('#m12', `Month ${ds.slice(0, 7)} is locked.`, 1);
      const L = atList(ds.slice(0, 7));
      let n = 0;
      const map = curMap();
      if (!map[ds]) map[ds] = {};
      L.forEach((r) => {
        const rIdx = HR.D.rows.indexOf(r);
        const uid = HR.getRowUid(r, rIdx);
        const cur = map[ds][uid];
        if (!onlyBlank || !cur || !cur[0]) {
          map[ds][uid] = ['P', cur ? cur[1] : '', cur?.[2] || 'General'];
          n++;
        }
      });
      save();
      renderDaily();
      HR.payroll?.refresh?.();
      HR.planning?.refreshPlan?.();
      HR.toast(`Marked ${n} employees as Present`, 'ok');
    };
    $('#ata').onclick = () => bulkFill(true);
    $('#at-all').onclick = () => bulkFill(false);

    $('#at-copy').onclick = () => {
      if (!HR.D) return;
      const ds = $('#atd').value;
      if (HR.payroll?.isMonthLocked?.(ds.slice(0, 7))) return HR.say('#m12', `Month ${ds.slice(0, 7)} is locked.`, 1);
      const dt = new Date(ds + 'T00:00:00');
      dt.setDate(dt.getDate() - 1);
      const prev = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
      const map = curMap();
      if (!map[prev]) return HR.toast('No attendance marks found on ' + prev);
      if (!map[ds]) map[ds] = {};
      let n = 0;
      atList(ds.slice(0, 7)).forEach((r) => {
        const rIdx = HR.D.rows.indexOf(r);
        const uid = HR.getRowUid(r, rIdx);
        if (map[prev][uid]) { map[ds][uid] = [...map[prev][uid]]; n++; }
      });
      save();
      renderDaily();
      HR.payroll?.refresh?.();
      HR.planning?.refreshPlan?.();
      HR.toast(`Copied ${n} entries from ${prev}`, 'ok');
    };

    $('#atx').onclick = () => {
      const t = buildMonthlyTable($('#atm').value);
      HR.xo('#m12', `Attendance_${$('#atm').value}.xlsx`, () => HR.xl(`Attendance Register (${$('#atm').value})`, HR.meta(), t.hd, t.rows));
    };
    $('#atp').onclick = () => {
      const m = $('#atm').value;
      const t = buildMonthlyTable(m);
      // PII-safe Supervisor export: excludes Aadhaar, UAN, Bank A/C, and Salary
      HR.xo('#m12', `Attendance_${m}_Supervisor_Safe.pdf`, () => HR.pdf(
        `Supervisor Attendance Register (${m})`,
        `PII-Safe Export (No Aadhaar / UAN / Bank / Salary) | ${HR.meta()}`,
        t.hd,
        t.rows
      ));
    };

    if ($('#at-imp')) $('#at-imp').onchange = (e) => {
      const f = e.target.files[0];
      if (f) prepareImportPreview(f);
      e.target.value = '';
    };
    if ($('#at-imp-close')) $('#at-imp-close').onclick = $('#at-imp-cancel').onclick = () => { $('#at-imp-modal').hidden = true; PENDING_IMPORT = null; };
    if ($('#at-imp-modal')) $('#at-imp-modal').onclick = (e) => { if (e.target.id === 'at-imp-modal') { $('#at-imp-modal').hidden = true; PENDING_IMPORT = null; } };
    if ($('#at-imp-confirm')) $('#at-imp-confirm').onclick = applyPendingAttendanceImport;
    if ($('#at-undo')) $('#at-undo').onclick = undoLastImport;

    if ($('#atb')) $('#atb').onclick = () => HR.saveBlob(`Attendance_Backup_${pid()}.json`, new Blob([JSON.stringify({ version: 2, projectId: pid(), att: AT, attDrafts: DRAFTS, attBatches: BATCHES })], { type: 'application/json' }), '#m12');
    if ($('#atr')) $('#atr').onchange = async (e) => {
      const f = e.target.files[0];
      if (f && HR.openRestoreFile) await HR.openRestoreFile(f);
      e.target.value = '';
    };

    updateDraftBadge();
    updateUndoButton();
    if (HR.rateAdvance?.load) {
      HR.rateAdvance.load().then(() => {
        if ($('#at-daily-pane') && !$('#at-daily-pane').hidden && HR.D) renderDaily();
      });
    }
    if (HR.rateAdvance?.onChange) {
      HR.rateAdvance.onChange(() => {
        if ($('#at-daily-pane') && !$('#at-daily-pane').hidden && HR.D) renderDaily();
      });
    }
  }

  HR.attendance = {
    init,
    refresh,
    getRowMark,
    countPendingDrafts: (m) => DRAFTS.filter((d) => d.projectId === pid() && (!m || d.date.startsWith(m))).length,
    getAll: () => AT,
    setAll: (d, mode = 'replace') => {
      const norm = normalizeStore(d);
      if (mode === 'replace') AT = norm;
      else {
        Object.entries(norm.byProject || {}).forEach(([pKey, days]) => {
          if (!AT.byProject[pKey]) AT.byProject[pKey] = {};
          Object.entries(days || {}).forEach(([ds, recs]) => {
            if (!AT.byProject[pKey][ds]) AT.byProject[pKey][ds] = {};
            Object.entries(recs || {}).forEach(([u, val]) => {
              if (!AT.byProject[pKey][ds][u]) AT.byProject[pKey][ds][u] = val;
            });
          });
        });
      }
      save();
      refresh();
    },
    getDrafts: () => DRAFTS,
    setDrafts: (arr, mode = 'replace') => {
      if (!Array.isArray(arr)) return;
      if (mode === 'replace') DRAFTS = arr;
      else {
        const seen = new Set(DRAFTS.map((x) => x.id));
        arr.forEach((x) => { if (!seen.has(x.id)) DRAFTS.push(x); });
      }
      saveDrafts();
      renderFieldMode();
    },
    getBatches: () => BATCHES,
    setBatches: (obj, mode = 'replace') => {
      if (!obj || typeof obj !== 'object') return;
      BATCHES = mode === 'replace' ? obj : { ...obj, ...BATCHES };
      saveBatches();
    }
  };
})(window);
