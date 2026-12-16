(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;
  const IDB_KEY = 'e360-sheets-v1';

  let EXTRA_SHEETS = [];
  let PENDING_WB = null;
  let SELECTED_IDX = -1;
  let ACTIVE_TAB = 'all';
  let AC_IDX = -1;

  function pid() {
    return (HR.D && HR.D.projectId) || (HR.getProjectId ? HR.getProjectId() : 'default');
  }

  function norm(v) {
    return String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  }

  function digits(v) {
    return String(v ?? '').replace(/\D/g, '');
  }

  function parseAmount(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    const s = String(v ?? '').replace(/[,\u20B9\s]/g, '').replace(/[^0-9.-]/g, '');
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }

  function formatDateCell(v) {
    if (v == null || v === '') return { text: '-', ts: 0 };
    if (v instanceof Date && !isNaN(v.getTime())) {
      const p = (n) => String(n).padStart(2, '0');
      const d = new Date(v.getFullYear(), v.getMonth(), v.getDate());
      return { text: `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`, ts: d.getTime() };
    }
    if (typeof v === 'number' && v > 20000 && v < 80000) {
      const dt = HR.parseDateSmart ? HR.parseDateSmart(v) : null;
      if (dt && !isNaN(dt.getTime())) {
        const p = (n) => String(n).padStart(2, '0');
        return { text: `${p(dt.getDate())}-${p(dt.getMonth() + 1)}-${dt.getFullYear()}`, ts: dt.getTime() };
      }
    }
    const raw = String(v).trim();
    const dt = HR.parseDateSmart ? HR.parseDateSmart(raw) : null;
    if (dt && !isNaN(dt.getTime())) {
      const p = (n) => String(n).padStart(2, '0');
      return { text: `${p(dt.getDate())}-${p(dt.getMonth() + 1)}-${dt.getFullYear()}`, ts: dt.getTime() };
    }
    return { text: raw, ts: 0 };
  }

  async function loadSheets() {
    try {
      const saved = await HR.idbGet(IDB_KEY);
      if (Array.isArray(saved)) EXTRA_SHEETS = saved;
    } catch (e) {}
    updateSheetCountBadge();
  }

  async function saveSheets() {
    updateSheetCountBadge();
    try {
      await HR.idbSet(IDB_KEY, EXTRA_SHEETS);
    } catch (e) {}
  }

  function updateSheetCountBadge() {
    const el = $('#e360-sheet-cnt');
    if (el) el.textContent = String(EXTRA_SHEETS.length);
  }

  // Smart column auto-detector for any uploaded Excel/CSV sheet
  function detectExtraColumns(headers, fileName, sheetName) {
    const ix = (re, excl) => headers.findIndex((h) => re.test(h) && !(excl && excl.test(h)));

    let ep = ix(/^ep\b|ep\s*(no|num|id)|emp(loyee)?\s*(id|code|no|num)|worker\s*(id|code)|staff\s*id/i);
    if (ep < 0) ep = ix(/\b(id|code)\b/i, /aadhaar|uan|bank|ifsc|work|wo/i);

    let name = ix(/^emp(loyee)?\s*name$|^worker\s*name$|^name$/i);
    if (name < 0) name = ix(/name/i, /father|bank|supplier|contractor|vendor|site|sheet|project/i);

    const aadhaar = ix(/aadh?ar/i);
    const uan = ix(/uan/i);
    const mobile = ix(/mobile|contact|phone/i);

    let date = ix(/^(adv(ance)?\s*)?date$|dated|txn\s*date|pay(ment)?\s*date|\bdt\b/i);
    if (date < 0) date = ix(/date/i, /birth|dob|join|doj|exp|issue/i);

    let amount = ix(/^(adv(ance)?\s*)?(amount|amt)$|advance|paid|debit|cash|\brs\b|\binr\b|payment/i, /date|mode|remark|id|no|num|status/i);
    if (amount < 0) amount = ix(/amt|value|total|rs|inr/i, /date|id|no/i);

    let remarks = ix(/remark|reason|note|purpose|mode|particular|desc|comment|detail/i);
    if (remarks < 0) remarks = ix(/type|category|status/i);

    const label = `${fileName || ''} ${sheetName || ''}`;
    const isAdv = /adv(ance)?|kharchi|loan|cash|pay(ment)?/i.test(label) || (date >= 0 && amount >= 0);

    return {
      type: isAdv ? 'advance' : 'custom',
      map: { ep, name, aadhaar, uan, mobile, date, amount, remarks }
    };
  }

  function extractSheetTable(ws) {
    const aoa = w.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
    if (!aoa || !aoa.length) return { headers: [], rows: [] };

    // Find best header row in first 10 non-empty rows
    let hdrIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < Math.min(10, aoa.length); i++) {
      const row = aoa[i] || [];
      const nonEmpty = row.filter((c) => String(c ?? '').trim() !== '');
      const textCount = nonEmpty.filter((c) => typeof c === 'string' && isNaN(Number(c))).length;
      const score = nonEmpty.length * 2 + textCount;
      if (nonEmpty.length >= 2 && score > bestScore) {
        bestScore = score;
        hdrIdx = i;
      }
    }

    const rawHdr = aoa[hdrIdx] || [];
    const maxCols = Math.max(rawHdr.length, ...aoa.slice(hdrIdx + 1, hdrIdx + 25).map((r) => (r ? r.length : 0)));
    const headers = [];
    for (let c = 0; c < maxCols; c++) {
      const h = String(rawHdr[c] ?? '').trim();
      headers.push(h || `Column ${c + 1}`);
    }

    const rows = [];
    for (let r = hdrIdx + 1; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const hasVal = row.some((c) => String(c ?? '').trim() !== '');
      if (!hasVal) continue;
      const normRow = [];
      for (let c = 0; c < headers.length; c++) {
        const v = row[c];
        if (v instanceof Date) {
          normRow.push(formatDateCell(v).text);
        } else {
          normRow.push(v == null ? '' : v);
        }
      }
      rows.push(normRow);
    }
    return { headers, rows };
  }

  async function handleFileUpload(file) {
    if (!file) return;
    if (!w.XLSX) return HR.say('#e360-msg', 'Excel/CSV parser library not loaded.', 1);
    try {
      const buf = await file.arrayBuffer();
      const wb = w.XLSX.read(buf, { type: 'array', cellDates: true });
      const sheetNames = wb.SheetNames || [];
      if (!sheetNames.length) return HR.say('#e360-msg', 'No sheets found in uploaded file.', 1);

      const sheetsData = {};
      let defaultSheet = sheetNames[0];
      for (const sn of sheetNames) {
        const parsed = extractSheetTable(wb.Sheets[sn]);
        sheetsData[sn] = parsed;
        if (parsed.rows.length > 0 && sheetsData[defaultSheet].rows.length === 0) {
          defaultSheet = sn;
        }
      }

      PENDING_WB = {
        fileName: file.name,
        sheetNames,
        activeSheet: defaultSheet,
        sheetsData,
        editId: null
      };

      $('#e360-sheets-panel').hidden = false;
      renderMapper();
    } catch (err) {
      HR.say('#e360-msg', 'Could not read file: ' + (err?.message || err), 1);
    }
  }

  function renderMapper() {
    const box = $('#e360-mapper');
    if (!box) return;
    if (!PENDING_WB) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }

    const sn = PENDING_WB.activeSheet;
    const tbl = PENDING_WB.sheetsData[sn] || { headers: [], rows: [] };
    const det = PENDING_WB.preset || detectExtraColumns(tbl.headers, PENDING_WB.fileName, sn);
    const m = det.map;
    const defaultTitle = PENDING_WB.customTitle || (PENDING_WB.fileName.replace(/\.[^.]+$/, '') + (PENDING_WB.sheetNames.length > 1 ? ` - ${sn}` : ''));

    const optList = (selected) =>
      `<option value="-1">(Not Mapped)</option>` +
      tbl.headers.map((h, i) => `<option value="${i}" ${i === selected ? 'selected' : ''}>${HR.E(h)}</option>`).join('');

    box.hidden = false;
    box.innerHTML = `
      <div class="e360-mapper-box">
        <div class="bar" style="margin-bottom:10px">
          <strong>Smart Column Auto-Detection &mdash; ${HR.E(PENDING_WB.fileName)}</strong>
          <span class="pl ok">${HR.N(tbl.rows.length)} rows detected</span>
        </div>
        <div class="g4" style="margin-bottom:10px">
          <label class="fl">Sheet Display Name<input type="text" id="e360-map-title" value="${HR.E(defaultTitle)}"></label>
          <label class="fl">Sheet Type
            <select id="e360-map-type">
              <option value="advance" ${det.type === 'advance' ? 'selected' : ''}>Advance / Payment Sheet</option>
              <option value="custom" ${det.type === 'custom' ? 'selected' : ''}>Custom / Other Sheet</option>
            </select>
          </label>
          ${PENDING_WB.sheetNames.length > 1 ? `
            <label class="fl">Workbook Tab
              <select id="e360-map-tab">
                ${PENDING_WB.sheetNames.map((s) => `<option value="${HR.E(s)}" ${s === sn ? 'selected' : ''}>${HR.E(s)} (${PENDING_WB.sheetsData[s]?.rows.length || 0})</option>`).join('')}
              </select>
            </label>` : '<div></div>'}
          <div style="align-self:end;font-size:12px;color:var(--mu);padding-bottom:8px">Verify auto-mapped columns below and save.</div>
        </div>
        <div class="g4">
          <label class="fl">EP / Emp ID<select id="e360-m-ep">${optList(m.ep)}</select></label>
          <label class="fl">Employee Name<select id="e360-m-name">${optList(m.name)}</select></label>
          <label class="fl">Date Column<select id="e360-m-date">${optList(m.date)}</select></label>
          <label class="fl">Amount Column<select id="e360-m-amt">${optList(m.amount)}</select></label>
          <label class="fl">Remarks / Mode<select id="e360-m-rem">${optList(m.remarks)}</select></label>
          <label class="fl">Aadhaar (Optional)<select id="e360-m-aad">${optList(m.aadhaar)}</select></label>
          <label class="fl">UAN (Optional)<select id="e360-m-uan">${optList(m.uan)}</select></label>
          <label class="fl">Mobile (Optional)<select id="e360-m-mob">${optList(m.mobile)}</select></label>
        </div>
        <div class="row" style="margin-top:12px;gap:8px">
          <button type="button" class="bt" id="e360-map-save">Save &amp; Link to Profiles</button>
          <button type="button" class="bt o" id="e360-map-cancel">Cancel</button>
        </div>
      </div>`;

    if ($('#e360-map-tab')) {
      $('#e360-map-tab').onchange = (e) => {
        PENDING_WB.activeSheet = e.target.value;
        PENDING_WB.preset = null;
        renderMapper();
      };
    }

    $('#e360-map-cancel').onclick = () => {
      PENDING_WB = null;
      renderMapper();
    };

    $('#e360-map-save').onclick = async () => {
      const title = ($('#e360-map-title').value || defaultTitle).trim();
      const type = $('#e360-map-type').value;
      const map = {
        ep: +$('#e360-m-ep').value,
        name: +$('#e360-m-name').value,
        date: +$('#e360-m-date').value,
        amount: +$('#e360-m-amt').value,
        remarks: +$('#e360-m-rem').value,
        aadhaar: +$('#e360-m-aad').value,
        uan: +$('#e360-m-uan').value,
        mobile: +$('#e360-m-mob').value
      };

      if (map.ep < 0 && map.name < 0 && map.aadhaar < 0 && map.uan < 0 && map.mobile < 0) {
        return HR.toast('Please map at least one identifier column (EP/ID, Name, Aadhaar, UAN, or Mobile).', 'er');
      }

      const entry = {
        id: PENDING_WB.editId || ('sh-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
        title,
        fileName: PENDING_WB.fileName,
        sheetName: sn,
        type,
        headers: tbl.headers,
        rows: tbl.rows,
        map,
        uploadedAt: new Date().toISOString()
      };

      if (PENDING_WB.editId) {
        const idx = EXTRA_SHEETS.findIndex((s) => s.id === PENDING_WB.editId);
        if (idx >= 0) EXTRA_SHEETS[idx] = entry;
        else EXTRA_SHEETS.push(entry);
      } else {
        EXTRA_SHEETS.push(entry);
      }

      PENDING_WB = null;
      await saveSheets();
      renderMapper();
      renderSheetsList();
      if (SELECTED_IDX >= 0) renderProfile();
      HR.toast(`"${title}" linked to Employee 360 profiles!`, 'ok');
    };
  }

  function renderSheetsList() {
    const wrap = $('#e360-sheets-list');
    if (!wrap) return;
    if (!EXTRA_SHEETS.length) {
      wrap.innerHTML = '<p class="mu">No extra sheets uploaded yet. Click <b>+ Upload Advance / Extra Sheet</b> above to link an Advance or Custom Excel/CSV sheet.</p>';
      return;
    }

    wrap.innerHTML = EXTRA_SHEETS.map((s) => {
      const cols = [];
      if (s.map.ep >= 0) cols.push(`EP: ${s.headers[s.map.ep]}`);
      if (s.map.name >= 0) cols.push(`Name: ${s.headers[s.map.name]}`);
      if (s.map.date >= 0) cols.push(`Date: ${s.headers[s.map.date]}`);
      if (s.map.amount >= 0) cols.push(`Amt: ${s.headers[s.map.amount]}`);
      return `
        <div class="e360-sheet-card">
          <div>
            <strong>${HR.E(s.title)}</strong>
            <span class="pl ${s.type === 'advance' ? 'ok' : ''}" style="margin-left:6px">${s.type === 'advance' ? 'Advance Sheet' : 'Custom Sheet'}</span>
            <div class="sub" style="margin-top:3px">${HR.N(s.rows.length)} rows &middot; ${HR.E(cols.join(' | ') || 'Mapped')}</div>
          </div>
          <div class="row" style="gap:6px">
            <button type="button" class="bt o" data-e360-remap="${HR.E(s.id)}">Re-map</button>
            <button type="button" class="bt r" data-e360-del="${HR.E(s.id)}">Delete</button>
          </div>
        </div>`;
    }).join('');

    wrap.onclick = async (e) => {
      const delBtn = e.target.closest('[data-e360-del]');
      if (delBtn) {
        const id = delBtn.dataset.e360Del;
        EXTRA_SHEETS = EXTRA_SHEETS.filter((x) => x.id !== id);
        await saveSheets();
        renderSheetsList();
        if (SELECTED_IDX >= 0) renderProfile();
        HR.toast('Sheet removed.');
        return;
      }
      const remBtn = e.target.closest('[data-e360-remap]');
      if (remBtn) {
        const sh = EXTRA_SHEETS.find((x) => x.id === remBtn.dataset.e360Remap);
        if (!sh) return;
        PENDING_WB = {
          fileName: sh.fileName || sh.title,
          sheetNames: [sh.sheetName || 'Sheet1'],
          activeSheet: sh.sheetName || 'Sheet1',
          sheetsData: { [sh.sheetName || 'Sheet1']: { headers: sh.headers, rows: sh.rows } },
          preset: { type: sh.type, map: { ...sh.map } },
          customTitle: sh.title,
          editId: sh.id
        };
        renderMapper();
      }
    };
  }

  function matchExtraRows(empInfo) {
    const advances = [];
    const customGroups = [];

    const epNorm = norm(empInfo.ep);
    const epNum = epNorm && /^\d+$/.test(epNorm) ? String(Number(epNorm)) : '';
    const nmNorm = norm(empInfo.name);
    const aadDig = digits(empInfo.aadhaar);
    const uanDig = digits(empInfo.uan);
    const mobDig = digits(empInfo.mobile).slice(-10);

    for (const sh of EXTRA_SHEETS) {
      const m = sh.map || {};
      const matched = [];

      for (const r of sh.rows) {
        let hit = false;
        if (!hit && m.ep >= 0 && epNorm) {
          const v = norm(r[m.ep]);
          if (v && (v === epNorm || (epNum && /^\d+$/.test(v) && String(Number(v)) === epNum))) hit = true;
        }
        if (!hit && m.aadhaar >= 0 && aadDig.length === 12) {
          if (digits(r[m.aadhaar]) === aadDig) hit = true;
        }
        if (!hit && m.uan >= 0 && uanDig.length === 12) {
          if (digits(r[m.uan]) === uanDig) hit = true;
        }
        if (!hit && m.mobile >= 0 && mobDig.length === 10) {
          if (digits(r[m.mobile]).slice(-10) === mobDig) hit = true;
        }
        if (!hit && m.name >= 0 && nmNorm) {
          if (norm(r[m.name]) === nmNorm) hit = true;
        }
        if (hit) matched.push(r);
      }

      if (!matched.length) continue;

      if (sh.type === 'advance') {
        matched.forEach((r) => {
          const dt = m.date >= 0 ? formatDateCell(r[m.date]) : { text: '-', ts: 0 };
          const amt = m.amount >= 0 ? parseAmount(r[m.amount]) : 0;
          const rem = m.remarks >= 0 ? String(r[m.remarks] ?? '').trim() : '';
          advances.push({
            sheetTitle: sh.title,
            date: dt.text,
            ts: dt.ts,
            amount: amt,
            remarks: rem,
            raw: r,
            headers: sh.headers
          });
        });
      } else {
        customGroups.push({ sheet: sh, rows: matched });
      }
    }

    advances.sort((a, b) => b.ts - a.ts);
    return { advances, customGroups };
  }

  function collectAttendance(r, empInfo) {
    const store = HR.attendance?.getAll ? HR.attendance.getAll() : null;
    const byProj = store?.byProject?.[pid()] || {};
    const uid = r._uid;
    const epNorm = norm(empInfo.ep);
    const nmNorm = norm(empInfo.name);

    const daily = [];
    const byMonth = new Map();
    let totalP = 0, totalA = 0, totalHD = 0, totalL = 0, totalWO = 0, totalOT = 0;

    Object.entries(byProj).forEach(([ds, dayMap]) => {
      if (!dayMap || typeof dayMap !== 'object') return;
      let rec = uid ? dayMap[uid] : null;
      if (!rec && epNorm) {
        rec = Object.values(dayMap).find((x) => x && norm(x.ep) === epNorm);
      }
      if (!rec && nmNorm) {
        rec = Object.values(dayMap).find((x) => x && norm(x.name) === nmNorm);
      }
      if (!rec) return;

      const st = String(rec.s || rec.status || '').toUpperCase();
      const ot = Number(rec.ot || 0);
      if (st === 'P') totalP++;
      else if (st === 'A') totalA++;
      else if (st === 'HD') totalHD++;
      else if (st === 'L') totalL++;
      else if (st === 'WO') totalWO++;
      totalOT += ot;

      const ym = ds.slice(0, 7);
      const mo = byMonth.get(ym) || { ym, P: 0, A: 0, HD: 0, L: 0, WO: 0, OT: 0 };
      if (st === 'P') mo.P++;
      else if (st === 'A') mo.A++;
      else if (st === 'HD') mo.HD++;
      else if (st === 'L') mo.L++;
      else if (st === 'WO') mo.WO++;
      mo.OT = HR.r2(mo.OT + ot);
      byMonth.set(ym, mo);

      daily.push({ date: ds, status: st || '-', ot, rem: rec.r || rec.rem || '' });
    });

    daily.sort((a, b) => b.date.localeCompare(a.date));
    const months = [...byMonth.values()].sort((a, b) => b.ym.localeCompare(a.ym));
    return { totalP, totalA, totalHD, totalL, totalWO, totalOT: HR.r2(totalOT), months, daily };
  }

  function collectPayroll(r, attMonths) {
    if (!HR.payroll?.computeForRow) return [];
    const pyData = HR.payroll.getData ? HR.payroll.getData() : {};
    const lockedProj = pyData?.locked?.[pid()] || {};
    const monthSet = new Set([
      ...Object.keys(lockedProj),
      ...attMonths.map((m) => m.ym)
    ]);
    const curM = $('#pym')?.value;
    if (curM) monthSet.add(curM);

    const list = [];
    [...monthSet].sort((a, b) => b.localeCompare(a)).forEach((ym) => {
      try {
        const c = HR.payroll.computeForRow(r, ym);
        if (!c) return;
        const locked = !!lockedProj[ym];
        const utr = pyData?.utr?.[pid()]?.[ym]?.[r._uid] || '';
        if (c.paidDays > 0 || c.gross > 0 || locked) {
          list.push({ ym, ...c, locked, utr });
        }
      } catch (e) {}
    });
    return list;
  }

  function collectJoining(empInfo) {
    try {
      const raw = localStorage.getItem('join-v1');
      if (!raw) return null;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return null;
      const aad = digits(empInfo.aadhaar);
      const nm = norm(empInfo.name);
      return arr.find((x) => (aad && digits(x.aadhaar) === aad) || (nm && norm(x.name) === nm)) || null;
    } catch (e) {
      return null;
    }
  }

  function populateSuppliers() {
    const sel = $('#e360-sup');
    if (!sel) return;
    const prev = sel.value;
    if (!HR.D) {
      sel.innerHTML = '<option value="">All Suppliers</option>';
      return;
    }
    const sups = [...HR.G.keys()].sort(HR.ord);
    sel.innerHTML = '<option value="">All Suppliers</option>' +
      sups.map((k) => `<option value="${HR.E(k)}">${HR.E(HR.lab(k))}</option>`).join('');
    if (prev && sups.includes(prev)) sel.value = prev;
  }

  function getMatches(q) {
    const D = HR.D;
    if (!D) return [];
    const term = norm(q);
    const supFilter = $('#e360-sup')?.value || '';
    const hits = [];

    for (let i = 0; i < D.rows.length; i++) {
      const r = D.rows[i];
      const sk = D.sc >= 0 ? HR.key(r[D.sc]) : '';
      if (supFilter && sk !== supFilter) continue;
      if (!term) {
        hits.push(i);
        if (hits.length >= 25) break;
        continue;
      }
      const hay = [
        D.fn >= 0 ? r[D.fn] : '',
        D.fe >= 0 ? r[D.fe] : '',
        D.fa >= 0 ? r[D.fa] : '',
        D.fu >= 0 ? r[D.fu] : '',
        D.fc >= 0 ? r[D.fc] : '',
        D.ba >= 0 ? r[D.ba] : '',
        HR.lab(sk)
      ].map((x) => String(x ?? '')).join(' ').toUpperCase();

      if (hay.includes(term)) {
        hits.push(i);
        if (hits.length >= 25) break;
      }
    }
    return hits;
  }

  function renderAutocomplete(open) {
    const ac = $('#e360-ac');
    if (!ac) return;
    if (!open || !HR.D) {
      ac.hidden = true;
      return;
    }
    const q = $('#e360-q')?.value || '';
    const hits = getMatches(q);
    if (!hits.length) {
      ac.innerHTML = '<div class="e360-ac-item"><span class="mu">No matching employee found.</span></div>';
      ac.hidden = false;
      return;
    }
    const D = HR.D;
    ac.innerHTML = hits.map((idx, pos) => {
      const r = D.rows[idx];
      const nm = D.fn >= 0 ? String(r[D.fn] ?? '').trim() : 'Employee';
      const ep = D.fe >= 0 ? String(r[D.fe] ?? '').trim() : '-';
      const sup = HR.lab(D.sc >= 0 ? HR.key(r[D.sc]) : '');
      const tr = D.tc >= 0 ? String(r[D.tc] ?? '').trim() : '';
      return `<button type="button" class="e360-ac-item ${pos === AC_IDX ? 'active' : ''}" data-e360-pick="${idx}">
        <span><b>${HR.E(nm)}</b> <span class="mu">(${HR.E(ep)})</span></span>
        <small>${HR.E(tr ? `${tr} · ${sup}` : sup)}</small>
      </button>`;
    }).join('');
    ac.hidden = false;
  }

  function renderEmptyState() {
    const host = $('#e360-profile');
    if (!host) return;
    if (!HR.D) {
      host.innerHTML = `
        <section class="cd" style="text-align:center;padding:32px 20px">
          <h3>Master Sheet Not Loaded Yet</h3>
          <p class="sub" style="max-width:520px;margin:8px auto 16px">Upload your Excel Master Sheet on the Dashboard (or load Sample Demo) to view full Employee 360&deg; profiles. You can already upload Advance / Extra sheets above!</p>
          <a class="bt" href="#home" data-go="home">Go to Dashboard Upload</a>
        </section>`;
      return;
    }

    const D = HR.D;
    const sample = getMatches('').slice(0, 8);
    host.innerHTML = `
      <section class="cd">
        <div class="sh">
          <span class="no"><svg class="i"><use href="#i-sr"/></svg></span>
          <div>
            <h3>Select an Employee to View 360&deg; Profile</h3>
            <p class="sub">${HR.N(D.rows.length)} employees loaded in Master Sheet &middot; ${EXTRA_SHEETS.length} extra sheet(s) linked.</p>
          </div>
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px">
          ${sample.map((idx) => {
            const r = D.rows[idx];
            const nm = D.fn >= 0 ? String(r[D.fn] ?? '').trim() : 'Employee';
            const ep = D.fe >= 0 ? String(r[D.fe] ?? '').trim() : '-';
            return `<button type="button" class="bt o" data-e360-pick="${idx}">${HR.E(nm)} (${HR.E(ep)})</button>`;
          }).join('')}
        </div>
      </section>`;
  }

  function renderProfile() {
    const host = $('#e360-profile');
    if (!host) return;
    const D = HR.D;
    if (!D || SELECTED_IDX < 0 || !D.rows[SELECTED_IDX]) {
      renderEmptyState();
      return;
    }

    const r = D.rows[SELECTED_IDX];
    const g = (i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
    const nm = g(D.fn) || 'Employee';
    const ep = g(D.fe) || '-';
    const sup = HR.lab(D.sc >= 0 ? HR.key(r[D.sc]) : '');
    const tr = g(D.tc) || '-';
    const wo = g(D.fw) || '-';
    const age = HR.calcAge ? HR.calcAge(g(D.fdb)) : '';
    const exited = HR.isExitedRow ? HR.isExitedRow(r, D) : false;

    const isSup = HR.getRole && HR.getRole() === 'supervisor';
    const mask = isSup || $('#e360-mask')?.checked;

    const empInfo = {
      ep,
      name: nm,
      aadhaar: g(D.fa),
      uan: g(D.fu),
      mobile: g(D.fc)
    };

    const checks = [
      ['Aadhaar (12d)', /^\d{12}$/.test(digits(empInfo.aadhaar))],
      ['UAN (12d)', /^\d{12}$/.test(digits(empInfo.uan))],
      ['Contact', digits(empInfo.mobile).length >= 10],
      ['Bank A/C', /^\d{9,18}$/.test(digits(g(D.ba)))],
      ['IFSC Valid', /^[A-Z]{4}0[A-Z0-9]{6}$/.test(g(D.bf).toUpperCase().replace(/[^A-Z0-9]/g, ''))],
      ['Gate Pass', HR.isValidGatePass ? HR.isValidGatePass(g(D.fg_st)) : false],
      ['Work Order', !!wo && wo !== '-']
    ];
    const passedChecks = checks.filter((c) => c[1]).length;

    const { advances, customGroups } = matchExtraRows(empInfo);
    const totalAdvance = HR.r2(advances.reduce((s, a) => s + a.amount, 0));
    const att = collectAttendance(r, empInfo);
    const payList = collectPayroll(r, att.months);
    const joinRec = collectJoining(empInfo);
    const latestPay = payList[0] || null;

    const initials = nm.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'E';
    const kv = (lbl, val) => `<tr><td style="width:42%;color:var(--mu)">${HR.E(lbl)}</td><td><b>${HR.E(val || '-')}</b></td></tr>`;

    // Track standard indices so we also display any extra Master Sheet columns
    const stdCols = new Set([D.fe, D.fn, D.ff, D.fdb, D.fa, D.fu, D.fc, D.tc, D.fo, D.sc, D.fw, D.bp, D.ba, D.bf, D.bn, D.fg_st, D.ac, D.fr, D.es, D.dr, D.gp_iss, D.gp_exp].filter((i) => i >= 0));
    const extraMasterCols = D.headers.map((h, i) => ({ h, i, v: g(i) })).filter((x) => !stdCols.has(x.i) && x.v !== '');

    const showMaster = ACTIVE_TAB === 'all' || ACTIVE_TAB === 'master';
    const showAdv = ACTIVE_TAB === 'all' || ACTIVE_TAB === 'advance';
    const showAtt = ACTIVE_TAB === 'all' || ACTIVE_TAB === 'attendance';
    const showPay = ACTIVE_TAB === 'all' || ACTIVE_TAB === 'payroll';

    host.innerHTML = `
      <section class="cd">
        <div class="e360-hero">
          <div class="e360-id-left">
            <div class="e360-avatar">${HR.E(initials)}</div>
            <div>
              <div class="row" style="gap:8px;align-items:center">
                <h2 style="margin:0">${HR.E(nm)}</h2>
                <span class="pl ${exited ? 'no' : 'ok'}">${exited ? 'Exited (' + HR.E(g(D.fr)) + ')' : 'Active'}</span>
              </div>
              <p class="sub" style="margin:4px 0 0">EP: <b>${HR.E(ep)}</b> &middot; ${HR.E(tr)} &middot; ${HR.E(sup)} &middot; WO: ${HR.E(wo)}</p>
            </div>
          </div>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button type="button" class="bt" id="e360-pdf">Export 360&deg; PDF</button>
            <button type="button" class="bt o" id="e360-ps" ${isSup ? 'hidden' : ''}>Open in Payslip</button>
            <button type="button" class="bt o" id="e360-bk" ${isSup ? 'hidden' : ''}>Verify Bank</button>
          </div>
        </div>

        <div class="tb" style="margin-top:12px">
          ${checks.map(([lbl, ok]) => `<span class="pl ${ok ? 'ok' : 'no'}">${ok ? '\u2713 ' : '\u2717 '}${lbl}</span>`).join('')}
        </div>

        <div class="e360-kpis">
          <div class="e360-kpi">
            <small>Total Advance Taken</small>
            <strong>${HR.RS(totalAdvance)}</strong>
            <span>${HR.N(advances.length)} transaction(s)</span>
          </div>
          <div class="e360-kpi">
            <small>Attendance Recorded</small>
            <strong>${HR.N(att.totalP)} P / ${HR.N(att.totalA)} A</strong>
            <span>${HR.N(att.totalHD)} HD &middot; ${att.totalOT} OT hrs</span>
          </div>
          <div class="e360-kpi">
            <small>${latestPay ? `Latest Net Pay (${latestPay.ym})` : 'Daily Rate'}</small>
            <strong>${isSup ? 'Restricted' : (latestPay ? HR.RS(latestPay.net) : (g(D.dr) ? HR.RS(parseAmount(g(D.dr))) : '-'))}</strong>
            <span>${latestPay ? `${latestPay.paidDays} paid days` : 'From Master / Payroll'}</span>
          </div>
          <div class="e360-kpi">
            <small>Compliance Score</small>
            <strong>${passedChecks} / ${checks.length}</strong>
            <span>${customGroups.length ? `+ ${customGroups.length} custom sheet(s)` : 'Master Sheet linked'}</span>
          </div>
        </div>

        <div class="e360-tabs" role="tablist">
          <button type="button" class="e360-tab ${ACTIVE_TAB === 'all' ? 'on' : ''}" data-e360-tab="all">All-in-One 360&deg;</button>
          <button type="button" class="e360-tab ${ACTIVE_TAB === 'advance' ? 'on' : ''}" data-e360-tab="advance">Advances &amp; Extra Sheets (${advances.length})</button>
          <button type="button" class="e360-tab ${ACTIVE_TAB === 'master' ? 'on' : ''}" data-e360-tab="master">Master Sheet</button>
          <button type="button" class="e360-tab ${ACTIVE_TAB === 'attendance' ? 'on' : ''}" data-e360-tab="attendance">Attendance (${att.daily.length})</button>
          <button type="button" class="e360-tab ${ACTIVE_TAB === 'payroll' ? 'on' : ''}" data-e360-tab="payroll">Payroll (${payList.length})</button>
        </div>
      </section>

      ${showAdv ? `
      <section class="cd">
        <div class="sh">
          <span class="no"><svg class="i"><use href="#i-rs"/></svg></span>
          <div style="flex:1">
            <h3>Advance History &amp; Extra Sheet Records</h3>
            <p class="sub">Automatically matched from uploaded Advance &amp; Custom sheets by EP, Name, Aadhaar, UAN, or Mobile.</p>
          </div>
          <strong class="e360-amt">Total Advance: ${HR.RS(totalAdvance)}</strong>
        </div>
        ${advances.length ? `
          <div class="tw">
            <table>
              <thead><tr><th>Date</th><th>Amount</th><th>Remarks / Mode</th><th>Source Sheet</th></tr></thead>
              <tbody>
                ${advances.map((a) => `
                  <tr>
                    <td><b>${HR.E(a.date)}</b></td>
                    <td class="e360-amt">${HR.RS(a.amount)}</td>
                    <td>${HR.E(a.remarks || '-')}</td>
                    <td><span class="pl">${HR.E(a.sheetTitle)}</span></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>` : `<p class="mu">No advance records found for ${HR.E(nm)} in uploaded Advance sheets. ${EXTRA_SHEETS.length ? '' : 'Use "+ Upload Advance / Extra Sheet" above to upload an Advance sheet.'}</p>`}

        ${customGroups.map(({ sheet, rows }) => `
          <div style="margin-top:16px">
            <strong>${HR.E(sheet.title)} (${rows.length} matching row${rows.length > 1 ? 's' : ''})</strong>
            <div class="tw" style="margin-top:6px">
              <table>
                <thead><tr>${sheet.headers.map((h) => `<th>${HR.E(h)}</th>`).join('')}</tr></thead>
                <tbody>${rows.map((row) => `<tr>${row.map((c) => `<td>${HR.E(c ?? '')}</td>`).join('')}</tr>`).join('')}</tbody>
              </table>
            </div>
          </div>`).join('')}
      </section>` : ''}

      ${showMaster ? `
      <section class="cd">
        <div class="sh">
          <span class="no"><svg class="i"><use href="#i-us"/></svg></span>
          <div><h3>Master Sheet &amp; Onboarding Details</h3><p class="sub">Complete record from ${HR.E(D.name || 'Master Sheet')}.</p></div>
        </div>
        <div class="e360-grid">
          <div class="pn">
            <strong>Identity &amp; Deployment</strong>
            <table style="margin-top:8px"><tbody>
              ${kv('EP Number', ep)}
              ${kv('Full Name', nm)}
              ${kv('Father Name', g(D.ff))}
              ${kv('Date of Birth', g(D.fdb) + (age ? ` (Age ${age} yrs)` : ''))}
              ${kv('Contact No', g(D.fc))}
              ${kv('Designation / Trade', tr)}
              ${kv('Supplier / Vendor', sup)}
              ${kv('Work Order', wo)}
              ${kv('Date of Joining', g(D.fo))}
              ${kv('Remarks / Exit', g(D.fr))}
            </tbody></table>
          </div>
          <div class="pn">
            <strong>KYC, Bank &amp; Statutory</strong>
            <table style="margin-top:8px"><tbody>
              ${kv('Aadhaar No', mask ? HR.maskAadhaar(g(D.fa)) : g(D.fa))}
              ${kv('UAN No', mask && g(D.fu) ? 'XXXXXXXX' + g(D.fu).slice(-4) : g(D.fu))}
              ${kv('ESIC No', g(D.es))}
              ${kv('Bank Beneficiary', mask ? '(Masked)' : g(D.bp))}
              ${kv('Bank Account No', mask ? HR.maskBank(g(D.ba)) : g(D.ba))}
              ${kv('IFSC Code', mask ? '(Masked)' : g(D.bf))}
              ${kv('Bank Name', g(D.bn))}
              ${kv('Account Check', g(D.ac))}
              ${kv('Gate Pass Status', g(D.fg_st))}
              ${kv('Gate Pass Issue / Exp', [g(D.gp_iss), g(D.gp_exp)].filter(Boolean).join(' to '))}
              ${kv('Daily Rate', isSup || mask ? '(Masked)' : g(D.dr))}
            </tbody></table>
          </div>
        </div>
        ${extraMasterCols.length ? `
          <div class="pn" style="margin-top:14px">
            <strong>Additional Master Sheet Columns</strong>
            <table style="margin-top:8px"><tbody>
              ${extraMasterCols.map((x) => kv(x.h, x.v)).join('')}
            </tbody></table>
          </div>` : ''}
        ${joinRec ? `
          <div class="pn" style="margin-top:14px">
            <strong>Joining Register Match</strong>
            <table style="margin-top:8px"><tbody>
              ${kv('Joining Date', joinRec.doj || '-')}
              ${kv('Gate Pass No', joinRec.gpNo || '-')}
              ${kv('Safety Induction', joinRec.safety || '-')}
              ${kv('Medical Status', joinRec.medical || '-')}
            </tbody></table>
          </div>` : ''}
      </section>` : ''}

      ${showAtt ? `
      <section class="cd">
        <div class="sh">
          <span class="no"><svg class="i"><use href="#i-cal"/></svg></span>
          <div><h3>Attendance Summary &amp; Daily Log</h3><p class="sub">Month-wise attendance and recent daily marks from Attendance Register.</p></div>
        </div>
        ${att.months.length ? `
          <div class="tw" style="margin-bottom:12px">
            <table>
              <thead><tr><th>Month</th><th>Present</th><th>Absent</th><th>Half-Day</th><th>Leave</th><th>WO</th><th>OT Hours</th></tr></thead>
              <tbody>
                ${att.months.map((m) => `<tr><td><b>${HR.E(m.ym)}</b></td><td>${m.P}</td><td>${m.A}</td><td>${m.HD}</td><td>${m.L}</td><td>${m.WO}</td><td>${m.OT}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
          <details>
            <summary style="cursor:pointer;font-weight:600;font-size:13px">View Recent Daily Marks (${Math.min(30, att.daily.length)} of ${att.daily.length})</summary>
            <div class="tw" style="margin-top:8px">
              <table>
                <thead><tr><th>Date</th><th>Status</th><th>OT Hrs</th><th>Remarks</th></tr></thead>
                <tbody>${att.daily.slice(0, 30).map((d) => `<tr><td>${HR.E(d.date)}</td><td><b>${HR.E(d.status)}</b></td><td>${d.ot}</td><td>${HR.E(d.rem || '-')}</td></tr>`).join('')}</tbody>
              </table>
            </div>
          </details>` : '<p class="mu">No attendance records marked yet for this employee.</p>'}
      </section>` : ''}

      ${showPay ? `
      <section class="cd">
        <div class="sh">
          <span class="no"><svg class="i"><use href="#i-cc"/></svg></span>
          <div><h3>Payroll &amp; Payslip Summary</h3><p class="sub">Calculated and locked monthly payroll snapshots.</p></div>
        </div>
        ${isSup ? '<p class="mu">Payroll figures are restricted in Supervisor Role View.</p>' : (payList.length ? `
          <div class="tw">
            <table>
              <thead><tr><th>Month</th><th>Paid Days</th><th>Rate</th><th>Gross</th><th>Deductions</th><th>Net Pay</th><th>Status / UTR</th></tr></thead>
              <tbody>
                ${payList.map((p) => `
                  <tr>
                    <td><b>${HR.E(p.ym)}</b></td>
                    <td>${p.paidDays}</td>
                    <td>${HR.RS(p.rate)}</td>
                    <td>${HR.RS(p.gross)}</td>
                    <td>${HR.RS(p.ded || 0)}</td>
                    <td><b>${HR.RS(p.net)}</b></td>
                    <td>${p.locked ? '<span class="pl ok">Locked</span>' : '<span class="pl">Live</span>'} ${p.utr ? HR.E(p.utr) : ''}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>` : '<p class="mu">No payroll records found for this employee yet.</p>')}
      </section>` : ''}
    `;

    host.querySelectorAll('[data-e360-tab]').forEach((btn) => {
      btn.onclick = () => {
        ACTIVE_TAB = btn.dataset.e360Tab;
        renderProfile();
      };
    });

    const psBtn = $('#e360-ps');
    if (psBtn) {
      psBtn.onclick = () => {
        HR.payslip?.prefillEmployee?.(HR.key(D.sc >= 0 ? r[D.sc] : ''), r);
        w.location.hash = 'payslip';
      };
    }
    const bkBtn = $('#e360-bk');
    if (bkBtn) {
      bkBtn.onclick = () => {
        w.location.hash = 'bank';
        HR.bank?.prefill?.(g(D.ba), g(D.bf));
      };
    }
    const pdfBtn = $('#e360-pdf');
    if (pdfBtn) {
      pdfBtn.onclick = () => exportProfilePdf(r, D, nm, ep, advances, totalAdvance, att, payList, mask);
    }
  }

  function exportProfilePdf(r, D, nm, ep, advances, totalAdvance, att, payList, maskPdf) {
    HR.xo('#e360-msg', `Profile360_${HR.slug(nm)}_${HR.slug(ep)}.pdf`, async () => {
      const d = new w.jspdf.jsPDF();
      d.setFont('helvetica', 'bold');
      d.setFontSize(14);
      d.text(HR.CO?.n || 'Employee Profile 360', 105, 14, { align: 'center' });
      d.setFontSize(10);
      d.setFont('helvetica', 'normal');
      d.text(`${nm} (EP: ${ep}) | Total Advance: Rs ${HR.N(totalAdvance)} | Attendance: ${att.totalP}P / ${att.totalA}A`, 105, 21, { align: 'center' });

      const masterRows = D.headers.map((h, i) => {
        const val = String(r[i] ?? '');
        if (!maskPdf) return [h, val];
        if (i === D.fa) return [h, HR.maskAadhaar(val)];
        if (i === D.ba) return [h, HR.maskBank(val)];
        if (i === D.fu && val) return [h, 'XXXXXXXX' + val.slice(-4)];
        if (i === D.bf || i === D.bn || i === D.bp || i === D.dr) return [h, val ? '(Masked PII)' : ''];
        return [h, val];
      });

      d.autoTable({
        startY: 26,
        theme: 'grid',
        head: [['Master Sheet Field', 'Value']],
        body: masterRows,
        styles: { fontSize: 8.5, cellPadding: 2 },
        columnStyles: { 0: { cellWidth: 62, fontStyle: 'bold' } }
      });

      if (advances.length) {
        d.autoTable({
          startY: d.lastAutoTable.finalY + 8,
          theme: 'grid',
          head: [['Advance Date', 'Amount (Rs)', 'Remarks', 'Source Sheet']],
          body: [
            ...advances.map((a) => [a.date, HR.N(a.amount), a.remarks || '-', a.sheetTitle]),
            ['TOTAL ADVANCE', HR.N(totalAdvance), '', '']
          ],
          styles: { fontSize: 8.5, cellPadding: 2 }
        });
      }

      if (payList.length && !(HR.getRole && HR.getRole() === 'supervisor')) {
        d.autoTable({
          startY: d.lastAutoTable.finalY + 8,
          theme: 'grid',
          head: [['Month', 'Paid Days', 'Gross', 'Net Pay', 'Status']],
          body: payList.map((p) => [p.ym, p.paidDays, HR.N(p.gross), HR.N(p.net), p.locked ? 'Locked' : 'Live']),
          styles: { fontSize: 8.5, cellPadding: 2 }
        });
      }

      return d.output('blob');
    });
  }

  function selectEmployee(idx) {
    SELECTED_IDX = idx;
    const D = HR.D;
    if (D && D.rows[idx] && $('#e360-q')) {
      const nm = D.fn >= 0 ? String(D.rows[idx][D.fn] ?? '').trim() : '';
      const ep = D.fe >= 0 ? String(D.rows[idx][D.fe] ?? '').trim() : '';
      $('#e360-q').value = ep ? `${nm} (${ep})` : nm;
    }
    renderAutocomplete(false);
    renderProfile();
  }

  function init() {
    loadSheets().then(() => {
      renderSheetsList();
      if (SELECTED_IDX >= 0) renderProfile();
    });

    const upBtn = $('#e360-up-btn');
    const fileInp = $('#e360-file');
    if (upBtn && fileInp) {
      upBtn.onclick = () => fileInp.click();
      fileInp.onchange = (e) => {
        const f = e.target.files?.[0];
        if (f) handleFileUpload(f);
        e.target.value = '';
      };
    }

    $('#e360-sheets-toggle')?.addEventListener('click', () => {
      const p = $('#e360-sheets-panel');
      if (p) {
        p.hidden = !p.hidden;
        if (!p.hidden) renderSheetsList();
      }
    });
    $('#e360-sheets-close')?.addEventListener('click', () => {
      if ($('#e360-sheets-panel')) $('#e360-sheets-panel').hidden = true;
    });

    const qInp = $('#e360-q');
    if (qInp) {
      qInp.onfocus = () => { AC_IDX = -1; renderAutocomplete(true); };
      qInp.oninput = () => { AC_IDX = -1; renderAutocomplete(true); };
      qInp.onkeydown = (e) => {
        const items = HR.$$('.e360-ac-item[data-e360-pick]');
        if (!items.length) return;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          AC_IDX = (AC_IDX + 1) % items.length;
          renderAutocomplete(true);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          AC_IDX = (AC_IDX - 1 + items.length) % items.length;
          renderAutocomplete(true);
        } else if (e.key === 'Enter' && AC_IDX >= 0 && items[AC_IDX]) {
          e.preventDefault();
          selectEmployee(+items[AC_IDX].dataset.e360Pick);
        } else if (e.key === 'Escape') {
          renderAutocomplete(false);
        }
      };
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.e360-search-wrap')) renderAutocomplete(false);
      const pick = e.target.closest('[data-e360-pick]');
      if (pick) selectEmployee(+pick.dataset.e360Pick);
    });

    $('#e360-sup')?.addEventListener('change', () => renderAutocomplete(true));
    $('#e360-mask')?.addEventListener('change', () => { if (SELECTED_IDX >= 0) renderProfile(); });
  }

  function refresh() {
    populateSuppliers();
    updateSheetCountBadge();
    renderSheetsList();
    renderProfile();
  }

  HR.employee360 = {
    init,
    refresh,
    openEmployee: (idx) => {
      SELECTED_IDX = idx;
      ACTIVE_TAB = 'all';
      refresh();
    }
  };
})(window);
