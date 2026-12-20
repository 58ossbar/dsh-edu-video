import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeQuality,
  buildRenderPlan,
  buildSubtitles,
  formatSrtTime,
  makeDraft,
  makeProject,
  normalizeSceneTitles,
} from '../lib/model.js';

test('makeProject builds a v1 project with a brief', () => {
  const project = makeProject({ name: '招生短片', brief: { productName: '三尺讲台', features: '离线备课,课程包' } });
  assert.equal(project.schema, 'edu-shot-project/v1');
  assert.equal(project.name, '招生短片');
  assert.equal(project.revision, 1);
  assert.deepEqual(project.brief.features, ['离线备课', '课程包']);
  assert.equal(project.scenes.length, 0);
});

test('makeDraft generates five strategies and five scenes', () => {
  const project = makeProject({
    name: '招生短片',
    brief: {
      productName: '三尺讲台',
      audience: '高校教师',
      goal: '招生转化',
      proof: 'README\n真实截图',
      features: ['离线备课', '课程包迁移', '备课模式'],
    },
  });
  const draft = makeDraft(project);
  assert.equal(draft.strategies.length, 5);
  assert.equal(draft.scenes.length, 5);
  assert.equal(draft.script.duration, 27);
  assert.equal(draft.scenes[0].title, '痛点/兴奋点开场');
  assert.ok(draft.strategies.some((item) => item.type === '痛点型'));
});

test('normalizeSceneTitles migrates the legacy opening title', () => {
  const scenes = normalizeSceneTitles([
    { id: 'sc-1', title: '痛点开场' },
    { id: 'sc-2', title: '自定义开场' },
  ]);
  assert.equal(scenes[0].title, '痛点/兴奋点开场');
  assert.equal(scenes[1].title, '自定义开场');
});

test('analyzeQuality flags missing proof and forbidden phrases', () => {
  const project = makeProject({ name: 'demo', brief: { productName: 'X', forbidden: '100%有效' } });
  const draft = makeDraft(project);
  project.strategies = draft.strategies;
  project.scenes = draft.scenes;
  project.scenes[0].voice = '100%有效';
  const qc = analyzeQuality(project);
  assert.equal(qc.ok, false);
  assert.ok(qc.issues.some((issue) => issue.code === 'proof-missing'));
  assert.ok(qc.issues.some((issue) => issue.code === 'forbidden-phrase'));
});

test('render plan and subtitles are deterministic enough for a renderer', () => {
  const project = makeProject({ name: 'demo', brief: { productName: 'X' } });
  project.scenes = makeDraft(project).scenes;
  const plan = buildRenderPlan(project, { ratio: '9:16' });
  assert.equal(plan.schema, 'edu-shot-render-plan/v1');
  assert.equal(plan.canvas.width, 1440);
  assert.equal(plan.canvas.height, 2560);
  const defaultPlan = buildRenderPlan(project);
  assert.equal(defaultPlan.format, '9:16');
  assert.equal(defaultPlan.canvas.width, 1440);
  assert.equal(defaultPlan.canvas.height, 2560);
  assert.equal(plan.scenes.length, 5);
  const srt = buildSubtitles(project);
  assert.ok(srt.includes('00:00:05,000'));
  assert.equal(formatSrtTime(1.25), '00:00:01,250');
});
