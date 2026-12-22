import { randomUUID } from 'node:crypto';

export const SCHEMA = 'edu-shot-project/v1';
export const RENDER_SCHEMA = 'edu-shot-render-plan/v1';
export const FORMATS = ['9:16', '16:9', '1:1', 'publish-9x16'];
export const FORMAT_SIZES = {
  '9:16': [1440, 2560],
  '16:9': [1920, 1080],
  '1:1': [1080, 1080],
  'publish-9x16': [1080, 1920],
};
export const RENDER_FX = ['hero', 'kinetic', 'clean'];
export const STRATEGY_TYPES = ['痛点型', '功能型', '对比型', '专家型', '结果型'];

const LEGACY_SCENE_TITLES = {
  痛点开场: '痛点/兴奋点开场',
};

export function normalizeSceneTitles(scenes) {
  if (!Array.isArray(scenes)) return scenes;
  return scenes.map((scene) => {
    if (!scene || typeof scene !== 'object') return scene;
    const mapped = LEGACY_SCENE_TITLES[scene.title];
    return mapped ? { ...scene, title: mapped } : scene;
  });
}

export function normalizeRenderFx(value) {
  const key = String(value ?? '').trim();
  return RENDER_FX.includes(key) ? key : 'hero';
}

export function nowIso() {
  return new Date().toISOString();
}

export function licenseText(value) {
  const key = String(value ?? '').trim().toLowerCase();
  if (!key || key === 'unknown' || key === 'needs-review') return '待确认';
  if (key === 'authorized' || key === 'licensed' || key === 'own') return '已授权';
  if (key === 'public-domain' || key === 'cc0') return '公共领域';
  return String(value);
}

export function makeId(prefix = 's') {
  return `${prefix}-${randomUUID().slice(0, 8)}`;
}

export function asList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === 'string') {
    return value
      .split(/[\n,，]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeBrief(input = {}) {
  return {
    productName: String(input.productName ?? '').trim(),
    audience: String(input.audience ?? '').trim(),
    goal: String(input.goal ?? '').trim(),
    tone: String(input.tone ?? '').trim(),
    coreValue: String(input.coreValue ?? '').trim(),
    features: asList(input.features),
    proof: asList(input.proof),
    forbidden: asList(input.forbidden),
    note: String(input.note ?? '').trim(),
  };
}

export function normalizeCover(input = null) {
  if (!input || typeof input !== 'object') return null;
  const assetId = String(input.assetId ?? '').trim();
  const assetPath = String(input.assetPath ?? '').trim();
  if (!assetId && !assetPath) return null;
  return { mode: 'asset', assetId, assetPath };
}

export function normalizeBrandKit(input = {}) {
  return {
    logo: String(input.logo ?? '').trim(),
    primaryColor: String(input.primaryColor || '#6d5bd0').trim(),
    secondaryColor: String(input.secondaryColor || '#2f6feb').trim(),
    font: String(input.font ?? '').trim(),
    fontFamily: String(input.fontFamily || 'Microsoft YaHei').trim(),
    titleFontSize: Math.max(24, Math.min(120, Number(input.titleFontSize) || 56)),
    subtitleFontSize: Math.max(20, Math.min(96, Number(input.subtitleFontSize) || 48)),
    textColor: String(input.textColor || '#ffffff').trim(),
    watermark: String(input.watermark ?? '').trim(),
    outro: String(input.outro ?? '短视频工坊').trim(),
    cta: String(input.cta ?? '').trim(),
  };
}

export function makeProject(payload = {}) {
  const at = nowIso();
  return {
    schema: SCHEMA,
    id: makeId('s'),
    name: String(payload.name ?? '未命名出片项目').trim(),
    revision: 1,
    status: 'draft',
    createdAt: at,
    updatedAt: at,
    brief: normalizeBrief(payload.brief),
    brandKit: normalizeBrandKit(payload.brandKit),
    cover: normalizeCover(payload.cover),
    renderFit: ['smart', 'blur', 'contain', 'cover'].includes(payload.renderFit) ? payload.renderFit : 'smart',
    renderFx: normalizeRenderFx(payload.renderFx),
    wizard: {
      ratio: ['9:16', '16:9', '1:1'].includes(payload.ratio) ? payload.ratio : '9:16',
      template: String(payload.template || 'brand').trim(),
      style: String(payload.style || 'night').trim(),
    },
    strategies: [],
    scenes: [],
    assets: [],
    qc: null,
    exports: [],
  };
}

export function mergeBrief(project, patch = {}) {
  return {
    ...project,
    brief: normalizeBrief({ ...(project.brief ?? {}), ...patch }),
    updatedAt: nowIso(),
  };
}

export function mergeBrandKit(project, patch = {}) {
  return {
    ...project,
    brandKit: normalizeBrandKit({ ...(project.brandKit ?? {}), ...patch }),
    updatedAt: nowIso(),
  };
}

function strategyTemplate(type, product, audience, goal, features) {
  const first = features[0] || '核心能力';
  const second = features[1] || '真实证据';
  const third = features[2] || '快速出片';
  const map = {
    痛点型: {
      hook: `还在为课程资料散落、推广不会写发愁吗？`,
      body: `${product}把 Brief、脚本、分镜和封面放在一个工作台里。`,
      proof: `围绕${audience}的真实场景，先讲痛点，再给方法。`,
      cta: `现在就生成你的第一条推广短片。`,
    },
    功能型: {
      hook: `${product}，三分钟看完能做什么。`,
      body: `从${first}到${second}，再到${third}，一条流程完成。`,
      proof: `每个步骤都可编辑、可追溯、可复核。`,
      cta: `用它把你的${goal}做成一条短片。`,
    },
    对比型: {
      hook: `以前做推广，翻资料、写文案、找素材、剪视频。`,
      body: `现在只需一份 Brief：${product}自动生成策略、分镜和字幕。`,
      proof: `真实素材与产品事实绑定，不让 AI 乱编。`,
      cta: `把复杂流程交给短视频工坊。`,
    },
    专家型: {
      hook: `教育产品推广，最怕卖点空、证据弱、表达散。`,
      body: `${product}先用事实库锁定边界，再用推广策略组织表达。`,
      proof: `禁用词、证据来源和质检报告一起进入工作流。`,
      cta: `让推广内容既专业又可发布。`,
    },
    结果型: {
      hook: `一份资料，直接得到一套推广包。`,
      body: `${product}输出短片脚本、封面、标题、字幕和多平台文案。`,
      proof: `${goal}场景下，可直接复用同一套项目资产。`,
      cta: `打开短视频工坊，开始出片。`,
    },
  };
  const item = map[type] ?? map['功能型'];
  return {
    id: makeId('st'),
    type,
    title: `${type}推广策略`,
    ...item,
    hookVariants: [item.hook, `${item.hook} ${product}帮你一次完成。`],
    hashtags: ['#短视频工坊', '#文案成片', '#高效创作'],
  };
}

export function makeDraft(project, options = {}) {
  const brief = project.brief ?? {};
  const product = brief.productName || project.name || '这款教育产品';
  const audience = brief.audience || '教师与课程团队';
  const goal = brief.goal || '产品推广';
  const features = brief.features.length ? brief.features : ['痛点提炼', '脚本分镜', '多平台导出'];
  const strategies = STRATEGY_TYPES.map((type) => strategyTemplate(type, product, audience, goal, features));
  const primary = strategies[0];
  const scenes = [
    {
      id: makeId('sc'),
      title: '痛点/兴奋点开场',
      visual: 'screen:home',
      voice: primary.hook,
      subtitle: primary.hook,
      duration: 5,
      transition: 'fade',
      sourceRefs: [],
    },
    {
      id: makeId('sc'),
      title: '产品出现',
      visual: 'screen:workspace',
      voice: `${product}，面向${audience}的推广内容工作台。`,
      subtitle: `${product} · 面向${audience}`,
      duration: 5,
      transition: 'slide',
      sourceRefs: [],
    },
    {
      id: makeId('sc'),
      title: '核心卖点',
      visual: 'feature:0',
      voice: `先做${features[0]}，让产品价值一句话说清。`,
      subtitle: features[0],
      duration: 6,
      transition: 'fade',
      sourceRefs: [],
    },
    {
      id: makeId('sc'),
      title: '证据与方法',
      visual: 'feature:1',
      voice: brief.proof.length
        ? `证据来自${brief.proof[0]}，不编造，不夸大。`
        : primary.proof,
      subtitle: brief.proof.length ? brief.proof[0] : '真实素材 · 可追溯来源',
      duration: 6,
      transition: 'fade',
      sourceRefs: [],
    },
    {
      id: makeId('sc'),
      title: '行动号召',
      visual: 'endcard',
      voice: primary.cta,
      subtitle: primary.cta,
      duration: 5,
      transition: 'fade',
      sourceRefs: [],
    },
  ];
  return {
    strategies,
    scenes,
    script: {
      title: `${product} · ${goal}`,
      hook: primary.hook,
      cta: primary.cta,
      duration: scenes.reduce((sum, scene) => sum + Number(scene.duration || 0), 0),
      generatedAt: nowIso(),
      renderer: options.renderer || 'ffmpeg',
    },
  };
}

export function analyzeQuality(project) {
  const issues = [];
  const brief = project.brief ?? {};
  const scenes = project.scenes ?? [];
  const assets = project.assets ?? [];
  const forbidden = brief.forbidden ?? [];
  const text = scenes.map((scene) => `${scene.voice ?? ''} ${scene.subtitle ?? ''}`).join(' ');
  const add = (level, code, message) => issues.push({ level, code, message });

  if (!brief.productName) add('high', 'brief-product-missing', '缺少产品名称');
  if (!brief.audience) add('medium', 'brief-audience-missing', '缺少目标用户');
  if (!brief.goal) add('medium', 'brief-goal-missing', '缺少推广目标');
  if ((brief.features ?? []).length < 2) add('medium', 'features-too-few', '卖点少于 2 条');
  if ((brief.proof ?? []).length === 0) add('high', 'proof-missing', '没有可追溯证据');
  if (assets.length === 0) add('medium', 'assets-empty', '还没有导入素材');
  if (scenes.length < 3) add('high', 'scenes-too-few', '分镜少于 3 个');

  const duration = scenes.reduce((sum, scene) => sum + Number(scene.duration || 0), 0);
  if (duration < 15) add('medium', 'too-short', `视频时长 ${duration}s，低于建议的 15s`);
  if (duration > 75) add('medium', 'too-long', `视频时长 ${duration}s，建议控制在 75s 内`);

  for (const word of forbidden) {
    if (word && text.includes(word)) add('high', 'forbidden-phrase', `出现禁用表述：${word}`);
  }
  const last = scenes[scenes.length - 1];
  if (last && !/现在|立即|打开|开始|试用|了解|生成|关注|领取/.test(`${last.voice ?? ''} ${last.subtitle ?? ''}`)) {
    add('medium', 'cta-weak', '结尾 CTA 不够明确');
  }
  const unlicensed = assets.filter((asset) => {
    const status = String(asset.license ?? '').trim().toLowerCase();
    return !status || status === 'unknown' || status === 'needs-review';
  });
  if (unlicensed.length) add('medium', 'license-unknown', `${unlicensed.length} 个素材授权状态待确认`);

  const high = issues.filter((issue) => issue.level === 'high').length;
  const medium = issues.filter((issue) => issue.level === 'medium').length;
  const score = Math.max(0, 100 - high * 20 - medium * 8);
  return {
    ok: high === 0,
    score,
    issues,
    duration,
    checkedAt: nowIso(),
  };
}

export function formatSrtTime(seconds) {
  const total = Math.max(0, Math.round(Number(seconds || 0) * 1000));
  const hours = Math.floor(total / 3600000);
  const minutes = Math.floor((total % 3600000) / 60000);
  const secs = Math.floor((total % 60000) / 1000);
  const ms = total % 1000;
  const pad = (value, size = 2) => String(value).padStart(size, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)},${pad(ms, 3)}`;
}

export function buildSubtitles(project) {
  let cursor = 0;
  return (project.scenes ?? [])
    .map((scene, index) => {
      const start = cursor;
      const duration = Number(scene.duration || 0);
      cursor += duration;
      return `${index + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(cursor)}\n${scene.subtitle ?? scene.voice ?? ''}\n`;
    })
    .join('\n');
}

export function buildRenderPlan(project, options = {}) {
  const ratio = FORMATS.includes(options.ratio) ? options.ratio : '9:16';
  const size = FORMAT_SIZES[ratio] ?? FORMAT_SIZES['9:16'];
  return {
    schema: RENDER_SCHEMA,
    projectId: project.id,
    projectName: project.name,
    createdAt: nowIso(),
    format: ratio,
    canvas: { width: size[0], height: size[1], fps: 30 },
    audio: { mode: options.audioMode || 'source', loudnessTarget: -14 },
    style: {
      safeArea: ratio === '9:16' || ratio === 'publish-9x16' ? 120 : 72,
      subtitleMaxChars: ratio === '9:16' || ratio === 'publish-9x16' ? 18 : 28,
      background: project.brandKit?.primaryColor || '#0f172a',
      accent: project.brandKit?.secondaryColor || '#6d5bd0',
      fontFile: project.brandKit?.font || '',
      fontFamily: project.brandKit?.fontFamily || 'Microsoft YaHei',
      titleFontSize: project.brandKit?.titleFontSize || 56,
      subtitleFontSize: project.brandKit?.subtitleFontSize || 48,
      textColor: project.brandKit?.textColor || '#ffffff',
      watermark: project.brandKit?.watermark || '',
      outro: project.brandKit?.outro || '',
      fx: normalizeRenderFx(project.renderFx),
    },
    scenes: (project.scenes ?? []).map((scene, index) => ({
      index: index + 1,
      id: scene.id,
      title: scene.title,
      visual: scene.visual,
      voice: scene.voice,
      subtitle: scene.subtitle,
      duration: Number(scene.duration || 0),
      transition: scene.transition || 'fade',
      sourceRefs: scene.sourceRefs ?? [],
    })),
    subtitles: { file: 'subtitles.srt' },
    outputs: ['video.mp4', 'cover.png', 'copy.md'],
  };
}

export function buildCopyMarkdown(project) {
  const brief = project.brief ?? {};
  const product = brief.productName || project.name;
  const strategies = project.strategies ?? [];
  const primary = strategies[0];
  const title = `${product} · ${brief.goal || '推广短片'}`;
  const hooks = strategies.map((item) => `- ${item.hook}`).join('\n');
  const hashtags = (primary?.hashtags ?? []).join(' ');
  return [
    `# ${title}`,
    '',
    '## 标题候选',
    `- ${title}`,
    `- ${product}：把资料变成可发布的推广短片`,
    `- ${brief.audience || '教育团队'}都在用的出片工作流`,
    '',
    '## 开头钩子',
    hooks || '- 待生成',
    '',
    '## 口播稿',
    (project.scenes ?? []).map((scene, index) => `${index + 1}. ${scene.voice ?? ''}`).join('\n') || '待生成',
    '',
    '## CTA',
    project.brandKit?.cta || primary?.cta || project.brandKit?.outro || '打开短视频工坊，开始出片。',
    '',
    '## 话题标签',
    hashtags || '#教育产品 #课程推广',
    '',
    '## 平台提示',
    '- 抖音：前三秒必须出现痛点，字幕不超过 18 字。',
    '- 视频号：语气更稳，强调专业方法和真实证据。',
    '- 小红书：标题口语化，封面突出结果和适用场景。',
  ].join('\n');
}

export function buildSourcesMarkdown(project) {
  const lines = [
    '# 素材与事实来源',
    '',
    '## 产品证据',
    ...(project.brief?.proof ?? []).map((item) => `- ${item}`),
    '',
    '## 禁用表述',
    ...(project.brief?.forbidden ?? []).map((item) => `- ${item}`),
    '',
    '## 素材',
    ...(project.assets ?? []).map(
      (asset) =>
        `- ${asset.name}｜来源：${asset.source || '本地导入'}｜授权：${licenseText(asset.license)}｜用于：${(asset.usedInScenes ?? []).join('、') || '未分配'}`,
    ),
  ];
  return `${lines.join('\n')}\n`;
}
