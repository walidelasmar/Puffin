// Builds dist/puffin.html: index.html with the src/ modules inlined, so the
// app runs as a single file (e.g. when published as a Claude artifact).
//   node scripts/build-standalone.mjs
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = (p) => readFile(new URL(p, root), 'utf8');
const strip = (src) => src
  .replace(/^[ \t]*import\s.*?from\s+['"].*?['"];?\s*$/gm, '')
  .replace(/^export\s+(?=(async\s+)?(function|const|let|class))/gm, '');

const modules = ['src/definition.js', 'src/schedule.js', 'src/expression.js', 'src/derived.js', 'src/interpret.js', 'src/indicators.js', 'src/capsules.js', 'src/accounts.js', 'src/qbo-import.js'];
const lib = (await Promise.all(modules.map(async (m) => `// ---- ${m}\n${strip(await read(m))}`))).join('\n');

const html = await read('index.html');
const out = html.replace(/(<script type="module">)([\s\S]*?)(<\/script>)/, (_, open, body, close) =>
  `${open}\n${lib}\n// ---- page\n${strip(body)}${close}`);

await mkdir(new URL('dist/', root), { recursive: true });
await writeFile(new URL('dist/puffin.html', root), out);
console.log('Wrote dist/puffin.html');
