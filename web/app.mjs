/**
 * Offline interactive workbench for `unambig`.
 * Imports the exact isomorphic ES-module engine from `/src/index.mjs` so browser
 * and CLI produce bit-identical diagnostics with zero build step or CDN calls.
 */

import {
  lintText,
  fixText,
  lintIcs,
  lintCsv,
  RULE_CATALOG,
  convertAcrossZones,
  isValidIanaZone,
  resolveLocalTime,
  resolveTzToken,
  convertNumberExpr,
  convertUnit,
  formatMeasure,
} from '/src/index.mjs';
import { formatSarif } from '/src/reporters/sarif.mjs';
import { formatMarkdown } from '/src/reporters/markdown.mjs';
import { TEXT_PRESETS, SAMPLE_ICS, SAMPLE_CSV } from './presets.mjs';

const $ = (id) => document.getElementById(id);

const AUDIENCES = [
  'America/Los_Angeles',
  'America/New_York',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'UTC',
];

const UNIT_OPTIONS = [
  'TB', 'TiB', 'GB', 'GiB', 'MB', 'MiB', 'KB', 'KiB',
  'Mbps', 'Gbps', 'MB/s', 'KB/s', 'MiB/s',
  'km', 'mi', 'm', 'ft', 'kg', 'lb', 'oz', 'ton', 'tonne',
  'US gal', 'imp gal', 'L', 'mL', 'kcal', 'cal', 'kJ',
  '°C', '°F', 'K', 'km/h', 'mph',
];

const state = {
  view: 'text',
  sevFilter: 'all',
  editorMode: 'edit',
  selectedIndex: -1,
  lastResult: null,
  lastFix: null,
};

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove('visible'), 2200);
}

/* Theme toggle */
function initTheme() {
  const stored = localStorage.getItem('unambig-theme');
  const preferred = stored ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = preferred;
  $('themeToggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('unambig-theme', next);
  });
}

/* Tabs & routing */
function setView(view) {
  state.view = view;
  for (const btn of document.querySelectorAll('.nav-tab')) {
    btn.setAttribute('aria-selected', btn.dataset.view === view ? 'true' : 'false');
  }
  for (const sec of document.querySelectorAll('.view')) {
    sec.classList.toggle('active', sec.id === `view-${view}`);
  }
  if (location.hash !== `#${view}`) history.replaceState(null, '', `#${view}`);
}

/* Highlight overlay synced to textarea */
function renderHighlights(text, diagnostics) {
  if (diagnostics.length === 0) {
    $('highlightLayer').innerHTML = escapeHtml(text) + '\n';
    return;
  }
  // Flatten to non-overlapping intervals keeping highest severity
  const rank = { error: 3, warning: 2, info: 1 };
  const activeIdx = state.selectedIndex;
  const activeDiag = activeIdx >= 0 ? diagnostics[activeIdx] : null;
  const events = diagnostics
    .map((d, idx) => ({ start: d.start, end: d.end, sev: d.severity, idx, isActive: activeDiag === d }))
    .filter((e) => e.end > e.start)
    .sort((a, b) => a.start - b.start || rank[b.sev] - rank[a.sev]);

  let html = '';
  let cursor = 0;
  for (const ev of events) {
    if (ev.start < cursor) continue;
    html += escapeHtml(text.slice(cursor, ev.start));
    const cls = `hl hl-${ev.sev}${ev.isActive ? ' hl-active' : ''}`;
    html += `<span class="${cls}">${escapeHtml(text.slice(ev.start, ev.end))}</span>`;
    cursor = ev.end;
  }
  html += escapeHtml(text.slice(cursor)) + '\n';
  $('highlightLayer').innerHTML = html;
}

function renderDiff(diffStr) {
  if (!diffStr) {
    $('diffPane').innerHTML = '<span class="diff-hdr">No deterministic auto-fixes available. Ambiguous tokens require your explicit choice.</span>';
    return;
  }
  const html = diffStr
    .split('\n')
    .map((line) => {
      if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')) {
        return `<span class="diff-line diff-hdr">${escapeHtml(line)}</span>`;
      }
      if (line.startsWith('+')) return `<span class="diff-line diff-add">${escapeHtml(line)}</span>`;
      if (line.startsWith('-')) return `<span class="diff-line diff-del">${escapeHtml(line)}</span>`;
      return `<span class="diff-line">${escapeHtml(line)}</span>`;
    })
    .join('');
  $('diffPane').innerHTML = html;
}

function getLintOptions() {
  return {
    profile: $('profileSelect').value,
    refDate: $('refDateInput').value || '2027-01-01',
    dateOrder: $('dateOrderSelect').value,
    audiences: ['America/New_York', 'Europe/London', 'Asia/Kolkata', 'UTC'],
  };
}

function runTextAudit() {
  const input = $('editorInput').value;
  const t0 = performance.now();
  const opts = getLintOptions();
  const fixRes = fixText(input, opts);
  const res = fixRes.before;
  const elapsed = Math.max(0.1, performance.now() - t0).toFixed(1);

  state.lastResult = res;
  state.lastFix = fixRes;

  const filtered = res.diagnostics.filter(
    (d) => state.sevFilter === 'all' || d.severity === state.sevFilter
  );

  // Score
  const scoreEl = $('scoreNum');
  scoreEl.textContent = String(res.score);
  scoreEl.className = `score-num ${res.score >= 90 ? 'score-good' : res.score >= 70 ? 'score-mid' : 'score-bad'}`;
  $('scoreGrade').textContent = `/ 100 · ${res.grade}`;

  const { error, warning, info, total, autoFixable } = res.counts;
  const parts = [];
  if (error) parts.push(`${error} error${error === 1 ? '' : 's'}`);
  if (warning) parts.push(`${warning} warning${warning === 1 ? '' : 's'}`);
  if (info) parts.push(`${info} info`);
  $('countsLine').textContent = total === 0 ? '0 findings' : parts.join(' · ');
  $('fixableLine').textContent = `${autoFixable} auto-fixable`;
  $('fixBtn').disabled = autoFixable === 0;
  $('fixBtn').textContent = autoFixable > 0 ? `Apply ${autoFixable} safe fix${autoFixable === 1 ? '' : 'es'}` : 'Apply safe fixes';

  // Context strip
  const ctx = res.context;
  const ctxBits = [
    `Dates: <strong>${escapeHtml(ctx.inferredDateOrder)}</strong>`,
    `Numbers: <strong>${escapeHtml(ctx.inferredNumberStyle)}</strong>`,
    `Currencies: <strong>${ctx.explicitCurrencies.length ? escapeHtml(ctx.explicitCurrencies.join(', ')) : 'none declared'}</strong>`,
  ];
  if (ctx.regionHints.length) {
    ctxBits.push(`Regions: <strong>${escapeHtml(ctx.regionHints.join(', '))}</strong>`);
  }
  $('contextItems').innerHTML = ctxBits.map((b) => `<span class="context-item">${b}</span>`).join('');
  $('latencyLabel').textContent = `${elapsed} ms · offline`;

  renderHighlights(input, res.diagnostics);
  if (state.editorMode === 'diff') {
    renderDiff(fixRes.diff);
  }

  // Findings list
  const listEl = $('findingsList');
  if (filtered.length === 0) {
    listEl.innerHTML = `<li class="empty-state">${total === 0 ? 'No ambiguities detected under this profile.' : 'No findings match the selected severity filter.'}</li>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((d) => {
      const globalIdx = res.diagnostics.indexOf(d);
      const sevLabel = d.severity === 'error' ? 'Error' : d.severity === 'warning' ? 'Warning' : 'Info';
      return `<li class="finding-row${state.selectedIndex === globalIdx ? ' selected' : ''}" data-idx="${globalIdx}">
        <div class="finding-meta">
          <span class="finding-id"><span class="sev-${d.severity}">${sevLabel}</span> · ${escapeHtml(d.ruleId)}</span>
          <span class="finding-loc">Line ${d.line}:${d.column}${d.autoFixable ? ' · fixable' : ''}</span>
        </div>
        <p class="finding-msg">${escapeHtml(d.message)}</p>
        ${d.explanation ? `<p class="finding-detail">${escapeHtml(d.explanation)}</p>` : ''}
        ${d.suggestion ? `<p class="finding-fix">${escapeHtml(d.suggestion)}</p>` : ''}
      </li>`;
    })
    .join('');

  for (const li of listEl.querySelectorAll('.finding-row')) {
    li.addEventListener('click', () => {
      const idx = Number(li.dataset.idx);
      state.selectedIndex = idx;
      const diag = res.diagnostics[idx];
      if (state.editorMode === 'diff') setEditorMode('edit');
      const ta = $('editorInput');
      ta.focus();
      ta.setSelectionRange(diag.start, diag.end);
      renderHighlights(ta.value, res.diagnostics);
      for (const row of listEl.querySelectorAll('.finding-row')) {
        row.classList.toggle('selected', Number(row.dataset.idx) === idx);
      }
    });
  }
}

function setEditorMode(mode) {
  state.editorMode = mode;
  $('modeEditBtn').setAttribute('aria-pressed', mode === 'edit' ? 'true' : 'false');
  $('modeDiffBtn').setAttribute('aria-pressed', mode === 'diff' ? 'true' : 'false');
  $('editorStack').classList.toggle('hidden', mode !== 'edit');
  $('diffPane').classList.toggle('hidden', mode !== 'diff');
  if (mode === 'diff' && state.lastFix) renderDiff(state.lastFix.diff);
}

/* ICS tab */
function runIcsAudit() {
  const res = lintIcs($('icsInput').value, { filename: 'invite.ics', audiences: ['America/New_York', 'Europe/London', 'Asia/Kolkata', 'UTC'] });
  $('icsSummaryHeading').textContent = `Findings & timeline (${res.score}/100 · ${res.counts.total} finding${res.counts.total === 1 ? '' : 's'})`;
  let html = '';
  if (res.diagnostics.length > 0) {
    html += '<table class="data-table" style="margin-bottom:20px;"><thead><tr><th>Line</th><th>Rule</th><th>Finding</th></tr></thead><tbody>';
    for (const d of res.diagnostics) {
      html += `<tr><td>${d.line}</td><td><span class="inline-mono sev-${d.severity}">${escapeHtml(d.ruleId)}</span></td><td>${escapeHtml(d.message)}<div style="color:var(--ink-muted);margin-top:3px;">${escapeHtml(d.suggestion)}</div></td></tr>`;
    }
    html += '</tbody></table>';
  } else {
    html += '<p style="color:var(--ok);margin:0 0 18px;">No calendar invite issues detected.</p>';
  }

  if (res.events.length > 0) {
    html += '<table class="data-table"><thead><tr><th>Event</th><th>DTSTART</th><th>Audience conversions</th></tr></thead><tbody>';
    for (const ev of res.events) {
      const conv = ev.times.length
        ? ev.times.map((t) => `${escapeHtml(t.label)}: ${escapeHtml(t.weekday.slice(0, 3))} ${escapeHtml(t.date)} ${escapeHtml(t.time)}`).join('<br/>')
        : 'Unresolved (floating or invalid zone)';
      html += `<tr><td><strong>${escapeHtml(ev.title)}</strong></td><td class="inline-mono">${escapeHtml(ev.dtstart)}<br/><span style="color:var(--ink-muted);">${escapeHtml(ev.tzid)}</span></td><td>${conv}</td></tr>`;
    }
    html += '</tbody></table>';
  }
  $('icsResults').innerHTML = html;
}

/* CSV tab */
function runCsvAudit() {
  const res = lintCsv($('csvInput').value, { filename: 'export.csv' });
  $('csvSummaryHeading').textContent = `Column audit (${res.score}/100 · ${res.rowCount} rows, ${res.columnCount} cols)`;
  let html = '';
  if (res.diagnostics.length > 0) {
    html += '<table class="data-table" style="margin-bottom:20px;"><thead><tr><th>Line</th><th>Rule</th><th>Hazard</th></tr></thead><tbody>';
    for (const d of res.diagnostics) {
      html += `<tr><td>${d.line}</td><td><span class="inline-mono sev-${d.severity}">${escapeHtml(d.ruleId)}</span></td><td>${escapeHtml(d.message)}<div style="color:var(--ink-muted);margin-top:3px;">${escapeHtml(d.suggestion)}</div></td></tr>`;
    }
    html += '</tbody></table>';
  } else {
    html += '<p style="color:var(--ok);margin:0 0 18px;">No CSV ambiguity or spreadsheet-coercion risks detected.</p>';
  }

  if (res.columns?.length) {
    html += '<table class="data-table"><thead><tr><th>Column</th><th>Status</th></tr></thead><tbody>';
    for (const col of res.columns) {
      html += `<tr><td class="inline-mono">${escapeHtml(col.name)}</td><td>${col.issues.length ? escapeHtml(col.issues.join(', ')) : 'Clean'}</td></tr>`;
    }
    html += '</tbody></table>';
  }
  $('csvResults').innerHTML = html;
}

/* Converter tab */
function runResolver() {
  const dateStr = $('resDate').value;
  const timeStr = $('resTime').value.trim();
  const zone = $('resZone').value.trim();
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const tm = /^(\d{1,2}):(\d{2})$/.exec(timeStr);
  if (!dm || !tm) {
    $('resolveOutput').innerHTML = '<span class="sev-warning">Enter date as YYYY-MM-DD and time as HH:MM (24-hour).</span>';
    return;
  }
  const y = Number(dm[1]), mo = Number(dm[2]), d = Number(dm[3]);
  const h = Number(tm[1]), mi = Number(tm[2]);
  if (h > 23 || mi > 59) {
    $('resolveOutput').innerHTML = '<span class="sev-error">Invalid clock time.</span>';
    return;
  }

  let utcMs = null;
  let banner = '';
  if (isValidIanaZone(zone)) {
    const r = resolveLocalTime(y, mo, d, h, mi, zone);
    if (r.status === 'gap') {
      $('resolveOutput').innerHTML = `<span class="sev-error">Non-existent DST spring-forward time in ${escapeHtml(zone)} (clocks skip +${r.gapMinutes} min).</span>`;
      return;
    }
    if (r.status === 'fold') {
      banner = `<p class="sev-warning" style="margin:0 0 10px;">Ambiguous DST fall-back time: occurs twice. Showing first occurrence (${new Date(r.matches[0].utcMs).toISOString()}).</p>`;
    }
    utcMs = r.utcMs;
  } else {
    const tok = resolveTzToken(zone, { year: y, month: mo, day: d });
    if (!tok) {
      $('resolveOutput').innerHTML = `<span class="sev-error">Unknown timezone "${escapeHtml(zone)}". Try America/New_York, Asia/Kolkata, Europe/London, or UTC.</span>`;
      return;
    }
    utcMs = Date.UTC(y, mo - 1, d, h, mi) - tok.offsetMinutes * 60_000;
  }

  const rows = convertAcrossZones(utcMs, AUDIENCES);
  $('resolveOutput').innerHTML =
    banner +
    '<table class="data-table"><thead><tr><th>IANA Zone</th><th>Local date &amp; time</th><th>Offset</th></tr></thead><tbody>' +
    rows
      .map(
        (r) => `<tr><td class="inline-mono">${escapeHtml(r.zone)}</td><td>${escapeHtml(r.weekday.slice(0, 3))} ${escapeHtml(r.date)} <strong>${escapeHtml(r.time)}</strong> ${escapeHtml(r.label)}</td><td class="inline-mono">${escapeHtml(r.offset)}</td></tr>`
      )
      .join('') +
    '</tbody></table>';
}

function runNumberConverter() {
  const res = convertNumberExpr($('numConvInput').value);
  if (!res) {
    $('numConvOutput').innerHTML = '<span class="sev-warning">Try values like "12.5 crore", "4.2 lakh", "1.5 million", or "1,23,456".</span>';
    return;
  }
  $('numConvOutput').innerHTML =
    `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-variant-numeric:tabular-nums;">` +
    `<div><div style="color:var(--ink-muted);font-size:var(--text-sm);">International</div><strong>${escapeHtml(res.exactIntl)}</strong><div>${escapeHtml(res.intlShort)}</div></div>` +
    `<div><div style="color:var(--ink-muted);font-size:var(--text-sm);">Indian</div><strong>${escapeHtml(res.exactIndian)}</strong><div>${escapeHtml(res.indianShort)}</div></div>` +
    `</div>`;
}

function runUnitConverter() {
  const val = Number($('unitVal').value);
  const from = $('unitFrom').value;
  const to = $('unitTo').value;
  const res = convertUnit(val, from, to);
  if (!res) {
    $('unitConvOutput').innerHTML = `<span class="sev-warning">Incompatible dimensions (${escapeHtml(from)} to ${escapeHtml(to)}).</span>`;
    return;
  }
  $('unitConvOutput').innerHTML = `<strong style="font-size:1.125rem;font-variant-numeric:tabular-nums;">${escapeHtml(String(val))} ${escapeHtml(res.from)} = ${escapeHtml(formatMeasure(res.value))} ${escapeHtml(res.to)}</strong><div style="color:var(--ink-muted);font-size:var(--text-sm);margin-top:4px;">Dimension: ${escapeHtml(res.dimension)}</div>`;
}

/* Rules tab */
function renderRules() {
  const q = $('rulesSearch').value.trim().toLowerCase();
  const cat = $('rulesCategory').value;
  const filtered = RULE_CATALOG.filter((r) => {
    if (cat !== 'all' && r.category !== cat) return false;
    if (!q) return true;
    return `${r.id} ${r.title} ${r.summary} ${r.rationale}`.toLowerCase().includes(q);
  });
  $('rulesTitle').textContent = `Rule reference (${filtered.length} of ${RULE_CATALOG.length})`;
  $('rulesList').innerHTML = filtered
    .map(
      (r) => `<div class="rule-item">
        <div>
          <div class="rule-code sev-${r.severity}">${escapeHtml(r.id)}</div>
          <div style="font-size:var(--text-sm);color:var(--ink-muted);">${escapeHtml(r.category)}</div>
        </div>
        <div>
          <strong>${escapeHtml(r.title)}</strong>
          <p style="margin:4px 0 0;color:var(--ink-muted);font-size:var(--text-sm);">${escapeHtml(r.summary)}</p>
        </div>
        <div class="rule-examples">
          <div>Avoid: <code>${escapeHtml(r.badExample)}</code></div>
          <div style="margin-top:4px;">Prefer: <code>${escapeHtml(r.goodExample)}</code></div>
        </div>
      </div>`
    )
    .join('');
}

function wireFileDrop(textareaId, inputId, onLoad) {
  const ta = $(textareaId);
  const fi = $(inputId);
  fi.addEventListener('change', async () => {
    const file = fi.files?.[0];
    if (!file) return;
    ta.value = await file.text();
    onLoad();
  });
  ta.addEventListener('dragover', (e) => { e.preventDefault(); ta.classList.add('dragover'); });
  ta.addEventListener('dragleave', () => ta.classList.remove('dragover'));
  ta.addEventListener('drop', async (e) => {
    e.preventDefault();
    ta.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    ta.value = await file.text();
    onLoad();
  });
}

function init() {
  initTheme();

  // Populate presets
  const presetSel = $('presetSelect');
  presetSel.innerHTML = TEXT_PRESETS.map((p) => `<option value="${p.id}">${escapeHtml(p.label)}</option>`).join('');
  presetSel.addEventListener('change', () => {
    const p = TEXT_PRESETS.find((x) => x.id === presetSel.value);
    if (!p) return;
    $('editorInput').value = p.text;
    $('profileSelect').value = p.profile;
    $('refDateInput').value = p.refDate;
    state.selectedIndex = -1;
    setEditorMode('edit');
    runTextAudit();
  });

  // Load initial preset
  const first = TEXT_PRESETS[0];
  $('editorInput').value = first.text;
  $('profileSelect').value = first.profile;
  $('refDateInput').value = first.refDate;

  // Navigation tabs
  for (const btn of document.querySelectorAll('.nav-tab')) {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  }
  const initialHash = location.hash.replace('#', '');
  if (['text', 'ics', 'csv', 'convert', 'rules'].includes(initialHash)) {
    setView(initialHash);
  }

  // Editor listeners
  const ta = $('editorInput');
  ta.addEventListener('input', () => {
    state.selectedIndex = -1;
    runTextAudit();
  });
  ta.addEventListener('scroll', () => {
    $('highlightLayer').scrollTop = ta.scrollTop;
    $('highlightLayer').scrollLeft = ta.scrollLeft;
  });
  $('profileSelect').addEventListener('change', runTextAudit);
  $('refDateInput').addEventListener('change', runTextAudit);
  $('dateOrderSelect').addEventListener('change', runTextAudit);

  $('modeEditBtn').addEventListener('click', () => setEditorMode('edit'));
  $('modeDiffBtn').addEventListener('click', () => setEditorMode('diff'));

  for (const btn of document.querySelectorAll('[data-sev]')) {
    btn.addEventListener('click', () => {
      state.sevFilter = btn.dataset.sev;
      for (const b of document.querySelectorAll('[data-sev]')) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      }
      runTextAudit();
    });
  }

  $('fixBtn').addEventListener('click', () => {
    if (!state.lastFix || !state.lastFix.changed) return;
    const count = state.lastFix.appliedCount;
    $('editorInput').value = state.lastFix.fixed;
    state.selectedIndex = -1;
    setEditorMode('edit');
    runTextAudit();
    showToast(`Applied ${count} deterministic fix${count === 1 ? '' : 'es'}.`);
  });

  $('copyBtn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('editorInput').value);
      showToast('Copied text to clipboard.');
    } catch {
      showToast('Select text and copy manually.');
    }
  });

  $('exportSelect').addEventListener('change', (e) => {
    const fmt = e.target.value;
    e.target.value = '';
    if (!fmt || !state.lastResult) return;
    let body = '';
    let ext = fmt;
    if (fmt === 'json') body = JSON.stringify(state.lastResult, null, 2);
    else if (fmt === 'sarif') body = formatSarif([state.lastResult]);
    else if (fmt === 'markdown') { body = formatMarkdown([state.lastResult]); ext = 'md'; }
    const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `unambig-report.${ext}`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast(`Exported unambig-report.${ext}`);
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && state.view === 'text') {
      if (!$('fixBtn').disabled) $('fixBtn').click();
    } else if (e.key === 'Escape') {
      state.selectedIndex = -1;
      runTextAudit();
    }
  });

  // ICS & CSV
  $('icsInput').value = SAMPLE_ICS;
  $('icsInput').addEventListener('input', runIcsAudit);
  wireFileDrop('icsInput', 'icsFileInput', runIcsAudit);

  $('csvInput').value = SAMPLE_CSV;
  $('csvInput').addEventListener('input', runCsvAudit);
  wireFileDrop('csvInput', 'csvFileInput', runCsvAudit);

  // Converter
  const optsHtml = UNIT_OPTIONS.map((u) => `<option value="${u}">${u}</option>`).join('');
  $('unitFrom').innerHTML = optsHtml;
  $('unitTo').innerHTML = optsHtml;
  $('unitFrom').value = 'TB';
  $('unitTo').value = 'TiB';

  $('resDate').addEventListener('input', runResolver);
  $('resTime').addEventListener('input', runResolver);
  $('resZone').addEventListener('input', runResolver);
  $('numConvInput').addEventListener('input', runNumberConverter);
  $('unitVal').addEventListener('input', runUnitConverter);
  $('unitFrom').addEventListener('change', runUnitConverter);
  $('unitTo').addEventListener('change', runUnitConverter);

  // Rules
  $('rulesSearch').addEventListener('input', renderRules);
  $('rulesCategory').addEventListener('change', renderRules);

  // Initial renders
  runTextAudit();
  runIcsAudit();
  runCsvAudit();
  runResolver();
  runNumberConverter();
  runUnitConverter();
  renderRules();
}

init();
