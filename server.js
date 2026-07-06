// Lighthouse Mockup — zero-dependency Node server.
// Serves the static mockup and a tiny comment-thread API backed by a JSON file
// on a persistent volume, so per-section feedback survives redeploys and can be
// read back in a later session.

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'comments.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

function loadThreads() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return { comments: [] };
  }
}

function saveThreads(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function id() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function sendJson(res, code, body) {
  const payload = JSON.stringify(body);
  res.writeHead(code, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 1e6) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const parts = url.pathname.split('/').filter(Boolean);

  // --- API ---
  if (parts[0] === 'api' && parts[1] === 'comments') {
    try {
      const store = loadThreads();

      // GET /api/comments — all threads
      if (req.method === 'GET' && parts.length === 2) {
        return sendJson(res, 200, store);
      }

      // POST /api/comments — new note on a section
      if (req.method === 'POST' && parts.length === 2) {
        const b = await readBody(req);
        if (!b.sectionId || !b.text || !b.author) {
          return sendJson(res, 400, { error: 'sectionId, author and text are required' });
        }
        const comment = {
          id: id(),
          sectionId: String(b.sectionId),
          sectionLabel: String(b.sectionLabel || b.sectionId),
          author: String(b.author).slice(0, 40),
          text: String(b.text).slice(0, 4000),
          ts: new Date().toISOString(),
          resolved: false,
          replies: [],
        };
        store.comments.push(comment);
        saveThreads(store);
        return sendJson(res, 201, comment);
      }

      // POST /api/comments/:id/replies
      if (req.method === 'POST' && parts.length === 4 && parts[3] === 'replies') {
        const b = await readBody(req);
        const c = store.comments.find((x) => x.id === parts[2]);
        if (!c) return sendJson(res, 404, { error: 'not found' });
        if (!b.text || !b.author) return sendJson(res, 400, { error: 'author and text required' });
        const reply = {
          id: id(),
          author: String(b.author).slice(0, 40),
          text: String(b.text).slice(0, 4000),
          ts: new Date().toISOString(),
        };
        c.replies.push(reply);
        saveThreads(store);
        return sendJson(res, 201, reply);
      }

      // POST /api/comments/:id/resolve
      if (req.method === 'POST' && parts.length === 4 && parts[3] === 'resolve') {
        const b = await readBody(req);
        const c = store.comments.find((x) => x.id === parts[2]);
        if (!c) return sendJson(res, 404, { error: 'not found' });
        c.resolved = !!b.resolved;
        saveThreads(store);
        return sendJson(res, 200, c);
      }

      return sendJson(res, 405, { error: 'method not allowed' });
    } catch (e) {
      return sendJson(res, 400, { error: 'bad request', detail: String(e.message || e) });
    }
  }

  // --- static ---
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(html);
  }

  if (req.method === 'GET' && url.pathname === '/healthz') {
    return sendJson(res, 200, { ok: true });
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`Lighthouse mockup listening on :${PORT} (data: ${DATA_FILE})`);
});
