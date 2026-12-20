import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { normalizeSceneTitles } from './model.js';

export class StoreError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = 'StoreError';
    this.code = code;
    Object.assign(this, extra);
  }
}

export function defaultDataRoot() {
  return path.join(os.homedir(), 'Documents', 'EDU出片工坊');
}

export async function atomicWrite(file, text) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, text, 'utf8');
  await fs.rename(tmp, file);
}

const INDEX_VERSION = 1;

function summaryOf(project) {
  return {
    id: project.id,
    name: project.name,
    revision: project.revision,
    status: project.status,
    productName: project.brief?.productName ?? '',
    goal: project.brief?.goal ?? '',
    scenes: (project.scenes ?? []).length,
    assets: (project.assets ?? []).length,
    strategies: (project.strategies ?? []).length,
    updatedAt: project.updatedAt,
    createdAt: project.createdAt,
  };
}

function byUpdated(a, b) {
  return a.updatedAt < b.updatedAt ? 1 : -1;
}

export class Store {
  constructor({ dataRoot } = {}) {
    this.dataRoot = dataRoot || defaultDataRoot();
  }

  get indexPath() {
    return path.join(this.dataRoot, 'index.json');
  }

  projectFile(id) {
    return path.join(this.dataRoot, 'projects', `${id}.json`);
  }

  assetDir(id) {
    return path.join(this.dataRoot, 'assets', id);
  }

  exportDir(id) {
    return path.join(this.dataRoot, 'exports', id);
  }

  async init() {
    await fs.mkdir(path.join(this.dataRoot, 'projects'), { recursive: true });
    await fs.mkdir(path.join(this.dataRoot, 'assets'), { recursive: true });
    await fs.mkdir(path.join(this.dataRoot, 'exports'), { recursive: true });
    await fs.mkdir(path.join(this.dataRoot, 'cache'), { recursive: true });
    await this.#readIndex();
    return { ok: true, dataRoot: this.dataRoot };
  }

  async #readIndex() {
    try {
      const parsed = JSON.parse(await fs.readFile(this.indexPath, 'utf8'));
      if (Array.isArray(parsed?.projects) && parsed.version === INDEX_VERSION) return parsed;
    } catch {
      // Missing or corrupt index: rebuild from project files.
    }
    return this.#rebuildIndex();
  }

  async #rebuildIndex() {
    const dir = path.join(this.dataRoot, 'projects');
    const projects = [];
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      entries = [];
    }
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      try {
        const project = await this.readProject(entry.name.slice(0, -5));
        projects.push(summaryOf(project));
      } catch {
        // A corrupt project must not hide the healthy ones.
      }
    }
    projects.sort(byUpdated);
    const index = { version: INDEX_VERSION, projects };
    await atomicWrite(this.indexPath, `${JSON.stringify(index, null, 2)}\n`);
    return index;
  }

  async #writeIndex(projects) {
    const sorted = [...projects].sort(byUpdated);
    await atomicWrite(this.indexPath, `${JSON.stringify({ version: INDEX_VERSION, projects: sorted }, null, 2)}\n`);
  }

  async listProjects() {
    return (await this.#readIndex()).projects;
  }

  async readProject(id) {
    if (!id || /[\\/]/.test(String(id))) throw new StoreError('invalid-project-id', 'invalid project id');
    const file = this.projectFile(id);
    let raw;
    try {
      raw = await fs.readFile(file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') throw new StoreError('project-not-found', `no project ${id}`, { path: file });
      throw new StoreError('project-unreadable', error.message, { path: file });
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new StoreError('project-corrupt', `${file} is not valid JSON: ${error.message}`, { path: file });
    }
    if (!parsed?.id || !parsed?.schema) throw new StoreError('project-corrupt', 'missing id or schema', { path: file });
    if (Array.isArray(parsed.scenes)) parsed.scenes = normalizeSceneTitles(parsed.scenes);
    return parsed;
  }

  async writeProject(project, { expectedRevision } = {}) {
    if (!project?.id) throw new StoreError('invalid-project', 'a project needs an id');
    let current = null;
    try {
      current = await this.readProject(project.id);
    } catch (error) {
      if (error.code !== 'project-not-found') throw error;
    }
    const currentRevision = current ? current.revision : 0;
    if (typeof expectedRevision === 'number' && expectedRevision !== currentRevision) {
      throw new StoreError('revision-conflict', `${project.id} is at revision ${currentRevision}`, { current });
    }
    if (typeof project.revision !== 'number') project.revision = currentRevision + 1;
    await atomicWrite(this.projectFile(project.id), `${JSON.stringify(project, null, 2)}\n`);
    const index = await this.#readIndex();
    const rest = index.projects.filter((item) => item.id !== project.id);
    await this.#writeIndex([...rest, summaryOf(project)]);
    return project;
  }

  async deleteProject(id) {
    const project = await this.readProject(id);
    const trashDir = path.join(this.dataRoot, 'trash');
    await fs.mkdir(trashDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    await fs.copyFile(this.projectFile(id), path.join(trashDir, `${id}-${stamp}.json`));
    await fs.unlink(this.projectFile(id));
    const index = await this.#readIndex();
    await this.#writeIndex(index.projects.filter((item) => item.id !== id));
    return project;
  }
}
