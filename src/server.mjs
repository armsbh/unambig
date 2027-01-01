/**
 * Zero-dependency local HTTP server for the `unambig` interactive workbench.
 * - Binds strictly to 127.0.0.1 by default
 * - Serves `/web/*` assets AND `/src/*` ES modules so the browser runs the EXACT same engine
 * - Exposes stateless JSON API endpoints under `/api/*`
 * - Enforces path-traversal protection, 2 MB body limit, and strict CSP headers
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintText, fixText } from './core/engine.mjs';
import { lintIcs } from './formats/ics.mjs';
import { lintCsv } from './formats/csv.mjs';
import { RULE_CATALOG } from './core/rules.mjs';
import { convertAcrossZones, isValidIanaZone, parseClockTime, resolveLocalTime, resolveTzToken } from './core/timezone.mjs';
import { convertUnit } from './core/units.mjs';
import { convertNumberExpr } from './core/numbers.mjs';
import { isValidDate } from './core/calendar.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const WEB_DIR = path.join(REPO_ROOT, 'web');
const SRC_DIR = path.join(REPO_ROOT, 'src');

const MAX_BODY_BYTES = 2 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
};

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'"
  );
}

function sendJson(res, status, payload) {
  setSecurityHeaders(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request body exceeds 2 MB limit.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res, baseDir, relPath) {
  const safeRel = relPath.replace(/^\/+/, '');
  const resolved = path.resolve(baseDir, safeRel);
  if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    sendJson(res, 404, { error: 'Not found' });
    return;
  }
  const ext = path.extname(resolved).toLowerCase();
  setSecurityHeaders(res);
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME[ext] ?? 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-cache');
  fs.createReadStream(resolved).pipe(res);
}

/**
 * Creates the HTTP request handler (also testable directly).
 */
export function createRequestHandler() {
  return async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname);

    try {
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, rules: RULE_CATALOG.length });
      }
      if (pathname === '/api/rules' && req.method === 'GET') {
        return sendJson(res, 200, { rules: RULE_CATALOG });
      }
      if (pathname === '/api/lint' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const text = String(body.text ?? '');
        return sendJson(res, 200, lintText(text, body.options ?? {}));
      }
      if (pathname === '/api/fix' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const text = String(body.text ?? '');
        return sendJson(res, 200, fixText(text, body.options ?? {}));
      }
      if (pathname === '/api/ics' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, lintIcs(String(body.content ?? ''), body.options ?? {}));
      }
      if (pathname === '/api/csv' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, lintCsv(String(body.content ?? ''), body.options ?? {}));
      }
      if (pathname === '/api/resolve' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const dateStr = String(body.date ?? '');
        const timeStr = String(body.time ?? '');
        const zone = String(body.zone ?? 'UTC');
        const zones = Array.isArray(body.to) ? body.to : ['America/New_York', 'Europe/London', 'Asia/Kolkata', 'UTC'];
        const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
        const clock = parseClockTime(timeStr);
        if (!dm || !clock || !isValidDate(Number(dm[1]), Number(dm[2]), Number(dm[3]))) {
          return sendJson(res, 400, { error: 'Invalid date or time.' });
        }
        const y = Number(dm[1]), mo = Number(dm[2]), d = Number(dm[3]);
        if (isValidIanaZone(zone)) {
          const r = resolveLocalTime(y, mo, d, clock.hour, clock.minute, zone);
          if (r.status !== 'unique') {
            return sendJson(res, 200, {
              status: r.status,
              details: r,
              occurrences: r.matches.map((occ) => ({
                utcIso: new Date(occ.utcMs).toISOString(),
                zones: convertAcrossZones(occ.utcMs, zones),
              })),
            });
          }
          return sendJson(res, 200, {
            status: 'unique',
            utcIso: new Date(r.utcMs).toISOString(),
            zones: convertAcrossZones(r.utcMs, zones),
          });
        }
        const resolved = resolveTzToken(zone, { year: y, month: mo, day: d });
        if (!resolved) return sendJson(res, 400, { error: `Unknown zone: ${zone}` });
        const utcMs = Date.UTC(y, mo - 1, d, clock.hour, clock.minute) - resolved.offsetMinutes * 60_000;
        return sendJson(res, 200, {
          status: 'unique',
          utcIso: new Date(utcMs).toISOString(),
          zones: convertAcrossZones(utcMs, zones),
        });
      }
      if (pathname === '/api/convert' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (body.from && body.to) {
          const resConv = convertUnit(Number(body.value), String(body.from), String(body.to));
          if (!resConv) return sendJson(res, 400, { error: 'Incompatible or unknown units.' });
          return sendJson(res, 200, resConv);
        }
        const numConv = convertNumberExpr(String(body.expr ?? ''));
        if (!numConv) return sendJson(res, 400, { error: 'Could not parse numeric expression.' });
        return sendJson(res, 200, numConv);
      }

      // Static routes
      if (pathname === '/' || pathname === '/index.html') {
        return serveStaticFile(res, WEB_DIR, 'index.html');
      }
      if (pathname.startsWith('/src/')) {
        return serveStaticFile(res, SRC_DIR, pathname.slice(5));
      }
      if (pathname.startsWith('/web/')) {
        return serveStaticFile(res, WEB_DIR, pathname.slice(5));
      }
      return serveStaticFile(res, WEB_DIR, pathname);
    } catch (err) {
      return sendJson(res, 400, { error: /** @type {Error} */ (err).message });
    }
  };
}

/**
 * Starts the HTTP server and returns the server instance + bound address.
 * @param {{ port?: number, host?: string }} [options]
 */
export function startServer(options = {}) {
  const port = options.port ?? 4319;
  const host = options.host ?? '127.0.0.1';
  const server = http.createServer(createRequestHandler());
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({ server, address: server.address() }));
  });
}
