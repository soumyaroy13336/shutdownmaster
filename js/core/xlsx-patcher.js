(function (w) {
  'use strict';

  const HR = w.HR || (w.HR = {});

  const XML_ENT_MAP = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&apos;': "'"
  };

  function xmlUnesc(s) {
    return String(s ?? '').replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (m, g) => {
      if (g[0] === '#') {
        const code = g[1] === 'x' || g[1] === 'X' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
        return isNaN(code) ? m : String.fromCodePoint(code);
      }
      return XML_ENT_MAP[m] ?? m;
    });
  }

  function xmlEsc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&apos;'
    }[ch]));
  }

  function colToLetter(colIdx) {
    let n = colIdx + 1;
    let out = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  }

  function letterToCol(letters) {
    let col = 0;
    const s = String(letters || '').toUpperCase();
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c < 65 || c > 90) break;
      col = col * 26 + (c - 64);
    }
    return col - 1;
  }

  function parseCellRef(ref) {
    const m = /^([A-Za-z]+)(\d+)$/.exec(String(ref || ''));
    if (!m) return null;
    return { col: letterToCol(m[1]), row: parseInt(m[2], 10) };
  }

  function getAttr(tag, name) {
    const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
    const m = re.exec(tag);
    if (!m) return null;
    return m[1] !== undefined ? xmlUnesc(m[1]) : xmlUnesc(m[2]);
  }

  function setAttr(openTag, name, val) {
    const isSelf = /\/>\s*$/.test(openTag);
    const tail = isSelf ? '/>' : '>';
    const core = openTag.replace(/\/?>\s*$/, '');
    const re = new RegExp(`\\s+${name}\\s*=\\s*(?:"[^"]*"|'[^']*')`);
    const nextAttr = ` ${name}="${xmlEsc(val)}"`;
    if (re.test(core)) {
      return core.replace(re, nextAttr) + tail;
    }
    return core + nextAttr + tail;
  }

  function removeAttr(openTag, name) {
    const re = new RegExp(`\\s+${name}\\s*=\\s*(?:"[^"]*"|'[^']*')`, 'g');
    return openTag.replace(re, '');
  }

  function normalizeZipPath(target, baseDir) {
    let p = String(target || '').trim().replace(/\\/g, '/');
    if (p.startsWith('/')) {
      p = p.slice(1);
    } else if (baseDir) {
      p = baseDir.replace(/\/$/, '') + '/' + p;
    }
    const parts = [];
    for (const seg of p.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') parts.pop();
      else parts.push(seg);
    }
    return parts.join('/');
  }

  function isZipBuffer(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf || 0);
    return u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b && (u8[2] === 0x03 || u8[2] === 0x05) && (u8[3] === 0x04 || u8[3] === 0x06);
  }

  function findWorksheetPath(wbXml, relsXml, targetSheetName) {
    const sheetTags = wbXml.match(/<(?:\w+:)?sheet\b[^>]*>/g) || [];
    if (!sheetTags.length) throw new Error('No worksheets found inside workbook.xml.');

    const sheets = sheetTags.map((tag) => ({
      name: getAttr(tag, 'name') || '',
      sheetId: getAttr(tag, 'sheetId') || '',
      rid: getAttr(tag, 'r:id') || getAttr(tag, 'id') || ''
    }));

    const want = String(targetSheetName || '').trim();
    let chosen = sheets.find((s) => s.name === want)
      || sheets.find((s) => s.name.trim().toLowerCase() === want.toLowerCase())
      || sheets[0];

    if (!chosen || !chosen.rid) {
      throw new Error(`Could not resolve sheet "${targetSheetName}" relationship ID.`);
    }

    const relTags = relsXml.match(/<(?:\w+:)?Relationship\b[^>]*>/g) || [];
    let target = '';
    for (const tag of relTags) {
      if (getAttr(tag, 'Id') === chosen.rid) {
        target = getAttr(tag, 'Target') || '';
        break;
      }
    }
    if (!target) {
      throw new Error(`Could not find worksheet target for rId="${chosen.rid}" in workbook.xml.rels.`);
    }

    const path = normalizeZipPath(target, 'xl');
    return { path, sheetName: chosen.name, rid: chosen.rid };
  }

  function findSharedStringsPath(relsXml) {
    if (!relsXml) return 'xl/sharedStrings.xml';
    const relTags = relsXml.match(/<(?:\w+:)?Relationship\b[^>]*>/g) || [];
    for (const tag of relTags) {
      const type = getAttr(tag, 'Type') || '';
      if (/\/sharedStrings$/i.test(type)) {
        return normalizeZipPath(getAttr(tag, 'Target'), 'xl');
      }
    }
    return 'xl/sharedStrings.xml';
  }

  function createSharedStringsManager(xml) {
    if (!xml) return null;

    const sstMatch = /<(\w+:)?sst\b([^>]*)(\/?)>/.exec(xml);
    if (!sstMatch) return null;
    const prefix = sstMatch[1] || '';
    const isEmptySelf = sstMatch[3] === '/';
    const siCloseTag = `</${prefix}si>`;
    const siRe = new RegExp(`<${prefix}si\\b[^>]*?(?:\\/>|>([\\s\\S]*?)<\\/${prefix}si>)`, 'g');
    const plainTRe = new RegExp(`^\\s*<${prefix}t(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${prefix}t>\\s*$`);

    const strToIdx = new Map();
    let count = 0;
    let m;
    while ((m = siRe.exec(xml)) !== null) {
      const inner = m[1];
      if (inner !== undefined) {
        const tm = plainTRe.exec(inner);
        if (tm) {
          const text = xmlUnesc(tm[1]);
          if (!strToIdx.has(text)) strToIdx.set(text, count);
        }
      }
      count++;
    }

    const appended = [];
    let dirty = false;

    return {
      getIndex(str) {
        const key = String(str);
        if (strToIdx.has(key)) return strToIdx.get(key);
        const idx = count++;
        strToIdx.set(key, idx);
        const needsPreserve = /^\s|\s$|\n|\r|\t/.test(key);
        const tOpen = needsPreserve ? `<${prefix}t xml:space="preserve">` : `<${prefix}t>`;
        appended.push(`<${prefix}si>${tOpen}${xmlEsc(key)}</${prefix}t>${siCloseTag}`);
        dirty = true;
        return idx;
      },
      isDirty() {
        return dirty;
      },
      serialize() {
        if (!dirty) return xml;
        const additions = appended.join('');
        let out = xml;
        if (isEmptySelf) {
          let open = sstMatch[0].replace(/\/>\s*$/, '>');
          open = setAttr(open, 'count', String(count));
          open = setAttr(open, 'uniqueCount', String(count));
          out = out.slice(0, sstMatch.index) + open + additions + `</${prefix}sst>` + out.slice(sstMatch.index + sstMatch[0].length);
          return out;
        }
        // Insert new <si> items right before </sst>
        const closeTag = `</${prefix}sst>`;
        const closeIdx = out.lastIndexOf(closeTag);
        if (closeIdx < 0) return xml;
        out = out.slice(0, closeIdx) + additions + out.slice(closeIdx);

        // Update uniqueCount (and increment count if present) on opening <sst>
        const curOpenMatch = new RegExp(`<${prefix}sst\\b[^>]*>`).exec(out);
        if (curOpenMatch) {
          let open = curOpenMatch[0];
          const oldUnique = parseInt(getAttr(open, 'uniqueCount') || '0', 10) || 0;
          const oldCount = parseInt(getAttr(open, 'count') || '0', 10) || 0;
          const addedLen = appended.length;
          open = setAttr(open, 'uniqueCount', String(Math.max(count, oldUnique + addedLen)));
          if (getAttr(open, 'count') !== null) {
            open = setAttr(open, 'count', String(Math.max(count, oldCount + addedLen)));
          }
          out = out.slice(0, curOpenMatch.index) + open + out.slice(curOpenMatch.index + curOpenMatch[0].length);
        }
        return out;
      }
    };
  }

  function scanCells(rowInner, prefix) {
    const cells = [];
    const cRe = new RegExp(`<${prefix}c\\b[^>]*?(?:\\/>|>[\\s\\S]*?<\\/${prefix}c>)`, 'g');
    let m;
    while ((m = cRe.exec(rowInner)) !== null) {
      const raw = m[0];
      const openEnd = raw.indexOf('>');
      const openTag = openEnd >= 0 ? raw.slice(0, openEnd + 1) : raw;
      const ref = getAttr(openTag, 'r') || '';
      const parsed = parseCellRef(ref);
      cells.push({
        ref,
        col: parsed ? parsed.col : -1,
        start: m.index,
        end: m.index + raw.length,
        openTag,
        raw
      });
    }
    return cells;
  }

  function buildCellXml(prefix, ref, existingOpenTag, edit, sst) {
    let baseOpen;
    if (existingOpenTag) {
      baseOpen = existingOpenTag.replace(/\/?>\s*$/, '');
      baseOpen = removeAttr(baseOpen, 't');
      baseOpen = removeAttr(baseOpen, 'cm');
      baseOpen = removeAttr(baseOpen, 'vm');
    } else {
      baseOpen = `<${prefix}c r="${xmlEsc(ref)}"`;
    }

    const val = edit.value;
    if (val === '' || val === null || val === undefined) {
      return `${baseOpen}/>`;
    }

    if (edit.type === 'number') {
      const num = Number(val);
      if (isNaN(num)) return `${baseOpen}/>`;
      return `${baseOpen}><${prefix}v>${num}</${prefix}v></${prefix}c>`;
    }

    // String value
    const str = String(val);
    if (sst) {
      const sIdx = sst.getIndex(str);
      return `${baseOpen} t="s"><${prefix}v>${sIdx}</${prefix}v></${prefix}c>`;
    }
    const needsPreserve = /^\s|\s$|\n|\r|\t/.test(str);
    const tOpen = needsPreserve ? `<${prefix}t xml:space="preserve">` : `<${prefix}t>`;
    return `${baseOpen} t="inlineStr"><${prefix}is>${tOpen}${xmlEsc(str)}</${prefix}t></${prefix}is></${prefix}c>`;
  }

  function patchRowInner(rowInner, prefix, rowEdits, sst) {
    const cells = scanCells(rowInner, prefix);
    const byCol = new Map();
    for (const c of cells) {
      if (c.col >= 0) byCol.set(c.col, c);
    }

    const ops = []; // { start, end, text }
    const inserts = []; // { col, text }

    for (const edit of rowEdits) {
      const ref = edit.ref || `${colToLetter(edit.col)}${edit.row}`;
      const existing = byCol.get(edit.col);
      if (existing) {
        ops.push({
          start: existing.start,
          end: existing.end,
          text: buildCellXml(prefix, ref, existing.openTag, edit, sst)
        });
      } else if (edit.value !== '' && edit.value !== null && edit.value !== undefined) {
        inserts.push({
          col: edit.col,
          text: buildCellXml(prefix, ref, null, edit, sst)
        });
      }
    }

    // Determine exact insertion anchor for each new cell so columns stay strictly sorted
    if (inserts.length) {
      inserts.sort((a, b) => a.col - b.col);
      const groupedByPos = new Map();
      for (const ins of inserts) {
        let insertPos = rowInner.length;
        for (const c of cells) {
          if (c.col > ins.col) {
            insertPos = c.start;
            break;
          }
        }
        groupedByPos.set(insertPos, (groupedByPos.get(insertPos) || '') + ins.text);
      }
      for (const [pos, text] of groupedByPos.entries()) {
        // Merge with replacement if a replacement starts at the exact same offset
        const hit = ops.find((o) => o.start === pos);
        if (hit) hit.text = text + hit.text;
        else ops.push({ start: pos, end: pos, text });
      }
    }

    if (!ops.length) return rowInner;
    ops.sort((a, b) => b.start - a.start || b.end - a.end);
    let out = rowInner;
    for (const op of ops) {
      out = out.slice(0, op.start) + op.text + out.slice(op.end);
    }
    return out;
  }

  function widenSpans(rowOpenTag, rowEdits) {
    const spans = getAttr(rowOpenTag, 'spans');
    if (!spans) return rowOpenTag;
    const m = /^(\d+):(\d+)$/.exec(spans.trim());
    if (!m) return rowOpenTag;
    let minC = parseInt(m[1], 10);
    let maxC = parseInt(m[2], 10);
    let changed = false;
    for (const e of rowEdits) {
      const c1 = e.col + 1;
      if (c1 < minC) { minC = c1; changed = true; }
      if (c1 > maxC) { maxC = c1; changed = true; }
    }
    return changed ? setAttr(rowOpenTag, 'spans', `${minC}:${maxC}`) : rowOpenTag;
  }

  function updateDimension(sheetXml, prefix, minRow, maxRow, minCol, maxCol) {
    const dimRe = new RegExp(`<${prefix}dimension\\b[^>]*\\bref="([^"]+)"[^>]*\\/?>`);
    const dm = dimRe.exec(sheetXml);
    if (!dm) return sheetXml;
    const parts = dm[1].split(':');
    const a = parseCellRef(parts[0]);
    const b = parseCellRef(parts[1] || parts[0]);
    if (!a || !b) return sheetXml;

    const nMinR = Math.min(a.row, minRow);
    const nMaxR = Math.max(b.row, maxRow);
    const nMinC = Math.min(a.col, minCol);
    const nMaxC = Math.max(b.col, maxCol);

    if (nMinR === a.row && nMaxR === b.row && nMinC === a.col && nMaxC === b.col) {
      return sheetXml;
    }
    const newRef = `${colToLetter(nMinC)}${nMinR}:${colToLetter(nMaxC)}${nMaxR}`;
    const newTag = setAttr(dm[0], 'ref', newRef);
    return sheetXml.slice(0, dm.index) + newTag + sheetXml.slice(dm.index + dm[0].length);
  }

  function patchSheetXml(sheetXml, edits, sst) {
    if (!edits.length) return sheetXml;

    const sdRe = /<(\w+:)?sheetData\b([^>]*?)(\/>|>([\s\S]*?)<\/(?:\w+:)?sheetData>)/;
    const sdMatch = sdRe.exec(sheetXml);
    if (!sdMatch) throw new Error('Could not find <sheetData> inside worksheet XML.');

    const prefix = sdMatch[1] || '';
    const sdAttrs = sdMatch[2] || '';
    const sdEmpty = sdMatch[3] === '/>';
    const sdInner = sdEmpty ? '' : sdMatch[4];

    // Group edits by 1-based row number
    const byRow = new Map();
    let minRow = Infinity, maxRow = -Infinity, minCol = Infinity, maxCol = -Infinity;
    for (const raw of edits) {
      const row = Number(raw.row);
      const col = Number(raw.col);
      if (!row || row < 1 || isNaN(col) || col < 0) continue;
      const edit = {
        row,
        col,
        ref: `${colToLetter(col)}${row}`,
        type: raw.type === 'number' ? 'number' : 'string',
        value: raw.value
      };
      if (!byRow.has(row)) byRow.set(row, []);
      byRow.get(row).push(edit);
      if (row < minRow) minRow = row;
      if (row > maxRow) maxRow = row;
      if (col < minCol) minCol = col;
      if (col > maxCol) maxCol = col;
    }
    if (!byRow.size) return sheetXml;

    // Scan existing <row> elements in <sheetData>
    const rowRe = new RegExp(`<${prefix}row\\b[^>]*?(?:\\/>|>([\\s\\S]*?)<\\/${prefix}row>)`, 'g');
    const rows = [];
    let rm;
    while ((rm = rowRe.exec(sdInner)) !== null) {
      const raw = rm[0];
      const openEnd = raw.indexOf('>');
      const openTag = openEnd >= 0 ? raw.slice(0, openEnd + 1) : raw;
      const isSelf = /\/>\s*$/.test(openTag);
      const rNum = parseInt(getAttr(openTag, 'r') || '0', 10);
      rows.push({
        rNum,
        start: rm.index,
        end: rm.index + raw.length,
        openTag,
        isSelf,
        inner: isSelf ? '' : (rm[1] || '')
      });
    }

    const rowByNum = new Map();
    for (const r of rows) {
      if (r.rNum > 0) rowByNum.set(r.rNum, r);
    }

    const ops = [];
    const newRows = [];

    for (const [rNum, rowEdits] of byRow.entries()) {
      rowEdits.sort((a, b) => a.col - b.col);
      const existing = rowByNum.get(rNum);
      if (existing) {
        const nextInner = patchRowInner(existing.inner, prefix, rowEdits, sst);
        if (nextInner !== existing.inner) {
          let open = existing.isSelf ? existing.openTag.replace(/\/>\s*$/, '>') : existing.openTag;
          open = widenSpans(open, rowEdits);
          ops.push({
            start: existing.start,
            end: existing.end,
            text: `${open}${nextInner}</${prefix}row>`
          });
        }
      } else {
        const nonEmpty = rowEdits.filter((e) => e.value !== '' && e.value !== null && e.value !== undefined);
        if (nonEmpty.length) {
          const cellsXml = nonEmpty.map((e) => buildCellXml(prefix, e.ref, null, e, sst)).join('');
          newRows.push({ rNum, text: `<${prefix}row r="${rNum}">${cellsXml}</${prefix}row>` });
        }
      }
    }

    if (newRows.length) {
      newRows.sort((a, b) => a.rNum - b.rNum);
      const byPos = new Map();
      for (const nr of newRows) {
        let insertPos = sdInner.length;
        for (const r of rows) {
          if (r.rNum > nr.rNum) {
            insertPos = r.start;
            break;
          }
        }
        byPos.set(insertPos, (byPos.get(insertPos) || '') + nr.text);
      }
      for (const [pos, text] of byPos.entries()) {
        const hit = ops.find((o) => o.start === pos);
        if (hit) hit.text = text + hit.text;
        else ops.push({ start: pos, end: pos, text });
      }
    }

    if (!ops.length) return sheetXml;
    ops.sort((a, b) => b.start - a.start || b.end - a.end);
    let nextSdInner = sdInner;
    for (const op of ops) {
      nextSdInner = nextSdInner.slice(0, op.start) + op.text + nextSdInner.slice(op.end);
    }

    const nextSd = `<${prefix}sheetData${sdAttrs}>${nextSdInner}</${prefix}sheetData>`;
    let out = sheetXml.slice(0, sdMatch.index) + nextSd + sheetXml.slice(sdMatch.index + sdMatch[0].length);
    out = updateDimension(out, prefix, minRow, maxRow, minCol, maxCol);
    return out;
  }

  function ensureFullCalcOnLoad(wbXml) {
    const calcRe = /<(\w+:)?calcPr\b[^>]*?(\/?)>/;
    const m = calcRe.exec(wbXml);
    if (m) {
      if (getAttr(m[0], 'fullCalcOnLoad') === '1') return { xml: wbXml, changed: false };
      const next = setAttr(m[0], 'fullCalcOnLoad', '1');
      return { xml: wbXml.slice(0, m.index) + next + wbXml.slice(m.index + m[0].length), changed: true };
    }
    const closeMatch = /<\/(\w+:)?workbook>/.exec(wbXml);
    if (!closeMatch) return { xml: wbXml, changed: false };
    const prefix = closeMatch[1] || '';
    const ins = `<${prefix}calcPr fullCalcOnLoad="1"/>`;
    return { xml: wbXml.slice(0, closeMatch.index) + ins + wbXml.slice(closeMatch.index), changed: true };
  }

  /**
   * Surgically patch cell values in an uploaded .xlsx/.xlsm ArrayBuffer without
   * altering ANY styles, borders, column widths, merged cells, images, drawings,
   * print setup, conditional formatting, formulas, macros, or other worksheets.
   *
   * @param {ArrayBuffer|Uint8Array} origBuffer - Original uploaded .xlsx/.xlsm bytes
   * @param {string} sheetName - Target worksheet name
   * @param {Array<{row:number, col:number, type:'string'|'number', value:any}>} edits
   *   row is 1-based Excel row number; col is 0-based Excel column index (0 = A)
   * @param {Object} [opts]
   * @param {boolean} [opts.fullCalcOnLoad=true] - Ask Excel to recalculate existing formulas on open
   * @returns {Promise<Uint8Array>} Patched .xlsx/.xlsm bytes
   */
  async function patchCells(origBuffer, sheetName, edits, opts = {}) {
    if (!w.JSZip) throw new Error('JSZip library is not loaded yet.');
    if (!isZipBuffer(origBuffer)) {
      throw new Error('Only .xlsx / .xlsm files support exact lossless editing. Please re-save your .xls file as .xlsx in Excel and upload again.');
    }

    const list = Array.isArray(edits) ? edits : [];
    if (!list.length) {
      return origBuffer instanceof Uint8Array ? origBuffer.slice() : new Uint8Array(origBuffer.slice(0));
    }

    const zip = await w.JSZip.loadAsync(origBuffer);
    const wbFile = zip.file('xl/workbook.xml');
    const relsFile = zip.file('xl/_rels/workbook.xml.rels');
    if (!wbFile || !relsFile) {
      throw new Error('Invalid .xlsx archive: missing xl/workbook.xml or xl/_rels/workbook.xml.rels.');
    }

    const wbXml = await wbFile.async('string');
    const relsXml = await relsFile.async('string');
    const wsInfo = findWorksheetPath(wbXml, relsXml, sheetName);
    const wsFile = zip.file(wsInfo.path);
    if (!wsFile) {
      throw new Error(`Worksheet XML "${wsInfo.path}" not found inside workbook.`);
    }

    const sstPath = findSharedStringsPath(relsXml);
    const sstFile = zip.file(sstPath);
    const sstXml = sstFile ? await sstFile.async('string') : null;
    const sst = createSharedStringsManager(sstXml);

    const sheetXml = await wsFile.async('string');
    const nextSheetXml = patchSheetXml(sheetXml, list, sst);

    if (nextSheetXml !== sheetXml) {
      zip.file(wsInfo.path, nextSheetXml, { compression: 'DEFLATE' });
    }
    if (sst && sst.isDirty()) {
      zip.file(sstPath, sst.serialize(), { compression: 'DEFLATE' });
    }
    if (opts.fullCalcOnLoad !== false && nextSheetXml !== sheetXml) {
      const calc = ensureFullCalcOnLoad(wbXml);
      if (calc.changed) {
        zip.file('xl/workbook.xml', calc.xml, { compression: 'DEFLATE' });
      }
    }

    return await zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 }
    });
  }

  HR.xlsxPatcher = {
    patchCells,
    isZipBuffer,
    colToLetter,
    letterToCol
  };
})(window);
