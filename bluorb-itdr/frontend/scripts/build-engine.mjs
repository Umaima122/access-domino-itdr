// Builds the C++ engine into WebAssembly (public/engine/engine.wasm) and copies
// the data files into public/data/. Runs automatically before `npm run dev`
// and `npm run build`, so Netlify compiles the team's real C++ code on every deploy.
//
// Compiler: @yowasp/clang (Clang/LLVM compiled to WebAssembly, runs inside Node),
// so no C++ compiler has to be installed on the build machine.
import { runClang } from '@yowasp/clang';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.resolve(here, '..');
const root = path.resolve(frontend, '..');          // repository root (C++ project)
const publicDir = path.join(frontend, 'public');

// 1. Collect sources: every .cpp in the repo root except main.cpp (the CLI menu),
//    plus the bridge.
const files = { 'itdr.h': fs.readFileSync(path.join(root, 'itdr.h'), 'utf8') };
const sources = [];
for (const f of fs.readdirSync(root).sort()) {
  if (!f.endsWith('.cpp') || f === 'main.cpp') continue;
  files[f] = fs.readFileSync(path.join(root, f), 'utf8');
  sources.push(f);
}
files['wasm_bridge.cpp'] = fs.readFileSync(path.join(frontend, 'engine', 'wasm_bridge.cpp'), 'utf8');
sources.push('wasm_bridge.cpp');

const required = ['loader.cpp', 'graph_search.cpp', 'excess_access.cpp', 'detect.cpp', 'risk_report.cpp'];
const missing = required.filter((f) => !sources.includes(f));
if (missing.length) {
  console.error(`[engine] Missing C++ files in the repository root: ${missing.join(', ')}`);
  console.error('[engine] Merge every member\'s Pull Request before building the website.');
  process.exit(1);
}

console.log(`[engine] Compiling ${sources.join(', ')}`);
let out;
try {
  out = await runClang(
    ['clang++', '-std=c++11', '-Wall', '-Wextra', '-O2', '-fno-exceptions',
     '-mexec-model=reactor', ...sources, '-o', 'engine.wasm'],
    files,
    { stderr: (b) => b && process.stderr.write(b) },
  );
} catch (e) {
  console.error('[engine] C++ compilation failed:', e.message);
  process.exit(1);
}
fs.mkdirSync(path.join(publicDir, 'engine'), { recursive: true });
fs.writeFileSync(path.join(publicDir, 'engine', 'engine.wasm'), out['engine.wasm']);
console.log(`[engine] Wrote public/engine/engine.wasm (${out['engine.wasm'].length} bytes)`);

// 2. Copy the data files the engine reads.
fs.mkdirSync(path.join(publicDir, 'data'), { recursive: true });
for (const f of ['entities.txt', 'permissions.txt', 'needs.txt', 'events.txt', 'rules.txt']) {
  fs.copyFileSync(path.join(root, 'data', f), path.join(publicDir, 'data', f));
}
console.log('[engine] Copied data/*.txt to public/data/');
