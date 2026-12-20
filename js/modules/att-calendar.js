(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  const LS_KEY = 'att-cal-sheets-v1';
  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const CODE_META = {
    P: { label: 'Present', cls: 'p' },
    'H/D': { label: 'Half Day', cls: 'hd' },
    HD: { label: 'Half Day', cls: 'hd' },
    AB: { label: 'Absent', cls: 'ab' },
    A: { label: 'Absent', cls: 'ab' },
    'W/OFF': { label: 'Weekoff', cls: 'wo' },
    WO: { label: 'Weekoff', cls: 'wo' },
    'C/OFF': { label: 'Comp Off', cls: 'wo' },
    L: { label: 'Leave', cls: 'lv' },
    'P/H': { label: 'Paid Holiday', cls: 'ph' },
    PP: { label: 'Nat. Holiday', cls: 'ph' },
    F: { label: 'Only for Fooding', cls: 'fd' }
  };

  let STORE = loadStore();
  let ACTIVE_FILTER = 'all';
  let SELECTED_KEY = '';
  let KB_IDX = -1;
  let BOUND = false;

  function loadStore() {
    const raw = HR.loadLS(LS_KEY, { months: {} });
    if (!raw || typeof raw !== 'object' || !raw.months || typeof raw.months !== 'object') {
      return { months: {} };
    }
    return raw;
  }

  function saveStore() {
    HR.saveLS(LS_KEY, STORE, '#ac-msg');
  }

  function normStr(v) {
    return String(v ?? '').replace(/\s+/g, ' ').trim();
  }

  function normEp(v) {
    return normStr(v).toUpperCase();
  }

  function fmtExcelDate(v) {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'number' && v > 20000 && v < 80000) {
      const utc = Math.round((v - 25569) * 86400 * 1000);
      const d = new Date(utc);
      if (!isNaN(d.getTime())) {
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const mm = SHORT_MONTHS[d.getUTCMonth()];
        const yy = d.getUTCFullYear();
        return `${dd}-${mm}-${yy}`;
      }
    }
    return normStr(v);
  }

  function detectMonthYear(rows, dayStart = 8) {
    let monthIdx = -1;
    let year = new Date().getFullYear();

    // Check Row 11: ["For the Month", ..., "November", 2026]
    for (let r = 0; r < Math.min(16, rows.length); r++) {
      const row = rows[r] || [];
      const joined = row.map((x) => normStr(x)).filter(Boolean).join(' ');
      if (/for the month/i.test(joined)) {
        for (const cell of row) {
          const s = normStr(cell).toLowerCase();
          const m = MONTH_NAMES.findIndex((mn) => mn.toLowerCase() === s);
          if (m >= 0) monthIdx = m;
          const y = Number(cell);
          if (y >= 2000 && y <= 2100) year = y;
        }
      }
      // Check "Attendance for the Period from 01-Nov-26 to 30-Nov-26"
      const pm = joined.match(/from\s+\d{1,2}-([A-Za-z]{3})-(\d{2,4})/i);
      if (pm && monthIdx < 0) {
        const m = SHORT_MONTHS.findIndex((sm) => sm.toLowerCase() === pm[1].toLowerCase());
        if (m >= 0) monthIdx = m;
        const y = Number(pm[2]);
        if (!isNaN(y)) year = y < 100 ? 2000 + y : y;
      }
    }

    // Fallback: check header row month label at dayStart (col 14 in new format, col 8 in old)
    if (monthIdx < 0) {
      const checkCols = dayStart !== 8 ? [dayStart, 8] : [8];
      for (let r = 10; r < Math.min(18, rows.length) && monthIdx < 0; r++) {
        for (const c of checkCols) {
          const s = normStr((rows[r] || [])[c]).toLowerCase();
          const m = MONTH_NAMES.findIndex((mn) => mn.toLowerCase() === s);
          if (m >= 0) {
            monthIdx = m;
            break;
          }
        }
      }
    }

    if (monthIdx < 0) monthIdx = new Date().getMonth();
    const monthKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    return {
      monthKey,
      monthIdx,
      monthName: MONTH_NAMES[monthIdx],
      year,
      daysInMonth
    };
  }

  function buildWagesLookup(wb) {
    const map = new Map();
    const wagesSheetName = wb.SheetNames.find((n) => /wages\s*sheet/i.test(n.trim()));
    if (!wagesSheetName) return map;

    const ws = wb.Sheets[wagesSheetName];
    if (!ws) return map;
    const rows = w.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

    let hdrIdx = -1;
    for (let r = 0; r < Math.min(20, rows.length); r++) {
      const row = rows[r] || [];
      if (row.some((c) => /ep\s*number/i.test(normStr(c)))) {
        hdrIdx = r;
        break;
      }
    }
    if (hdrIdx < 0) return map;

    const hdr = rows[hdrIdx] || [];
    const colOf = (rx, def = -1) => {
      const idx = hdr.findIndex((c) => rx.test(normStr(c)));
      return idx >= 0 ? idx : def;
    };

    const epCol = colOf(/ep\s*number/i, -1);
    if (epCol < 0) return map;
    const supCol = colOf(/sd\s*sup+lier|sup+lier/i, -1);
    const dojCol = colOf(/date\s*of\s*joining/i, -1);
    const uanCol = colOf(/uan\s*no/i, -1);
    const desigCol = colOf(/designation/i, -1);

    for (let r = hdrIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const ep = normEp(row[epCol]);
      if (!ep) continue;
      map.set(ep, {
        sup: supCol >= 0 ? normStr(row[supCol]) : '',
        doj: dojCol >= 0 ? fmtExcelDate(row[dojCol]) : '',
        uan: uanCol >= 0 ? normStr(row[uanCol]) : '',
        desig: desigCol >= 0 ? normStr(row[desigCol]) : ''
      });
    }
    return map;
  }

  function findHeaderInfo(rows) {
    let hdrIdx = -1;
    for (let r = 8; r < Math.min(25, rows.length); r++) {
      const row = rows[r] || [];
      const hasEp = row.some((c) => /ep\s*number/i.test(normStr(c)));
      const hasName = row.some((c) => /employee.*name|name\s*of\s*workman/i.test(normStr(c)));
      if (hasEp && hasName) {
        hdrIdx = r;
        break;
      }
    }
    if (hdrIdx < 0) return null;

    const hdr = rows[hdrIdx] || [];
    const colOf = (rx, def = -1) => {
      const idx = hdr.findIndex((c) => rx.test(normStr(c)));
      return idx >= 0 ? idx : def;
    };

    const epCol = colOf(/ep\s*number/i, 1);
    const uanCol = colOf(/uan\s*no/i, 2);
    const workmanNameCol = colOf(/name\s*of\s*workman/i, -1);
    const fullNameCol = colOf(/employee.*full\s*name|employee.*name/i, 3);
    const nameCol = workmanNameCol >= 0 ? workmanNameCol : fullNameCol;
    const rowTypeCol = colOf(/attendance\s*\/\s*overtime|overtime\s*hours/i, 4);
    const desigCol = colOf(/designation/i, 5);
    // Do NOT default supCol to 6 — in the new format col 6 is Date of Birth
    const supCol = colOf(/sup+lier/i, -1);
    const dojCol = colOf(/date\s*of\s*joining/i, -1);

    // Day columns start at first numeric '01' in hdrIdx + 1 (col 14 in new format, col 8 in old)
    let dayStart = 8;
    const dayRow = rows[hdrIdx + 1] || [];
    const d1 = dayRow.findIndex((c) => normStr(c) === '01' || normStr(c) === '1');
    if (d1 >= 0) dayStart = d1;

    const remarkCol = colOf(/remark/i, dayStart + 41);
    return {
      hdrIdx,
      epCol,
      uanCol,
      nameCol,
      workmanNameCol,
      fullNameCol,
      rowTypeCol,
      desigCol,
      supCol,
      dojCol,
      dayStart,
      presentCol: colOf(/present\s*&?\s*half/i, dayStart + 31),
      woffCol: colOf(/w\/?off\s*&?\s*c\/?off/i, dayStart + 32),
      phCol: colOf(/paid\s*holiday/i, dayStart + 33),
      leaveCol: colOf(/leave\s*days/i, dayStart + 34),
      absentCol: colOf(/^absent$/i, dayStart + 35),
      paidCol: colOf(/total\s*paid\s*days?/i, dayStart + 36),
      nhCol: colOf(/national\s*holiday/i, dayStart + 37),
      otCol: colOf(/^(total\s*)?over\s*time$/i, dayStart + 38),
      mobileCol: colOf(/mobile/i, dayStart + 39),
      emailCol: colOf(/email/i, dayStart + 40),
      remarkCol
    };
  }

  function parseWorkbook(wb, fileName) {
    if (!wb || !wb.SheetNames || !wb.SheetNames.length) {
      throw new Error(`No sheets found in ${fileName}`);
    }
    const sheetName = wb.SheetNames.find((n) => /^attendance$/i.test(n.trim())) || wb.SheetNames[0];
    const ws = wb.Sheets[sheetName];
    const rows = w.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    const info = findHeaderInfo(rows);
    if (!info) {
      throw new Error(`Could not find Form XVI Attendance headers (EP Number / Employee's full name / Name of Workman) in "${fileName}" (${sheetName}).`);
    }

    const meta = detectMonthYear(rows, info.dayStart);
    const wagesLookup = buildWagesLookup(wb);
    const tailStart = Math.max(info.remarkCol + 1, info.dayStart + meta.daysInMonth + 10);
    const employees = [];
    let emptyStreak = 0;

    for (let r = info.hdrIdx + 2; r < rows.length; r++) {
      const row = rows[r] || [];
      const rowType = info.rowTypeCol >= 0 ? normStr(row[info.rowTypeCol]) : '';
      const ep = normEp(row[info.epCol]);
      const name = normStr(row[info.nameCol]) || (info.fullNameCol >= 0 ? normStr(row[info.fullNameCol]) : '');

      if (!ep && !name) {
        if (!rowType) {
          emptyStreak++;
          if (emptyStreak > 200) break;
        } else {
          emptyStreak = 0;
        }
        continue;
      }
      emptyStreak = 0;
      if (rowType && !/^attendance$/i.test(rowType)) continue;

      const days = {};
      let activeDays = 0;
      let inlineF = 0;
      for (let d = 1; d <= meta.daysInMonth; d++) {
        const val = normStr(row[info.dayStart + d - 1]).toUpperCase();
        if (val) {
          days[d] = val;
          activeDays++;
          if (val === 'F') inlineF++;
        }
      }

      // Check next row for Overtime Hours
      const otDays = {};
      let otTotalFromDays = 0;
      const nextRow = rows[r + 1] || [];
      if (info.rowTypeCol >= 0 && /overtime/i.test(normStr(nextRow[info.rowTypeCol]))) {
        for (let d = 1; d <= meta.daysInMonth; d++) {
          const rawOt = nextRow[info.dayStart + d - 1];
          const num = Number(rawOt);
          if (rawOt !== '' && !isNaN(num) && num > 0) {
            otDays[d] = num;
            otTotalFromDays += num;
          }
        }
      }

      // Trailing "F" columns at the end (after Remark) = Only for Fooding
      let tailF = 0;
      for (let c = tailStart; c < row.length; c++) {
        const v = normStr(row[c]).toUpperCase();
        if (v === 'F') tailF++;
      }

      const foodingOnly = tailF + inlineF;
      const numVal = (col) => {
        if (col < 0) return 0;
        const n = Number(row[col]);
        return isNaN(n) ? 0 : n;
      };

      // Enrich missing fields (like SD Supplier in the new format) from WAGES SHEET tab
      const wExtra = ep ? wagesLookup.get(ep) : null;
      const sup = (info.supCol >= 0 ? normStr(row[info.supCol]) : '') || wExtra?.sup || '';
      const uan = normStr(row[info.uanCol]) || wExtra?.uan || '';
      const desig = normStr(row[info.desigCol]) || wExtra?.desig || '';
      const doj = (info.dojCol >= 0 ? fmtExcelDate(row[info.dojCol]) : '') || wExtra?.doj || '';

      // Compute summary directly from daily marks as fallback when Excel formula cache is 0/broken
      const calc = { p: 0, wo: 0, ph: 0, lv: 0, ab: 0, nh: 0 };
      if (activeDays > 0) {
        Object.values(days).forEach((code) => {
          if (code === 'P') calc.p += 1;
          else if (code === 'H/D' || code === 'HD') calc.p += 0.5;
          else if (code === 'PP') { calc.p += 1; calc.nh += 1; }
          else if (code === 'W/OFF' || code === 'WO' || code === 'C/OFF') calc.wo += 1;
          else if (code === 'P/H') calc.ph += 1;
          else if (code === 'L') calc.lv += 1;
          else if (code === 'AB' || code === 'A') calc.ab += 1;
        });
      }

      const p = numVal(info.presentCol) || calc.p;
      const wo = numVal(info.woffCol) || calc.wo;
      const ph = numVal(info.phCol) || calc.ph;
      const lv = numVal(info.leaveCol) || calc.lv;
      const ab = numVal(info.absentCol) || calc.ab;
      const nh = numVal(info.nhCol) || calc.nh;
      const paid = numVal(info.paidCol) || (p + wo + ph + lv);
      const ot = numVal(info.otCol) || otTotalFromDays;

      const rec = {
        ep,
        uan,
        name,
        desig,
        sup,
        doj,
        mob: info.mobileCol >= 0 ? normStr(row[info.mobileCol]) : '',
        rem: info.remarkCol >= 0 ? normStr(row[info.remarkCol]) : '',
        days,
        ot: otDays,
        f: foodingOnly,
        sum: { p, wo, ph, lv, ab, paid, nh, ot }
      };

      employees.push(rec);
    }

    return {
      monthKey: meta.monthKey,
      monthIdx: meta.monthIdx,
      monthName: meta.monthName,
      year: meta.year,
      daysInMonth: meta.daysInMonth,
      fileName,
      uploadedAt: new Date().toISOString(),
      totalCount: employees.length,
      activeCount: employees.filter((e) => Object.keys(e.days).length > 0 || e.f > 0 || e.sum.ot > 0).length,
      foodingCount: employees.filter((e) => e.f > 0).length,
      employees
    };
  }

  function buildUnifiedIndex() {
    const map = new Map();
    const monthKeys = Object.keys(STORE.months).sort();
    for (const mk of monthKeys) {
      const m = STORE.months[mk];
      for (const emp of m.employees || []) {
        const key = emp.ep || `NAME:${emp.name.toUpperCase()}`;
        if (!map.has(key)) {
          map.set(key, {
            key,
            ep: emp.ep,
            uan: emp.uan,
            name: emp.name,
            desig: emp.desig,
            sup: emp.sup,
            doj: emp.doj,
            mob: emp.mob,
            byMonth: {},
            hasAtt: false,
            hasFooding: false,
            hasOt: false,
            totalPresent: 0,
            totalPaid: 0,
            totalOt: 0,
            totalFooding: 0
          });
        }
        const entry = map.get(key);
        if (!entry.uan && emp.uan) entry.uan = emp.uan;
        if (!entry.desig && emp.desig) entry.desig = emp.desig;
        if (!entry.sup && emp.sup) entry.sup = emp.sup;
        if (!entry.doj && emp.doj) entry.doj = emp.doj;
        if (!entry.mob && emp.mob) entry.mob = emp.mob;

        entry.byMonth[mk] = emp;
        if (Object.keys(emp.days).length > 0 || emp.sum.p > 0) entry.hasAtt = true;
        if (emp.f > 0) entry.hasFooding = true;
        if (emp.sum.ot > 0 || Object.keys(emp.ot).length > 0) entry.hasOt = true;
        entry.totalPresent += emp.sum.p || 0;
        entry.totalPaid += emp.sum.paid || 0;
        entry.totalOt += emp.sum.ot || 0;
        entry.totalFooding += emp.f || 0;
      }
    }
    return { monthKeys, list: Array.from(map.values()) };
  }

  function renderMonthsBar() {
    const bar = $('#ac-months-bar');
    const searchCard = $('#ac-search-card');
    const filterSel = $('#ac-filter-sel');
    const clearBtn = $('#ac-clear');
    const emptyBox = $('#ac-empty');
    if (!bar) return;

    const keys = Object.keys(STORE.months).sort();
    if (!keys.length) {
      bar.hidden = true;
      if (searchCard) searchCard.hidden = true;
      if (filterSel) filterSel.hidden = true;
      if (clearBtn) clearBtn.hidden = true;
      if (emptyBox) emptyBox.hidden = false;
      $('#ac-report').hidden = true;
      return;
    }

    bar.hidden = false;
    if (searchCard) searchCard.hidden = false;
    if (filterSel) filterSel.hidden = false;
    if (clearBtn) clearBtn.hidden = false;
    if (emptyBox) emptyBox.hidden = true;

    bar.innerHTML = keys.map((k) => {
      const m = STORE.months[k];
      const shortM = SHORT_MONTHS[m.monthIdx];
      const shortY = String(m.year).slice(-2);
      return `
        <span class="ac-mchip" title="${HR.E(m.monthName)} ${m.year}: ${m.activeCount} active / ${m.totalCount} total">
          <b>${shortM} ${shortY}</b>
          <small>${m.activeCount}</small>
          ${m.foodingCount ? `<small class="ac-f-txt">${m.foodingCount}F</small>` : ''}
          <button type="button" class="ac-m-del" data-delm="${HR.E(k)}" title="Remove ${HR.E(m.monthName)} ${m.year}">&times;</button>
        </span>
      `;
    }).join('');
  }

  function filterList(list, q) {
    let out = list;
    if (ACTIVE_FILTER === 'att') out = out.filter((e) => e.hasAtt);
    else if (ACTIVE_FILTER === 'fooding') out = out.filter((e) => e.hasFooding);
    else if (ACTIVE_FILTER === 'ot') out = out.filter((e) => e.hasOt);

    const needle = normStr(q).toLowerCase();
    if (!needle) {
      // Show active employees first when no query
      return out.slice().sort((a, b) => {
        const scoreA = (a.hasAtt ? 2 : 0) + (a.hasFooding ? 1 : 0);
        const scoreB = (b.hasAtt ? 2 : 0) + (b.hasFooding ? 1 : 0);
        return scoreB - scoreA || a.name.localeCompare(b.name);
      });
    }

    return out
      .filter((e) =>
        e.ep.toLowerCase().includes(needle) ||
        e.name.toLowerCase().includes(needle) ||
        e.sup.toLowerCase().includes(needle) ||
        e.desig.toLowerCase().includes(needle)
      )
      .sort((a, b) => {
        const aExact = a.ep.toLowerCase() === needle || a.name.toLowerCase() === needle ? 2 : 0;
        const bExact = b.ep.toLowerCase() === needle || b.name.toLowerCase() === needle ? 2 : 0;
        if (aExact !== bExact) return bExact - aExact;
        const aStarts = a.ep.toLowerCase().startsWith(needle) || a.name.toLowerCase().startsWith(needle) ? 1 : 0;
        const bStarts = b.ep.toLowerCase().startsWith(needle) || b.name.toLowerCase().startsWith(needle) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;
        return (b.hasAtt ? 1 : 0) - (a.hasAtt ? 1 : 0) || a.name.localeCompare(b.name);
      });
  }

  function positionDropdown() {
    const box = $('#ac-suggest');
    const wrap = $('#ac-search-card');
    if (!box || !wrap || box.hidden) return;
    box.classList.remove('align-right');
    box.style.maxWidth = '';
    const vw = document.documentElement.clientWidth || w.innerWidth;
    const minLeft = vw > 980 ? 244 : 10;
    const maxRight = vw - 10;
    const rect = wrap.getBoundingClientRect();
    if (vw <= 720) {
      box.style.width = `${Math.max(200, rect.width)}px`;
      return;
    }
    const desired = Math.min(360, maxRight - minLeft);
    // Align right if there's plenty of room to the left (without hitting sidebar)
    if (rect.right - desired >= minLeft) {
      box.classList.add('align-right');
      box.style.width = `${desired}px`;
    } else {
      // Otherwise align left and clamp width to remaining viewport space
      box.style.width = `${Math.max(220, Math.min(desired, maxRight - Math.max(rect.left, minLeft)))}px`;
    }
  }

  function renderSuggestions(openDropdown = false) {
    const box = $('#ac-suggest');
    const qInput = $('#ac-q');
    const qClear = $('#ac-q-clear');
    if (!box || !qInput) return;

    const q = qInput.value;
    if (qClear) qClear.hidden = !q;

    const { monthKeys, list } = buildUnifiedIndex();
    if (!list.length || !openDropdown) {
      box.hidden = true;
      return;
    }

    const matches = filterList(list, q);
    const shown = matches.slice(0, 40);

    box.hidden = false;
    positionDropdown();
    if (!shown.length) {
      box.innerHTML = `<div class="ac-empty-sug">No employee matched "<b>${HR.E(q)}</b>". Try another EP Number or Name.</div>`;
      return;
    }

    const headerTxt = q
      ? `Showing ${shown.length} of ${matches.length} matches`
      : `Quick Select (${matches.length} employees — showing top ${shown.length} active first)`;

    KB_IDX = shown.length ? 0 : -1;

    box.innerHTML = `
      <div class="ac-sug-hd"><span>${HR.E(headerTxt)}</span><small class="ac-kb-hint">↑↓ &middot; Enter</small></div>
      <div class="ac-sug-list">
        ${shown.map((e, idx) => {
          const pills = monthKeys.map((mk) => {
            const m = STORE.months[mk];
            const rec = e.byMonth[mk];
            if (!rec) return '';
            const shortM = SHORT_MONTHS[m.monthIdx];
            const parts = [];
            if (rec.sum.p) parts.push(`${rec.sum.p}P`);
            if (rec.sum.ot) parts.push(`${rec.sum.ot}h OT`);
            if (rec.f) parts.push(`${rec.f}F`);
            if (!parts.length) return `<span class="ac-mpill muted">${shortM}: 0</span>`;
            return `<span class="ac-mpill${rec.f ? ' hasf' : ''}">${shortM}: ${parts.join(' · ')}</span>`;
          }).join('');

          return `
            <button type="button" class="ac-sug-item${e.key === SELECTED_KEY ? ' on' : ''}${idx === KB_IDX ? ' kb-active' : ''}" data-ackey="${HR.E(e.key)}" data-acidx="${idx}">
              <div class="ac-sug-left">
                <strong>${HR.E(e.name || 'Unnamed')}</strong>
                <span><code>${HR.E(e.ep || '-')}</code> · ${HR.E(e.desig || '-')} · ${HR.E(e.sup || '-')}</span>
              </div>
              <div class="ac-sug-right">${pills}</div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderMonthCalendarCard(monthMeta, rec) {
    const { year, monthIdx, monthName, daysInMonth } = monthMeta;
    const firstDow = new Date(year, monthIdx, 1).getDay(); // 0=Sun..6=Sat
    const cells = [];

    for (let i = 0; i < firstDow; i++) {
      cells.push('<div class="ac-day blank"></div>');
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const code = rec?.days?.[d] || '';
      const ot = rec?.ot?.[d] || 0;
      const meta = CODE_META[code] || null;
      const dow = (firstDow + d - 1) % 7;
      const isSun = dow === 0;
      const cls = ['ac-day'];
      if (meta) cls.push(`st-${meta.cls}`);
      else cls.push('st-empty');
      if (isSun) cls.push('sun');

      cells.push(`
        <div class="${cls.join(' ')}" title="${d} ${monthName} ${year}${meta ? ' — ' + meta.label : ''}${ot ? ' · OT: ' + ot + ' hrs' : ''}">
          <div class="ac-day-top">
            <span class="ac-dnum">${String(d).padStart(2, '0')}</span>
            ${ot ? `<span class="ac-ot-tag">+${ot}h</span>` : ''}
          </div>
          <div class="ac-day-mid">
            ${code ? `<span class="ac-code">${HR.E(code)}</span>` : '<span class="ac-dash">&ndash;</span>'}
          </div>
        </div>
      `);
    }

    const sum = rec?.sum || { p: 0, wo: 0, ph: 0, lv: 0, ab: 0, paid: 0, nh: 0, ot: 0 };
    const fCount = rec?.f || 0;

    return `
      <article class="cd ac-cal-card">
        <div class="ac-cal-hd">
          <h3>${HR.E(monthName)} ${year}</h3>
          <div class="ac-cal-badges">
            <span class="pl ok">Paid: <b>${sum.paid}</b></span>
            ${sum.ot ? `<span class="pl ac-pl-ot">OT: <b>${sum.ot}h</b></span>` : ''}
            ${fCount ? `<span class="pl ac-pl-f">Fooding (F): <b>${fCount}</b></span>` : ''}
          </div>
        </div>

        <div class="ac-dow-row">
          ${WEEKDAYS.map((wday, idx) => `<div class="ac-dow${idx === 0 ? ' sun' : ''}">${wday}</div>`).join('')}
        </div>
        <div class="ac-cal-grid">${cells.join('')}</div>

        <div class="ac-m-stats">
          <span>Present: <b>${sum.p}</b></span>
          <span>W/Off: <b>${sum.wo}</b></span>
          <span>Leave: <b>${sum.lv}</b></span>
          <span>Absent: <b>${sum.ab}</b></span>
          <span>Holiday: <b>${sum.ph}</b></span>
          <span>OT: <b>${sum.ot}h</b></span>
        </div>

        ${fCount > 0 ? `
          <div class="ac-fooding-strip">
            <span class="ac-f-badge">F</span>
            <strong>Only for Fooding (F): ${fCount} ${fCount === 1 ? 'Day' : 'Days'}</strong>
            <span class="ac-f-note">(Last columns &mdash; only fooding, no wage)</span>
          </div>
        ` : ''}
      </article>
    `;
  }

  function renderReport() {
    const out = $('#ac-report');
    const emptyBox = $('#ac-empty');
    if (!out) return;

    const { monthKeys, list } = buildUnifiedIndex();
    const emp = list.find((e) => e.key === SELECTED_KEY);
    if (!emp) {
      out.hidden = true;
      out.innerHTML = '';
      if (emptyBox) {
        emptyBox.hidden = false;
        const msgEl = emptyBox.querySelector('p');
        if (msgEl) {
          msgEl.innerHTML = monthKeys.length
            ? `<strong>${monthKeys.length} month(s) loaded</strong> (${list.length} employees). Type an <strong>EP Number</strong> or <strong>Name</strong> in the search box above to view their calendar.`
            : `Click <strong>+ Upload Excel</strong> (or drop your November &amp; December <code>.xlsx</code> files on the top bar) or click <strong>Demo</strong> to view an employee's single-page attendance calendar.`;
        }
      }
      return;
    }

    if (emptyBox) emptyBox.hidden = true;
    out.hidden = false;
    const initials = (emp.name || 'E').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'E';

    out.innerHTML = `
      <section class="cd ac-emp-banner">
        <div class="ac-emp-top">
          <div class="ac-emp-id">
            <div class="ac-avatar">${HR.E(initials)}</div>
            <div class="ac-emp-info">
              <div class="ac-emp-name-row">
                <h2>${HR.E(emp.name || 'Employee')}</h2>
                <code>${HR.E(emp.ep || '-')}</code>
              </div>
              <div class="ac-emp-meta">
                <span>${HR.E(emp.desig || '-')}</span>
                <span>&middot;</span>
                <span>${HR.E(emp.sup || '-')}</span>
                ${emp.uan ? `<span>&middot; UAN ${HR.E(emp.uan)}</span>` : ''}
                ${emp.doj ? `<span>&middot; DOJ ${HR.E(emp.doj)}</span>` : ''}
                ${emp.mob ? `<span>&middot; ${HR.E(emp.mob)}</span>` : ''}
              </div>
            </div>
          </div>

          <div class="ac-kpi-inline">
            <div class="ac-kpi-pill"><span>Present</span><b>${emp.totalPresent}</b></div>
            <div class="ac-kpi-pill"><span>Paid</span><b>${emp.totalPaid}</b></div>
            <div class="ac-kpi-pill ot"><span>OT</span><b>${emp.totalOt}h</b></div>
            <div class="ac-kpi-pill${emp.totalFooding ? ' warn' : ''}"><span>Fooding (F)</span><b>${emp.totalFooding}</b></div>
            <div class="ac-emp-actions no-print">
              <button type="button" class="bt o s" id="ac-export-xl" title="Export Excel">Excel</button>
              <button type="button" class="bt s" id="ac-print" title="Print / Save PDF">Print</button>
            </div>
          </div>
        </div>
      </section>

      <div class="ac-calendars-wrap">
        ${monthKeys.map((mk) => renderMonthCalendarCard(STORE.months[mk], emp.byMonth[mk])).join('')}
      </div>

      <div class="ac-legend-bar">
        <span><i class="ac-dot st-p">P</i> Present</span>
        <span><i class="ac-dot st-hd">H/D</i> Half Day</span>
        <span><i class="ac-dot st-ab">AB</i> Absent</span>
        <span><i class="ac-dot st-wo">W/OFF</i> Weekoff</span>
        <span><i class="ac-dot st-lv">L</i> Leave</span>
        <span><i class="ac-dot st-ph">P/H</i> Holiday</span>
        <span><i class="ac-dot st-ot">+Xh</i> Overtime</span>
      </div>
    `;

    $('#ac-print')?.addEventListener('click', () => w.print());
    $('#ac-export-xl')?.addEventListener('click', () => exportEmployeeExcel(emp, monthKeys));
  }

  function exportEmployeeExcel(emp, monthKeys) {
    if (!w.XLSX) return HR.toast('Excel library still loading', 'er');
    const wb = w.XLSX.utils.book_new();
    const aoa = [
      ['Employee Attendance Calendar Report'],
      ['EP Number', emp.ep, 'Name', emp.name, 'UAN', emp.uan],
      ['Designation', emp.desig, 'Supplier', emp.sup, 'DOJ', emp.doj],
      []
    ];

    for (const mk of monthKeys) {
      const m = STORE.months[mk];
      const rec = emp.byMonth[mk];
      aoa.push([`${m.monthName} ${m.year}`, 'Present', rec?.sum?.p || 0, 'Paid Days', rec?.sum?.paid || 0, 'OT Hours', rec?.sum?.ot || 0, 'Only for Fooding (F)', rec?.f || 0]);
      const hdr = ['Day'];
      const stRow = ['Status'];
      const otRow = ['OT Hours'];
      for (let d = 1; d <= m.daysInMonth; d++) {
        hdr.push(d);
        stRow.push(rec?.days?.[d] || '-');
        otRow.push(rec?.ot?.[d] || 0);
      }
      aoa.push(hdr, stRow, otRow, []);
    }

    const ws = w.XLSX.utils.aoa_to_sheet(aoa);
    w.XLSX.utils.book_append_sheet(wb, ws, 'Attendance Calendar');
    const fname = `${(emp.ep || emp.name || 'Employee').replace(/[^A-Za-z0-9_-]/g, '_')}_Attendance_Calendar.xlsx`;
    w.XLSX.writeFile(wb, fname);
    HR.toast(`Exported ${fname}`, 'ok');
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => /\.xlsx?$/i.test(f.name));
    if (!files.length) {
      HR.say('#ac-msg', 'Please select valid .xlsx or .xls Attendance / Salary Excel files.', 1);
      return;
    }
    if (!w.XLSX) {
      HR.say('#ac-msg', 'SheetJS library is still loading. Please try again in a second.', 1);
      return;
    }

    HR.say('#ac-msg', `Reading ${files.length} Excel file(s)...`, 0);
    const loadedLabels = [];
    const errors = [];

    for (const file of files) {
      try {
        const buf = await file.arrayBuffer();
        const wb = w.XLSX.read(buf, { type: 'array' });
        const parsed = parseWorkbook(wb, file.name);
        STORE.months[parsed.monthKey] = parsed;
        loadedLabels.push(`${parsed.monthName} ${parsed.year} (${parsed.activeCount} active)`);
      } catch (err) {
        errors.push(`${file.name}: ${err.message || 'Parse error'}`);
      }
    }

    saveStore();
    renderMonthsBar();
    renderSuggestions(false);
    renderReport();

    if (errors.length && !loadedLabels.length) {
      HR.say('#ac-msg', errors.join(' | '), 1);
    } else if (errors.length) {
      HR.say('#ac-msg', `Loaded: ${loadedLabels.join(', ')}. Warnings: ${errors.join(' | ')}`, 1);
    } else {
      HR.say('#ac-msg', `Loaded ${loadedLabels.join(' & ')} successfully. Search any EP Number or Name below.`, 0);
      HR.toast('Attendance sheets loaded', 'ok');
    }
  }

  function loadSampleDemo() {
    const novDays = {};
    const novOt = {};
    for (let d = 21; d <= 30; d++) {
      novDays[d] = 'P';
      if (d === 25 || d === 26) novOt[d] = 6;
    }
    const decDays = {};
    const decOt = {};
    for (let d = 1; d <= 13; d++) {
      decDays[d] = d === 6 ? 'W/OFF' : 'P';
      if (d <= 5) decOt[d] = 4;
    }

    STORE = {
      months: {
        '2026-11': {
          monthKey: '2026-11',
          monthIdx: 10,
          monthName: 'November',
          year: 2026,
          daysInMonth: 30,
          fileName: 'Demo_November_2026.xlsx',
          uploadedAt: new Date().toISOString(),
          totalCount: 2,
          activeCount: 2,
          foodingCount: 2,
          employees: [
            {
              ep: 'PP5800355600',
              uan: '100987654321',
              name: 'SURESH SHARMA',
              desig: 'Fabrication Welder',
              sup: 'PREM RAM',
              doj: '20-Nov-2026',
              mob: '9876543210',
              rem: '',
              days: novDays,
              ot: novOt,
              f: 2,
              sum: { p: 10, wo: 0, ph: 0, lv: 0, ab: 0, paid: 10, nh: 0, ot: 12 }
            },
            {
              ep: 'PP5800356191',
              uan: '100123456789',
              name: 'RAJKUMAR SINGH',
              desig: 'Rigger',
              sup: 'YAKOOB',
              doj: '24-Nov-2026',
              mob: '9812345678',
              rem: '',
              days: { 24: 'P', 25: 'P', 26: 'P', 27: 'P', 28: 'P', 29: 'P', 30: 'P' },
              ot: {},
              f: 4,
              sum: { p: 7, wo: 0, ph: 0, lv: 0, ab: 0, paid: 7, nh: 0, ot: 0 }
            }
          ]
        },
        '2026-12': {
          monthKey: '2026-12',
          monthIdx: 11,
          monthName: 'December',
          year: 2026,
          daysInMonth: 31,
          fileName: 'Demo_December_2026.xlsx',
          uploadedAt: new Date().toISOString(),
          totalCount: 2,
          activeCount: 2,
          foodingCount: 0,
          employees: [
            {
              ep: 'PP5800355600',
              uan: '100987654321',
              name: 'SURESH SHARMA',
              desig: 'Fabrication Welder',
              sup: 'PREM RAM',
              doj: '20-Nov-2026',
              mob: '9876543210',
              rem: '',
              days: decDays,
              ot: decOt,
              f: 0,
              sum: { p: 12, wo: 1, ph: 0, lv: 0, ab: 0, paid: 13, nh: 0, ot: 20 }
            },
            {
              ep: 'PP5800356191',
              uan: '100123456789',
              name: 'RAJKUMAR SINGH',
              desig: 'Rigger',
              sup: 'YAKOOB',
              doj: '24-Nov-2026',
              mob: '9812345678',
              rem: '',
              days: { 1: 'P', 2: 'P', 3: 'P', 4: 'P', 5: 'H/D', 6: 'AB', 7: 'P', 8: 'P' },
              ot: { 1: 4, 2: 4 },
              f: 0,
              sum: { p: 7.5, wo: 0, ph: 0, lv: 0, ab: 1, paid: 7.5, nh: 0, ot: 8 }
            }
          ]
        }
      }
    };
    SELECTED_KEY = 'PP5800355600';
    saveStore();
    renderMonthsBar();
    renderSuggestions(false);
    renderReport();
    HR.say('#ac-msg', 'Sample Nov & Dec 2026 demo loaded.', 0);
  }

  function bindEvents() {
    if (BOUND) return;
    BOUND = true;

    const drop = $('#ac-drop');
    const fileInput = $('#ac-file');

    $('#ac-pick')?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', (e) => {
      if (e.target.files?.length) handleFiles(e.target.files);
      e.target.value = '';
    });

    if (drop) {
      drop.addEventListener('dragover', (e) => {
        e.preventDefault();
        drop.classList.add('drag');
      });
      drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
      drop.addEventListener('drop', (e) => {
        e.preventDefault();
        drop.classList.remove('drag');
        if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
      });
    }

    $('#ac-demo')?.addEventListener('click', loadSampleDemo);
    $('#ac-clear')?.addEventListener('click', () => {
      STORE = { months: {} };
      SELECTED_KEY = '';
      saveStore();
      renderMonthsBar();
      renderSuggestions();
      renderReport();
      HR.say('#ac-msg', 'Cleared saved attendance sheets.', 0);
    });

    $('#ac-months-bar')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-delm]');
      if (!btn) return;
      const k = btn.dataset.delm;
      delete STORE.months[k];
      saveStore();
      renderMonthsBar();
      renderSuggestions();
      renderReport();
    });

    function syncKbActive(items) {
      items.forEach((el, idx) => el.classList.toggle('kb-active', idx === KB_IDX));
      const cur = items[KB_IDX];
      if (cur) cur.scrollIntoView({ block: 'nearest' });
    }

    $('#ac-q')?.addEventListener('focus', () => renderSuggestions(true));
    $('#ac-q')?.addEventListener('input', () => renderSuggestions(true));
    $('#ac-q')?.addEventListener('keydown', (e) => {
      const box = $('#ac-suggest');
      if (e.key === 'Escape') {
        if (box) box.hidden = true;
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') {
        if (!box || box.hidden) {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            renderSuggestions(true);
            e.preventDefault();
          }
          return;
        }
        const items = HR.$$('#ac-suggest .ac-sug-item');
        if (!items.length) return;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          KB_IDX = (KB_IDX + 1) % items.length;
          syncKbActive(items);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          KB_IDX = KB_IDX <= 0 ? items.length - 1 : KB_IDX - 1;
          syncKbActive(items);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const chosen = items[KB_IDX >= 0 ? KB_IDX : 0];
          if (chosen && chosen.dataset.ackey) {
            SELECTED_KEY = chosen.dataset.ackey;
            box.hidden = true;
            renderReport();
          }
        }
      }
    });
    $('#ac-q-clear')?.addEventListener('click', () => {
      if ($('#ac-q')) $('#ac-q').value = '';
      renderSuggestions(true);
      $('#ac-q')?.focus();
    });

    $('#ac-filter-sel')?.addEventListener('change', (e) => {
      ACTIVE_FILTER = e.target.value || 'all';
      renderSuggestions(true);
    });

    $('#ac-suggest')?.addEventListener('click', (e) => {
      const item = e.target.closest('[data-ackey]');
      if (!item) return;
      SELECTED_KEY = item.dataset.ackey;
      const box = $('#ac-suggest');
      if (box) box.hidden = true;
      renderReport();
    });

    w.addEventListener('resize', positionDropdown);

    document.addEventListener('click', (e) => {
      const wrap = $('#ac-search-card');
      const box = $('#ac-suggest');
      if (box && wrap && !wrap.contains(e.target) && e.target.id !== 'ac-filter-sel') {
        box.hidden = true;
      }
    });
  }

  function refresh() {
    bindEvents();
    renderMonthsBar();
    renderSuggestions(false);
    renderReport();
  }

  HR.attCalendar = {
    refresh,
    parseWorkbook
  };
})(window);
