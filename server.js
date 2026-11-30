// Puffin — minimal local server.
// Serves the app and exposes POST /api/interpret, which calls the Claude API
// with the key kept on the server (never sent to the browser).
//
//   ANTHROPIC_API_KEY=sk-... node server.js
//   open http://localhost:3000

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { interpret } from './src/interpret.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);
const MODEL = process.env.PUFFIN_MODEL ?? 'claude-sonnet-5-5';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

async function askClaude(system, user) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set on the server');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({ model: MODEL, max_tokens: 2000, system, messages: [{ role: 'user', content: user }] }),
  });
  if (!res.ok) throw new Error(`Claude API error ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
}

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'content-type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

createServer(async (req, res) => {
  try {
    if (req.method === 'POST' && req.url === '/api/interpret') {
      let body = '';
      for await (const chunk of req) { body += chunk; if (body.length > 20_000) return send(res, 413, { error: 'Too long' }); }
      const { text, today, defaultCurrency, locale } = JSON.parse(body || '{}');
      const result = await interpret(String(text ?? ''), askClaude, { today, defaultCurrency, locale });
      return send(res, 200, { movements: result });
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    const file = join(ROOT, path === '/' ? 'index.html' : path);
    if (!file.startsWith(ROOT) || /[/\\](node_modules|\.git|test)[/\\]/.test(file)) return send(res, 404, 'Not found', 'text/plain');
    const data = await readFile(file);
    return send(res, 200, data, TYPES[extname(file)] ?? 'application/octet-stream');
  } catch (err) {
    if (err.code === 'ENOENT') return send(res, 404, 'Not found', 'text/plain');
    return send(res, 500, { error: err.message });
  }
}).listen(PORT, () => console.log(`Puffin running on http://localhost:${PORT} (model: ${MODEL})`));
