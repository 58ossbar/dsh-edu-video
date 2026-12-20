import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store, defaultDataRoot } from './lib/store.js';
import { ShotService } from './lib/service.js';
import { createShotCommand } from './lib/command.js';
import { createShotTool } from './lib/tool.js';

const bundleDir = path.dirname(fileURLToPath(import.meta.url));

export const inject = ['commands', 'tools'];

/**
 * Host half of 短视频工坊. The same service backs the `/shot` command and the
 * `shot_workbench` agent tool, so the panel and the agent always see one dataset.
 */
export function apply(ctx, config = {}) {
  const dataRoot = config?.workspaceDir?.trim() || defaultDataRoot();
  const store = new Store({ dataRoot });
  const service = new ShotService({ store, bundleDir, dataRoot, ffmpegPath: config?.ffmpegPath });

  const status = {
    startedAt: new Date().toISOString(),
    bundleDir,
    dataRoot,
    store: 'pending',
    command: 'pending',
    tool: 'pending',
  };

  const writeStatus = () => {
    const file = path.join(dataRoot, 'plugin-status.json');
    void fs
      .mkdir(dataRoot, { recursive: true })
      .then(() => fs.writeFile(file, `${JSON.stringify(status, null, 2)}\n`, 'utf8'))
      .catch(() => {});
  };

  const guard = (key, run) => {
    try {
      const disposer = run();
      status[key] = 'ok';
      return disposer ?? (() => {});
    } catch (error) {
      status[key] = `failed: ${error?.message ?? String(error)}`;
      return () => {};
    } finally {
      writeStatus();
    }
  };

  ctx.effect(() => {
    void service
      .init()
      .then((result) => {
        status.store = result.ok ? 'ok' : `failed: ${result.code} ${result.message}`;
        writeStatus();
      })
      .catch((error) => {
        status.store = `failed: ${error?.message ?? String(error)}`;
        writeStatus();
      });
    return () => {};
  }, 'edu-shot: store');

  ctx.effect(
    () => guard('command', () => ctx.commands.register(createShotCommand({ service }))),
    'edu-shot: command',
  );

  ctx.effect(
    () => guard('tool', () => ctx.tools.register(createShotTool({ service }))),
    'edu-shot: tool',
  );
}
