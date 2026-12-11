// Loads engine.wasm (the team's C++ code compiled to WebAssembly) and talks to
// it through the bo_call() function exported by engine/wasm_bridge.cpp.
//
// The C++ code reads data/*.txt with std::ifstream. In the browser those files
// live in a small in-memory file system provided by a WASI shim.
import { Directory, File, OpenFile, PreopenDirectory, WASI, ConsoleStdout } from '@bjorn3/browser_wasi_shim';
import type { AttackResult, CliResult, PathResult, PermsResult, ReportResult, SearchResult, Snapshot, WhatIfResult } from './types';

export const DATA_FILES = ['entities.txt', 'permissions.txt', 'needs.txt', 'events.txt', 'rules.txt'] as const;

interface EngineExports {
  memory: WebAssembly.Memory;
  bo_alloc(size: number): number;
  bo_free(ptr: number): void;
  bo_call(ptr: number): number;
  bo_result_len(): number;
}

export interface CallLog {
  request: string;
  ms: number;
  at: Date;
}

export class Engine {
  private ex: EngineExports;
  private enc = new TextEncoder();
  private dec = new TextDecoder();
  readonly loadConsole: string;
  readonly dataText: Record<string, string>;
  readonly wasmBytes: number;
  readonly calls: CallLog[] = [];

  private constructor(ex: EngineExports, loadConsole: string, dataText: Record<string, string>, wasmBytes: number) {
    this.ex = ex;
    this.loadConsole = loadConsole;
    this.dataText = dataText;
    this.wasmBytes = wasmBytes;
  }

  static async start(base = '/'): Promise<Engine> {
    const [wasmBuf, ...texts] = await Promise.all([
      fetch(`${base}engine/engine.wasm`).then((r) => {
        if (!r.ok) throw new Error(`engine.wasm could not be downloaded (HTTP ${r.status}).`);
        return r.arrayBuffer();
      }),
      ...DATA_FILES.map((f) =>
        fetch(`${base}data/${f}`).then((r) => {
          if (!r.ok) throw new Error(`data/${f} could not be downloaded (HTTP ${r.status}).`);
          return r.text();
        }),
      ),
    ]);

    const dataText: Record<string, string> = {};
    const dataDir = new Map<string, File>();
    DATA_FILES.forEach((f, i) => {
      dataText[f] = texts[i];
      dataDir.set(f, new File(new TextEncoder().encode(texts[i])));
    });
    const root = new PreopenDirectory('/', new Map<string, File | Directory>([['data', new Directory(dataDir)]]));
    const quiet = ConsoleStdout.lineBuffered(() => undefined);
    const wasi = new WASI([], [], [new OpenFile(new File([])), quiet, quiet, root], { debug: false });

    const module = await WebAssembly.compile(wasmBuf);
    const instance = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi.wasiImport });
    wasi.initialize(instance as unknown as { exports: { memory: WebAssembly.Memory; _initialize?: () => unknown } });

    const ex = instance.exports as unknown as EngineExports;
    const engine = new Engine(ex, '', dataText, wasmBuf.byteLength);
    const load = engine.raw<{ ok: boolean; console: string }>('load');
    if (!load.ok) throw new Error(`loadData() failed:\n${load.console}`);
    return new Engine(ex, load.console, dataText, wasmBuf.byteLength);
  }

  /** Sends one command string to bo_call() and parses the JSON reply. */
  raw<T>(request: string): T {
    const t0 = performance.now();
    const bytes = this.enc.encode(request);
    const ptr = this.ex.bo_alloc(bytes.length);
    const mem = new Uint8Array(this.ex.memory.buffer);
    mem.set(bytes, ptr);
    mem[ptr + bytes.length] = 0;
    const res = this.ex.bo_call(ptr);
    this.ex.bo_free(ptr);
    const len = this.ex.bo_result_len();
    const text = this.dec.decode(new Uint8Array(this.ex.memory.buffer, res, len));
    this.calls.push({ request, ms: performance.now() - t0, at: new Date() });
    if (this.calls.length > 50) this.calls.shift();
    return JSON.parse(text) as T;
  }

  /** Commands accept only single-word ids/names, like the C++ menu. */
  private word(s: string): string {
    return s.trim().split(/\s+/)[0] ?? '';
  }

  snapshot(): Snapshot {
    return this.raw<Snapshot>('snapshot');
  }
  perms(idOrName: string): PermsResult {
    return this.raw<PermsResult>(`perms ${this.word(idOrName)}`);
  }
  path(idOrName: string): PathResult {
    return this.raw<PathResult>(`path ${this.word(idOrName)}`);
  }
  whatIf(from: string, to: string): WhatIfResult {
    return this.raw<WhatIfResult>(`whatif ${this.word(from)} ${this.word(to)}`);
  }
  search(idOrName: string): SearchResult {
    return this.raw<SearchResult>(`search ${this.word(idOrName)}`);
  }
  report(): ReportResult {
    return this.raw<ReportResult>('report');
  }
  /** Live attack simulation (attack_sim.cpp). time is "HH:MM". */
  attack(idOrName: string, time: string): AttackResult {
    return this.raw<AttackResult>(`attack ${this.word(idOrName)} ${this.word(time) || '03:00'}`);
  }
  /** CLI mode: runs the real C++ text menu with every line typed so far as std::cin. */
  cli(lines: string[]): CliResult {
    return this.raw<CliResult>(`cli\n${lines.join('\n')}`);
  }
}
