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

  function detectMonthYear(rows) {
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

    // Fallback: check header row (row 13) col 8
    if (monthIdx < 0) {
      for (let r = 10; r < Math.min(18, rows.length); r++) {
        const s = normStr((rows[r] || [])[8]).toLowerCase();
        const m = MONTH_NAMES.findIndex((mn) => mn.toLowerCase() === s);
        if (m >= 0) {
          monthIdx = m;
          break;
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

  function findHeaderInfo(rows) {
    let hdrIdx = -1;
    for (let r = 8; r < Math.min(25, rows.length); r++) {
      const row = rows[r] || [];
      const hasEp = row.some((c) => /ep\s*number/i.test(normStr(c)));
      const hasName = row.some((c) => /employee.*name/i.test(normStr(c)));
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
    const nameCol = colOf(/employee.*name/i, 3);
    const desigCol = colOf(/designation/i, 5);
    const supCol = colOf(/sup+lier/i, 6);
    const dojCol = colOf(/date\s*of\s*joining/i, 7);

    // Day columns start at 8 (or first numeric '01' in hdrIdx + 1)
    let dayStart = 8;
    const dayRow = rows[hdrIdx + 1] || [];
    const d1 = dayRow.findIndex((c) => normStr(c) === '01' || normStr(c) === '1');
    if (d1 >= 0) dayStart = d1;

    const remarkCol = colOf(/remark/i, 49);
    return {
      hdrIdx,
      epCol,
      uanCol,
      nameCol,
      desigCol,
      supCol,
      dojCol,
      dayStart,
      presentCol: colOf(/present\s*&?\s*half/i, 39),
      woffCol: colOf(/w\/?off\s*&?\s*c\/?off/i, 40),
      phCol: colOf(/paid\s*holiday/i, 41),
      leaveCol: colOf(/leave\s*days/i, 42),
      absentCol: colOf(/^absent$/i, 43),
      paidCol: colOf(/total\s*paid\s*days/i, 44),
      nhCol: colOf(/national\s*holiday/i, 45),
      otCol: colOf(/over\s*time/i, 46),
      mobileCol: colOf(/mobile/i, 47),
      emailCol: colOf(/email/i, 48),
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
      throw new Error(`Could not find Form XVI Attendance headers (EP Number / Employee's full name) in "${fileName}" (${sheetName}).`);
    }

    const meta = detectMonthYear(rows);
    const tailStart = Math.max(info.remarkCol + 1, info.dayStart + meta.daysInMonth + 10);
    const employees = [];

    for (let r = info.hdrIdx + 2; r < rows.length; r++) {
      const row = rows[r] || [];
      const rowType = normStr(row[4]);
      const ep = normEp(row[info.epCol]);
      const name = normStr(row[info.nameCol]);

      if (!ep && !name) continue;
      if (rowType && !/^attendance$/i.test(rowType)) continue;
      if (!rowType && /overtime/i.test(normStr(row[4]))) continue;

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
      if (/overtime/i.test(normStr(nextRow[4]))) {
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
        const n = Number(row[col]);
        return isNaN(n) ? 0 : n;
      };

      const rec = {
        ep,
        uan: normStr(row[info.uanCol]),
        name,
        desig: normStr(row[info.desigCol]),
        sup: normStr(row[info.supCol]),
        doj: fmtExcelDate(row[info.dojCol]),
        mob: normStr(row[info.mobileCol]),
        rem: normStr(row[info.remarkCol]),
        days,
        ot: otDays,
        f: foodingOnly,
        sum: {
          p: numVal(info.presentCol),
          wo: numVal(info.woffCol),
          ph: numVal(info.phCol),
          lv: numVal(info.leaveCol),
          ab: numVal(info.absentCol),
          paid: numVal(info.paidCol),
          nh: numVal(info.nhCol),
          ot: numVal(info.otCol) || otTotalFromDays
        }
      };

      // Compute summary fallback if Excel formula wasn't cached
      if (!rec.sum.p && activeDays > 0) {
        let pCount = 0;
        Object.values(days).forEach((code) => {
          if (code === 'P') pCount += 1;
          else if (code === 'H/D' || code === 'HD') pCount += 0.5;
        });
        rec.sum.p = pCount;
        if (!rec.sum.paid) rec.sum.paid = pCount + rec.sum.wo + rec.sum.ph + rec.sum.lv;
      }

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
    const clearBtn = $('#ac-clear');
    if (!bar) return;

    const keys = Object.keys(STORE.months).sort();
    if (!keys.length) {
      bar.hidden = true;
      if (searchCard) searchCard.hidden = true;
      if (clearBtn) clearBtn.hidden = true;
      $('#ac-report').hidden = true;
      return;
    }

    bar.hidden = false;
    if (searchCard) searchCard.hidden = false;
    if (clearBtn) clearBtn.hidden = false;

    bar.innerHTML = keys.map((k) => {
      const m = STORE.months[k];
      return `
        <div class="ac-mchip">
          <div class="ac-mchip-main">
            <strong>${HR.E(m.monthName)} ${m.year}</strong>
            <span>${m.activeCount} active / ${m.totalCount} total${m.foodingCount ? ` · <b class="ac-f-txt">${m.foodingCount} Fooding (F)</b>` : ''}</span>
          </div>
          <button type="button" class="ib ac-m-del" data-delm="${HR.E(k)}" title="Remove ${HR.E(m.monthName)} ${m.year}">
            <svg class="i"><use href="#i-x"/></svg>
          </button>
        </div>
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

  function renderSuggestions() {
    const box = $('#ac-suggest');
    const qInput = $('#ac-q');
    const qClear = $('#ac-q-clear');
    if (!box || !qInput) return;

    const q = qInput.value;
    if (qClear) qClear.hidden = !q;

    const { monthKeys, list } = buildUnifiedIndex();
    if (!list.length) {
      box.hidden = true;
      return;
    }

    const matches = filterList(list, q);
    const shown = matches.slice(0, 40);

    box.hidden = false;
    if (!shown.length) {
      box.innerHTML = `<div class="ac-empty-sug">No employee matched "<b>${HR.E(q)}</b>". Try another EP Number or Name.</div>`;
      return;
    }

    const headerTxt = q
      ? `Showing ${shown.length} of ${matches.length} matches`
      : `Quick Select (${matches.length} employees — showing top ${shown.length} active first)`;

    box.innerHTML = `
      <div class="ac-sug-hd">${HR.E(headerTxt)}</div>
      <div class="ac-sug-list">
        ${shown.map((e) => {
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
            <button type="button" class="ac-sug-item${e.key === SELECTED_KEY ? ' on' : ''}" data-ackey="${HR.E(e.key)}">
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
          <div>
            <h3>${HR.E(monthName)} ${year}</h3>
            <small class="mu">${daysInMonth} Days · ${rec ? 'Record Found' : 'No Record in Sheet'}</small>
          </div>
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
          <div><span>Present &amp; HD</span><b>${sum.p}</b></div>
          <div><span>W/Off &amp; C/Off</span><b>${sum.wo}</b></div>
          <div><span>Leave</span><b>${sum.lv}</b></div>
          <div><span>Absent</span><b>${sum.ab}</b></div>
          <div><span>Paid Holiday</span><b>${sum.ph}</b></div>
          <div><span>Overtime</span><b>${sum.ot} hrs</b></div>
        </div>

        ${fCount > 0 ? `
          <div class="ac-fooding-box">
            <div class="ac-fooding-hd">
              <span class="ac-f-badge">F</span>
              <div>
                <strong>Only for Fooding (F): ${fCount} ${fCount === 1 ? 'Day' : 'Days'}</strong>
                <small>Marked as <code>F</code> at the end of ${HR.E(monthName)} sheet &mdash; counted only for fooding (not paid wage days).</small>
              </div>
            </div>
            <div class="ac-f-pills">
              ${Array.from({ length: fCount }, (_, idx) => `<span class="ac-f-chip">F #${idx + 1} · Only Fooding</span>`).join('')}
            </div>
          </div>
        ` : ''}
      </article>
    `;
  }

  function renderReport() {
    const out = $('#ac-report');
    if (!out) return;

    const { monthKeys, list } = buildUnifiedIndex();
    const emp = list.find((e) => e.key === SELECTED_KEY);
    if (!emp) {
      out.hidden = true;
      out.innerHTML = '';
      return;
    }

    out.hidden = false;
    const initials = (emp.name || 'E').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'E';

    out.innerHTML = `
      <section class="cd ac-emp-banner">
        <div class="ac-emp-top">
          <div class="ac-emp-id">
            <div class="ac-avatar">${HR.E(initials)}</div>
            <div>
              <div class="ac-emp-kicker">EMPLOYEE ATTENDANCE CALENDAR REPORT</div>
              <h2>${HR.E(emp.name || 'Employee')}</h2>
              <div class="ac-emp-meta">
                <span><b>EP No:</b> <code>${HR.E(emp.ep || '-')}</code></span>
                <span><b>UAN:</b> ${HR.E(emp.uan || '-')}</span>
                <span><b>Trade:</b> ${HR.E(emp.desig || '-')}</span>
                <span><b>Supplier:</b> ${HR.E(emp.sup || '-')}</span>
                <span><b>DOJ:</b> ${HR.E(emp.doj || '-')}</span>
                ${emp.mob ? `<span><b>Mobile:</b> ${HR.E(emp.mob)}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="ac-emp-actions no-print">
            <button type="button" class="bt o s" id="ac-export-xl">Export Excel</button>
            <button type="button" class="bt s" id="ac-print">Print / Save PDF</button>
          </div>
        </div>

        <div class="ac-kpi-strip">
          <div class="ac-kpi"><span>Total Present</span><b>${emp.totalPresent}</b></div>
          <div class="ac-kpi"><span>Total Paid Days</span><b>${emp.totalPaid}</b></div>
          <div class="ac-kpi"><span>Total Overtime</span><b>${emp.totalOt} hrs</b></div>
          <div class="ac-kpi${emp.totalFooding ? ' warn' : ''}">
            <span>Only for Fooding (F)</span>
            <b>${emp.totalFooding} ${emp.totalFooding === 1 ? 'Day' : 'Days'}</b>
          </div>
          <div class="ac-kpi"><span>Months Loaded</span><b>${monthKeys.length}</b></div>
        </div>
      </section>

      <div class="ac-calendars-wrap">
        ${monthKeys.map((mk) => renderMonthCalendarCard(STORE.months[mk], emp.byMonth[mk])).join('')}
      </div>

      <section class="cd ac-legend-card">
        <strong>Attendance Code Legend</strong>
        <div class="ac-legend-grid">
          <span><i class="ac-dot st-p">P</i> Present</span>
          <span><i class="ac-dot st-hd">H/D</i> Half Day</span>
          <span><i class="ac-dot st-ab">AB</i> Absent</span>
          <span><i class="ac-dot st-wo">W/OFF</i> Weekoff / C/OFF</span>
          <span><i class="ac-dot st-lv">L</i> Leave (CL/SL/PL)</span>
          <span><i class="ac-dot st-ph">P/H</i> Paid / National Holiday</span>
          <span><i class="ac-dot st-fd">F</i> Only for Fooding (No Wage)</span>
          <span><i class="ac-dot st-ot">+Xh</i> Overtime Hours</span>
        </div>
      </section>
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

    // Auto-select first employee with attendance or fooding if none selected
    if (!SELECTED_KEY) {
      const { list } = buildUnifiedIndex();
      const first = list.find((e) => e.hasFooding && e.hasAtt) || list.find((e) => e.hasAtt) || list[0];
      if (first) SELECTED_KEY = first.key;
    }

    renderSuggestions();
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
    renderSuggestions();
    renderReport();
    HR.say('#ac-msg', 'Sample November & December 2026 demo loaded. Notice the "Only for Fooding (F)" section!', 0);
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

    $('#ac-q')?.addEventListener('input', () => renderSuggestions());
    $('#ac-q-clear')?.addEventListener('click', () => {
      if ($('#ac-q')) $('#ac-q').value = '';
      renderSuggestions();
      $('#ac-q')?.focus();
    });

    $('#ac-filters')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-acf]');
      if (!btn) return;
      ACTIVE_FILTER = btn.dataset.acf;
      HR.$$('#ac-filters .ac-pill').forEach((p) => p.classList.toggle('on', p === btn));
      renderSuggestions();
    });

    $('#ac-suggest')?.addEventListener('click', (e) => {
      const item = e.target.closest('[data-ackey]');
      if (!item) return;
      SELECTED_KEY = item.dataset.ackey;
      renderSuggestions();
      renderReport();
      $('#ac-report')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function refresh() {
    bindEvents();
    renderMonthsBar();
    const { list } = buildUnifiedIndex();
    if (list.length && !SELECTED_KEY) {
      const first = list.find((e) => e.hasFooding && e.hasAtt) || list.find((e) => e.hasAtt) || list[0];
      if (first) SELECTED_KEY = first.key;
    }
    renderSuggestions();
    renderReport();
  }

  HR.attCalendar = {
    refresh,
    parseWorkbook
  };
})(window);
