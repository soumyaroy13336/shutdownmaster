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
    'P/H': { label: 'Fooding (P/H)', cls: 'fd' },
    PP: { label: 'Nat. Holiday', cls: 'ph' },
    F: { label: 'Fooding Only (F)', cls: 'fd' }
  };

  let STORE = loadStore();
  let ACTIVE_FILTER = 'all';
  let SELECTED_SUP = '__ALL__';
  let EXPORT_ACTIVE_ONLY = true;
  let SELECTED_KEY = '';
  let KB_IDX = -1;
  let BOUND = false;

  const SUP_NONE = '(No Supplier)';
  function supKeyOf(sup) {
    return normStr(sup) || SUP_NONE;
  }

  function hasActivity(rec) {
    if (!rec) return false;
    return Object.keys(rec.days || {}).length > 0 || (rec.f || 0) > 0 || (rec.sum?.ph || 0) > 0 || (rec.sum?.ot || 0) > 0 || (rec.sum?.p || 0) > 0 || (rec.sum?.paid || 0) > 0;
  }

  function matchesActiveFilter(rec) {
    if (ACTIVE_FILTER === 'att') return hasActivity(rec);
    if (ACTIVE_FILTER === 'fooding') return ((rec?.sum?.ph || 0) + (rec?.f || 0)) > 0;
    if (ACTIVE_FILTER === 'ot') return (rec?.sum?.ot || 0) > 0 || Object.keys(rec?.ot || {}).length > 0;
    return true;
  }

  const XL_CODE_STYLE = {
    P: { bg: 'FFD1FAE5', fg: 'FF14532D' },
    'H/D': { bg: 'FFFEF3C7', fg: 'FF78350F' },
    HD: { bg: 'FFFEF3C7', fg: 'FF78350F' },
    AB: { bg: 'FFFEE2E2', fg: 'FF7F1D1D' },
    A: { bg: 'FFFEE2E2', fg: 'FF7F1D1D' },
    'W/OFF': { bg: 'FFE2E8F0', fg: 'FF334155' },
    WO: { bg: 'FFE2E8F0', fg: 'FF334155' },
    'C/OFF': { bg: 'FFE2E8F0', fg: 'FF334155' },
    L: { bg: 'FFDBEAFE', fg: 'FF1E3A8A' },
    'P/H': { bg: 'FFFFEDD5', fg: 'FF9A3412' },
    PP: { bg: 'FFEDE9FE', fg: 'FF581C87' },
    F: { bg: 'FFFFEDD5', fg: 'FF78350F' }
  };

  const PDF_CODE_STYLE = {
    P: { bg: [209, 250, 229], fg: [20, 83, 45] },
    'H/D': { bg: [254, 243, 199], fg: [120, 53, 15] },
    HD: { bg: [254, 243, 199], fg: [120, 53, 15] },
    AB: { bg: [254, 226, 226], fg: [127, 29, 29] },
    A: { bg: [254, 226, 226], fg: [127, 29, 29] },
    'W/OFF': { bg: [226, 232, 240], fg: [51, 65, 85] },
    WO: { bg: [226, 232, 240], fg: [51, 65, 85] },
    'C/OFF': { bg: [226, 232, 240], fg: [51, 65, 85] },
    L: { bg: [219, 234, 254], fg: [30, 58, 138] },
    'P/H': { bg: [255, 237, 213], fg: [154, 52, 18] },
    PP: { bg: [237, 233, 254], fg: [88, 28, 135] },
    F: { bg: [255, 237, 213], fg: [120, 53, 15] }
  };

  function loadStore() {
    const raw = HR.loadLS(LS_KEY, { months: {} });
    if (!raw || typeof raw !== 'object' || !raw.months || typeof raw.months !== 'object') {
      return { months: {} };
    }
    return raw;
  }

  function saveStore() {
    try {
      HR.saveLS(LS_KEY, STORE, '#ac-msg');
      return true;
    } catch (e) {
      return false;
    }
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
      // Only enrich metadata from Attendance workbook; NEVER pull daily rate/advance from here!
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
    const uanCol = colOf(/\buan\b/i, -1);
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

      // Enrich metadata from Master Sheet (#1 priority) when available; Attendance/Wages Sheet only fills blanks
      const wExtra = ep ? wagesLookup.get(ep) : null;
      const mRec = (ep && HR.getMasterByEp) ? HR.getMasterByEp(ep) : null;
      const sup = mRec?.sup || (info.supCol >= 0 ? normStr(row[info.supCol]) : '') || wExtra?.sup || '';
      const uan = mRec?.uan || (info.uanCol >= 0 ? normStr(row[info.uanCol]) : '') || wExtra?.uan || '';
      const desig = mRec?.desig || (info.desigCol >= 0 ? normStr(row[info.desigCol]) : '') || wExtra?.desig || '';
      const doj = mRec?.doj || (info.dojCol >= 0 ? fmtExcelDate(row[info.dojCol]) : '') || wExtra?.doj || '';
      const mob = mRec?.mob || (info.mobileCol >= 0 ? normStr(row[info.mobileCol]) : '');
      const nameFinal = mRec?.name || name;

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
      const paid = numVal(info.paidCol) || (p + wo + lv);
      const ot = numVal(info.otCol) || otTotalFromDays;

      const rec = {
        ep,
        uan,
        name: nameFinal,
        desig,
        sup,
        doj,
        mob,
        rem: info.remarkCol >= 0 ? normStr(row[info.remarkCol]) : '',
        rate: null,
        adv: null,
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
      activeCount: employees.filter((e) => Object.keys(e.days).length > 0 || e.f > 0 || e.sum.ph > 0 || e.sum.ot > 0).length,
      foodingCount: employees.filter((e) => (e.f > 0 || e.sum.ph > 0)).length,
      employees
    };
  }

  let INDEX_CACHE = { sig: '', data: null };
  let SEARCH_TIMER = null;

  function buildUnifiedIndex() {
    const monthKeys = Object.keys(STORE.months).sort();
    const mSig = HR.D ? `${HR.D.fingerprint || ''}:${HR.D.rows?.length || 0}` : 'noD';
    const sig = mSig + '||' + monthKeys.map((mk) => {
      const m = STORE.months[mk];
      return `${mk}:${m.uploadedAt || ''}:${m.employees?.length || 0}`;
    }).join('|');
    if (INDEX_CACHE.data && INDEX_CACHE.sig === sig) return INDEX_CACHE.data;

    const map = new Map();
    for (const mk of monthKeys) {
      const m = STORE.months[mk];
      const emps = m.employees || [];
      for (let ei = 0; ei < emps.length; ei++) {
        const rawEmp = emps[ei];
        // ALWAYS prefer Master Sheet (#1 source of truth) keyed strictly by EP Number
        const emp = HR.enrichWithMaster ? HR.enrichWithMaster(rawEmp) : rawEmp;
        const key = normEp(emp.ep) || `__NOEP_${mk}_${ei}`;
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
            rate: emp.rate ?? null,
            adv: emp.adv ?? null,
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
        if (entry.rate === null && emp.rate !== null && emp.rate !== undefined) entry.rate = emp.rate;
        if (entry.adv === null && emp.adv !== null && emp.adv !== undefined) entry.adv = emp.adv;

        entry.byMonth[mk] = emp;
        if (Object.keys(emp.days).length > 0 || emp.sum.p > 0) entry.hasAtt = true;
        if ((emp.f || 0) > 0 || (emp.sum.ph || 0) > 0) entry.hasFooding = true;
        if (emp.sum.ot > 0 || Object.keys(emp.ot).length > 0) entry.hasOt = true;
        entry.totalPresent += emp.sum.p || 0;
        entry.totalPaid += emp.sum.paid || 0;
        entry.totalOt += emp.sum.ot || 0;
        entry.totalFooding += (emp.f || 0) + (emp.sum.ph || 0);
        entry.totalFoodPh = (entry.totalFoodPh || 0) + (emp.sum.ph || 0);
        entry.totalFoodF = (entry.totalFoodF || 0) + (emp.f || 0);
      }
    }
    const result = { monthKeys, list: Array.from(map.values()) };
    INDEX_CACHE = { sig, data: result };
    return result;
  }

  function renderMonthsBar() {
    const bar = $('#ac-months-bar');
    const searchCard = $('#ac-search-card');
    const filterSel = $('#ac-filter-sel');
    const clearBtn = $('#ac-clear');
    const emptyBox = $('#ac-empty');
    if (!bar) return;

    const keys = Object.keys(STORE.months).sort();
    const expBar = $('#ac-export-bar');
    if (!keys.length) {
      bar.hidden = true;
      if (searchCard) searchCard.hidden = true;
      if (filterSel) filterSel.hidden = true;
      if (clearBtn) clearBtn.hidden = true;
      if (expBar) expBar.hidden = true;
      if (emptyBox) emptyBox.hidden = false;
      $('#ac-report').hidden = true;
      return;
    }

    bar.hidden = false;
    if (searchCard) searchCard.hidden = false;
    if (filterSel) filterSel.hidden = false;
    if (clearBtn) clearBtn.hidden = false;
    if (expBar) expBar.hidden = false;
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

    populateSupplierDropdown();
  }

  function populateSupplierDropdown() {
    const sel = $('#ac-sup-sel');
    if (!sel) return;
    const { list } = buildUnifiedIndex();
    const stats = new Map();
    let totalActive = 0;
    for (const emp of list) {
      const k = supKeyOf(emp.sup);
      if (!stats.has(k)) stats.set(k, { total: 0, active: 0 });
      const st = stats.get(k);
      st.total++;
      const act = emp.hasAtt || emp.hasFooding || emp.hasOt;
      if (act) {
        st.active++;
        totalActive++;
      }
    }

    const sortedKeys = Array.from(stats.keys()).sort((a, b) => {
      if (a === SUP_NONE) return 1;
      if (b === SUP_NONE) return -1;
      return a.localeCompare(b);
    });

    if (SELECTED_SUP !== '__ALL__' && !stats.has(SELECTED_SUP)) {
      SELECTED_SUP = '__ALL__';
    }

    const opts = [`<option value="__ALL__">All Suppliers (${totalActive} active / ${list.length})</option>`];
    for (const k of sortedKeys) {
      const st = stats.get(k);
      opts.push(`<option value="${HR.E(k)}">${HR.E(k)} (${st.active} / ${st.total})</option>`);
    }
    sel.innerHTML = opts.join('');
    sel.value = SELECTED_SUP;
    updateExportMeta();
  }

  function getMonthExportRows(monthData) {
    const list = (monthData?.employees || [])
      .map((raw) => (HR.enrichWithMaster ? HR.enrichWithMaster(raw) : raw))
      .filter((emp) => {
        if (SELECTED_SUP !== '__ALL__' && supKeyOf(emp.sup) !== SELECTED_SUP) return false;
        if (EXPORT_ACTIVE_ONLY && !hasActivity(emp)) return false;
        if (!matchesActiveFilter(emp)) return false;
        return true;
      });
    return list.slice().sort((a, b) => {
      const sa = supKeyOf(a.sup);
      const sb = supKeyOf(b.sup);
      return sa.localeCompare(sb) || (a.name || '').localeCompare(b.name || '') || (a.ep || '').localeCompare(b.ep || '');
    });
  }

  function updateExportMeta() {
    const el = $('#ac-sup-count');
    if (!el) return;
    const keys = Object.keys(STORE.months).sort();
    if (!keys.length) {
      el.textContent = '';
      return;
    }
    const perMonth = keys.map((mk) => {
      const m = STORE.months[mk];
      return `${SHORT_MONTHS[m.monthIdx]}: ${getMonthExportRows(m).length}`;
    });
    el.textContent = `${perMonth.join(' · ')} (${keys.length} ${keys.length === 1 ? 'sheet' : 'sheets'})`;
  }

  function buildExportBaseName(monthKeys) {
    const supLabel = SELECTED_SUP === '__ALL__' ? 'All_Suppliers' : HR.slug(SELECTED_SUP, 'Supplier');
    const rangeLabel = monthKeys.map((mk) => {
      const m = STORE.months[mk];
      return `${SHORT_MONTHS[m.monthIdx]}${String(m.year).slice(-2)}`;
    }).join('_');
    return `Attendance_${supLabel}_${rangeLabel || 'Report'}`;
  }

  function getEmpRateAdv(emp) {
    if (!emp || !HR.rateAdvance || !emp.ep) return null;
    // Strict EP-number primary key match from uploaded Rate Sheet ONLY (no name fallback, no embedded WAGES SHEET fallback)
    return HR.rateAdvance.lookup(emp.ep, emp.sup);
  }

  function getEmpHoAdv(emp, seenIds) {
    if (!emp || !HR.employee360?.getHoAdvance) return { total: 0, count: 0 };
    return HR.employee360.getHoAdvance(emp.ep, emp.name, emp.uan, emp.mob, seenIds);
  }

  function calcEmpEst(present, otHrs, ra, ho, byMonth) {
    const rate = ra?.rate !== null && ra?.rate !== undefined ? Number(ra.rate) : 0;
    const supAdv = ra?.adv !== null && ra?.adv !== undefined ? Number(ra.adv) : 0;
    const hoAdv = Number(ho?.total) || 0;
    return HR.rateAdvance?.calcEstimate
      ? HR.rateAdvance.calcEstimate(present, otHrs, rate, supAdv, hoAdv, byMonth)
      : HR.attDashboard.calcEst(present, otHrs, rate, supAdv, hoAdv, byMonth);
  }

  function renderRateAdvChip() {
    const chip = $('#ac-ra-chip');
    if (!chip) return;
    if (!HR.rateAdvance?.hasData?.()) {
      chip.hidden = true;
      chip.innerHTML = '';
      return;
    }
    const m = HR.rateAdvance.getMeta();
    chip.hidden = false;
    chip.title = `${m.fileName} (${m.sheetName}) — ${HR.N(m.uniqueEpCount)} unique EPs, ${HR.N(m.ratedCount)} rated, ${HR.N(m.advCount)} with advance${m.duplicateEpCount ? `, ${m.duplicateEpCount} duplicate EPs` : ''}. Click to view summary.`;
    chip.innerHTML = `
      <button type="button" class="ra-chip-main" data-ra-info="1">
        <b>Rate/Adv</b>
        <small>${HR.N(m.uniqueEpCount)}</small>
        ${m.duplicateEpCount ? `<small class="ra-dup-mini">${m.duplicateEpCount} dup</small>` : ''}
      </button>
      <button type="button" class="ra-chip-del" data-ra-clear="1" title="Remove Rate &amp; Advance sheet">&times;</button>
    `;
  }

  function filterList(list, q) {
    let out = list;
    if (SELECTED_SUP !== '__ALL__') out = out.filter((e) => supKeyOf(e.sup) === SELECTED_SUP);
    if (ACTIVE_FILTER === 'att') out = out.filter((e) => e.hasAtt);
    else if (ACTIVE_FILTER === 'fooding') out = out.filter((e) => e.hasFooding);
    else if (ACTIVE_FILTER === 'ot') out = out.filter((e) => e.hasOt);
    else if (ACTIVE_FILTER === 'adv') out = out.filter((e) => (getEmpRateAdv(e)?.adv || 0) > 0);
    else if (ACTIVE_FILTER === 'dup') out = out.filter((e) => !!getEmpRateAdv(e)?.isDuplicate);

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
          const ra = getEmpRateAdv(e);
          const raPills = (ra && (ra.rate !== null || ra.adv !== null))
            ? `${ra.rate !== null ? `<span class="ac-mpill ra-pill-rate">${HR.rateAdvance.fmtInr(ra.rate)}/d</span>` : ''}${ra.adv !== null && ra.adv > 0 ? `<span class="ac-mpill ra-pill-adv">Adv ${HR.rateAdvance.fmtInr(ra.adv)}</span>` : ''}`
            : '';

          return `
            <button type="button" class="ac-sug-item${e.key === SELECTED_KEY ? ' on' : ''}${idx === KB_IDX ? ' kb-active' : ''}" data-ackey="${HR.E(e.key)}" data-acidx="${idx}">
              <div class="ac-sug-left">
                <strong>${HR.E(e.name || 'Unnamed')}${ra?.isDuplicate ? ' <span class="ra-dup-tag">DUP</span>' : ''}</strong>
                <span><code>${HR.E(e.ep || '-')}</code> · ${HR.E(e.desig || '-')} · ${HR.E(e.sup || '-')}</span>
              </div>
              <div class="ac-sug-right">${pills}${raPills}</div>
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
    const foodTotal = (sum.ph || 0) + fCount;

    return `
      <article class="cd ac-cal-card">
        <div class="ac-cal-hd">
          <h3>${HR.E(monthName)} ${year}</h3>
          <div class="ac-cal-badges">
            <span class="pl ok">Paid: <b>${sum.paid}</b></span>
            ${sum.ot ? `<span class="pl ac-pl-ot">OT: <b>${sum.ot}h</b></span>` : ''}
            ${foodTotal ? `<span class="pl ac-pl-f" title="P/H: ${sum.ph || 0} · F: ${fCount}">Fooding: <b>${foodTotal}</b></span>` : ''}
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
          <span>Fooding (P/H): <b>${sum.ph}</b></span>
          <span>OT: <b>${sum.ot}h</b></span>
        </div>

        ${foodTotal > 0 ? `
          <div class="ac-fooding-strip">
            <span class="ac-f-badge">P/H</span>
            <strong>Fooding Total: ${foodTotal} ${foodTotal === 1 ? 'Day' : 'Days'}</strong>
            <span class="ac-f-note">(P/H: ${sum.ph || 0}${fCount ? ` &middot; F: ${fCount}` : ''} &mdash; fooding only, no wage)</span>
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
            : `Use the <strong>Upload</strong> button in the top bar to add your November &amp; December <code>.xlsx</code> files, or click <strong>Demo</strong> to preview an employee's attendance calendar.`;
        }
      }
      return;
    }

    if (emptyBox) emptyBox.hidden = true;
    out.hidden = false;
    const ra = getEmpRateAdv(emp);
    const ho = getEmpHoAdv(emp);
    const est = calcEmpEst(emp.totalPresent, emp.totalOt, ra, ho, emp.byMonth);
    const fmtInr = HR.rateAdvance?.fmtInr || ((n) => '₹' + Number(n || 0).toLocaleString('en-IN'));
    const hasMoney = !!(ra || ho.total > 0 || HR.rateAdvance?.hasData?.() || HR.employee360?.hasHoAdvanceData?.());
    const dupTip = ra?.isDuplicate ? HR.rateAdvance.buildDupTooltip(ra) : '';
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
                ${ra?.isDuplicate ? `<button type="button" class="ra-dup-btn" id="ac-ra-dup-btn" title="${HR.E(dupTip)}">Duplicate EP (${ra.entryCount})</button>` : ''}
              </div>
              <div class="ac-emp-meta">
                <span>${HR.E(emp.desig || '-')}</span>
                <span>&middot;</span>
                <span>${HR.E(emp.sup || '-')}</span>
                ${emp.uan ? `<span>&middot; UAN ${HR.E(emp.uan)}</span>` : ''}
                ${emp.doj ? `<span>&middot; DOJ ${HR.E(emp.doj)}</span>` : ''}
                ${emp.mob ? `<span>&middot; ${HR.E(emp.mob)}</span>` : ''}
                ${ra?.masterSupplier && ra.masterSupplier.toUpperCase() !== (emp.sup || '').toUpperCase() ? `<span class="ra-meta-note">&middot; Master Sup: ${HR.E(ra.masterSupplier)}</span>` : ''}
                ${ra?.remarks ? `<span class="ra-meta-note">&middot; ${HR.E(ra.remarks)}</span>` : ''}
              </div>
            </div>
          </div>

          <div class="ac-kpi-inline">
            <div class="ac-kpi-pill"><span>Present</span><b>${emp.totalPresent}</b></div>
            <div class="ac-kpi-pill"><span>Paid</span><b>${emp.totalPaid}</b></div>
            <div class="ac-kpi-pill ot"><span>OT</span><b>${emp.totalOt}h</b></div>
            <div class="ac-kpi-pill${emp.totalFooding ? ' warn' : ''}" title="P/H: ${emp.totalFoodPh || 0} · F: ${emp.totalFoodF || 0} (Days only — no amount)"><span>Fooding</span><b>${emp.totalFooding}d</b></div>
            ${hasMoney ? `
              <div class="ac-kpi-pill ra-kpi-rate" title="${HR.E(ra?.rate !== null && ra?.rate !== undefined ? `Daily Rate: ${fmtInr(ra.rate)}/day${ra.source === 'wages' ? ' (from Wages Sheet)' : ''}` : 'Rate not mentioned in Rate/Advance sheet')}">
                <span>Rate</span><b>${ra?.rate !== null && ra?.rate !== undefined ? fmtInr(ra.rate) : '&mdash;'}</b>
              </div>
              <div class="ac-kpi-pill ra-kpi-adv" title="${HR.E(ra?.adv !== null && ra?.adv !== undefined ? `Supplier Advance: ${fmtInr(ra.adv)}${ra.isDuplicate ? ` (All entries total: ${fmtInr(ra.totalAdvAll)})` : ''}` : 'No supplier advance recorded')}">
                <span>Sup. Adv</span><b>${est.supAdv > 0 ? fmtInr(est.supAdv) : '&mdash;'}</b>
              </div>
              ${(ho.total > 0 || HR.employee360?.hasHoAdvanceData?.()) ? `<div class="ac-kpi-pill ra-kpi-adv" title="${HR.E(`HO Advance from Profile 360: ${fmtInr(est.hoAdv)} (${ho.count} txn${ho.count === 1 ? '' : 's'})`)}"><span>HO Adv</span><b>${est.hoAdv > 0 ? fmtInr(est.hoAdv) : '&mdash;'}</b></div>` : ''}
              ${(est.hasRate || est.totalDed > 0) ? `<div class="ac-kpi-pill ra-kpi-est${est.netAmt < 0 ? ' is-neg' : ''}" title="Net Est. = Basic (${fmtInr(est.basicAmt)}) + OT (${fmtInr(est.otAmt)}) − PF (${fmtInr(est.pfAmt)}) − PT (${fmtInr(est.ptAmt)}) − Sup. Adv (${fmtInr(est.supAdv)}) − HO Adv (${fmtInr(est.hoAdv)})"><span>Net Est.</span><b>${fmtInr(est.netAmt)}</b></div>` : ''}
            ` : ''}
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
        <span><i class="ac-dot st-fd">P/H</i> Fooding (P/H)</span>
        <span><i class="ac-dot st-fd">F</i> Fooding (F)</span>
        <span><i class="ac-dot st-ot">+Xh</i> Overtime</span>
      </div>

      ${hasMoney ? (HR.attDashboard?.buildEstimateCard?.(est, {
        foodPh: emp.totalFoodPh || 0,
        foodF: emp.totalFoodF || 0,
        hoCount: ho.count || 0,
        isDuplicate: !!ra?.isDuplicate,
        dupTip
      }) || '') : ''}
    `;

    $('#ac-print')?.addEventListener('click', () => w.print());
    $('#ac-export-xl')?.addEventListener('click', () => exportEmployeeExcel(emp, monthKeys));
    $('#ac-ra-dup-btn')?.addEventListener('click', () => HR.rateAdvance?.openDupModal(emp.ep, emp.name, ra));
  }

  function renderDashboard() {
    const dash = $('#ac-dashboard');
    if (!dash || !HR.attDashboard?.render) return;
    const { monthKeys, list } = buildUnifiedIndex();
    HR.attDashboard.render(dash, {
      monthKeys,
      monthsMap: STORE.months,
      list,
      getRateAdv: getEmpRateAdv,
      hasRateAdv: !!HR.rateAdvance?.hasData?.(),
      getHoAdv: getEmpHoAdv,
      hasHoAdv: !!HR.employee360?.hasHoAdvanceData?.(),
      mode: 'calendar',
      selectedSup: SELECTED_SUP,
      supKeyFn: supKeyOf,
      hasActivityFn: hasActivity,
      empKeyFn: (e) => e.ep || 'NAME:' + (e.name || '').toUpperCase(),
      query: $('#ac-q')?.value || '',
      onSelectSup: (s) => {
        SELECTED_SUP = (SELECTED_SUP === s) ? '__ALL__' : s;
        const sel = $('#ac-sup-sel');
        if (sel) sel.value = SELECTED_SUP;
        updateExportMeta();
        renderDashboard();
        HR.toast(SELECTED_SUP === '__ALL__' ? 'Export filter reset to All Suppliers' : 'Selected supplier: ' + SELECTED_SUP);
      }
    });
  }

  function exportEmployeeExcel(emp, monthKeys) {
    if (!w.XLSX) return HR.toast('Excel library still loading', 'er');
    const wb = w.XLSX.utils.book_new();
    const ra = getEmpRateAdv(emp);
    const ho = getEmpHoAdv(emp);
    const est = calcEmpEst(emp.totalPresent, emp.totalOt, ra, ho, emp.byMonth);
    const hasMoney = !!(ra || ho.total > 0 || HR.rateAdvance?.hasData?.() || HR.employee360?.hasHoAdvanceData?.());
    const aoa = [
      ['Employee Attendance Calendar Report'],
      ['EP Number', emp.ep, 'Name', emp.name, 'UAN', emp.uan],
      ['Designation', emp.desig, 'Supplier', emp.sup, 'DOJ', emp.doj],
      ['Fooding Days (P/H + F — Days Only)', emp.totalFooding || 0, 'P/H', emp.totalFoodPh || 0, 'F', emp.totalFoodF || 0],
      ...(hasMoney ? [
        ['Salary Estimation Breakdown (12 hrs OT = 1 Present; PF 12% cap ₹25k/mo; PT ₹200 if Gross ≥ ₹12k/mo; Fooding excluded from amount)'],
        ['Present', 'Daily Rate', 'Basic Amt (P×Rate)', 'OT Hrs', 'OT Days (÷12)', 'OT Rate/hr', 'OT Amt', 'Gross Amt', 'PF (12%)', 'PT (Prof. Tax)', 'Supplier Adv', 'HO Adv', 'Net Est. Payable'],
        [est.present, est.hasRate ? est.rate : '', est.hasRate ? est.basicAmt : '', est.otHrs, est.otDays, est.hasRate ? est.otRateHr : '', est.hasRate ? est.otAmt : '', est.hasRate ? est.grossAmt : '', est.hasRate ? est.pfAmt : '', est.hasRate ? est.ptAmt : '', est.supAdv, est.hoAdv, est.netAmt]
      ] : []),
      []
    ];

    for (const mk of monthKeys) {
      const m = STORE.months[mk];
      const rec = emp.byMonth[mk];
      const mFood = (rec?.sum?.ph || 0) + (rec?.f || 0);
      aoa.push([`${m.monthName} ${m.year}`, 'Present', rec?.sum?.p || 0, 'Paid Days', rec?.sum?.paid || 0, 'OT Hours', rec?.sum?.ot || 0, 'Fooding Days (P/H+F)', mFood]);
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

  function uniqueSheetName(raw, used) {
    let nm = String(raw || 'Sheet').replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Sheet';
    let out = nm;
    let i = 2;
    while (used.has(out.toUpperCase())) {
      const suffix = '_' + (i++);
      out = nm.slice(0, 31 - suffix.length) + suffix;
    }
    used.add(out.toUpperCase());
    return out;
  }

  async function exportSupplierExcel() {
    const monthKeys = Object.keys(STORE.months).sort();
    if (!monthKeys.length) {
      HR.say('#ac-msg', 'Upload at least one attendance Excel file first.', 1);
      return;
    }
    const datasets = monthKeys.map((mk) => ({
      mk,
      m: STORE.months[mk],
      rows: getMonthExportRows(STORE.months[mk])
    }));
    const totalMatches = datasets.reduce((s, d) => s + d.rows.length, 0);
    if (!totalMatches) {
      HR.say('#ac-msg', 'No matching employees found for this Supplier / filter. Try unchecking "Active only".', 1);
      HR.toast('No matching rows to export', 'er');
      return;
    }

    const supTitle = SELECTED_SUP === '__ALL__' ? 'All Suppliers' : SELECTED_SUP;
    const fname = `${buildExportBaseName(monthKeys)}.xlsx`;

    await HR.xo('#ac-msg', fname, async () => {
      if (!w.ExcelJS) {
        if (!w.XLSX) throw new Error('Excel library still loading.');
        const wb = w.XLSX.utils.book_new();
        const used = new Set();
        datasets.forEach(({ m, rows }) => {
          const hasMoneyFb = !!HR.rateAdvance?.hasData?.() || !!HR.employee360?.hasHoAdvanceData?.();
          const hd = ['Sr', 'EP Number', 'UAN No', 'Name', 'Designation', 'Supplier', 'DOJ', 'Mobile'];
          for (let d = 1; d <= m.daysInMonth; d++) hd.push(String(d).padStart(2, '0'));
          hd.push('Present', 'W/Off', 'P/H', 'Leave', 'Absent', 'NH', 'Total Paid', 'OT Hrs', 'Fooding (Days)');
          if (hasMoneyFb) hd.push('OT Days (÷12)', 'Daily Rate', 'OT Rate/hr', 'Basic Amt', 'OT Amt', 'Gross Amt', 'PF (12%)', 'PT', 'Supplier Adv', 'HO Adv', 'Net Payable');
          hd.push('Remark');
          const aoa = [
            [`Attendance Register — ${m.monthName} ${m.year} | Supplier: ${supTitle}`],
            [`Generated: ${new Date().toLocaleDateString('en-GB')} | Employees: ${rows.length}${EXPORT_ACTIVE_ONLY ? ' (Active only)' : ''}`],
            hd
          ];
          const seenHoFb = new Set();
          rows.forEach((emp, idx) => {
            const line = [idx + 1, emp.ep, emp.uan, emp.name, emp.desig, supKeyOf(emp.sup), emp.doj, emp.mob];
            for (let d = 1; d <= m.daysInMonth; d++) line.push(emp.days?.[d] || '');
            const s = emp.sum || {};
            const empFood = (Number(s.ph) || 0) + (Number(emp.f) || 0);
            line.push(s.p || 0, s.wo || 0, s.ph || 0, s.lv || 0, s.ab || 0, s.nh || 0, s.paid || 0, s.ot || 0, empFood);
            if (hasMoneyFb) {
              const est = calcEmpEst(s.p || 0, s.ot || 0, getEmpRateAdv(emp), getEmpHoAdv(emp, seenHoFb), { [m.monthKey || 'm']: emp });
              line.push(est.otDays || '', est.hasRate ? est.rate : '', est.hasRate ? est.otRateHr : '', est.hasRate ? est.basicAmt : '', est.hasRate ? est.otAmt : '', est.hasRate ? est.grossAmt : '', est.hasRate ? est.pfAmt : '', est.hasRate ? est.ptAmt : '', est.supAdv || '', est.hoAdv || '', (est.hasRate || est.totalDed > 0) ? est.netAmt : '');
            }
            line.push(emp.rem || '');
            aoa.push(line);
          });
          const ws = w.XLSX.utils.aoa_to_sheet(aoa);
          w.XLSX.utils.book_append_sheet(wb, ws, uniqueSheetName(`${m.monthName} ${m.year}`, used));
        });
        const outBuf = w.XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        return new Blob([outBuf], { type: HR.XT });
      }

      const wb = new w.ExcelJS.Workbook();
      wb.creator = HR.CO?.n || 'Shutdown HR Dashboard';
      const used = new Set();
      const thinBorder = { style: 'thin', color: { argb: 'FFCBD5E1' } };
      const allBorder = { top: thinBorder, left: thinBorder, bottom: thinBorder, right: thinBorder };

      datasets.forEach(({ m, rows }) => {
        const sName = uniqueSheetName(`${m.monthName} ${m.year}`, used);
        const ws = wb.addWorksheet(sName, {
          views: [{ state: 'frozen', xSplit: 4, ySplit: 4 }]
        });

        const fixedLeft = ['Sr', 'EP Number', 'UAN No', 'Name', 'Designation', 'Supplier', 'DOJ', 'Mobile'];
        const hasMoneyCols = !!HR.rateAdvance?.hasData?.() || !!HR.employee360?.hasHoAdvanceData?.();
        const fixedRight = hasMoneyCols
          ? ['Present', 'W/Off', 'P/H', 'Leave', 'Absent', 'NH', 'Total Paid', 'OT Hrs', 'Fooding (Days)', 'OT Days (÷12)', 'Daily Rate', 'OT Rate/hr', 'Basic Amt', 'OT Amt', 'Gross Amt', 'PF (12%)', 'PT', 'Supplier Adv', 'HO Adv', 'Net Payable', 'Remark']
          : ['Present', 'W/Off', 'P/H', 'Leave', 'Absent', 'NH', 'Total Paid', 'OT Hrs', 'Fooding (Days)', 'Remark'];
        const totalCols = fixedLeft.length + m.daysInMonth + fixedRight.length;

        // Title banner rows
        ws.addRow([`Attendance Register — ${m.monthName} ${m.year}   |   Supplier: ${supTitle}`]);
        ws.mergeCells(1, 1, 1, totalCols);
        const tCell = ws.getCell(1, 1);
        tCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
        tCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A5F' } };
        tCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        ws.getRow(1).height = 28;

        const filterTag = ACTIVE_FILTER !== 'all' ? ` · Filter: ${ACTIVE_FILTER.toUpperCase()}` : '';
        ws.addRow([`Employees: ${rows.length}${EXPORT_ACTIVE_ONLY ? ' (Active only)' : ' (All)'}${filterTag}   |   Generated: ${new Date().toLocaleDateString('en-GB')}   |   Hover day cells for daily OT hrs`]);
        ws.mergeCells(2, 1, 2, totalCols);
        const subCell = ws.getCell(2, 1);
        subCell.font = { italic: true, size: 9.5, color: { argb: 'FF334155' } };
        subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        ws.getRow(2).height = 19;

        // Weekday row (row 3) + Header row (row 4)
        const dowRowArr = new Array(fixedLeft.length).fill('');
        const hdrRowArr = fixedLeft.slice();
        for (let d = 1; d <= m.daysInMonth; d++) {
          const dow = new Date(m.year, m.monthIdx, d).getDay();
          dowRowArr.push(WEEKDAYS[dow].slice(0, 2));
          hdrRowArr.push(String(d).padStart(2, '0'));
        }
        fixedRight.forEach((h) => {
          dowRowArr.push('');
          hdrRowArr.push(h);
        });
        const dowRow = ws.addRow(dowRowArr);
        const hdrRow = ws.addRow(hdrRowArr);
        dowRow.height = 16;
        hdrRow.height = 26;

        for (let c = 1; c <= totalCols; c++) {
          const dc = dowRow.getCell(c);
          const isDayCol = c > fixedLeft.length && c <= fixedLeft.length + m.daysInMonth;
          const isSun = isDayCol && new Date(m.year, m.monthIdx, c - fixedLeft.length).getDay() === 0;
          dc.font = { bold: true, size: 8.5, color: { argb: isSun ? 'FFB91C1C' : 'FF475569' } };
          dc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isSun ? 'FFFEE2E2' : 'FFF1F5F9' } };
          dc.alignment = { vertical: 'middle', horizontal: 'center' };
          dc.border = allBorder;

          const hc = hdrRow.getCell(c);
          hc.font = { bold: true, size: 9.5, color: { argb: 'FFFFFFFF' } };
          hc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isSun ? 'FF991B1B' : 'FF2A4A77' } };
          hc.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
          hc.border = allBorder;
        }

        // Data rows
        const totals = { p: 0, wo: 0, ph: 0, lv: 0, ab: 0, nh: 0, paid: 0, ot: 0, f: 0, otDays: 0, basic: 0, otAmt: 0, gross: 0, pf: 0, pt: 0, adv: 0, hoAdv: 0, net: 0 };
        const seenHoXl = new Set();
        rows.forEach((emp, idx) => {
          const s = emp.sum || {};
          const ra = hasMoneyCols ? getEmpRateAdv(emp) : null;
          const ho = hasMoneyCols ? getEmpHoAdv(emp, seenHoXl) : { total: 0, count: 0 };
          const est = hasMoneyCols ? calcEmpEst(s.p || 0, s.ot || 0, ra, ho, { [m.monthKey || 'm']: emp }) : null;
          const empFood = (Number(s.ph) || 0) + (Number(emp.f) || 0);
          totals.p += Number(s.p) || 0;
          totals.wo += Number(s.wo) || 0;
          totals.ph += Number(s.ph) || 0;
          totals.lv += Number(s.lv) || 0;
          totals.ab += Number(s.ab) || 0;
          totals.nh += Number(s.nh) || 0;
          totals.paid += Number(s.paid) || 0;
          totals.ot += Number(s.ot) || 0;
          totals.f += empFood;
          if (est) {
            totals.otDays += est.otDays;
            totals.basic += est.basicAmt;
            totals.otAmt += est.otAmt;
            totals.gross += est.grossAmt;
            totals.pf += est.pfAmt;
            totals.pt += est.ptAmt;
            totals.adv += est.supAdv;
            totals.hoAdv += est.hoAdv;
            totals.net += est.netAmt;
          }

          const vals = [idx + 1, emp.ep || '', emp.uan || '', emp.name || '', emp.desig || '', supKeyOf(emp.sup), emp.doj || '', emp.mob || ''];
          for (let d = 1; d <= m.daysInMonth; d++) vals.push(emp.days?.[d] || '');
          vals.push(s.p || 0, s.wo || 0, s.ph || 0, s.lv || 0, s.ab || 0, s.nh || 0, s.paid || 0, s.ot || 0, empFood);
          if (hasMoneyCols) {
            vals.push(
              est.otDays || '',
              est.hasRate ? est.rate : '',
              est.hasRate ? est.otRateHr : '',
              est.hasRate ? est.basicAmt : '',
              est.hasRate ? est.otAmt : '',
              est.hasRate ? est.grossAmt : '',
              est.hasRate ? est.pfAmt : '',
              est.hasRate ? est.ptAmt : '',
              est.supAdv || '',
              est.hoAdv || '',
              (est.hasRate || est.totalDed > 0) ? est.netAmt : ''
            );
          }
          vals.push(emp.rem || (ra?.remarks || ''));
          const r = ws.addRow(vals);
          r.height = 19;

          for (let c = 1; c <= totalCols; c++) {
            const cell = r.getCell(c);
            cell.border = allBorder;
            cell.font = { size: 9.5, color: { argb: 'FF0F172A' } };
            if (c === 1) {
              cell.alignment = { vertical: 'middle', horizontal: 'center' };
            } else if (c <= fixedLeft.length) {
              cell.alignment = { vertical: 'middle', horizontal: c === 2 || c === 3 || c === 7 || c === 8 ? 'center' : 'left' };
              if (c === 4) cell.font = { bold: true, size: 9.5, color: { argb: 'FF0F172A' } };
              if ((c === 3 || c === 8) && vals[c - 1]) cell.numFmt = '@';
            } else if (c <= fixedLeft.length + m.daysInMonth) {
              const d = c - fixedLeft.length;
              const code = emp.days?.[d] || '';
              const otVal = emp.ot?.[d] || 0;
              cell.alignment = { vertical: 'middle', horizontal: 'center' };
              if (code && XL_CODE_STYLE[code]) {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL_CODE_STYLE[code].bg } };
                cell.font = { bold: true, size: 8.5, color: { argb: XL_CODE_STYLE[code].fg } };
              }
              if (otVal > 0) {
                cell.note = `OT: ${otVal} hrs`;
              }
            } else if (c < totalCols) {
              cell.alignment = { vertical: 'middle', horizontal: 'center' };
              if (c === fixedLeft.length + m.daysInMonth + 7) {
                cell.font = { bold: true, size: 9.5, color: { argb: 'FF14532D' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
              } else if (c === fixedLeft.length + m.daysInMonth + 8 && (s.ot || 0) > 0) {
                cell.font = { bold: true, size: 9.5, color: { argb: 'FF1D4ED8' } };
              } else if (c === fixedLeft.length + m.daysInMonth + 9 && (emp.f || 0) > 0) {
                cell.font = { bold: true, size: 9.5, color: { argb: 'FFB45309' } };
              }
            } else {
              cell.alignment = { vertical: 'middle', horizontal: 'left' };
            }
          }
        });

        // Totals row
        const totArr = ['', '', '', `TOTAL (${rows.length} Employees)`, '', '', '', ''];
        for (let d = 1; d <= m.daysInMonth; d++) totArr.push('');
        totArr.push(totals.p, totals.wo, totals.ph, totals.lv, totals.ab, totals.nh, totals.paid, totals.ot, totals.f);
        if (hasMoneyCols) totArr.push(Math.round(totals.otDays * 100) / 100, '', '', totals.basic, totals.otAmt, totals.gross, totals.pf, totals.pt, totals.adv, totals.hoAdv, totals.net);
        totArr.push('');
        const tRow = ws.addRow(totArr);
        tRow.height = 22;
        for (let c = 1; c <= totalCols; c++) {
          const cell = tRow.getCell(c);
          cell.font = { bold: true, size: 9.5, color: { argb: 'FF0F172A' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
          cell.border = allBorder;
          cell.alignment = { vertical: 'middle', horizontal: c === 4 ? 'left' : 'center' };
        }

        // Column widths
        const widths = [5, 15, 14, 26, 20, 18, 12, 13];
        widths.forEach((wd, i) => { ws.getColumn(i + 1).width = wd; });
        for (let d = 1; d <= m.daysInMonth; d++) ws.getColumn(fixedLeft.length + d).width = 5.4;
        const rightWidths = hasMoneyCols
          ? [8, 7, 6.5, 7, 7, 6, 9.5, 8, 11, 10, 10, 10, 12, 11, 12, 10.5, 8.5, 12, 11, 13, 18]
          : [8, 7, 6.5, 7, 7, 6, 9.5, 8, 11, 18];
        rightWidths.forEach((wd, i) => {
          ws.getColumn(fixedLeft.length + m.daysInMonth + i + 1).width = wd;
        });

        ws.autoFilter = {
          from: { row: 4, column: 1 },
          to: { row: 4 + rows.length, column: totalCols }
        };
        ws.pageSetup = {
          orientation: 'landscape',
          paperSize: 8, // A3
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          printTitlesRow: '1:4'
        };
      });

      // Add combined Summary sheet when 2+ months are loaded
      if (datasets.length >= 2) {
        const hasMoneySum = !!HR.rateAdvance?.hasData?.() || !!HR.employee360?.hasHoAdvanceData?.();
        const sumMap = new Map();
        datasets.forEach(({ mk, rows }) => {
          rows.forEach((emp, ri) => {
            const key = normEp(emp.ep) || `__NOEP_${mk}_${ri}`;
            if (!sumMap.has(key)) {
              sumMap.set(key, {
                ep: emp.ep || '',
                uan: emp.uan || '',
                name: emp.name || '',
                desig: emp.desig || '',
                sup: supKeyOf(emp.sup),
                mob: emp.mob || '',
                rate: emp.rate,
                adv: emp.adv,
                byM: {},
                totP: 0, totPaid: 0, totOt: 0, totF: 0
              });
            }
            const en = sumMap.get(key);
            if (!en.uan && emp.uan) en.uan = emp.uan;
            if (!en.mob && emp.mob) en.mob = emp.mob;
            en.byM[mk] = emp;
            en.totP += Number(emp.sum?.p) || 0;
            en.totPaid += Number(emp.sum?.paid) || 0;
            en.totOt += Number(emp.sum?.ot) || 0;
            en.totF += (Number(emp.sum?.ph) || 0) + (Number(emp.f) || 0);
          });
        });
        const sumList = Array.from(sumMap.values()).sort((a, b) => a.sup.localeCompare(b.sup) || a.name.localeCompare(b.name));
        // Build strict EP-number-only Bank details & Bank Audit lookup from Master Sheet (HR.D)
        const masterBankMap = new Map();
        const acEpIndex = new Map();
        const nn = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '');
        if (HR.D && HR.D.fe >= 0 && Array.isArray(HR.D.rows)) {
          const md = HR.D;
          for (let ri = 0; ri < md.rows.length; ri++) {
            const mr = md.rows[ri];
            const mep = normEp(mr[md.fe]);
            const acRaw = md.ba >= 0 ? normStr(mr[md.ba]) : '';
            const acDig = acRaw.replace(/\D/g, '');
            const mnm = md.fn >= 0 ? normStr(mr[md.fn]) : '';
            if (acDig) {
              if (!acEpIndex.has(acDig)) acEpIndex.set(acDig, { eps: new Set(), names: new Set() });
              const grp = acEpIndex.get(acDig);
              if (mep) grp.eps.add(mep);
              if (mnm) grp.names.add(nn(mnm));
            }
            if (!mep || masterBankMap.has(mep)) continue;
            masterBankMap.set(mep, {
              ac: acRaw,
              ifsc: md.bf >= 0 ? normStr(mr[md.bf]).toUpperCase() : '',
              bank: md.bn >= 0 ? normStr(mr[md.bn]) : '',
              bp: md.bp >= 0 ? normStr(mr[md.bp]) : '',
              name: mnm
            });
          }
        }
        const auditBankRow = (epStr) => {
          if (!HR.D || !Array.isArray(HR.D.rows)) return { ac: '', ifsc: '', bank: '', remark: 'Master Sheet not loaded', status: 'warn' };
          const ek = normEp(epStr);
          if (!ek) return { ac: '', ifsc: '', bank: '', remark: 'EP missing', status: 'warn' };
          const b = masterBankMap.get(ek);
          if (!b) return { ac: '', ifsc: '', bank: '', remark: 'EP not found in Master Sheet', status: 'warn' };
          const issues = [];
          const ac = b.ac;
          const acDig = ac.replace(/\D/g, '');
          const ifr = b.ifsc;
          const ifc = ifr.toUpperCase().replace(/[^A-Z0-9]/g, '');
          const bk = b.bank;
          if (!ac) issues.push('A/C missing');
          else if (!/^\d{9,18}$/.test(ac)) {
            issues.push(/\D/.test(ac) ? 'Non-digit chars in A/C' : ac.length < 9 ? `A/C < 9 digits (${ac.length})` : `A/C > 18 digits (${ac.length})`);
          }
          if (!ifr) issues.push('IFSC missing');
          else if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifr)) {
            if (/^[A-Z]{4}O[A-Z0-9]{6}$/.test(ifc)) issues.push(`IFSC has O instead of 0 (${ifc.slice(0, 4)}0${ifc.slice(5)})`);
            else issues.push(ifc.length !== 11 ? `IFSC invalid (${ifc.length} chars, need 11)` : 'IFSC invalid format');
          }
          if (!bk) issues.push('Bank name missing');
          if (bk && ifc.length >= 4 && HR.bmatch && HR.bmatch(ifc.slice(0, 4), bk) === false) {
            issues.push(`Bank/IFSC mismatch (${bk} vs ${ifc.slice(0, 4)} ${HR.BK?.[ifc.slice(0, 4)] || ''})`.trim());
          }
          if (acDig) {
            const grp = acEpIndex.get(acDig);
            if (grp && grp.eps.size > 1) {
              issues.push(grp.names.size > 1 ? `Shared A/C (${grp.eps.size} diff EPs/names)` : `Duplicate A/C (${grp.eps.size} EPs)`);
            }
          }
          if (b.bp && b.name && nn(b.bp) && nn(b.name) && nn(b.bp) !== nn(b.name)) {
            issues.push(`Name as per bank differs (${b.bp})`);
          }
          return {
            ac: b.ac,
            ifsc: b.ifsc,
            bank: b.bank,
            remark: issues.length ? issues.join('; ') : 'OK',
            status: issues.length ? 'bad' : 'ok'
          };
        };
        const ws = wb.addWorksheet(uniqueSheetName('Total Summary', used), {
          views: [{ state: 'frozen', xSplit: 4, ySplit: 3 }]
        });
        const hd = ['Sr', 'EP Number', 'UAN No', 'Name', 'Designation', 'Supplier', 'Mobile'];
        datasets.forEach(({ m }) => {
          const sm = SHORT_MONTHS[m.monthIdx];
          hd.push(`${sm} P`, `${sm} OT`, `${sm} Food(d)`);
        });
        hd.push('Total Present', 'Total Paid', 'Total OT Hrs', 'Total Fooding (Days)');
        let netColIdx = -1;
        if (hasMoneySum) {
          hd.push('OT Days (÷12)', 'Daily Rate', 'OT Rate/hr', 'Basic Amt', 'OT Amt', 'Gross Amt', 'PF (12%)', 'PT', 'Supplier Adv', 'HO Adv', 'Net Payable');
          netColIdx = hd.length;
        }
        const acColIdx = hd.length + 1;
        const ifscColIdx = hd.length + 2;
        const bankColIdx = hd.length + 3;
        const bankRemColIdx = hd.length + 4;
        hd.push('A/c No.', 'IFSC', 'Bank name', 'Bank Audit Remarks');
        ws.addRow([`Combined Attendance Summary   |   Supplier: ${supTitle}`]);
        ws.mergeCells(1, 1, 1, hd.length);
        const tc = ws.getCell(1, 1);
        tc.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
        tc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A5F' } };
        tc.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        ws.getRow(1).height = 28;
        ws.addRow([`Months: ${datasets.map((d) => `${d.m.monthName} ${d.m.year}`).join(', ')}   |   Employees: ${sumList.length}   |   12 hrs OT = 1 Present   |   PF 12% (cap ₹25k/mo) · PT ₹200 (Gross ≥ ₹12k/mo)   |   Fooding: Days only   |   Bank details & audit: Master Sheet (EP match)   |   Generated: ${new Date().toLocaleDateString('en-GB')}`]);
        ws.mergeCells(2, 1, 2, hd.length);
        ws.getCell(2, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        ws.getCell(2, 1).font = { italic: true, size: 9.5, color: { argb: 'FF334155' } };
        ws.getRow(2).height = 19;

        const hr = ws.addRow(hd);
        hr.height = 26;
        hr.eachCell((c) => {
          c.font = { bold: true, size: 9.5, color: { argb: 'FFFFFFFF' } };
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2A4A77' } };
          c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
          c.border = allBorder;
        });

        let sumOtDays = 0, sumBasic = 0, sumOtAmt = 0, sumGross = 0, sumPf = 0, sumPt = 0, sumAdv = 0, sumHoAdv = 0, sumNet = 0;
        let bankOkCount = 0, bankIssueCount = 0;
        const seenHoSum = new Set();
        sumList.forEach((en, idx) => {
          const vals = [idx + 1, en.ep, en.uan, en.name, en.desig, en.sup, en.mob];
          datasets.forEach(({ mk }) => {
            const rec = en.byM[mk];
            const mf = (Number(rec?.sum?.ph) || 0) + (Number(rec?.f) || 0);
            vals.push(rec?.sum?.p || 0, rec?.sum?.ot || 0, mf);
          });
          vals.push(en.totP, en.totPaid, en.totOt, en.totF);
          if (hasMoneySum) {
            const est = calcEmpEst(en.totP, en.totOt, getEmpRateAdv(en), getEmpHoAdv(en, seenHoSum), en.byM);
            sumOtDays += est.otDays;
            sumBasic += est.basicAmt;
            sumOtAmt += est.otAmt;
            sumGross += est.grossAmt;
            sumPf += est.pfAmt;
            sumPt += est.ptAmt;
            sumAdv += est.supAdv;
            sumHoAdv += est.hoAdv;
            sumNet += est.netAmt;
            vals.push(
              est.otDays || '',
              est.hasRate ? est.rate : '',
              est.hasRate ? est.otRateHr : '',
              est.hasRate ? est.basicAmt : '',
              est.hasRate ? est.otAmt : '',
              est.hasRate ? est.grossAmt : '',
              est.hasRate ? est.pfAmt : '',
              est.hasRate ? est.ptAmt : '',
              est.supAdv || '',
              est.hoAdv || '',
              (est.hasRate || est.totalDed > 0) ? est.netAmt : ''
            );
          }
          const bInfo = auditBankRow(en.ep);
          if (bInfo.status === 'ok') bankOkCount++; else bankIssueCount++;
          vals.push(bInfo.ac, bInfo.ifsc, bInfo.bank, bInfo.remark);
          const r = ws.addRow(vals);
          r.height = 19;
          for (let c = 1; c <= hd.length; c++) {
            const cell = r.getCell(c);
            cell.border = allBorder;
            cell.font = { size: 9.5, bold: c === 4 || c === netColIdx };
            cell.alignment = { vertical: 'middle', horizontal: (c === 4 || c === 5 || c === 6 || c === bankColIdx || c === bankRemColIdx) ? 'left' : 'center', wrapText: c === bankRemColIdx };
            if ((c === 3 || c === 7 || c === acColIdx) && vals[c - 1]) cell.numFmt = '@';
            if (c === bankRemColIdx) {
              if (bInfo.status === 'ok') {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
                cell.font = { bold: true, size: 9, color: { argb: 'FF15803D' } };
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
              } else if (bInfo.status === 'bad') {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
                cell.font = { bold: true, size: 9, color: { argb: 'FFB91C1C' } };
              } else {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
                cell.font = { size: 9, color: { argb: 'FFB45309' } };
              }
            }
          }
        });

        const totVals = ['', '', '', `TOTAL (${sumList.length} Employees)`, '', '', ''];
        datasets.forEach(({ mk }) => {
          let mp = 0, mo = 0, mf = 0;
          sumList.forEach((en) => {
            const rec = en.byM[mk];
            mp += Number(rec?.sum?.p) || 0;
            mo += Number(rec?.sum?.ot) || 0;
            mf += (Number(rec?.sum?.ph) || 0) + (Number(rec?.f) || 0);
          });
          totVals.push(mp, mo, mf);
        });
        totVals.push(
          sumList.reduce((s, e) => s + e.totP, 0),
          sumList.reduce((s, e) => s + e.totPaid, 0),
          sumList.reduce((s, e) => s + e.totOt, 0),
          sumList.reduce((s, e) => s + e.totF, 0)
        );
        if (hasMoneySum) {
          totVals.push(Math.round(sumOtDays * 100) / 100, '', '', sumBasic, sumOtAmt, sumGross, sumPf, sumPt, sumAdv, sumHoAdv, sumNet);
        }
        totVals.push('', '', '', `OK: ${bankOkCount} | Issues: ${bankIssueCount}`);
        const tr = ws.addRow(totVals);
        tr.height = 22;
        for (let c = 1; c <= hd.length; c++) {
          const cell = tr.getCell(c);
          cell.font = { bold: true, size: 9.5 };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
          cell.border = allBorder;
          cell.alignment = { vertical: 'middle', horizontal: c === 4 ? 'left' : 'center' };
        }

        [5, 15, 14, 26, 20, 18, 13].forEach((wd, i) => { ws.getColumn(i + 1).width = wd; });
        for (let c = 8; c <= hd.length; c++) ws.getColumn(c).width = 11.5;
        ws.getColumn(acColIdx).width = 21;
        ws.getColumn(ifscColIdx).width = 15;
        ws.getColumn(bankColIdx).width = 26;
        ws.getColumn(bankRemColIdx).width = 34;
        ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + sumList.length, column: hd.length } };
        ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:3' };
      }

      return new Blob([await wb.xlsx.writeBuffer()], { type: HR.XT });
    });
  }

  async function exportSupplierPdf() {
    const monthKeys = Object.keys(STORE.months).sort();
    if (!monthKeys.length) {
      HR.say('#ac-msg', 'Upload at least one attendance Excel file first.', 1);
      return;
    }
    const datasets = monthKeys.map((mk) => ({
      mk,
      m: STORE.months[mk],
      rows: getMonthExportRows(STORE.months[mk])
    }));
    const totalMatches = datasets.reduce((s, d) => s + d.rows.length, 0);
    if (!totalMatches) {
      HR.say('#ac-msg', 'No matching employees found for this Supplier / filter. Try unchecking "Active only".', 1);
      HR.toast('No matching rows to export', 'er');
      return;
    }

    const supTitle = SELECTED_SUP === '__ALL__' ? 'All Suppliers' : SELECTED_SUP;
    const includeSupCol = SELECTED_SUP === '__ALL__';
    const fname = `${buildExportBaseName(monthKeys)}.pdf`;

    await HR.xo('#ac-msg', fname, async () => {
      if (!w.jspdf || !w.jspdf.jsPDF) throw new Error('PDF library still loading.');
      const { jsPDF } = w.jspdf;
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
      const PW = doc.internal.pageSize.getWidth(); // 420
      const PH = doc.internal.pageSize.getHeight(); // 297
      const leftMargin = 8;
      const rightMargin = 8;
      const usableW = PW - leftMargin - rightMargin; // 404mm

      datasets.forEach(({ m, rows }, sIdx) => {
        if (sIdx > 0) doc.addPage('a3', 'landscape');
        if (!rows.length) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(13);
          doc.setTextColor(31, 58, 95);
          doc.text(`Attendance Register — ${m.monthName} ${m.year}`, leftMargin, 14);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(10);
          doc.setTextColor(90, 103, 133);
          doc.text(`Supplier: ${supTitle} — No matching records for this month.`, leftMargin, 24);
          return;
        }

        const fixedLeft = ['Sr', 'EP No', 'Name', 'Designation'];
        if (includeSupCol) fixedLeft.push('Supplier');
        const fixedRight = ['P', 'WO', 'PH', 'L', 'AB', 'Paid', 'OT', 'F'];
        const dayStartIdx = fixedLeft.length;
        const dayEndIdx = dayStartIdx + m.daysInMonth - 1;

        const hd = [...fixedLeft];
        for (let d = 1; d <= m.daysInMonth; d++) {
          const dow = WEEKDAYS[new Date(m.year, m.monthIdx, d).getDay()].slice(0, 2);
          hd.push(`${String(d).padStart(2, '0')}\n${dow}`);
        }
        hd.push(...fixedRight);

        const body = [];
        const totals = { p: 0, wo: 0, ph: 0, lv: 0, ab: 0, paid: 0, ot: 0, f: 0 };
        rows.forEach((emp, idx) => {
          const s = emp.sum || {};
          totals.p += Number(s.p) || 0;
          totals.wo += Number(s.wo) || 0;
          totals.ph += Number(s.ph) || 0;
          totals.lv += Number(s.lv) || 0;
          totals.ab += Number(s.ab) || 0;
          totals.paid += Number(s.paid) || 0;
          totals.ot += Number(s.ot) || 0;
          totals.f += Number(emp.f) || 0;

          const row = [String(idx + 1), emp.ep || '', emp.name || '', emp.desig || ''];
          if (includeSupCol) row.push(supKeyOf(emp.sup));
          for (let d = 1; d <= m.daysInMonth; d++) {
            const code = emp.days?.[d] || '';
            const otv = emp.ot?.[d] || 0;
            row.push(otv > 0 ? `${code || '-'}\n+${otv}h` : code);
          }
          row.push(
            String(s.p || 0),
            String(s.wo || 0),
            String(s.ph || 0),
            String(s.lv || 0),
            String(s.ab || 0),
            String(s.paid || 0),
            s.ot ? `${s.ot}h` : '0',
            String(emp.f || 0)
          );
          body.push(row);
        });

        const totRow = ['', '', `TOTAL (${rows.length})`, ''];
        if (includeSupCol) totRow.push('');
        for (let d = 1; d <= m.daysInMonth; d++) totRow.push('');
        totRow.push(
          String(totals.p),
          String(totals.wo),
          String(totals.ph),
          String(totals.lv),
          String(totals.ab),
          String(totals.paid),
          `${totals.ot}h`,
          String(totals.f)
        );
        body.push(totRow);

        // Column widths summing to 404mm
        const leftWidths = includeSupCol ? [7, 23, 35, 22, 22] : [7, 23, 40, 26];
        const rightWidths = [7.5, 7.5, 7.5, 6.5, 7, 9, 10, 6.5];
        const fixedSum = leftWidths.reduce((a, b) => a + b, 0) + rightWidths.reduce((a, b) => a + b, 0);
        const dayW = (usableW - fixedSum) / m.daysInMonth;
        const colWidths = [...leftWidths, ...Array(m.daysInMonth).fill(dayW), ...rightWidths];
        const colStyles = {};
        colWidths.forEach((cw, ci) => {
          colStyles[ci] = {
            cellWidth: cw,
            halign: (ci === 2 || ci === 3 || (includeSupCol && ci === 4)) ? 'left' : 'center'
          };
        });

        doc.autoTable({
          head: [hd],
          body,
          margin: { top: 24, left: leftMargin, right: rightMargin, bottom: 18 },
          tableWidth: usableW,
          theme: 'grid',
          showHead: 'everyPage',
          styles: {
            fontSize: 5.8,
            cellPadding: { top: 0.9, bottom: 0.9, left: 0.5, right: 0.5 },
            overflow: 'linebreak',
            lineColor: [185, 196, 212],
            lineWidth: 0.12,
            textColor: [15, 23, 42],
            valign: 'middle'
          },
          headStyles: {
            fillColor: [31, 58, 95],
            textColor: 255,
            fontSize: 5.8,
            fontStyle: 'bold',
            halign: 'center'
          },
          columnStyles: colStyles,
          didParseCell: (data) => {
            if (data.section === 'head') {
              const ci = data.column.index;
              if (ci >= dayStartIdx && ci <= dayEndIdx) {
                const d = ci - dayStartIdx + 1;
                if (new Date(m.year, m.monthIdx, d).getDay() === 0) {
                  data.cell.styles.fillColor = [153, 27, 27];
                }
              }
              return;
            }
            if (data.section !== 'body') return;
            const isTotal = data.row.index === body.length - 1;
            if (isTotal) {
              data.cell.styles.fillColor = [226, 232, 240];
              data.cell.styles.fontStyle = 'bold';
              data.cell.styles.fontSize = 6.2;
              return;
            }
            const ci = data.column.index;
            if (ci >= dayStartIdx && ci <= dayEndIdx) {
              const raw = String(data.cell.raw || '');
              const code = raw.split('\n')[0].trim().toUpperCase();
              const st = PDF_CODE_STYLE[code];
              if (st) {
                data.cell.styles.fillColor = st.bg;
                data.cell.styles.textColor = st.fg;
                data.cell.styles.fontStyle = 'bold';
                data.cell.styles.fontSize = raw.includes('\n') ? 4.9 : 5.5;
              }
            } else if (ci === dayEndIdx + 6) {
              data.cell.styles.fontStyle = 'bold';
              data.cell.styles.fillColor = [236, 253, 245];
              data.cell.styles.textColor = [20, 83, 45];
            } else if (ci === dayEndIdx + 7 && String(data.cell.raw || '') !== '0') {
              data.cell.styles.fontStyle = 'bold';
              data.cell.styles.textColor = [29, 78, 216];
            } else if (ci === dayEndIdx + 8 && String(data.cell.raw || '') !== '0') {
              data.cell.styles.fontStyle = 'bold';
              data.cell.styles.textColor = [180, 83, 9];
            }
          },
          didDrawPage: () => {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(13);
            doc.setTextColor(31, 58, 95);
            doc.text(`Attendance Register — ${m.monthName} ${m.year}`, leftMargin, 10);
            if (HR.CO?.n) {
              doc.setFontSize(10);
              doc.text(HR.CO.n, PW - rightMargin, 10, { align: 'right' });
            }
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.5);
            doc.setTextColor(60, 72, 92);
            const scope = `${EXPORT_ACTIVE_ONLY ? 'Active Only' : 'All Employees'}${ACTIVE_FILTER !== 'all' ? ` · ${ACTIVE_FILTER.toUpperCase()}` : ''}`;
            doc.text(`Supplier: ${supTitle}   |   Employees: ${rows.length} (${scope})   |   Generated: ${new Date().toLocaleDateString('en-GB')}`, leftMargin, 15.5);
            doc.setFontSize(7);
            doc.setTextColor(90, 103, 133);
            doc.text('Legend: P = Present  |  H/D = Half Day  |  P/H = Fooding  |  F = Fooding Only  |  W/OFF = Weekoff  |  L = Leave  |  AB = Absent  |  PP = Nat. Holiday  |  +Xh = OT Hours', leftMargin, 20.5);
          }
        });
      });

      const pages = doc.getNumberOfPages();
      for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc.setFontSize(7.5);
        doc.setTextColor(90, 103, 133);
        doc.text(`Page ${i} of ${pages}`, PW - rightMargin, PH - 5, { align: 'right' });
        doc.text(`${HR.CO?.n ? HR.CO.n + ' | ' : ''}Shutdown HR & Payroll System — Supplier: ${supTitle}`, leftMargin, PH - 5);
      }

      // Signature lines on final page if room permits
      doc.setPage(pages);
      const lastY = doc.lastAutoTable ? doc.lastAutoTable.finalY : PH - 30;
      const ySig = Math.min(lastY + 12, PH - 13);
      if (ySig > lastY + 4) {
        doc.setDrawColor(140);
        doc.setFontSize(8);
        doc.setTextColor(40);
        const labels = ['Prepared By (HR / Time Office)', 'Checked By (Contractor / Admin)', 'Approved By (Site / Plant Head)'];
        const xs = [24, PW / 2 - 28, PW - 80];
        labels.forEach((lbl, idx) => {
          doc.line(xs[idx], ySig, xs[idx] + 56, ySig);
          doc.text(lbl, xs[idx], ySig + 4);
        });
      }

      return doc.output('blob');
    });
  }

  async function handleRateAdvFile(file) {
    if (!file || !HR.rateAdvance) return;
    try {
      HR.say('#ac-msg', `Reading Rate & Advance sheet "${file.name}"...`, 0);
      HR.reportUploadStatus?.('ar-ra-file', `Reading "${file.name}"...`, '');
      const parsed = await HR.rateAdvance.importFile(file);
      renderRateAdvChip();
      renderReport();
      renderDashboard();
      const okMsg = `Loaded Rate & Advance: ${HR.N(parsed.uniqueEpCount)} unique EPs (${HR.N(parsed.ratedCount)} rated, ${HR.N(parsed.advCount)} advances, ${HR.rateAdvance.fmtInr(parsed.totalAdvance)} total${parsed.duplicateEpCount ? `, ${parsed.duplicateEpCount} dup EPs` : ''}).`;
      HR.say('#ac-msg', okMsg, 'ok');
      HR.reportUploadStatus?.('ar-ra-file', okMsg, 'ok');
      HR.toast(`Rate & Advance loaded (${HR.N(parsed.uniqueEpCount)} EPs)`, 'ok');
    } catch (err) {
      HR.say('#ac-msg', `Rate/Advance import failed: ${err.message || err}`, 1);
      HR.reportUploadStatus?.('ar-ra-file', `Import failed: ${err.message || err}`, 'er');
      HR.toast('Rate/Advance import failed', 'er');
    }
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => /\.(xlsx?|xlsm|csv)$/i.test(f.name));
    if (!files.length) {
      const m = 'Please select valid .xlsx or .xls Attendance / Salary Excel files.';
      HR.say('#ac-msg', m, 1);
      HR.reportUploadStatus?.('ac-file', m, 'er');
      return;
    }
    if (!w.XLSX) {
      const m = 'SheetJS library is still loading. Please try again in a second.';
      HR.say('#ac-msg', m, 1);
      HR.reportUploadStatus?.('ac-file', m, 'er');
      return;
    }

    HR.say('#ac-msg', `Reading ${files.length} Excel file(s)...`, 0);
    HR.reportUploadStatus?.('ac-file', `Reading ${files.length} Attendance Calendar file(s)...`, '');
    await new Promise((r) => setTimeout(r, 16)); // let browser paint status before heavy XLSX.read
    const loadedLabels = [];
    const errors = [];

    for (const file of files) {
      try {
        await new Promise((r) => setTimeout(r, 0));
        const buf = await file.arrayBuffer();
        const wb = w.XLSX.read(buf, { type: 'array' });
        // Always try parsing as Form XVI Attendance FIRST so multi-tab workbooks (Attendance + WAGES SHEET)
        // are NEVER misclassified as standalone Rate/Advance files!
        let parsed = null;
        let attErr = null;
        try {
          parsed = parseWorkbook(wb, file.name);
        } catch (e) {
          attErr = e;
        }
        if (parsed) {
          STORE.months[parsed.monthKey] = parsed;
          loadedLabels.push(`${parsed.monthName} ${parsed.year} (${parsed.activeCount} active)`);
          continue;
        }
        if (HR.rateAdvance?.isRateAdvWorkbook?.(wb)) {
          const ra = await HR.rateAdvance.importWorkbook(wb, file.name);
          loadedLabels.push(`Rate & Advance (${HR.N(ra.uniqueEpCount)} EPs, Adv ${HR.rateAdvance.fmtInr(ra.totalAdvance)})`);
          continue;
        }
        throw attErr || new Error('Unrecognized attendance Excel format.');
      } catch (err) {
        errors.push(`${file.name}: ${err.message || 'Parse error'}`);
      }
    }

    INDEX_CACHE = { sig: '', data: null };
    const savedOk = saveStore();
    renderMonthsBar();
    renderRateAdvChip();
    renderSuggestions(false);
    renderReport();
    renderDashboard();

    if (errors.length && !loadedLabels.length) {
      const msg = errors.join(' | ');
      HR.say('#ac-msg', msg, 1);
      HR.reportUploadStatus?.('ac-file', msg, 'er');
    } else if (errors.length) {
      const msg = `Loaded: ${loadedLabels.join(', ')}. Warnings: ${errors.join(' | ')}`;
      HR.say('#ac-msg', msg, 1);
      HR.reportUploadStatus?.('ac-file', msg, 'er');
    } else {
      const note = savedOk ? '' : ' (Displayed in memory — browser storage limit reached; clear old months to persist)';
      const msg = `Loaded ${loadedLabels.join(' & ')} successfully.${note} Search any EP Number or Name below.`;
      HR.say('#ac-msg', msg, savedOk ? 0 : 1);
      HR.reportUploadStatus?.('ac-file', `Loaded: ${loadedLabels.join(' & ')}${note}`, savedOk ? 'ok' : 'er');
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
    renderRateAdvChip();
    renderSuggestions(false);
    renderReport();
    renderDashboard();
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

    const raInput = $('#ac-ra-file');
    $('#ac-ra-pick')?.addEventListener('click', () => raInput?.click());
    raInput?.addEventListener('change', (e) => {
      if (e.target.files?.[0]) handleRateAdvFile(e.target.files[0]);
      e.target.value = '';
    });

    $('#ac-ra-chip')?.addEventListener('click', async (e) => {
      if (e.target.closest('[data-ra-clear]')) {
        await HR.rateAdvance?.clear?.();
        HR.say('#ac-msg', 'Cleared Rate & Supplier Advance sheet.', 0);
        return;
      }
      if (e.target.closest('[data-ra-info]')) {
        HR.rateAdvance?.openSummaryModal?.();
      }
    });

    HR.rateAdvance?.onChange?.(() => {
      renderRateAdvChip();
      const view = $('#v-ac');
      if (view && !view.hidden && Object.keys(STORE.months).length) {
        renderReport();
        renderDashboard();
      }
    });

    HR.employee360?.onSheetsChange?.(() => {
      const view = $('#v-ac');
      if (view && !view.hidden && Object.keys(STORE.months).length) {
        renderReport();
        renderDashboard();
      }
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
      SELECTED_SUP = '__ALL__';
      saveStore();
      renderMonthsBar();
      renderSuggestions();
      renderReport();
      renderDashboard();
      HR.say('#ac-msg', 'Cleared saved attendance sheets.', 0);
    });

    $('#ac-sup-sel')?.addEventListener('change', (e) => {
      SELECTED_SUP = e.target.value || '__ALL__';
      updateExportMeta();
      renderSuggestions(false);
    });

    $('#ac-sup-active')?.addEventListener('change', (e) => {
      EXPORT_ACTIVE_ONLY = !!e.target.checked;
      updateExportMeta();
    });

    $('#ac-sup-xl')?.addEventListener('click', exportSupplierExcel);
    $('#ac-sup-pdf')?.addEventListener('click', exportSupplierPdf);

    $('#ac-months-bar')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-delm]');
      if (!btn) return;
      const k = btn.dataset.delm;
      delete STORE.months[k];
      saveStore();
      renderMonthsBar();
      renderSuggestions();
      renderReport();
      renderDashboard();
    });

    function syncKbActive(items) {
      items.forEach((el, idx) => el.classList.toggle('kb-active', idx === KB_IDX));
      const cur = items[KB_IDX];
      if (cur) cur.scrollIntoView({ block: 'nearest' });
    }

    $('#ac-q')?.addEventListener('focus', () => renderSuggestions(true));
    $('#ac-q')?.addEventListener('input', () => {
      const qVal = $('#ac-q')?.value || '';
      const dash = $('#ac-dashboard');
      if (qVal.trim()) {
        if (dash && !dash.hidden) dash.hidden = true; // hide immediately on first char
      }
      if (SEARCH_TIMER) clearTimeout(SEARCH_TIMER);
      SEARCH_TIMER = setTimeout(() => {
        renderSuggestions(true);
        if (!qVal.trim()) renderDashboard();
      }, 110);
    });
    $('#ac-q')?.addEventListener('search', () => renderDashboard());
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
      renderDashboard();
      $('#ac-q')?.focus();
    });

    $('#ac-filter-sel')?.addEventListener('change', (e) => {
      ACTIVE_FILTER = e.target.value || 'all';
      updateExportMeta();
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

  async function refresh() {
    bindEvents();
    await HR.rateAdvance?.load?.();
    renderMonthsBar();
    renderRateAdvChip();
    renderSuggestions(false);
    renderReport();
    renderDashboard();
  }

  HR.attCalendar = {
    refresh,
    bindEvents,
    parseWorkbook,
    getStore: () => STORE,
    removeMonth: (k) => {
      if (!STORE.months[k]) return;
      delete STORE.months[k];
      INDEX_CACHE = { sig: '', data: null };
      saveStore();
      renderMonthsBar();
      renderSuggestions(false);
      renderReport();
      renderDashboard();
      HR.refreshUploadHub?.();
    },
    clearAll: () => {
      STORE = { months: {} };
      SELECTED_KEY = '';
      SELECTED_SUP = '__ALL__';
      INDEX_CACHE = { sig: '', data: null };
      saveStore();
      renderMonthsBar();
      renderSuggestions(false);
      renderReport();
      renderDashboard();
      HR.refreshUploadHub?.();
    }
  };
})(window);
