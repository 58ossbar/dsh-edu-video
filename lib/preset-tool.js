import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store, defaultDataRoot } from './store.js';
import { ShotService } from './service.js';
import { createShotTool } from './tool.js';

const bundleDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export const inject = ['tools'];

/**
 * Tool-only build of 短视频工坊 for the Agent preset. The main bundle also
 * registers the panel command and client; a preset child only needs the tool,
 * so it stays inside the preset scope and remains visible to the model.
 */
export function apply(ctx, config = {}) {
  const dataRoot = config?.workspaceDir?.trim() || defaultDataRoot();
  const store = new Store({ dataRoot });
  const service = new ShotService({ store, bundleDir, dataRoot, ffmpegPath: config?.ffmpegPath });

  return ctx.effect(() => {
    void service.init().catch(() => {});
    return ctx.tools.register(createShotTool({ service }));
  }, 'edu-shot: preset tool');
}
