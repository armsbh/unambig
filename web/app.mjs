/**
 * Offline interactive workbench for `unambig`.
 * Imports the exact isomorphic ES-module engine from `/src/index.mjs` so browser
 * and CLI produce bit-identical diagnostics with zero build step or CDN calls.
 */

import {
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
} from '../src/index.mjs';
import { formatSarif } from '../src/reporters/sarif.mjs';
import { formatMarkdown } from '../src/reporters/markdown.mjs';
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
  undo: null,
  editorMode: 'edit',
  selectedIndex: -1,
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
  const key = location.hostname === 'armsb.sheshlabs.com' ? 'armsb-theme' : 'unambig-theme';
  let saved;
  try { saved = localStorage.getItem(key); } catch {}
  const root = document.documentElement;
  root.dataset.theme = saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  $('themeToggle').addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(key, root.dataset.theme); } catch {}
  });
}

function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/* Tabs & routing */
function setView(view) {
  state.view = view;
  for (const btn of document.querySelectorAll('.nav-tab')) {
    if (btn.dataset.view === view) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }
  for (const sec of document.querySelectorAll('.view')) {
    sec.classList.toggle('active', sec.id === `view-${view}`);
  }
  $('settings').open = false;
  if (view === 'ics') runIcsAudit();
  if (view === 'csv') runCsvAudit();
  if (view === 'convert') {
    runResolver();
    runNumberConverter();
    runUnitConverter();
  }
  if (view === 'rules') renderRules();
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
    refDate: $('refDateInput').value || today(),
    dateOrder: $('dateOrderSelect').value,
    audiences: ['America/New_York', 'Europe/London', 'Asia/Kolkata', 'UTC'],
  };
}

function runTextAudit() {
  const input = $('editorInput').value;
  const t0 = performance.now();
  const fix = fixText(input, getLintOptions());
  state.lastFix = fix;
  const result = fix.before;
  const { total } = result.counts;
  const elapsed = Math.max(0.1, performance.now() - t0).toFixed(1);
  $('scoreNum').textContent = input.trim() ? `Clarity ${result.score}/100` : 'Ready';
  $('latencyLabel').textContent = `${elapsed} ms · local`;
  $('countsLine').textContent = String(total);
  $('countsLine').setAttribute('aria-label', `${total} findings`);
  $('fixBtn').disabled = !fix.changed;
  $('previewBtn').disabled = !fix.changed;
  $('fixBtn').textContent = fix.changed
    ? `Apply ${fix.appliedCount} fix${fix.appliedCount === 1 ? '' : 'es'}` : 'Apply fixes';
  $('clearBtn').disabled = !input;
  $('copyBtn').disabled = !input;
  $('undoBtn').hidden = !state.undo;
  const ctx = result.context;
  $('contextItems').textContent = `Detected date order: ${ctx.inferredDateOrder}. Number style: ${ctx.inferredNumberStyle}.`;
  renderHighlights(input, result.diagnostics);
  $('highlightLayer').scrollTop = $('editorInput').scrollTop;
  if (state.editorMode === 'diff') {
    if (!fix.changed) setEditorMode('edit');
    else renderDiff(fix.diff);
  }
  renderFindings();
}

function dateChoices(d) {
  if (d.ruleId !== 'CAL004' || d.autoFixable) return [];
  return d.candidates.map(c => /^(.*) \((\d{4}-\d{2}-\d{2})\)$/.exec(c))
    .filter(Boolean).map(([, label, value]) => ({ label, value }));
}

function renderFindings() {
  const { diagnostics } = state.lastFix.before;
  const list = $('findingsList');
  const filter = $('filterSelect').value;
  list.innerHTML = diagnostics.map((d, i) => {
    if (filter !== 'all' && filter !== d.severity) return '';
    const choices = dateChoices(d);
    const message = choices.length ? `Which date did you mean by ${d.raw}?` : d.message;
    const options = choices.length ? choices : d.autoFixable && d.replacement != null
      ? [{ label: `${d.raw} → ${d.replacement}`, value: d.replacement }] : [];
    return `<li class="finding-row${i === state.selectedIndex ? ' selected' : ''}" data-idx="${i}">
      <button type="button" class="locate" title="Select this text in the editor">
        <span class="finding-meta"><span class="sev-${d.severity}">● ${d.severity}</span> ${d.ruleId} <span>Line ${d.line} ↖</span></span>
        <span class="finding-msg">${escapeHtml(message)}</span>
      </button>
      ${options.length ? options.map(({label, value}) =>
        `<button class="replacement" data-value="${escapeHtml(value)}" title="Replace selected text">${escapeHtml(label)}</button>`
      ).join('') : `<p class="finding-detail">${escapeHtml(d.suggestion)}</p>`}
      </li>`;
  }).join('') || `<li class="empty-state">${diagnostics.length ? 'No findings for this filter.' :
    $('editorInput').value.trim() ? 'No issues found with these settings.' : 'Paste a draft or load an example to begin.'}</li>`;
}

function replaceDraft(text) {
  const editor = $('editorInput');
  if (text === editor.value) return;
  state.undo = { text: editor.value, preset: $('presetSelect').value,
    profile: $('profileSelect').value, ref: $('refDateInput').value, order: $('dateOrderSelect').value };
  editor.value = text;
  $('presetSelect').value = '';
  resetEditor();
}

function resetEditor() {
  state.selectedIndex = -1;
  $('filterSelect').value = 'all';
  setEditorMode('edit');
  runTextAudit();
  $('findingsList').scrollTop = 0;
}

function setEditorMode(mode) {
  state.editorMode = mode;
  const preview = mode === 'diff';
  $('copyBtn').textContent = preview ? 'Copy fixed' : 'Copy';
  $('previewBtn').textContent = preview ? 'Edit' : 'Preview fixes';
  $('previewBtn').setAttribute('aria-pressed', String(preview));
  $('editorStack').classList.toggle('hidden', preview);
  $('diffPane').classList.toggle('hidden', !preview);
  if (preview) renderDiff(state.lastFix.diff);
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
  const content = $('csvInput').value;
  const header = content.split(/\r?\n/, 1)[0];
  const tsv = $('separator').value === 'tab' ||
    ($('separator').value === 'auto' && header.includes('\t'));
  const res = lintCsv(content, { filename: tsv ? 'export.tsv' : 'export.csv' });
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
  if (/^(IST|BST|CST|AST|MST)$/i.test(zone)) {
    $('resolveOutput').textContent = 'This abbreviation has multiple meanings. Enter a city zone such as Asia/Kolkata or a UTC offset.';
    return;
  }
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
  const val = $('unitVal').valueAsNumber;
  if (!Number.isFinite(val)) { $('unitConvOutput').textContent = 'Enter a number.'; return; }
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
  if (!filtered.length) {
    $('rulesList').textContent = 'No matching rules. Try a different word or category.';
    return;
  }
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
    onLoad(file);
  });
  ta.addEventListener('dragover', (e) => { e.preventDefault(); ta.classList.add('dragover'); });
  ta.addEventListener('dragleave', () => ta.classList.remove('dragover'));
  ta.addEventListener('drop', async (e) => {
    e.preventDefault();
    ta.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    ta.value = await file.text();
    onLoad(file);
  });
}

function init() {
  initTheme();

  const presetSel = $('presetSelect');
  presetSel.add(new Option('Your draft', '', false, false));
  presetSel.options[0].disabled = true;
  for (const p of TEXT_PRESETS) presetSel.add(new Option(p.label, p.id));
  const ta = $('editorInput');
  function loadExample(p) {
    if (state.lastFix) replaceDraft(p.text);
    else ta.value = p.text;
    presetSel.value = p.id;
    $('profileSelect').value = p.profile;
    $('refDateInput').value = p.refDate || today();
    $('dateOrderSelect').value = 'auto';
    resetEditor();
  }
  presetSel.addEventListener('change', () => {
    const p = TEXT_PRESETS.find(item => item.id === presetSel.value);
    // The select already reflects the new choice when the event fires.
    const previous = TEXT_PRESETS.find(item => item.text === ta.value);
    presetSel.value = previous?.id ?? '';
    loadExample(p);
  });
  loadExample(TEXT_PRESETS.find(p => p.id === location.hash.slice(1)) ?? TEXT_PRESETS[0]);

  const route = () => setView([...document.querySelectorAll('.nav-tab')]
    .find(a => a.hash === location.hash)?.dataset.view || 'text');
  window.addEventListener('hashchange', route);
  ta.addEventListener('input', () => {
    state.undo = null;
    presetSel.value = '';
    resetEditor();
  });
  ta.addEventListener('scroll', () => {
    $('highlightLayer').scrollTop = ta.scrollTop;
    $('highlightLayer').scrollLeft = ta.scrollLeft;
  });
  $('settings').addEventListener('change', () => {
    state.selectedIndex = -1;
    runTextAudit();
  });
  document.addEventListener('click', e => {
    if (!$('settings').contains(e.target)) $('settings').open = false;
  });
  $('filterSelect').addEventListener('change', renderFindings);
  $('previewBtn').addEventListener('click', () => setEditorMode(state.editorMode === 'edit' ? 'diff' : 'edit'));
  $('clearBtn').addEventListener('click', () => {
    replaceDraft('');
    $('refDateInput').value = today();
    runTextAudit();
    ta.focus();
  });
  $('undoBtn').addEventListener('click', () => {
    const prev = state.undo;
    if (!prev) return;
    ta.value = prev.text;
    presetSel.value = prev.preset;
    $('profileSelect').value = prev.profile;
    $('refDateInput').value = prev.ref;
    $('dateOrderSelect').value = prev.order;
    state.undo = null;
    resetEditor();
  });
  $('findingsList').addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const index = Number(btn.closest('li').dataset.idx);
    const { diagnostics } = state.lastFix.before;
    const d = diagnostics[index];
    if (btn.hasAttribute('data-value')) {
      replaceDraft(ta.value.slice(0, d.start) + btn.dataset.value + ta.value.slice(d.end));
      showToast('Draft updated. Undo to restore it.');
      return;
    }
    state.selectedIndex = index;
    setEditorMode('edit');
    ta.focus();
    ta.setSelectionRange(d.start, d.end);
    renderHighlights(ta.value, diagnostics);
    const mark = $('highlightLayer').querySelector('.hl-active');
    if (mark) ta.scrollTop = Math.max(0, mark.offsetTop - ta.clientHeight / 3);
    $('highlightLayer').scrollTop = ta.scrollTop;
    renderFindings();
  });
  $('fixBtn').addEventListener('click', () => {
    if (!state.lastFix.changed) return;
    replaceDraft(state.lastFix.fixed);
    showToast('Fixes applied. Review the changes before sending.');
  });

  $('copyBtn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(state.editorMode === 'diff' ? state.lastFix.fixed : ta.value);
      showToast('Copied text to clipboard.');
    } catch {
      showToast('Select text and copy manually.');
    }
  });

  $('exportSelect').addEventListener('change', (e) => {
    const fmt = e.target.value;
    e.target.value = '';
    if (!fmt || !state.lastFix.before) return;
    let body = '';
    let ext = fmt;
    if (fmt === 'json') body = JSON.stringify(state.lastFix.before, null, 2);
    else if (fmt === 'sarif') body = formatSarif([state.lastFix.before]);
    else if (fmt === 'markdown') { body = formatMarkdown([state.lastFix.before]); ext = 'md'; }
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
      $('settings').open = false;
      state.selectedIndex = -1;
      setEditorMode('edit');
      runTextAudit();
    }
  });

  // ICS & CSV
  $('icsInput').value = SAMPLE_ICS;
  $('icsInput').addEventListener('input', runIcsAudit);
  wireFileDrop('icsInput', 'icsFileInput', runIcsAudit);

  $('separator').addEventListener('change', runCsvAudit);
  $('csvInput').value = SAMPLE_CSV;
  $('csvInput').addEventListener('input', runCsvAudit);
  wireFileDrop('csvInput', 'csvFileInput', (file) => {
    $('separator').value = /\.tsv$/i.test(file.name) ? 'tab' : 'auto';
    runCsvAudit();
  });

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

  // Initialise hidden tools only when their tab opens.
  route();
}

init();
