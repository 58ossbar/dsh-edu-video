import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { VERIFIED_FFMPEG } from './pipeline.js';
import { resolveFfmpeg } from './renderer.js';

const CUA_SERVER_REL = 'node_modules/dsh-computer-use-win/mcp/server.mjs';

export function findCuaServer(profileDir = '') {
  const roots = [
    profileDir,
    process.env.DSH_CUA_PROFILE,
    path.join(os.homedir(), '.dsh', 'profiles', 'desktop'),
    path.join(os.homedir(), '.dsh', 'profiles'),
  ].filter(Boolean);
  const candidates = [];
  for (const root of roots) {
    candidates.push(path.join(root, CUA_SERVER_REL));
    try {
      for (const name of (existsSync(root) ? readdirSync(root) : [])) {
        candidates.push(path.join(root, name, CUA_SERVER_REL));
      }
    } catch {
      // Ignore unreadable profile directories.
    }
  }
  if (process.env.DSH_CUA_SERVER) candidates.unshift(process.env.DSH_CUA_SERVER);
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  return '';
}

/**
 * Minimal JSON-RPC client over stdio for DSH's bundled Windows Computer Use
 * MCP server. Each instance owns one child process; call close() when done.
 */
export class CuaClient {
  constructor(serverPath, { timeoutMs = 60000, logger = () => {} } = {}) {
    this.serverPath = serverPath;
    this.timeoutMs = timeoutMs;
    this.logger = logger;
    this.child = null;
    this.buffer = '';
    this.pending = new Map();
    this.nextId = 1;
    this.ready = false;
  }

  async start() {
    if (this.child) return this;
    this.child = spawn(process.execPath, [this.serverPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    });
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (chunk) => this.#onData(chunk));
    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', (chunk) => this.logger(`[cua] ${chunk}`));
    this.child.once('error', (error) => this.#rejectAll(error));
    this.child.once('close', (code) => {
      this.#rejectAll(new Error(`CUA server exited (${code ?? 'unknown'})`));
      this.child = null;
      this.ready = false;
    });
    const init = await this.rpc('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'dsh-edu-video-capture', version: '0.1.0' },
    });
    this.ready = true;
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    this.serverInfo = init?.serverInfo ?? null;
    return this;
  }

  #onData(chunk) {
    this.buffer += chunk;
    let idx;
    while ((idx = this.buffer.indexOf('\n')) !== -1) {
      const line = this.buffer.slice(0, idx).trim();
      this.buffer = this.buffer.slice(idx + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.id && this.pending.has(msg.id)) {
        const entry = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) entry.reject(new Error(JSON.stringify(msg.error)));
        else entry.resolve(msg.result);
      }
    }
  }

  #rejectAll(error) {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(error);
    }
    this.pending.clear();
  }

  rpc(method, params = {}) {
    if (!this.child) return Promise.reject(new Error('CUA client is not started'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CUA RPC timeout: ${method}`));
      }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  async call(name, args = {}) {
    const result = await this.rpc('tools/call', { name, arguments: args });
    const text = (result?.content ?? []).filter((item) => item.type === 'text').map((item) => item.text).join('\n');
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return {
      ok: result?.isError !== true && data?.ok !== false,
      data,
      text,
      raw: result,
    };
  }

  close() {
    if (this.child) {
      try { this.child.kill(); } catch { /* ignore */ }
      this.child = null;
    }
    this.ready = false;
    this.#rejectAll(new Error('CUA client closed'));
  }
}

export function cuaToolCall(client, action, args = {}) {
  const map = {
    health: 'windows_computer_use_health',
    list_windows: 'windows_computer_use_list_windows',
    find: 'windows_computer_use_find',
    snapshot: 'windows_computer_use_snapshot',
    tree: 'windows_computer_use_accessibility_tree',
    element_info: 'windows_computer_use_element_info',
    click: 'windows_computer_use_click',
    double_click: 'windows_computer_use_double_click',
    move: 'windows_computer_use_move',
    drag: 'windows_computer_use_drag',
    scroll: 'windows_computer_use_scroll',
    type_text: 'windows_computer_use_type_text',
    keypress: 'windows_computer_use_keypress',
    focus: 'windows_computer_use_focus',
    invoke: 'windows_computer_use_invoke',
    set_value: 'windows_computer_use_set_value',
    activate_window: 'windows_computer_use_activate_window',
    wait: 'windows_computer_use_wait',
    ocr: 'windows_computer_use_ocr',
    screenshot: 'windows_computer_use_screenshot',
    wait_for: 'windows_computer_use_wait_for',
    batch: 'windows_computer_use_batch',
    launch_app: 'windows_computer_use_launch_app',
    close_window: 'windows_computer_use_close_window',
    move_window: 'windows_computer_use_move_window',
  };
  const tool = map[action];
  if (!tool) throw Object.assign(new Error(`unknown capture action: ${action}`), { code: 'unknown-capture-action' });
  return client.call(tool, args);
}

/**
 * Record the real desktop (or a named window) with the OS mouse pointer and
 * clicks via ffmpeg gdigrab. Coordinates are physical pixels, matching CUA.
 */
export async function recordDesktop({
  output,
  durationMs = 3000,
  fps = 30,
  windowTitle = '',
  offsetX = 0,
  offsetY = 0,
  videoSize = '',
  drawMouse = true,
  ffmpegPath = '',
  signal = null,
} = {}) {
  if (!output) throw Object.assign(new Error('missing output path'), { code: 'missing-output' });
  const executable = ffmpegPath || process.env.DSH_EDU_SHOT_FFMPEG || VERIFIED_FFMPEG || (await resolveFfmpeg());
  if (!executable) throw Object.assign(new Error('ffmpeg not found'), { code: 'ffmpeg-not-found' });
  await fs.mkdir(path.dirname(output), { recursive: true });
  const input = windowTitle ? `title=${windowTitle}` : 'desktop';
  const args = [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'gdigrab',
    '-framerate', String(Math.max(1, Math.min(60, Number(fps) || 30))),
    '-draw_mouse', drawMouse ? '1' : '0',
  ];
  if (offsetX || offsetY) args.push('-offset_x', String(Math.round(offsetX)), '-offset_y', String(Math.round(offsetY)));
  if (videoSize) args.push('-video_size', videoSize);
  args.push('-i', input);
  args.push('-t', (Math.max(0.2, Number(durationMs) / 1000)).toFixed(3));
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart');
  args.push(output);
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    const onAbort = () => { try { child.kill(); } catch { /* ignore */ } };
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    child.once('error', (error) => reject(Object.assign(new Error(`gdigrab failed to start: ${error.message}`), { code: 'capture-failed' })));
    child.once('close', (code) => {
      if (signal) signal.removeEventListener('abort', onAbort);
      if (code === 0) resolve({ output, durationMs, fps, windowTitle, drawMouse });
      else reject(Object.assign(new Error(`gdigrab failed (${code}): ${stderr.trim()}`), { code: 'capture-failed' }));
    });
  });
}

/**
 * Run a declarative capture script: a list of CUA actions (click, move,
 * type_text, wait, activate_window, ...) executed in order, optionally while
 * gdigrab records the real pointer and clicks into a video file.
 */
export async function runCaptureScript({
  steps = [],
  serverPath = '',
  record = null,
  logger = () => {},
  signal = null,
} = {}) {
  if (!Array.isArray(steps)) throw Object.assign(new Error('steps must be an array'), { code: 'bad-script' });
  const resolvedServer = serverPath || findCuaServer();
  if (!resolvedServer) throw Object.assign(new Error('DSH computer-use server not found'), { code: 'cua-not-found' });
  const client = await new CuaClient(resolvedServer, { logger }).start();
  const timeline = [];
  let recorder = null;
  try {
    if (record?.output) {
      recorder = recordDesktop({ ...record, signal }).then((result) => ({ kind: 'record', ...result }));
    }
    for (let index = 0; index < steps.length; index += 1) {
      if (signal?.aborted) throw Object.assign(new Error('capture aborted'), { code: 'capture-aborted' });
      const step = steps[index];
      const action = step?.action;
      if (!action) continue;
      const startedAt = Date.now();
      const result = action === 'wait'
        ? { ok: true, data: { waitedMs: Number(step.ms) || 500 } }
        : await cuaToolCall(client, action, step.args ?? {});
      if (action === 'wait') await new Promise((resolve) => setTimeout(resolve, Number(step.ms) || 500));
      timeline.push({ index, action, ok: result.ok, ms: Date.now() - startedAt, data: result.data });
      logger(`[capture] ${index + 1}/${steps.length} ${action} -> ${result.ok ? 'ok' : 'failed'}`);
      if (!result.ok && step.stopOnError !== false) {
        throw Object.assign(new Error(`capture step ${index + 1} (${action}) failed: ${result.text?.slice(0, 300)}`), {
          code: 'capture-step-failed',
          timeline,
        });
      }
    }
    const recorded = recorder ? await recorder : null;
    return { ok: true, serverInfo: client.serverInfo, timeline, recorded };
  } finally {
    client.close();
  }
}
