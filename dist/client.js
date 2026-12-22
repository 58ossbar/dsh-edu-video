window.SHOTClient = (() => {
  function factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useMemo, useRef, useState } = React;

    const PANEL_ID = 'edu-shot-workbench';
    const TEXT = {
      brand: '短视频工坊',
      tagline: '文案 + 截图 → 可发布的短视频',
      newProject: '新建项目',
      refresh: '刷新',
      paths: '数据目录',
      emptyTitle: '从一句文案开始',
      emptyHint: '短视频工坊把文案、截图和配音整理成可发布的竖屏短片、封面、SRT 和发布文案。',
    };

    const WIZARD = [
      { key: 'setup', no: '01', label: '项目设置', desc: '画幅 · 模板 · 风格' },
      { key: 'script', no: '02', label: '写内容', desc: '角度 · 脚本 · 分镜' },
      { key: 'assets', no: '03', label: '放素材', desc: '截图 · 焦点框' },
      { key: 'sound', no: '04', label: '调声音', desc: '配音 · 音乐 · 时长' },
      { key: 'export', no: '05', label: '预览导出', desc: '成片 · 封面 · 文案' },
    ];

    const DEVICE_PRESETS = [
      { id: 'custom', label: '自定义画幅', width: 0, height: 0 },
      { id: 'phone', label: '手机 390×844', width: 390, height: 844, kind: 'phone' },
      { id: 'phone-wide', label: '手机横屏 844×390', width: 844, height: 390, kind: 'phone' },
      { id: 'tablet', label: '平板 768×1024', width: 768, height: 1024, kind: 'tablet' },
      { id: 'tablet-wide', label: '平板横屏 1024×768', width: 1024, height: 768, kind: 'tablet' },
    ];

    const PREVIEW_ZOOMS = [0.5, 0.75, 1];

    const WIZARD_META = {
      setup: { title: '项目设置', sub: '先定画幅、模板和风格，后面每一步都会围绕这条主线展开。' },
      script: { title: '写内容', sub: '先选推广角度，再逐镜打磨字幕和口播。支持生成初稿、增删排序镜头，所有修改可一次保存。' },
      assets: { title: '放素材', sub: '三种方式：自己抓图上传、填地址抓图、自动抓图演示；素材直接参与预览和最终渲染。' },
      sound: { title: '调声音', sub: '选择音色、语速、背景音乐和播放设备响度，配置完成后进入最后一步生成成片。' },
      export: { title: '预览导出', sub: '默认按手机竖屏高清生成，可在这里一键成片、设置封面与画面填充，并预览视频、封面、SRT 和发布文案。' },
      studio: { title: '高级工作台', sub: '需要精细调整时，可以在这里集中修改分镜、字体、字号和画面素材。' },
      strategy: { title: '推广策略', sub: '为当前项目生成多套推广角度和分镜草稿。' },
    };

    const TEMPLATE_OPTIONS = [
      ['brand', '品牌宣言', '大字宣言 / 观点'],
      ['demo', '功能实测', '截图放大 + 数据强调'],
      ['tutorial', '教程步骤', '步骤讲解 / 要点卡'],
    ];

    const BRAND_THEMES = [
      { id: 'night', name: '深蓝夜', primary: '#0f172a', secondary: '#6d5bd0' },
      { id: 'classroom', name: '青绿课堂', primary: '#0f766e', secondary: '#22c55e' },
      { id: 'energy', name: '暖橙活力', primary: '#7c2d12', secondary: '#f97316' },
      { id: 'scholar', name: '紫金专业', primary: '#4c1d95', secondary: '#eab308' },
      { id: 'signal', name: '醒红强调', primary: '#7f1d1d', secondary: '#ef4444' },
    ];

    const FONT_OPTIONS = [
      ['Microsoft YaHei', '微软雅黑'],
      ['SimHei', '黑体'],
      ['SimSun', '宋体'],
      ['Georgia', 'Georgia'],
      ['Arial', 'Arial'],
    ];

    const RATIO_OPTIONS = [
      ['9:16', '竖版 9:16（高清 1440×2560）'],
      ['publish-9x16', '发布竖屏 1080×1920（推荐）'],
      ['16:9', '横版 16:9'],
      ['1:1', '方形 1:1'],
    ];

    const FIT_OPTIONS = [
      ['smart', '智能适配', '推荐 · 匹配铺满，不匹配自动模糊'],
      ['cover', '裁切铺满', '铺满画面 · 边缘可能裁切'],
      ['blur', '模糊背景', '完整保留 · 四周模糊填充'],
      ['contain', '品牌色背景', '完整保留 · 品牌色补边'],
    ];

    const FX_OPTIONS = [
      ['hero', '演示动效', '推荐 · 画面为主 · 大画幅缓推 + 底部电视字幕'],
      ['kinetic', '节奏快闪', '画面为主 · 大画幅快推 + 底部电视字幕'],
      ['clean', '纯净静态', '画面为主 · 静态大画面 + 底部电视字幕'],
    ];

    const RATIO_SIZES = {
      '9:16': [1440, 2560],
      'publish-9x16': [1080, 1920],
      '16:9': [1920, 1080],
      '1:1': [1080, 1080],
    };

    const css = `
.shot-root { --shot-accent:#5b5bd6; --shot-accent-2:#2f6feb; --shot-line:rgba(15,23,42,.09); --shot-line-strong:rgba(15,23,42,.15); --shot-soft:rgba(91,91,214,.07); --shot-muted:#667085; --shot-text:#111827; --shot-surface:#fff; --shot-field:#fff; --shot-bg:#f6f7fb; --shot-shadow-sm:0 1px 2px rgba(16,24,40,.04),0 1px 3px rgba(16,24,40,.03); --shot-shadow-md:0 6px 20px rgba(16,24,40,.06),0 2px 6px rgba(16,24,40,.04); --shot-shadow-lg:0 18px 48px rgba(16,24,40,.14); --shot-ease:cubic-bezier(.2,.8,.2,1);
  display:flex; flex-direction:column; height:100%; min-height:0; color:var(--shot-text); background:radial-gradient(circle at 8% 0%,rgba(91,91,214,.09),transparent 36%),radial-gradient(circle at 96% 4%,rgba(47,111,235,.06),transparent 30%),var(--shot-bg); font-family:inherit; -webkit-font-smoothing:antialiased; }
.shot-root * { box-sizing:border-box; }
.shot-root ::-webkit-scrollbar { width:8px; height:8px; }
.shot-root ::-webkit-scrollbar-thumb { background:var(--shot-line-strong); border-radius:999px; }
.shot-root ::-webkit-scrollbar-thumb:hover { background:color-mix(in srgb,var(--shot-accent) 45%,var(--shot-line-strong)); }
.shot-root ::-webkit-scrollbar-track { background:transparent; }
html[data-theme='dark'] .shot-root { --shot-accent:#a99bff; --shot-accent-2:#5b9bff; --shot-line:rgba(226,232,240,.12); --shot-line-strong:rgba(226,232,240,.2); --shot-soft:rgba(169,155,255,.12); --shot-muted:#98a4bb; --shot-text:#eef2f9; --shot-surface:#141b2b; --shot-field:#0f1624; --shot-bg:#0a101c; --shot-shadow-sm:0 1px 2px rgba(0,0,0,.3); --shot-shadow-md:0 8px 24px rgba(0,0,0,.35); --shot-shadow-lg:0 20px 52px rgba(0,0,0,.5); }
.shot-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; border:1px solid var(--shot-line); background:var(--shot-surface); color:inherit; border-radius:9px; padding:7px 13px; font:inherit; font-size:12px; font-weight:550; line-height:1.4; cursor:pointer; white-space:nowrap; box-shadow:var(--shot-shadow-sm); transition:transform .16s var(--shot-ease),border-color .16s,color .16s,background .16s,box-shadow .16s; }
.shot-btn:hover { border-color:color-mix(in srgb,var(--shot-accent) 55%,var(--shot-line)); color:var(--shot-accent); box-shadow:var(--shot-shadow-md); transform:translateY(-1px); }
.shot-btn:active { transform:translateY(0); }
.shot-btn:focus-visible { outline:2px solid var(--shot-accent); outline-offset:2px; }
.shot-btn:disabled { opacity:.45; cursor:default; transform:none; box-shadow:none; }
.shot-btn-primary { background:linear-gradient(135deg,var(--shot-accent),var(--shot-accent-2)); border-color:transparent; color:#fff; font-weight:650; box-shadow:0 6px 16px color-mix(in srgb,var(--shot-accent) 32%,transparent); }
.shot-btn-primary:hover { color:#fff; filter:brightness(1.07); box-shadow:0 10px 22px color-mix(in srgb,var(--shot-accent) 42%,transparent); }
.shot-btn-ghost { border-color:transparent; color:var(--shot-muted); box-shadow:none; }
.shot-btn-ghost:hover { background:var(--shot-soft); box-shadow:none; }
.shot-btn-danger { background:#c62828; border-color:#c62828; color:#fff; font-weight:650; box-shadow:0 4px 12px rgba(198,40,40,.24); }
.shot-btn-danger:hover { color:#fff; filter:brightness(1.08); }
.shot-top { position:relative; z-index:30; display:flex; align-items:center; gap:10px; padding:11px 22px; border-bottom:1px solid var(--shot-line); background:linear-gradient(100deg,var(--shot-surface),color-mix(in srgb,var(--shot-soft) 60%,var(--shot-surface)) 68%,rgba(47,111,235,.07)); backdrop-filter:blur(8px); }
.shot-brand { display:flex; align-items:center; gap:10px; font-weight:800; font-size:15px; letter-spacing:.01em; }
.shot-brand-mark { width:32px; height:32px; border-radius:10px; display:grid; place-items:center; color:#fff; background:linear-gradient(135deg,var(--shot-accent),var(--shot-accent-2)); box-shadow:0 8px 20px color-mix(in srgb,var(--shot-accent) 34%,transparent); }
.shot-brand-mark svg { width:19px; height:19px; }
.shot-sub { font-size:11px; color:var(--shot-muted); font-weight:400; margin-left:2px; padding-left:10px; border-left:1px solid var(--shot-line); }
.shot-top-project { position:relative; display:flex; align-items:center; gap:6px; }
.shot-project-trigger { max-width:280px; display:flex; align-items:center; gap:8px; }
.shot-project-trigger-name { max-width:220px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
@keyframes shotPopIn { from { opacity:0; transform:translateY(-6px) scale(.985); } to { opacity:1; transform:translateY(0) scale(1); } }
.shot-project-pop { position:absolute; top:calc(100% + 8px); left:0; z-index:40; width:360px; max-height:400px; overflow:auto; padding:8px; border:1px solid var(--shot-line); border-radius:14px; background:var(--shot-surface); box-shadow:var(--shot-shadow-lg); animation:shotPopIn .16s var(--shot-ease) both; }
.shot-project-pop-row { display:flex; align-items:center; gap:6px; padding:8px 9px; border-radius:10px; transition:background .14s; }
.shot-project-pop-row:hover { background:var(--shot-soft); }
.shot-project-pop-row.is-current { background:var(--shot-soft); box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--shot-accent) 35%,transparent); }
.shot-project-pop-main { flex:1; min-width:0; text-align:left; border:0; background:transparent; color:inherit; cursor:pointer; font:inherit; padding:0; }
.shot-project-pop-name { font-size:12.5px; font-weight:680; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.shot-project-pop-meta { margin-top:3px; font-size:10px; color:var(--shot-muted); }
.shot-project-pop-search { width:100%; margin-bottom:6px; border:1px solid var(--shot-line); border-radius:9px; padding:7px 10px; background:var(--shot-field); color:inherit; font:inherit; font-size:12px; }
.shot-project-pop-search:focus { outline:none; border-color:var(--shot-accent); box-shadow:0 0 0 3px var(--shot-soft); }
.shot-grow { flex:1; }
.shot-body { flex:1; min-height:0; display:flex; }
.shot-side { width:248px; flex:none; border-right:1px solid var(--shot-line); background:var(--shot-surface); display:flex; flex-direction:column; min-height:0; }
.shot-side-head { display:flex; align-items:center; gap:8px; padding:12px 14px; border-bottom:1px solid var(--shot-line); font-size:12px; color:var(--shot-muted); }
.shot-side-list { flex:1; min-height:0; overflow:auto; padding:8px; display:flex; flex-direction:column; gap:6px; }
.shot-project-row { display:flex; align-items:flex-start; gap:4px; }
.shot-project { flex:1; min-width:0; text-align:left; border:1px solid transparent; background:transparent; color:inherit; border-radius:9px; padding:9px 10px; cursor:pointer; font:inherit; }
.shot-project:hover { background:var(--shot-soft); }
.shot-project-on { border-color:var(--shot-accent); background:var(--shot-soft); }
.shot-project-delete { flex:none; width:26px; height:26px; margin-top:6px; border:0; border-radius:6px; background:transparent; color:var(--shot-muted); cursor:pointer; font-size:15px; line-height:1; }
.shot-project-delete:hover { background:rgba(220,38,38,.1); color:#b91c1c; }
.shot-project-name { font-size:12.5px; font-weight:650; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.shot-project-meta { margin-top:4px; font-size:10.5px; color:var(--shot-muted); display:flex; gap:8px; }
.shot-main { flex:1; min-width:0; display:flex; flex-direction:column; min-height:0; }
.shot-wizard { display:flex; align-items:center; gap:4px; padding:11px 20px; border-bottom:1px solid var(--shot-line); background:color-mix(in srgb,var(--shot-surface) 92%,var(--shot-soft)); overflow:auto; }
.shot-wiz-step { display:flex; align-items:center; gap:9px; padding:7px 12px 7px 7px; border:1px solid transparent; border-radius:12px; background:transparent; color:inherit; cursor:pointer; font:inherit; white-space:nowrap; transition:background .16s,border-color .16s,box-shadow .16s,transform .16s var(--shot-ease); }
.shot-wiz-step:hover { background:var(--shot-soft); transform:translateY(-1px); }
.shot-wiz-step-on { border-color:color-mix(in srgb,var(--shot-accent) 45%,var(--shot-line)); background:var(--shot-surface); box-shadow:var(--shot-shadow-md); }
.shot-wiz-step-no { width:27px; height:27px; flex:none; display:grid; place-items:center; border-radius:8px; background:var(--shot-bg); border:1px solid var(--shot-line); color:var(--shot-muted); font-size:10px; font-weight:800; letter-spacing:.02em; transition:background .16s,color .16s,border-color .16s; }
.shot-wiz-step-on .shot-wiz-step-no { border-color:transparent; color:#fff; background:linear-gradient(135deg,var(--shot-accent),var(--shot-accent-2)); box-shadow:0 4px 10px color-mix(in srgb,var(--shot-accent) 30%,transparent); }
.shot-wiz-step-done .shot-wiz-step-no { border-color:transparent; color:var(--shot-accent); background:var(--shot-soft); font-size:13px; }
.shot-wiz-step-label { font-size:12px; font-weight:700; }
.shot-wiz-step-desc { margin-left:4px; font-size:10px; color:var(--shot-muted); }
.shot-wiz-step-on .shot-wiz-step-desc { color:var(--shot-accent); }
.shot-wiz-sep { width:18px; height:1px; flex:none; background:var(--shot-line-strong); }
.shot-wiz-extra { margin-left:auto; display:flex; gap:6px; padding-left:10px; border-left:1px solid var(--shot-line); }
.shot-wiz-nav { display:flex; align-items:center; gap:6px; }
.shot-scroll { flex:1; min-height:0; overflow:auto; padding:22px 26px 48px; }
.shot-hero { position:relative; overflow:hidden; display:flex; align-items:flex-end; gap:16px; margin-bottom:18px; padding:20px 22px; border:1px solid var(--shot-line); border-radius:18px; background:linear-gradient(120deg,var(--shot-surface),color-mix(in srgb,var(--shot-soft) 75%,var(--shot-surface))); box-shadow:var(--shot-shadow-md); }
.shot-hero::before { content:''; position:absolute; top:-60px; right:-40px; width:220px; height:220px; border-radius:50%; background:radial-gradient(circle,color-mix(in srgb,var(--shot-accent) 16%,transparent),transparent 70%); pointer-events:none; }
.shot-hero-main { flex:1; min-width:0; position:relative; }
.shot-hero-eyebrow { font-size:10px; font-weight:800; letter-spacing:.14em; color:var(--shot-accent); text-transform:uppercase; }
.shot-hero-title { margin-top:6px; font-size:22px; font-weight:800; letter-spacing:-.015em; }
.shot-hero-sub { margin-top:7px; font-size:12px; line-height:1.7; color:var(--shot-muted); }
.shot-hero-progress { width:196px; flex:none; position:relative; }
.shot-hero-progress-head { display:flex; justify-content:space-between; gap:8px; font-size:10px; color:var(--shot-muted); margin-bottom:6px; }
.shot-hero-progress-head span:first-child { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.shot-hero-progress-head span:last-child { flex:none; font-variant-numeric:tabular-nums; font-weight:700; color:var(--shot-accent); }
.shot-hero-progress-bar { height:7px; border-radius:999px; background:color-mix(in srgb,var(--shot-accent) 10%,var(--shot-bg)); overflow:hidden; }
.shot-hero-progress-fill { height:100%; border-radius:999px; background:linear-gradient(90deg,var(--shot-accent),var(--shot-accent-2)); transition:width .25s var(--shot-ease); }
.shot-stack { display:grid; gap:14px; }
.shot-card { border:1px solid var(--shot-line); border-radius:16px; background:var(--shot-surface); padding:18px 20px; margin-bottom:14px; box-shadow:var(--shot-shadow-sm); transition:box-shadow .18s,border-color .18s; }
.shot-card:hover { box-shadow:var(--shot-shadow-md); }
.shot-card-head { display:flex; align-items:center; gap:10px; margin-bottom:12px; }
.shot-card-title { font-size:13.5px; font-weight:720; }
.shot-card-sub { margin-left:auto; font-size:11px; color:var(--shot-muted); }
.shot-form { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
.shot-field { display:flex; flex-direction:column; gap:5px; min-width:0; }
.shot-field.wide { grid-column:1/-1; }
.shot-field label { font-size:11px; color:var(--shot-muted); font-weight:550; }
.shot-field-hint { margin-left:auto; font-size:10px; color:var(--shot-muted); }
.shot-input, .shot-textarea { width:100%; border:1px solid var(--shot-line-strong); border-radius:9px; padding:8px 11px; background:var(--shot-field); color:inherit; font:inherit; font-size:12px; line-height:1.65; transition:border-color .16s,box-shadow .16s; }
.shot-input:focus, .shot-textarea:focus { outline:none; border-color:var(--shot-accent); box-shadow:0 0 0 3px var(--shot-soft); }
.shot-input::placeholder, .shot-textarea::placeholder { color:var(--shot-muted); opacity:.75; }
.shot-textarea { min-height:120px; resize:vertical; overflow:hidden; }
.shot-field.wide .shot-textarea { min-height:140px; }
.shot-scene-editor { display:grid; grid-template-columns:120px minmax(0,1fr); gap:12px; padding:12px 0; border-bottom:1px solid var(--shot-line); }
.shot-scene-thumb { width:120px; height:68px; object-fit:cover; border-radius:8px; border:1px solid var(--shot-line); background:var(--shot-field); }
.shot-scene-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
.shot-scene-fields .shot-textarea { min-height:86px; }
.shot-scene-actions { display:flex; justify-content:flex-end; gap:8px; margin-top:10px; }
.shot-field-compact .shot-input, .shot-field-compact .shot-textarea { padding:6px 8px; font-size:11.5px; line-height:1.5; }
.shot-field-compact .shot-textarea { min-height:58px; }
.shot-script-view { display:grid; grid-template-columns:minmax(280px,0.82fr) minmax(420px,1.18fr); gap:14px; align-items:start; }
.shot-script-view .shot-card { margin-bottom:0; }
.shot-script-toolbar { grid-column:1/-1; display:flex; align-items:center; gap:10px; flex-wrap:wrap; padding:12px 14px; border:1px solid var(--shot-line); border-radius:16px; background:var(--shot-surface); }
.shot-script-toolbar .shot-card-title { font-size:13px; }
.shot-script-toolbar .shot-card-sub { margin-left:0; font-size:11px; }
.shot-script-toolbar .shot-actions { margin-left:auto; margin-top:0; }
.shot-script-metrics { display:flex; gap:6px; flex-wrap:wrap; }
.shot-script-metric { border:1px solid var(--shot-line); border-radius:999px; padding:3px 9px; font-size:10.5px; color:var(--shot-muted); background:var(--shot-field); }
.shot-script-metric b { color:var(--shot-text); font-size:11.5px; }
.shot-strategy-chips { display:flex; gap:6px; flex-wrap:wrap; margin:8px 0 12px; }
.shot-strategy-chip { border:1px solid var(--shot-line); border-radius:999px; padding:4px 10px; font:inherit; font-size:11px; line-height:1.4; color:var(--shot-text); background:var(--shot-field); cursor:pointer; }
.shot-strategy-chip:focus-visible { outline:2px solid var(--shot-accent); outline-offset:1px; }
.shot-strategy-chip:hover, .shot-strategy-chip.on { border-color:var(--shot-accent); color:var(--shot-accent); background:var(--shot-soft); }
.shot-script-preview { border:1px solid var(--shot-line); border-radius:12px; background:var(--shot-field); padding:10px 12px; margin-bottom:10px; }
.shot-script-preview-title { font-size:12px; font-weight:700; margin-bottom:6px; }
.shot-script-list { display:grid; gap:10px; }
.shot-script-scene { border:1px solid var(--shot-line); border-radius:14px; padding:11px 12px; background:var(--shot-field); }
.shot-script-scene-head { display:flex; align-items:center; gap:8px; margin-bottom:8px; }
.shot-script-scene-index { width:24px; height:24px; flex:none; display:grid; place-items:center; border-radius:8px; background:var(--shot-soft); color:var(--shot-accent); font-size:11px; font-weight:700; }
.shot-script-scene-title { flex:1; min-width:0; font-size:12px; font-weight:700; }
.shot-script-scene-tools { display:flex; gap:4px; }
.shot-script-scene-tools button { border:1px solid var(--shot-line); background:var(--shot-surface); color:inherit; border-radius:6px; padding:2px 6px; font-size:11px; cursor:pointer; }
.shot-script-scene-tools button:hover { border-color:var(--shot-accent); color:var(--shot-accent); }
.shot-script-scene-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
.shot-script-scene-fields .shot-field:first-child { grid-column:1/-1; }
.shot-script-scene-meta { display:flex; gap:8px; margin-top:8px; font-size:10.5px; color:var(--shot-muted); }
.shot-script-side { display:grid; gap:14px; align-content:start; position:sticky; top:12px; }
.shot-script-outline { display:grid; gap:4px; margin-top:6px; }
.shot-script-outline-item { display:flex; align-items:center; gap:8px; width:100%; text-align:left; border:1px solid transparent; border-radius:10px; padding:7px 8px; background:transparent; color:inherit; cursor:pointer; font:inherit; }
.shot-script-outline-item:hover, .shot-script-outline-item.on { background:var(--shot-soft); border-color:var(--shot-accent); }
.shot-script-outline-no { width:22px; height:22px; flex:none; display:grid; place-items:center; border-radius:7px; background:var(--shot-field); color:var(--shot-accent); font-size:10.5px; font-weight:700; }
.shot-script-outline-main { flex:1; min-width:0; display:grid; gap:2px; }
.shot-script-outline-title { font-size:11.5px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.shot-script-outline-sub { font-size:10px; color:var(--shot-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.shot-script-outline-dur { font-size:10px; color:var(--shot-muted); flex:none; }
.shot-script-scene-head { cursor:pointer; }
.shot-script-scene-main { flex:1; min-width:0; }
.shot-script-scene-summary { margin-top:2px; font-size:10.5px; color:var(--shot-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.shot-script-scene-chevron { width:16px; text-align:center; color:var(--shot-muted); font-size:11px; flex:none; }
.shot-script-scene-collapsed { padding-bottom:9px; }
.shot-asset-row { display:flex; align-items:center; gap:10px; }
.shot-asset-row .shot-btn { margin-left:auto; }
.shot-asset-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(230px,1fr)); gap:10px; }
.shot-asset-card { display:flex; gap:10px; padding:10px; border:1px solid var(--shot-line); border-radius:11px; background:var(--shot-field); min-width:0; }
.shot-asset-thumb { width:56px; height:56px; flex:none; border-radius:8px; border:1px solid var(--shot-line); object-fit:cover; background:var(--shot-surface); }
.shot-asset-thumb-fallback { width:56px; height:56px; flex:none; display:grid; place-items:center; border-radius:8px; border:1px solid var(--shot-line); background:var(--shot-soft); color:var(--shot-accent); font-size:10px; font-weight:700; }
.shot-asset-card-main { flex:1; min-width:0; }
.shot-asset-path { margin-top:4px; font-size:10px; color:var(--shot-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.shot-asset-card-actions { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
.shot-dir-chip { margin-top:8px; padding:7px 10px; border-radius:8px; background:var(--shot-soft); color:var(--shot-accent); font-size:11px; word-break:break-all; }
.shot-asset-modes-card { padding:12px 14px; margin-bottom:12px; background:linear-gradient(120deg,var(--shot-soft),var(--shot-surface) 75%); }
.shot-asset-modes { max-width:520px; }
.shot-asset-modes button { padding:8px 6px; font-size:12px; }
.shot-asset-mode-hint { margin-top:9px; font-size:10.5px; line-height:1.55; color:var(--shot-muted); }
.shot-assets-view[data-asset-mode='manual'] .shot-asset-mode-url,
.shot-assets-view[data-asset-mode='manual'] .shot-asset-mode-auto,
.shot-assets-view[data-asset-mode='url'] .shot-asset-mode-manual,
.shot-assets-view[data-asset-mode='url'] .shot-asset-mode-auto,
.shot-assets-view[data-asset-mode='auto'] .shot-asset-mode-manual,
.shot-assets-view[data-asset-mode='auto'] .shot-asset-mode-url { display:none; }
.shot-grab-box { border:1px solid var(--shot-line); border-radius:12px; background:linear-gradient(120deg,var(--shot-soft),var(--shot-field) 72%); padding:12px; }
.shot-grab-row { display:flex; gap:8px; align-items:stretch; }
.shot-grab-row .shot-input { flex:1; min-width:0; }
.shot-grab-row .shot-btn { flex:none; }
.shot-grab-hint { margin-top:8px; font-size:10.5px; line-height:1.6; color:var(--shot-muted); }
.shot-grab-hint b { color:var(--shot-text); }
.shot-grab-steps { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
.shot-grab-step { border:1px dashed var(--shot-line); border-radius:999px; padding:3px 8px; font-size:10px; color:var(--shot-muted); background:var(--shot-surface); }
.shot-candidates { margin-top:10px; padding:10px; border:1px solid var(--shot-line); border-radius:10px; background:var(--shot-surface); }
.shot-candidates-head { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:8px; }
.shot-candidates-title { font-size:12.5px; font-weight:700; color:var(--shot-text); }
.shot-candidates-sub { margin-top:3px; font-size:10.5px; line-height:1.55; color:var(--shot-muted); }
.shot-candidates-warn { margin-bottom:8px; padding:6px 8px; border-radius:7px; background:rgba(180,83,9,.1); color:#b45309; font-size:10.5px; line-height:1.5; }
.shot-candidate-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(150px,1fr)); gap:8px; }
.shot-candidate { position:relative; display:flex; flex-direction:column; border:1px solid var(--shot-line); border-radius:10px; background:var(--shot-field); overflow:hidden; cursor:pointer; min-width:0; transition:border-color .15s, box-shadow .15s; }
.shot-candidate.is-selected { border-color:var(--shot-accent); box-shadow:0 0 0 2px color-mix(in srgb, var(--shot-accent) 18%, transparent); }
.shot-candidate input[type="checkbox"] { position:absolute; top:7px; left:7px; z-index:1; width:15px; height:15px; accent-color:var(--shot-accent); cursor:pointer; }
.shot-candidate-thumb { display:block; width:100%; aspect-ratio:16/10; object-fit:cover; background:var(--shot-soft); }
.shot-candidate-thumb-fallback { display:grid; place-items:center; width:100%; aspect-ratio:16/10; background:var(--shot-soft); color:var(--shot-muted); font-size:10px; }
.shot-candidate-main { padding:7px 8px 8px; min-width:0; }
.shot-candidate-title { display:flex; align-items:center; gap:4px; font-size:11px; font-weight:700; color:var(--shot-text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.shot-candidate-badge { display:inline-block; flex:none; padding:1px 5px; border-radius:999px; background:var(--shot-soft); color:var(--shot-accent); font-size:9px; font-weight:700; }
.shot-candidate-meta { margin-top:3px; font-size:10px; color:var(--shot-muted); }
.shot-candidate-url { margin-top:2px; font-size:9.5px; color:var(--shot-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.shot-candidate-foot { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-top:10px; }
.shot-candidate-count { margin-right:auto; font-size:10.5px; color:var(--shot-muted); }
@media (max-width: 640px) { .shot-grab-row { flex-direction:column; } }
.shot-current-audio { color:var(--shot-accent); font-weight:700; }
.shot-audio-track { display:flex; align-items:center; gap:10px; margin-top:10px; padding:8px 10px; border-radius:9px; border:1px solid var(--shot-line); background:var(--shot-bg); font-size:11px; }
.shot-track-label { color:var(--shot-muted); font-weight:700; }
.shot-audio-select { max-width:160px; border:1px solid var(--shot-line); border-radius:7px; padding:5px 8px; background:var(--shot-field); color:inherit; font:inherit; font-size:11px; }
.shot-actions { display:flex; justify-content:flex-end; gap:8px; margin-top:12px; }
.shot-stats { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; margin-bottom:14px; }
.shot-stat { border:1px solid var(--shot-line); border-radius:12px; padding:12px 14px; background:var(--shot-surface); box-shadow:var(--shot-shadow-sm); transition:transform .16s var(--shot-ease),box-shadow .16s; }
.shot-stat:hover { transform:translateY(-2px); box-shadow:var(--shot-shadow-md); }
.shot-stat-num { font-size:19px; font-weight:780; background:linear-gradient(135deg,var(--shot-accent),var(--shot-accent-2)); -webkit-background-clip:text; background-clip:text; color:transparent; }
.shot-stat-label { margin-top:3px; font-size:10.5px; color:var(--shot-muted); }
.shot-strategy { border:1px solid var(--shot-line); border-radius:10px; padding:12px; margin-bottom:10px; background:var(--shot-surface); }
.shot-strategy-head { display:flex; align-items:center; gap:8px; margin-bottom:8px; }
.shot-tag { font-size:10.5px; color:var(--shot-accent); border:1px solid color-mix(in srgb, var(--shot-accent) 35%, transparent); background:var(--shot-soft); border-radius:999px; padding:2px 8px; }
.shot-line { font-size:12px; line-height:1.75; margin:4px 0; }
.shot-line b { color:var(--shot-muted); font-weight:600; }
.shot-scene { display:grid; grid-template-columns:44px 1fr 92px; gap:12px; align-items:start; padding:10px 0; border-top:1px solid var(--shot-line); }
.shot-scene:first-child { border-top:0; }
.shot-scene-no { width:32px; height:32px; border-radius:8px; display:grid; place-items:center; background:var(--shot-soft); color:var(--shot-accent); font-weight:700; font-size:12px; }
.shot-scene-title { font-size:12.5px; font-weight:650; }
.shot-scene-voice { margin-top:4px; font-size:12px; line-height:1.7; color:var(--shot-muted); }
.shot-scene-dur { font-size:11px; color:var(--shot-muted); text-align:right; }
.shot-asset { display:flex; align-items:center; gap:10px; padding:9px 0; border-top:1px solid var(--shot-line); }
.shot-asset:first-child { border-top:0; }
.shot-asset-name { font-size:12.5px; font-weight:600; }
.shot-asset-meta { font-size:10.5px; color:var(--shot-muted); margin-top:3px; }
.shot-file { font-size:11px; color:var(--shot-muted); max-width:260px; }
.shot-issue { display:flex; gap:8px; padding:8px 0; border-top:1px solid var(--shot-line); font-size:12px; line-height:1.6; }
.shot-issue:first-child { border-top:0; }
.shot-level { font-size:10px; padding:1px 6px; border-radius:999px; height:18px; }
.shot-high { color:#b91c1c; background:rgba(185,28,28,.1); }
.shot-medium { color:#b45309; background:rgba(180,83,9,.1); }
.shot-ok { color:var(--shot-accent); }
.shot-empty { display:flex; flex:1; min-height:0; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:40px; background:radial-gradient(circle at 50% 32%,color-mix(in srgb,var(--shot-accent) 12%,transparent),transparent 40%); }
.shot-empty-mark { width:72px; height:72px; border-radius:22px; display:grid; place-items:center; color:#fff; background:linear-gradient(135deg,var(--shot-accent),var(--shot-accent-2)); box-shadow:0 18px 44px color-mix(in srgb,var(--shot-accent) 34%,transparent); margin-bottom:20px; animation:shotFloat 4s ease-in-out infinite; }
.shot-empty-mark svg { width:28px; height:28px; }
@keyframes shotFloat { 0%,100% { transform:translateY(0); } 50% { transform:translateY(-6px); } }
.shot-empty-title { font-size:25px; font-weight:820; letter-spacing:-.02em; }
.shot-empty-sub { margin-top:10px; max-width:560px; font-size:13px; line-height:1.85; color:var(--shot-muted); }
.shot-empty-chips { display:flex; flex-wrap:wrap; justify-content:center; gap:8px; margin-top:16px; }
.shot-empty-chip { padding:6px 11px; border-radius:999px; border:1px solid var(--shot-line); background:var(--shot-surface); color:var(--shot-muted); font-size:11px; }
.shot-empty-actions { display:flex; gap:8px; margin-top:18px; }
.shot-empty-list { width:min(520px,100%); margin-top:22px; border-top:1px solid var(--shot-line); padding-top:14px; text-align:left; }
.shot-empty-list-head { font-size:12px; font-weight:700; color:var(--shot-muted); margin-bottom:8px; }
.shot-empty-project-row { display:flex; align-items:center; gap:8px; margin-bottom:6px; }
.shot-empty-project { flex:1; min-width:0; display:flex; align-items:center; gap:10px; padding:10px 12px; border-radius:8px; border:1px solid var(--shot-line); background:var(--shot-surface); color:var(--shot-text); cursor:pointer; text-align:left; }
.shot-empty-project:hover { border-color:var(--shot-accent); }
.shot-empty-project-main { flex:1; min-width:0; }
.shot-empty-project-name { font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.shot-empty-project-meta { margin-top:3px; font-size:11px; color:var(--shot-muted); }
.shot-badge { padding:2px 7px; border-radius:999px; font-size:10px; font-weight:700; background:var(--shot-soft); color:var(--shot-accent); white-space:nowrap; }
.shot-error { margin:10px 22px; padding:10px 14px; border:1px solid rgba(220,38,38,.22); border-radius:10px; background:rgba(220,38,38,.08); color:#b91c1c; font-size:12px; animation:shotPopIn .18s var(--shot-ease) both; }
.shot-notice { margin:10px 22px 0; padding:10px 14px; border:1px solid color-mix(in srgb,var(--shot-accent) 24%,transparent); border-radius:10px; background:var(--shot-soft); color:var(--shot-accent); font-size:12px; display:flex; align-items:center; gap:10px; animation:shotPopIn .18s var(--shot-ease) both; }
.shot-notice-close { margin-left:auto; border:0; background:transparent; color:inherit; font-size:16px; line-height:1; cursor:pointer; padding:0 2px; }
.shot-mode-hint { margin:10px 22px 0; padding:8px 12px; border-radius:10px; background:var(--shot-soft); color:var(--shot-muted); font-size:12px; display:flex; align-items:center; gap:6px; }
.shot-mode-hint strong { color:var(--shot-accent); }
.shot-mode-hint .shot-mode-close { margin-left:auto; border:0; background:transparent; color:var(--shot-muted); font-size:15px; line-height:1; cursor:pointer; padding:0 3px; }
.shot-mode-hint .shot-mode-close:hover { color:var(--shot-accent); }
.shot-mode-chip { margin:10px 22px 0; display:inline-flex; align-items:center; gap:6px; padding:5px 10px; border-radius:999px; border:1px solid color-mix(in srgb,var(--shot-accent) 30%,var(--shot-line)); background:var(--shot-soft); color:var(--shot-muted); font-size:11px; cursor:pointer; }
.shot-mode-chip strong { color:var(--shot-accent); }
.shot-mode-chip:hover { border-color:var(--shot-accent); color:var(--shot-accent); }
.shot-theme-list { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:14px; }
.shot-theme { display:flex; align-items:center; gap:7px; padding:7px 10px; border-radius:8px; border:1px solid var(--shot-line); background:var(--shot-surface); color:var(--shot-text); cursor:pointer; font-size:11px; }
.shot-theme:hover { border-color:var(--shot-accent); }
.shot-theme-on { border-color:var(--shot-accent); box-shadow:0 0 0 2px var(--shot-soft); }
.shot-theme-dots { display:flex; }
.shot-theme-dot { width:12px; height:12px; border-radius:50%; border:1px solid rgba(15,23,42,.15); margin-left:-3px; }
.shot-theme-dot:first-child { margin-left:0; }
.shot-file-row { display:flex; gap:8px; align-items:center; }
.shot-file-row .shot-input { flex:1; }
.shot-color-row { display:flex; gap:8px; align-items:center; }
.shot-color { width:38px; height:34px; padding:0; border:1px solid var(--shot-line); border-radius:8px; background:var(--shot-field); cursor:pointer; }
.shot-dev-toggle { border:0; background:transparent; color:var(--shot-muted); font:inherit; font-size:11px; padding:5px 8px; border-radius:6px; cursor:pointer; opacity:.75; white-space:nowrap; }
.shot-dev-toggle:hover { color:var(--shot-text); background:var(--shot-soft); opacity:1; }
.shot-dev-toggle-on { color:var(--shot-accent); background:var(--shot-soft); opacity:1; }
.shot-dev { position:absolute; right:20px; top:calc(100% + 8px); z-index:60; width:min(540px, calc(100% - 40px)); border:1px solid var(--shot-line); border-radius:10px; background:var(--shot-surface); box-shadow:0 16px 40px rgba(15,23,42,.16); overflow:hidden; text-align:left; }
.shot-dev-head { display:flex; align-items:center; gap:6px; padding:8px 10px; border-bottom:1px solid var(--shot-line); }
.shot-dev-title { font-size:11.5px; font-weight:600; color:var(--shot-muted); }
.shot-dev-head .shot-btn { padding:3px 8px; border-radius:6px; font-size:11px; }
.shot-dev-close { border:0; background:transparent; font-size:16px; line-height:1; color:var(--shot-muted); cursor:pointer; padding:0 4px; }
.shot-dev-body { padding:10px 12px; background:var(--shot-soft); }
.shot-dev-status { display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:8px; font-size:10px; color:var(--shot-muted); }
.shot-diag-pill { display:inline-flex; align-items:center; padding:1px 7px; border:1px solid var(--shot-line); border-radius:999px; background:var(--shot-surface); white-space:nowrap; }
.shot-diag-pill-ok { color:#15803d; border-color:rgba(21,128,61,.3); background:rgba(21,128,61,.08); }
html[data-theme='dark'] .shot-diag-pill-ok { color:#86efac; border-color:rgba(134,239,172,.28); background:rgba(134,239,172,.08); }
.shot-dev-pre { margin:0; padding:0; max-height:200px; overflow:auto; font:11px/1.6 ui-monospace,Consolas,monospace; white-space:pre-wrap; word-break:break-word; color:var(--shot-muted); background:transparent; }
.shot-modal-mask { position:fixed; inset:0; z-index:2147483000; background:rgba(15,23,42,.42); backdrop-filter:blur(3px); display:flex; align-items:center; justify-content:center; }
.shot-modal { width:460px; max-width:92vw; border-radius:16px; background:var(--shot-surface); border:1px solid var(--shot-line); box-shadow:var(--shot-shadow-lg); overflow:hidden; animation:shotPopIn .18s var(--shot-ease) both; }
.shot-modal-head { padding:14px 16px; border-bottom:1px solid var(--shot-line); font-weight:700; }
.shot-modal-body { padding:16px; }
.shot-modal-foot { display:flex; justify-content:flex-end; gap:8px; padding:12px 16px; border-top:1px solid var(--shot-line); }
.shot-studio { display:grid; grid-template-columns:220px minmax(320px,1fr) 300px; grid-template-rows:minmax(0,1fr) auto; gap:12px; height:100%; padding:14px; }
.shot-studio-rail, .shot-studio-inspector { border:1px solid var(--shot-line); border-radius:16px; background:var(--shot-surface); padding:12px; min-height:0; overflow:auto; }
.shot-studio-stage { min-height:0; display:flex; flex-direction:column; border-radius:18px; overflow:hidden; background:radial-gradient(circle at 20% 10%,#1e293b,#020617 70%); border:1px solid rgba(148,163,184,.18); color:#e5e7eb; }
.shot-stage-head, .shot-stage-foot { display:flex; align-items:center; gap:8px; padding:10px 14px; font-size:11px; color:#94a3b8; }
.shot-stage-head { border-bottom:1px solid rgba(148,163,184,.14); }
.shot-stage-foot { border-top:1px solid rgba(148,163,184,.14); }
.shot-stage-canvas { flex:1; min-height:0; display:grid; place-items:center; padding:12px; overflow:auto; }
.shot-canvas { position:relative; height:min(100%,560px); width:auto; max-width:100%; aspect-ratio:9/16; border-radius:18px; overflow:hidden; background:#0f172a; box-shadow:0 24px 60px rgba(0,0,0,.45); border:5px solid #1e293b; }
.shot-canvas-wide { width:min(100%,720px); height:auto; aspect-ratio:16/9; }
.shot-canvas-square { width:min(100%,420px); height:auto; aspect-ratio:1/1; }
.shot-device-select { width:160px; padding:4px 8px; font-size:11px; }
.shot-device-shell { display:grid; place-items:center; flex:none; }
.shot-device-frame { max-width:none; transform-origin:center center; }
.shot-device-phone { border-radius:34px; border-width:8px; }
.shot-device-tablet { border-radius:22px; border-width:10px; }
.shot-canvas-img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; filter:brightness(.84) saturate(1.04); }
.shot-canvas-img-contain { object-fit:contain; background:#020617; }
.shot-canvas-img-blur { object-fit:cover; filter:blur(18px) brightness(.62) saturate(.92); transform:scale(1.14); }
.shot-canvas-img-fit { object-fit:contain; filter:none; background:transparent; }
.shot-canvas-shade { position:absolute; inset:0; pointer-events:none; background:linear-gradient(180deg,rgba(3,7,18,.12) 0%,rgba(3,7,18,0) 24%,rgba(3,7,18,.04) 66%,rgba(3,7,18,.58) 100%); }
.shot-canvas-title, .shot-canvas-watermark { display:none; }
.shot-canvas-subtitle { position:absolute; bottom:5.5%; left:5.5%; right:5.5%; padding:0; border-radius:0; background:transparent; text-align:center; font-weight:700; line-height:1.35; word-break:break-word; text-shadow:0 2px 0 rgba(0,0,0,.95), 0 -2px 0 rgba(0,0,0,.95), 2px 0 0 rgba(0,0,0,.95), -2px 0 0 rgba(0,0,0,.95), 0 5px 14px rgba(0,0,0,.85); }
@keyframes shotFxBg { 0% { background-position:0% 50%; } 50% { background-position:100% 50%; } 100% { background-position:0% 50%; } }
@keyframes shotFxFadeIn { from { opacity:0; } to { opacity:1; } }
@keyframes shotFxRise { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
@keyframes shotFxZoomHero { from { transform:scale(1.008) translate(0,0); } to { transform:scale(1.045) translate(-.8%,.5%); } }
@keyframes shotFxZoomKinetic { from { transform:scale(1.02) translate(0,0); } to { transform:scale(1.09) translate(1.4%,-.9%); } }
.shot-fx-hero, .shot-fx-kinetic { background:radial-gradient(circle at 20% 20%, #17377a 0%, #071226 48%, #040914 100%); background-size:180% 180%; animation:shotFxBg 9s ease-in-out infinite; }
.shot-fx-kinetic { background:radial-gradient(circle at 80% 10%, #12617a 0%, #131c55 42%, #050814 100%); background-size:200% 200%; animation-duration:5.5s; }
.shot-fx-hero .shot-canvas-shade, .shot-fx-kinetic .shot-canvas-shade { background:linear-gradient(180deg, rgba(3,7,18,.16) 0%, rgba(3,7,18,0) 24%, rgba(3,7,18,.04) 64%, rgba(3,7,18,.62) 100%); }
.shot-fx-hero .shot-canvas-img:not(.shot-canvas-img-blur):not(.shot-canvas-img-fit), .shot-fx-kinetic .shot-canvas-img:not(.shot-canvas-img-blur):not(.shot-canvas-img-fit) { inset:auto; left:6%; right:6%; top:7%; width:auto; height:73%; object-fit:contain; border-radius:12px; border:2px solid rgba(156,194,255,.72); box-shadow:0 14px 32px rgba(0,0,0,.5), 0 0 24px rgba(47,111,235,.32); background:transparent; filter:none; }
.shot-fx-hero .shot-canvas-img-contain, .shot-fx-kinetic .shot-canvas-img-contain { object-fit:contain; background:transparent; }
.shot-fx-hero .shot-canvas-img:not(.shot-canvas-img-blur):not(.shot-canvas-img-fit) { animation:shotFxFadeIn .5s ease both, shotFxZoomHero 8s ease-in-out infinite alternate; }
.shot-fx-kinetic .shot-canvas-img:not(.shot-canvas-img-blur):not(.shot-canvas-img-fit) { animation:shotFxFadeIn .25s ease both, shotFxZoomKinetic 4.5s ease-in-out infinite alternate; }
.shot-fx-hero .shot-canvas-img-blur, .shot-fx-hero .shot-canvas-img-fit { animation:shotFxFadeIn .5s ease both; }
.shot-fx-kinetic .shot-canvas-img-blur, .shot-fx-kinetic .shot-canvas-img-fit { animation:shotFxFadeIn .25s ease both; }
.shot-fx-hero .shot-canvas-subtitle, .shot-fx-kinetic .shot-canvas-subtitle { animation:shotFxRise .45s .12s cubic-bezier(.2,.8,.2,1) both; }
.shot-fx-select { width:150px; }
.shot-studio-rail-head { display:flex; align-items:center; margin-bottom:10px; font-size:12px; font-weight:700; }
.shot-scene-chip { width:100%; display:flex; gap:8px; align-items:center; padding:9px; border-radius:10px; border:1px solid transparent; background:transparent; color:inherit; text-align:left; cursor:pointer; font:inherit; margin-bottom:4px; }
.shot-scene-chip:hover, .shot-scene-chip-on { background:var(--shot-soft); border-color:var(--shot-accent); }
.shot-scene-chip-no { width:24px; height:24px; flex:none; border-radius:7px; display:grid; place-items:center; background:var(--shot-soft); color:var(--shot-accent); font-size:10px; font-weight:700; }
.shot-scene-chip-main { flex:1; min-width:0; }
.shot-scene-chip-title { font-size:12px; font-weight:650; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.shot-scene-chip-meta { margin-top:3px; font-size:10px; color:var(--shot-muted); }
.shot-inspector-section { margin-bottom:16px; }
.shot-inspector-title { font-size:11px; font-weight:700; color:var(--shot-muted); margin-bottom:8px; letter-spacing:.04em; }
.shot-seg { display:flex; gap:3px; padding:3px; border-radius:9px; background:var(--shot-soft); }
.shot-seg button { flex:1; border:0; border-radius:7px; padding:6px 4px; background:transparent; color:var(--shot-muted); font:inherit; font-size:11px; cursor:pointer; }
.shot-seg button.shot-seg-on { background:var(--shot-surface); color:var(--shot-accent); font-weight:700; box-shadow:var(--shot-shadow-sm); }
.shot-seg button:hover { color:var(--shot-accent); }
.shot-range-row { display:flex; align-items:center; gap:8px; margin:8px 0; }
.shot-range-row label { width:64px; font-size:11px; color:var(--shot-muted); }
.shot-range-row output { width:42px; text-align:right; font-size:11px; font-weight:700; }
.shot-range { width:100%; accent-color:var(--shot-accent); }
.shot-timeline { grid-column:1/-1; border:1px solid var(--shot-line); border-radius:16px; background:var(--shot-surface); padding:12px; }
.shot-timeline-head { display:flex; align-items:center; gap:8px; margin-bottom:10px; font-size:12px; font-weight:700; }
.shot-timeline-track { display:flex; gap:8px; overflow:auto; padding-bottom:4px; }
.shot-timeline-clip { flex:0 0 132px; border:1px solid var(--shot-line); border-left:4px solid var(--shot-accent); border-radius:10px; padding:8px 10px; background:var(--shot-bg); color:inherit; cursor:pointer; text-align:left; font:inherit; }
.shot-timeline-clip-on { border-color:var(--shot-accent); box-shadow:0 0 0 2px var(--shot-soft); }
.shot-timeline-clip-title { font-size:11px; font-weight:650; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.shot-timeline-clip-meta { margin-top:4px; font-size:10px; color:var(--shot-muted); }
.shot-video-preview { width:100%; max-height:320px; border-radius:12px; background:#020617; margin:10px 0; }
.shot-video-phone-stage { display:flex; justify-content:center; padding:14px 0 6px; }
.shot-video-phone { position:relative; width:min(320px,100%); aspect-ratio:9/16; max-height:560px; padding:8px; border-radius:38px; background:#020617; border:2px solid #1e293b; box-shadow:0 18px 44px rgba(15,23,42,.3); }
.shot-video-phone::before { content:''; position:absolute; top:12px; left:50%; transform:translateX(-50%); width:72px; height:14px; border-radius:9px; background:#0f172a; z-index:2; }
.shot-video-phone video { display:block; width:100%; height:100%; border-radius:30px; background:#000; object-fit:contain; }
.shot-video-phone-label { text-align:center; margin-top:8px; font-size:11px; color:var(--shot-muted); }
.shot-cover-preview { display:block; width:100%; max-height:220px; object-fit:contain; border-radius:12px; border:1px solid var(--shot-line); background:var(--shot-field); margin:10px 0; }
.shot-pipeline { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
.shot-pipeline .shot-card { margin-bottom:0; }
.shot-pipeline-wide { grid-column:1/-1; }
.shot-pipeline-steps { display:grid; gap:8px; }
.shot-step { display:flex; align-items:center; gap:10px; padding:9px 11px; border:1px solid var(--shot-line); border-radius:10px; background:var(--shot-field); font-size:12px; }
.shot-step-dot { width:9px; height:9px; flex:none; border-radius:50%; background:var(--shot-muted); }
.shot-step-dot.ok { background:#22c55e; }
.shot-step-dot.fail { background:#ef4444; }
.shot-step-dot.skip { background:#f59e0b; }
.shot-step-dot.active { background:var(--shot-accent); animation:shotStepPulse 1.05s ease-in-out infinite; }
.shot-step.active { border-color:var(--shot-accent); background:var(--shot-soft); }
@keyframes shotStepPulse { 0%,100% { opacity:1; transform:scale(1); } 50% { opacity:.35; transform:scale(.82); } }
.shot-render-progress { margin-top:10px; padding:9px 12px; border:1px solid var(--shot-line); border-radius:10px; background:var(--shot-field); }
.shot-render-progress-head { display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:11px; color:var(--shot-muted); margin-bottom:6px; }
.shot-render-progress-label { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--shot-text); font-weight:700; }
.shot-render-progress-num { flex:none; font-weight:800; color:var(--shot-accent); font-variant-numeric:tabular-nums; }
.shot-render-progress-bar { height:8px; border-radius:999px; background:var(--shot-soft); overflow:hidden; }
.shot-render-progress-fill { height:100%; border-radius:999px; background:linear-gradient(90deg,var(--shot-accent),var(--shot-accent-2)); transition:width .25s ease; }
.shot-render-progress-fill.done { background:linear-gradient(90deg,#16a34a,#22c55e); }
.shot-render-progress-fill.fail { background:linear-gradient(90deg,#dc2626,#ef4444); }
.shot-render-progress-error { margin-top:6px; font-size:10.5px; line-height:1.5; color:#dc2626; word-break:break-word; }
html[data-theme='dark'] .shot-render-progress-error { color:#f87171; }
.shot-step-path { margin-left:auto; font-size:10px; color:var(--shot-muted); word-break:break-all; }
.shot-file-link { color:var(--shot-accent); text-decoration:underline; word-break:break-all; }
.shot-pipeline-result { margin-top:12px; padding:10px 12px; border-radius:10px; background:var(--shot-soft); color:var(--shot-accent); font-size:11px; word-break:break-all; }
.shot-file-list { display:grid; gap:4px; margin-top:6px; }
.shot-export-scroll { padding:12px 16px 14px; overflow:auto; display:flex; flex-direction:column; }
.shot-export-scroll .shot-hero { margin-bottom:10px; padding:11px 15px; }
.shot-export-scroll .shot-hero-title { font-size:17px; margin-top:3px; }
.shot-export-scroll .shot-hero-sub { margin-top:4px; line-height:1.5; }
.shot-export-scroll .shot-hero-progress { width:150px; }
.shot-export-view { display:grid; grid-template-columns:minmax(0,.92fr) minmax(0,1.08fr); gap:10px; flex:1; min-height:0; align-items:stretch; }
.shot-export-main { display:flex; flex-direction:column; min-width:0; min-height:0; }
.shot-export-side { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); grid-template-rows:auto minmax(0,1fr); gap:8px; min-width:0; min-height:0; }
.shot-export-side > .shot-card:first-child { grid-column:1/-1; }
.shot-export-stat-chips { display:flex; flex-wrap:wrap; gap:5px; margin-bottom:7px; }
.shot-export-stat-chip { border:1px solid var(--shot-line); border-radius:999px; padding:2px 8px; font-size:10px; color:var(--shot-muted); background:var(--shot-field); }
.shot-export-stat-chip b { color:var(--shot-accent); font-size:11px; margin-left:2px; }
.shot-export-view .shot-card { margin-bottom:0; padding:9px 11px; border-radius:12px; }
.shot-export-view .shot-card-head { margin-bottom:6px; }
.shot-export-view .shot-card-title { font-size:11.5px; }
.shot-export-view .shot-card-sub { font-size:9.5px; }
.shot-export-view .shot-stats { margin-bottom:0; gap:8px; }
.shot-export-view .shot-stat { padding:8px 10px; }
.shot-export-view .shot-stat-num { font-size:15px; }
.shot-export-view .shot-stat-label { font-size:9.5px; }
.shot-export-view .shot-actions { margin-top:6px; flex-wrap:wrap; gap:5px; }
.shot-export-view .shot-btn { padding:4px 8px; font-size:10.5px; }
.shot-export-view .shot-input { padding:5px 7px; font-size:10.5px; line-height:1.35; }
.shot-export-view .shot-line { font-size:10.5px; margin:1px 0; }
.shot-export-controls { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.shot-export-controls .shot-field { flex:1; min-width:0; margin-bottom:0; }
.shot-export-controls .shot-field-head { margin-bottom:3px; }
.shot-export-controls .shot-btn { flex:none; }
.shot-fit-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:5px; }
.shot-fit-option { text-align:left; border:1px solid var(--shot-line); border-radius:8px; background:var(--shot-field); color:var(--shot-text); padding:5px 7px; cursor:pointer; font:inherit; }
.shot-fit-option:hover { border-color:var(--shot-accent); }
.shot-fit-option.on { border-color:var(--shot-accent); background:var(--shot-soft); }
.shot-fit-option:disabled { opacity:.5; cursor:default; }
.shot-fit-name { display:block; font-size:10.5px; font-weight:700; line-height:1.3; }
.shot-fit-desc { display:block; margin-top:1px; font-size:9px; line-height:1.3; color:var(--shot-muted); }
.shot-fit-option.on .shot-fit-desc { color:var(--shot-text); opacity:.78; }
.shot-export-view .shot-fit-desc { display:none; }
.shot-export-view .shot-fit-option { padding:6px 8px; }
.shot-export-warn { margin:4px 0; padding:5px 7px; border:1px solid rgba(245,158,11,.35); background:rgba(245,158,11,.1); color:#b45309; border-radius:8px; font-size:10px; line-height:1.45; }
html[data-theme='dark'] .shot-export-warn { color:#fbbf24; }
.shot-export-view .shot-pipeline-steps { gap:3px; margin-top:5px; }
.shot-export-view .shot-render-progress { margin-top:5px; padding:5px 8px; }
.shot-export-view .shot-render-progress-head { font-size:10px; margin-bottom:4px; }
.shot-export-view .shot-render-progress-bar { height:5px; }
.shot-export-view .shot-step { padding:4px 7px; font-size:10.5px; }
.shot-export-view .shot-step-path { max-width:52%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.shot-export-view .shot-cover-preview { max-height:52px; margin:4px 0; }
.shot-export-view .shot-form { gap:6px; }
.shot-export-view .shot-file-list { gap:1px; margin-top:4px; font-size:10px; }
.shot-export-view .shot-file-link { font-size:10px; }
.shot-export-main .shot-card { display:flex; flex-direction:column; flex:1; min-height:0; overflow:auto; }
.shot-export-preview-body { flex:1; min-height:0; display:flex; flex-direction:column; }
.shot-export-preview-stage { flex:1; min-height:0; display:flex; flex-direction:column; align-items:center; justify-content:center; }
.shot-export-files-pane { flex:none; margin-top:auto; }
.shot-export-view .shot-video-phone-stage { padding:6px 0 4px; display:flex; align-items:center; justify-content:center; }
.shot-export-view .shot-video-phone { width:auto; height:min(62vh,560px); aspect-ratio:9/16; max-width:100%; padding:8px; border-radius:38px; }
.shot-export-view .shot-video-phone::before { top:12px; width:72px; height:14px; border-radius:9px; }
.shot-export-view .shot-video-phone video { width:100%; height:100%; object-fit:contain; border-radius:30px; background:#000; }
.shot-export-view .shot-video-phone-label { margin-top:6px; font-size:10.5px; }
.shot-export-view .shot-video-preview { max-height:min(62vh,560px); }
.shot-export-view .shot-issue { padding:4px 7px; font-size:10.5px; }
.shot-export-view .shot-issues { max-height:72px; overflow:auto; }
.shot-template-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; }
.shot-template { border:1px solid var(--shot-line); border-radius:10px; padding:10px; background:var(--shot-field); color:inherit; cursor:pointer; font:inherit; text-align:left; }
.shot-template-on { border-color:var(--shot-accent); box-shadow:0 0 0 1px var(--shot-accent) inset; }
.shot-template-name { font-size:12px; font-weight:700; }
.shot-template-desc { margin-top:4px; font-size:10px; color:var(--shot-muted); line-height:1.5; }
.shot-pipeline-check { display:flex; align-items:center; gap:8px; font-size:12px; margin-top:8px; }
.shot-studio-focus { grid-template-columns:minmax(0,1fr); }
.shot-studio-focus .shot-studio-rail, .shot-studio-focus .shot-studio-inspector { display:none; }
.shot-studio-focus .shot-studio-stage { grid-column:1; }
.shot-studio-focus .shot-canvas { height:min(100%,760px); width:auto; }
.shot-studio-focus .shot-canvas-wide { width:min(100%,960px); height:auto; }
.shot-studio-focus .shot-canvas-square { width:min(100%,620px); height:auto; }
@media (max-width: 1100px) { .shot-studio { grid-template-columns:190px minmax(0,1fr); } .shot-studio-inspector { grid-column:1/-1; } }
@media (max-width: 980px) { .shot-export-view, .shot-script-view { grid-template-columns:1fr; } .shot-export-side { grid-template-columns:1fr; grid-template-rows:auto; } .shot-export-side > .shot-card:first-child { grid-column:auto; } .shot-export-main .shot-card { flex:none; } .shot-script-side { position:static; } }
@media (max-width: 820px) { .shot-side { display:none; } .shot-form, .shot-stats { grid-template-columns:1fr; } .shot-studio { grid-template-columns:1fr; } .shot-studio-rail { grid-row:auto; } }
@media (prefers-reduced-motion: reduce) { .shot-root *, .shot-root *::before, .shot-root *::after { animation-duration:.001ms !important; animation-iteration-count:1 !important; transition-duration:.001ms !important; } }
`;

    function useStyles() {
      useEffect(() => {
        const el = document.createElement('style');
        el.setAttribute('data-shot', '1');
        el.textContent = css;
        document.head.appendChild(el);
        return () => el.remove();
      }, []);
    }

    function ShotIcon() {
      return h(
        'svg',
        { viewBox: '0 0 64 64', width: 18, height: 18, 'aria-hidden': true, style: { display: 'block' } },
        h('rect', { x: 3, y: 10, width: 42, height: 32, rx: 7, fill: 'currentColor', opacity: '.85' }),
        h('path', { d: 'M45 21l15-8v30l-15-8z', fill: 'currentColor' }),
        h('path', { d: 'M14 24h20M14 31h13', stroke: 'var(--shot-accent)', strokeWidth: 3, strokeLinecap: 'round' }),
      );
    }

    function Field({ label, value, onChange, placeholder, multiline, wide, hint, compact }) {
      const Tag = multiline ? 'textarea' : 'input';
      const grow = (node) => {
        if (!node || !multiline) return;
        node.style.height = 'auto';
        node.style.height = `${Math.max(node.scrollHeight, compact ? 58 : wide ? 140 : 120)}px`;
      };
      return h(
        'div',
        { className: `shot-field ${wide ? 'wide' : ''} ${compact ? 'shot-field-compact' : ''}` },
        h(
          'div',
          { className: 'shot-field-head' },
          h('label', null, label),
          hint ? h('span', { className: 'shot-field-hint' }, hint) : null,
        ),
        h(Tag, {
          className: multiline ? 'shot-textarea' : 'shot-input',
          value: value ?? '',
          title: String(value ?? ''),
          placeholder: placeholder ?? '',
          ref: grow,
          onInput: grow,
          onChange: (event) => onChange(event.target.value),
        }),
      );
    }

    function ColorField({ label, value, onChange, placeholder }) {
      const safe = /^#[0-9a-f]{6}$/i.test(String(value ?? '')) ? value : '#6d5bd0';
      return h(
        'div',
        { className: 'shot-field' },
        h('label', null, label),
        h(
          'div',
          { className: 'shot-color-row' },
          h('input', { type: 'color', className: 'shot-color', value: safe, onChange: (event) => onChange(event.target.value) }),
          h('input', { className: 'shot-input', value: value ?? '', placeholder: placeholder ?? '#6d5bd0', onChange: (event) => onChange(event.target.value) }),
        ),
      );
    }

    function Stat({ label, value }) {
      return h('div', { className: 'shot-stat' }, h('div', { className: 'shot-stat-num' }, value), h('div', { className: 'shot-stat-label' }, label));
    }

    function linesText(value) {
      return Array.isArray(value) ? value.join('\n') : String(value ?? '');
    }

    function isAudioAsset(asset) {
      return /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(asset?.path || asset?.name || '');
    }

    function isImageAsset(asset) {
      return /\.(png|jpe?g|gif|bmp|webp)$/i.test(asset?.path || asset?.name || '');
    }

    function localFileUrl(value) {
      const raw = String(value ?? '').trim();
      if (!raw) return '';
      if (/^(https?:|data:|file:)/i.test(raw)) return raw;
      const normalized = raw.replace(/\\/g, '/');
      if (normalized.startsWith('//')) return `file:${normalized}`;
      if (/^[A-Za-z]:/.test(normalized)) return window.encodeURI(`file:///${normalized}`);
      if (normalized.startsWith('/')) return window.encodeURI(`file://${normalized}`);
      return window.encodeURI(`file:///${normalized}`);
    }

    function normalizeLinkInput(value) {
      let text = String(value ?? '').trim();
      if (!text) return '';
      const direct = text.match(/https?:\/\/[^\s<>"'，。；、！？：）)\]】》]+/i);
      const www = direct ? null : text.match(/www\.[^\s<>"'，。；、！？：）)\]】》]+/i);
      const bare = direct || www ? null : text.match(/(?:^|[\s：:=])((?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:\/[^\s<>"'，。；、！？：）)\]】》]*)?)/i);
      if (direct) text = direct[0];
      else if (www) text = www[0];
      else if (bare?.[1]) text = bare[1];
      text = text.replace(/[，。；、！？：）)\]】》>]+$/g, '').replace(/[.,;:!?]+$/g, '');
      if (!text) return '';
      if (text.startsWith('//')) text = `https:${text}`;
      if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `https://${text}`;
      try {
        const url = new URL(text);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
        return url.toString();
      } catch {
        return '';
      }
    }

    function licenseLabel(value) {
      const key = String(value ?? '').trim().toLowerCase();
      if (!key || key === 'unknown' || key === 'needs-review') return '待确认';
      if (key === 'authorized' || key === 'licensed' || key === 'own') return '已授权';
      if (key === 'public-domain' || key === 'cc0') return '公共领域';
      return String(value);
    }

    function formatFileSize(bytes) {
      const value = Number(bytes) || 0;
      if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
      if (value >= 1024) return `${Math.round(value / 1024)} KB`;
      return `${value} B`;
    }

    function shortUrlLabel(value) {
      try {
        const url = new URL(String(value ?? ''));
        const host = url.hostname.replace(/^www\./i, '');
        const pathname = url.pathname === '/' ? '' : url.pathname;
        return `${host}${pathname}`;
      } catch {
        return String(value ?? '');
      }
    }

    function withDerivedPaths(render) {
      if (!render) return null;
      const dir = render.dir || String(render.video ?? '').replace(/[\\/][^\\/]+$/, '');
      return {
        ...render,
        dir,
        subtitles: render.subtitles || (dir ? `${dir}/subtitles.srt` : ''),
        silentVideo: render.silentVideo || (dir ? `${dir}/video-silent.mp4` : ''),
      };
    }

    function FileLink({ path, label, className }) {
      const text = label || path || '(missing)';
      if (!path) return h('span', { className }, text);
      return h(
        'a',
        {
          className: ['shot-file-link', className].filter(Boolean).join(' '),
          href: localFileUrl(path),
          target: '_blank',
          rel: 'noreferrer',
          title: path,
        },
        text,
      );
    }

    /** Touching an undeclared sub-service throws; keep the probe guarded. */
    function hasCommandChannel(ctx) {
      try {
        return typeof ctx?.remote?.commands?.execute === 'function';
      } catch {
        return false;
      }
    }

    function CreateDialog({ value, onChange, onCancel, onCreate }) {
      return h(
        'div',
        { className: 'shot-modal-mask', onMouseDown: onCancel },
        h(
          'div',
          { className: 'shot-modal', onMouseDown: (event) => event.stopPropagation() },
          h('div', { className: 'shot-modal-head' }, '新建短视频项目'),
          h(
            'div',
            { className: 'shot-modal-body' },
            h(
              'div',
              { className: 'shot-form' },
              h(Field, { label: '项目名称', value: value.name, onChange: (name) => onChange({ ...value, name }), placeholder: '例如：三尺讲台招生短片' }),
              h(Field, { label: '产品名称', value: value.brief.productName, onChange: (productName) => onChange({ ...value, brief: { ...value.brief, productName } }), placeholder: '例如：三尺讲台' }),
              h(
                'div',
                { className: 'shot-field' },
                h('div', { className: 'shot-field-head' }, h('label', null, '画幅')),
                h(
                  'select',
                  { className: 'shot-input', value: value.ratio, onChange: (event) => onChange({ ...value, ratio: event.target.value }) },
                  RATIO_OPTIONS.map(([item, label]) => h('option', { key: item, value: item }, label)),
                ),
              ),
              h(
                'div',
                { className: 'shot-field' },
                h('div', { className: 'shot-field-head' }, h('label', null, '模板')),
                h(
                  'select',
                  { className: 'shot-input', value: value.template, onChange: (event) => onChange({ ...value, template: event.target.value }) },
                  TEMPLATE_OPTIONS.map(([item, label, desc]) => h('option', { key: item, value: item }, `${label} · ${desc}`)),
                ),
              ),
              h(
                'div',
                { className: 'shot-field wide' },
                h('div', { className: 'shot-field-head' }, h('label', null, '风格配色')),
                h(
                  'div',
                  { className: 'shot-theme-list' },
                  BRAND_THEMES.map((theme) =>
                    h(
                      'button',
                      {
                        key: theme.id,
                        className: `shot-theme ${value.style === theme.id ? 'shot-theme-on' : ''}`,
                        onClick: () => onChange({ ...value, style: theme.id }),
                      },
                      h(
                        'span',
                        { className: 'shot-theme-dots' },
                        h('span', { className: 'shot-theme-dot', style: { background: theme.primary } }),
                        h('span', { className: 'shot-theme-dot', style: { background: theme.secondary } }),
                      ),
                      theme.name,
                    ),
                  ),
                ),
              ),
              h(Field, { label: '目标用户', value: value.brief.audience, onChange: (audience) => onChange({ ...value, brief: { ...value.brief, audience } }), placeholder: '例如：高校教师' }),
              h(Field, { label: '推广目标', value: value.brief.goal, onChange: (goal) => onChange({ ...value, brief: { ...value.brief, goal } }), placeholder: '例如：招生转化 / 新版本发布' }),
            ),
          ),
          h(
            'div',
            { className: 'shot-modal-foot' },
            h('button', { className: 'shot-btn', onClick: onCancel }, '取消'),
            h('button', { className: 'shot-btn shot-btn-primary', onClick: onCreate }, '创建'),
          ),
        ),
      );
    }

    function DeleteDialog({ value, onCancel, onDelete, busy }) {
      return h(
        'div',
        { className: 'shot-modal-mask', onMouseDown: onCancel },
        h(
          'div',
          { className: 'shot-modal', onMouseDown: (event) => event.stopPropagation() },
          h('div', { className: 'shot-modal-head' }, '删除项目'),
          h(
            'div',
            { className: 'shot-modal-body' },
            h('div', { className: 'shot-line' }, `确定删除「${value?.name ?? '未命名项目'}」吗？`),
            h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, '项目文件会移到回收站，已生成的视频和导出包仍保留。'),
          ),
          h(
            'div',
            { className: 'shot-modal-foot' },
            h('button', { className: 'shot-btn', disabled: busy, onClick: onCancel }, '取消'),
            h('button', { className: 'shot-btn shot-btn-danger', disabled: busy, onClick: onDelete }, '确认删除'),
          ),
        ),
      );
    }

    function AssetDeleteDialog({ value, onCancel, onDelete, busy }) {
      return h(
        'div',
        { className: 'shot-modal-mask', onMouseDown: onCancel },
        h(
          'div',
          { className: 'shot-modal', onMouseDown: (event) => event.stopPropagation() },
          h('div', { className: 'shot-modal-head' }, '删除素材'),
          h(
            'div',
            { className: 'shot-modal-body' },
            h('div', { className: 'shot-line' }, `确定移除素材「${value?.name ?? '未命名素材'}」吗？`),
            h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, '项目内副本会被删除；本地扫描引用的原文件不会被删除。分镜中的引用也会一并清理。'),
          ),
          h(
            'div',
            { className: 'shot-modal-foot' },
            h('button', { className: 'shot-btn', disabled: busy, onClick: onCancel }, '取消'),
            h('button', { className: 'shot-btn shot-btn-danger', disabled: busy, onClick: onDelete }, '确认删除'),
          ),
        ),
      );
    }

    function PanelBoundary(props) {
      return props.children;
    }

    function Workbench({ ctx }) {
      useStyles();
      const [sessionId, setSessionId] = useState(null);
      const [projects, setProjects] = useState([]);
      const [project, setProject] = useState(null);
      const [tab, setTab] = useState('studio');
      const [activeStrategyId, setActiveStrategyId] = useState('');
      const [openSceneId, setOpenSceneId] = useState(null);
      const [sceneIndex, setSceneIndex] = useState(0);
      const [ratio, setRatio] = useState('9:16');
      const [imageFit, setImageFit] = useState('cover');
      const [previewDevice, setPreviewDevice] = useState('custom');
      const [previewZoom, setPreviewZoom] = useState(1);
      const [briefForm, setBriefForm] = useState({});
      const [brandForm, setBrandForm] = useState({});
      const [collectDir, setCollectDir] = useState(() => {
        try { return window.localStorage.getItem('edu-shot-collect-dir') || ''; } catch { return ''; }
      });
      const [collectUrlInput, setCollectUrlInput] = useState('');
      const [assetMode, setAssetMode] = useState('auto');
      const [captureCheck, setCaptureCheck] = useState(null);
      const [captureScript, setCaptureScript] = useState('[\n  {"action":"move","args":{"x":960,"y":520}},\n  {"action":"wait","ms":400},\n  {"action":"click","args":{"x":1020,"y":560,"dispatch":"foreground"}},\n  {"action":"wait","ms":600}\n]');
      const [captureSeconds, setCaptureSeconds] = useState('6');
      const [captureWindowTitle, setCaptureWindowTitle] = useState('');
      const [collectBatch, setCollectBatch] = useState(null);
      const [collectSelected, setCollectSelected] = useState({});
      const [collectCandidatePreviews, setCollectCandidatePreviews] = useState({});
      const [creating, setCreating] = useState(false);
      const [deleteTarget, setDeleteTarget] = useState(null);
      const [assetDeleteTarget, setAssetDeleteTarget] = useState(null);
      const [assetPreviews, setAssetPreviews] = useState({});
      const [projectMenuOpen, setProjectMenuOpen] = useState(false);
      const [projectQuery, setProjectQuery] = useState('');
      const [hintDismissed, setHintDismissed] = useState(() => {
        try { return window.sessionStorage.getItem('edu-shot-hint-dismissed') === '1'; } catch { return false; }
      });
      const [focusMode, setFocusMode] = useState(false);
      const [pipelineVoice, setPipelineVoice] = useState('zh-CN-XiaoxiaoNeural');
      const [pipelineRate, setPipelineRate] = useState('+8%');
      const [pipelinePitch, setPipelinePitch] = useState('');
      const [pipelineDucking, setPipelineDucking] = useState(true);
      const [pipelineEdgeTtsPath, setPipelineEdgeTtsPath] = useState(() => {
        try { return window.localStorage.getItem('edu-shot-edge-tts') || ''; } catch { return ''; }
      });
      const [pipelineTemplate, setPipelineTemplate] = useState('glass');
      const [pipelineMusicId, setPipelineMusicId] = useState('');
      const [pipelineVolume, setPipelineVolume] = useState(0.18);
      const [pipelineAudioTarget, setPipelineAudioTarget] = useState('phone');
      const [pipelineGainDb, setPipelineGainDb] = useState(0);
      const [pipelineSkipTts, setPipelineSkipTts] = useState(false);
      const [pipelineSkipMusic, setPipelineSkipMusic] = useState(false);
      const [pipelineStatus, setPipelineStatus] = useState([]);
      const [pipelineProgress, setPipelineProgress] = useState(null);
      const [pipelineResult, setPipelineResult] = useState(null);
      const [verifyResult, setVerifyResult] = useState(null);
      const [videoPreviewUrl, setVideoPreviewUrl] = useState('');
      const [videoPreviewPath, setVideoPreviewPath] = useState('');
      const [phonePreview, setPhonePreview] = useState(true);
      const [coverPicker, setCoverPicker] = useState('');
      const [newForm, setNewForm] = useState({ name: '', brief: { productName: '', audience: '', goal: '' }, ratio: '9:16', template: 'brand', style: 'night' });
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(null);
      const [notice, setNotice] = useState(null);
      const [diag, setDiag] = useState(null);
      const [devOpen, setDevOpen] = useState(false);
      const logoInputRef = useRef(null);
      const fontInputRef = useRef(null);
      const studioAudioInputRef = useRef(null);
      const assetInputRef = useRef(null);
      const coverInputRef = useRef(null);
      const pipelineMusicInputRef = useRef(null);
      const collectDirInputRef = useRef(null);
      const collectUrlInputRef = useRef(null);

      useEffect(() => {
        if (!notice) return undefined;
        const timer = setTimeout(() => setNotice(null), 6000);
        return () => clearTimeout(timer);
      }, [notice]);

      useEffect(() => {
        try { window.localStorage.setItem('edu-shot-collect-dir', collectDir); } catch { /* keep in memory */ }
      }, [collectDir]);

      useEffect(() => {
        try { window.localStorage.setItem('edu-shot-edge-tts', pipelineEdgeTtsPath); } catch { /* keep in memory */ }
      }, [pipelineEdgeTtsPath]);

      const readSession = useCallback(() => {
        const pick = (snapshot) => {
          const id = snapshot?.key ?? snapshot?.id ?? snapshot?.sessionId ?? snapshot?.session?.key ?? snapshot?.session?.id;
          return typeof id === 'string' && id ? id : null;
        };
        const source = ctx?.uiSession?.adapter?.current;
        if (!source) {
          setSessionId(null);
          return;
        }
        const snapshot = typeof source.getSnapshot === 'function' ? source.getSnapshot() : source.value;
        setSessionId(pick(snapshot));
      }, [ctx]);

      useEffect(() => {
        readSession();
        const timer = setTimeout(readSession, 700);
        const interval = setInterval(readSession, 2500);
        const unsubscribe = ctx?.uiSession?.adapter?.current?.subscribe?.(readSession);
        return () => {
          clearTimeout(timer);
          clearInterval(interval);
          if (typeof unsubscribe === 'function') unsubscribe();
        };
      }, [ctx, readSession]);

      const call = useCallback(
        async (action, payload = {}) => {
          let commands = null;
          try {
            commands = ctx?.remote?.commands ?? null;
          } catch {
            commands = null;
          }
          if (!commands || typeof commands.execute !== 'function') {
            return { ok: false, code: 'no-command-channel', message: '暂时拿不到后台命令通道，请重启 DeepSeek Harness。' };
          }
          if (!sessionId) {
            return { ok: false, code: 'no-session', message: '正在连接当前会话，请先打开一个对话或点击右侧「重试」。' };
          }
          try {
            const execution = await commands.execute(sessionId, `/shot ${action} ${JSON.stringify(payload)}`, []);
            const enveloped = execution?.value ?? execution;
            const result = enveloped?.result ?? enveloped;
            if (result && typeof result.text === 'string') {
              try {
                return JSON.parse(result.text);
              } catch {
                return { ok: result.kind !== 'error', message: result.text };
              }
            }
            if (result && typeof result === 'object' && 'ok' in result) return result;
            return { ok: false, code: 'bad-result', message: '后台返回了无法识别的结果。' };
          } catch (failure) {
            return { ok: false, code: 'transport-failed', message: `调用后台失败：${failure?.message ?? String(failure)}` };
          }
        },
        [ctx, sessionId],
      );

      const openPath = useCallback(
        async (target) => {
          if (!target) return;
          const result = await call('openpath', { path: target });
          if (!result.ok) setNotice(`打开文件夹失败：${result.message || result.code || '未知错误'}`);
          else setNotice('已打开输出文件夹');
        },
        [call],
      );

      useEffect(() => {
        if (tab !== 'export' || !project?.id || !project.renders?.length) return undefined;
        let cancelled = false;
        setVideoPreviewUrl('');
        setVideoPreviewPath('');
        void call('renderpreview', { projectId: project.id, index: project.renders.length - 1 }).then((result) => {
          if (cancelled) return;
          if (result.ok && result.data?.dataUrl) {
            setVideoPreviewUrl(result.data.dataUrl);
            setVideoPreviewPath(result.data.path || '');
          }
        });
        return () => { cancelled = true; };
      }, [tab, project?.id, project?.renders, call]);

      useEffect(() => {
        setCollectBatch(null);
        setCollectSelected({});
        setCollectCandidatePreviews({});
      }, [project?.id]);

      useEffect(() => {
        const batch = collectBatch;
        if (!project?.id || !batch?.id || !batch.candidates?.length) return undefined;
        let cancelled = false;
        setCollectCandidatePreviews({});
        void Promise.all(
          batch.candidates.map(async (candidate) => {
            try {
              const result = await call('collectcandidatepreview', {
                projectId: project.id,
                batchId: batch.id,
                candidateId: candidate.id,
              });
              return result.ok && result.data?.dataUrl ? [candidate.id, result.data.dataUrl] : null;
            } catch {
              return null;
            }
          }),
        ).then((entries) => {
          if (cancelled) return;
          setCollectCandidatePreviews(Object.fromEntries(entries.filter(Boolean)));
        });
        return () => {
          cancelled = true;
        };
      }, [collectBatch, project?.id, call]);

      useEffect(() => {
        const images = (project?.assets ?? []).filter(isImageAsset);
        if (!project?.id || !images.length) return undefined;
        let cancelled = false;
        void Promise.all(
          images.map(async (asset) => {
            try {
              const result = await call('assetpreview', { projectId: project.id, assetId: asset.id });
              return result.ok && result.data?.dataUrl ? [asset.id, result.data.dataUrl] : null;
            } catch {
              return null;
            }
          }),
        ).then((entries) => {
          if (cancelled) return;
          setAssetPreviews((current) => {
            const next = { ...current };
            entries.filter(Boolean).forEach(([id, url]) => {
              next[id] = url;
            });
            return next;
          });
        });
        return () => {
          cancelled = true;
        };
      }, [project?.assets, project?.id, call]);

      const refreshProjects = useCallback(async () => {
        const result = await call('list', {});
        if (!result.ok) {
          setError(result.message ?? '读取项目失败');
          return;
        }
        setProjects(result.data?.projects ?? []);
      }, [call]);

      const runDiag = useCallback(async () => {
        readSession();
        let namespaces = '(unavailable)';
        try {
          namespaces = Object.keys(ctx?.remote ?? {})
            .filter((key) => !key.startsWith('$'))
            .join(', ');
        } catch {
          /* keep placeholder */
        }
        let raw = null;
        try {
          raw = await ctx?.remote?.commands?.execute(sessionId, '/shot paths {}', []);
        } catch (failure) {
          raw = { thrown: String(failure?.message ?? failure) };
        }
        const result = await call('paths', {});
        setDiag(
          [
            `remote namespaces: ${namespaces || '(none)'}`,
            `sessionId: ${sessionId ?? '(null)'}`,
            `command channel: ${hasCommandChannel(ctx) ? 'ok' : 'missing'}`,
            `raw: ${JSON.stringify(raw).slice(0, 900)}`,
            `parsed: ${JSON.stringify(result).slice(0, 400)}`,
          ].join('\n'),
        );
      }, [call, ctx, readSession, sessionId]);

      const openProject = useCallback(
        async (projectId) => {
          const result = await call('get', { projectId });
          if (!result.ok) {
            setError(result.message ?? '打开项目失败');
            return;
          }
          const next = result.data.project;
          setProject(next);
          setBriefForm({ ...(next.brief ?? {}) });
          setBrandForm({ ...(next.brandKit ?? {}) });
          setSceneIndex(0);
          setRatio(next.renderPlan?.format || next.wizard?.ratio || '9:16');
          setPipelineProgress(null);
          setTab('studio');
          setProjectMenuOpen(false);
        },
        [call],
      );

      useEffect(() => {
        if (!project && projects.length) void openProject(projects[0].id);
      }, [project, projects, openProject]);

      useEffect(() => {
        if (!sessionId) return;
        void refreshProjects();
      }, [sessionId, refreshProjects]);

      const syncProject = useCallback(
        async (projectId) => {
          if (!projectId) return null;
          const result = await call('get', { projectId });
          if (!result.ok) return null;
          const next = result.data?.project;
          if (!next) return null;
          setProject(next);
          setBriefForm({ ...(next.brief ?? {}) });
          setBrandForm({ ...(next.brandKit ?? {}) });
          setRatio(next.renderPlan?.format || next.wizard?.ratio || '9:16');
          return next;
        },
        [call],
      );

      const wrap = useCallback(async (action, payload, onData) => {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
          let result = await call(action, payload);
          if (!result.ok && result.code === 'revision-conflict' && payload?.projectId) {
            const fresh = await syncProject(payload.projectId);
            if (fresh) {
              setNotice('项目版本已更新，已自动重试。');
              result = await call(action, { ...payload, baseRevision: fresh.revision });
            }
          }
          if (!result.ok) {
            setError(result.message ?? '操作失败');
            return null;
          }
          if (onData) onData(result.data);
          await refreshProjects();
          return result.data ?? null;
        } finally {
          setBusy(false);
        }
      }, [call, refreshProjects, syncProject]);

      const importFiles = useCallback(
        async (fileList) => {
          if (!project || !fileList?.length) return;
          const files = await Promise.all(
            Array.from(fileList).map(
              (file) =>
                new Promise((resolve) => {
                  const reader = new FileReader();
                  reader.onload = () => resolve({ name: file.name, mime: file.type, base64: String(reader.result), source: '本地导入', license: 'unknown' });
                  reader.onerror = () => resolve(null);
                  reader.readAsDataURL(file);
                }),
            ),
          );
          const validFiles = files.filter(Boolean);
          const data = await wrap('assetsimport', { projectId: project.id, baseRevision: project.revision, files: validFiles });
          if (data?.project) {
            setProject(data.project);
            setAssetPreviews((current) => {
              const next = { ...current };
              (data.imported ?? []).forEach((asset, index) => {
                if (validFiles[index]?.base64) next[asset.id] = validFiles[index].base64;
              });
              return next;
            });
            setNotice(`已导入 ${data.imported?.length ?? 0} 个素材`);
          }
        },
        [project, wrap],
      );

      const useAsBackground = useCallback(
        async (assetId) => {
          if (!project) return;
          const target = (project.assets ?? []).find((asset) => asset.id === assetId);
          if (!target) return;
          const assets = [target, ...(project.assets ?? []).filter((asset) => asset.id !== assetId)];
          const data = await wrap('update', { projectId: project.id, baseRevision: project.revision, patch: { assets } });
          if (data?.project) {
            setProject(data.project);
            setNotice(`背景音频已设为：${target.name}`);
          }
        },
        [project, wrap],
      );

      const setCoverFromAsset = useCallback(
        async (assetId) => {
          if (!project) return;
          const target = (project.assets ?? []).find((asset) => asset.id === assetId);
          if (!target) return;
          const data = await wrap('update', {
            projectId: project.id,
            baseRevision: project.revision,
            patch: { cover: { assetId: target.id, assetPath: target.path } },
          });
          if (data?.project) {
            setProject(data.project);
            setCoverPicker(target.id);
            setNotice(`封面已设为：${target.name}，重新渲染后生效`);
          }
        },
        [project, wrap],
      );

      const setRenderFit = useCallback(
        async (fit) => {
          if (!project) return;
          const data = await wrap('update', { projectId: project.id, baseRevision: project.revision, patch: { renderFit: fit } });
          if (data?.project) {
            setProject(data.project);
            setNotice('画面填充已更新，重新渲染后生效');
          }
        },
        [project, wrap],
      );

      const setRenderFx = useCallback(
        async (fx) => {
          if (!project) return;
          const data = await wrap('update', { projectId: project.id, baseRevision: project.revision, patch: { renderFx: fx } });
          if (data?.project) {
            setProject(data.project);
            const name = (FX_OPTIONS.find(([value]) => value === fx) || FX_OPTIONS[0])[1];
            setNotice(`动效风格已切换为「${name}」，重新渲染后生效`);
          }
        },
        [project, wrap],
      );

      const resetCover = useCallback(async () => {
        if (!project) return;
        const data = await wrap('update', { projectId: project.id, baseRevision: project.revision, patch: { cover: null } });
        if (data?.project) {
          setProject(data.project);
          setCoverPicker('');
          setNotice('封面已恢复为首个镜头');
        }
      }, [project, wrap]);

      const uploadCover = useCallback(
        async (file) => {
          if (!file || !project) return;
          const base64 = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result ?? ''));
            reader.onerror = () => resolve('');
            reader.readAsDataURL(file);
          });
          if (!base64) return;
          const imported = await wrap('assetsimport', {
            projectId: project.id,
            baseRevision: project.revision,
            files: [{ name: file.name, mime: file.type, base64, source: '封面上传', license: 'unknown' }],
          });
          const asset = imported?.imported?.[0];
          if (!asset || !imported?.project) return;
          const data = await wrap('update', {
            projectId: project.id,
            baseRevision: imported.project.revision,
            patch: { cover: { assetId: asset.id, assetPath: asset.path } },
          });
          if (data?.project) {
            setProject(data.project);
            setCoverPicker(asset.id);
            setAssetPreviews((current) => ({ ...current, [asset.id]: base64 }));
            setNotice(`封面已上传：${asset.name}，重新渲染后生效`);
          }
        },
        [project, wrap],
      );

      const importBrandFile = useCallback(
        async (file, key, label) => {
          if (!file || !project) return;
          const base64 = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result ?? ''));
            reader.onerror = () => resolve('');
            reader.readAsDataURL(file);
          });
          if (!base64) return;
          const data = await wrap('assetsimport', {
            projectId: project.id,
            baseRevision: project.revision,
            files: [{ name: file.name, mime: file.type, base64, source: '品牌资源', license: 'unknown' }],
          });
          const asset = data?.imported?.[0];
          if (asset?.path) {
            setBrandForm((current) => ({ ...current, [key]: asset.path }));
            setNotice(`${label}已导入，请保存品牌套件`);
          }
        },
        [project, wrap],
      );

      const saveScenes = useCallback(async () => {
        if (!project) return;
        const data = await wrap('update', {
          projectId: project.id,
          baseRevision: project.revision,
          patch: { scenes: project.scenes, script: project.script },
        });
        if (data?.project) {
          setProject(data.project);
          setNotice('脚本已保存');
        }
      }, [project, wrap]);

      const patchScript = useCallback((patch) => {
        setProject((current) => ({ ...current, script: { ...(current.script ?? {}), ...patch } }));
      }, []);

      const applyStrategy = useCallback((strategy) => {
        setActiveStrategyId(strategy.id);
        setProject((current) => ({
          ...current,
          script: {
            ...(current.script ?? {}),
            title: strategy.title,
            hook: strategy.hook,
            cta: strategy.cta,
          },
        }));
        setNotice(`已采用「${strategy.type}」角度`);
      }, []);

      const patchSceneAt = useCallback((index, patch) => {
        setProject((current) => ({
          ...current,
          scenes: (current.scenes ?? []).map((scene, at) => (at === index ? { ...scene, ...patch } : scene)),
        }));
      }, []);

      const addScene = useCallback(() => {
        if (!project) return;
        const scenes = [...(project.scenes ?? [])];
        scenes.push({
          id: `sc-${Date.now().toString(36)}`,
          title: `新分镜 ${scenes.length + 1}`,
          visual: 'screen:custom',
          voice: '在这里写这一条的口播说明。',
          subtitle: '一句上屏文案',
          duration: 5,
          transition: 'fade',
          sourceRefs: [],
        });
        setProject({ ...project, scenes });
        setSceneIndex(scenes.length - 1);
        setNotice('已添加分镜，保存后生效');
      }, [project]);

      const removeScene = useCallback((index) => {
        if (!project) return;
        const scenes = (project.scenes ?? []).filter((_, at) => at !== index);
        setProject({ ...project, scenes });
        setSceneIndex(Math.max(0, Math.min(index, scenes.length - 1)));
        setNotice('已删除分镜，保存后生效');
      }, [project]);

      const moveScene = useCallback((index, delta) => {
        if (!project) return;
        const scenes = [...(project.scenes ?? [])];
        const target = index + delta;
        if (target < 0 || target >= scenes.length) return;
        const [item] = scenes.splice(index, 1);
        scenes.splice(target, 0, item);
        setProject({ ...project, scenes });
        setSceneIndex(target);
      }, [project]);

      const saveStudio = useCallback(async () => {
        if (!project) return;
        const data = await wrap('update', {
          projectId: project.id,
          baseRevision: project.revision,
          patch: { scenes: project.scenes, brandKit: brandForm },
        });
        if (data?.project) {
          setProject(data.project);
          setBrandForm({ ...(data.project.brandKit ?? {}) });
          setNotice('创作台已保存');
        }
      }, [project, brandForm, wrap]);

      const deleteProject = useCallback(async () => {
        if (!deleteTarget) return;
        const projectId = deleteTarget.id;
        const data = await wrap('delete', { projectId });
        if (data?.deleted) {
          if (project?.id === projectId) {
            setProject(null);
            setBriefForm({});
            setBrandForm({});
          }
          setDeleteTarget(null);
          setNotice('项目已删除');
        }
      }, [deleteTarget, project, wrap]);

      const deleteAsset = useCallback(async () => {
        if (!assetDeleteTarget || !project) return;
        const assetId = assetDeleteTarget.id;
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
          const result = await call('assetsdelete', {
            projectId: project.id,
            baseRevision: project.revision,
            assetId,
          });
          if (!result.ok) {
            if (result.code === 'unknown-action') {
              setNotice('后台插件仍是旧版本，请重启 DeepSeek Harness 后重试删除素材。');
            } else {
              setError(result.message ?? '删除素材失败');
            }
            return;
          }
          const data = result.data;
          if (data?.deleted) {
            setProject(data.project);
            setBrandForm({ ...(data.project.brandKit ?? {}) });
            setAssetPreviews((current) => {
              const next = { ...current };
              delete next[assetId];
              return next;
            });
            setAssetDeleteTarget(null);
            setNotice(data.fileRemoved ? '素材已删除，项目内副本已清理' : '素材引用已移除，原文件保留');
            await refreshProjects();
          }
        } finally {
          setBusy(false);
        }
      }, [assetDeleteTarget, project, call, refreshProjects]);

      const readProgressFile = useCallback(
        async (filePath) => {
          let files = null;
          try {
            files = ctx?.remote?.workspaceFiles ?? null;
          } catch {
            files = null;
          }
          if (!files?.readBytes || !sessionId || !filePath) return null;
          try {
            const response = await files.readBytes(sessionId, filePath, {});
            const payload = response?.value ?? response;
            const raw = payload?.data ?? payload?.bytes ?? payload?.content;
            if (!raw) return null;
            let bytes = null;
            if (raw instanceof Uint8Array) bytes = raw;
            else if (raw instanceof ArrayBuffer) bytes = new Uint8Array(raw);
            else if (Array.isArray(raw)) bytes = new Uint8Array(raw);
            else if (raw?.type === 'Buffer' && Array.isArray(raw.data)) bytes = new Uint8Array(raw.data);
            else if (typeof raw === 'string') {
              const trimmed = raw.trim();
              if (trimmed.startsWith('{')) return JSON.parse(trimmed);
              const binary = atob(raw);
              bytes = new Uint8Array(binary.length);
              for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
            }
            if (!bytes) return null;
            return JSON.parse(new TextDecoder('utf-8').decode(bytes));
          } catch {
            return null;
          }
        },
        [ctx, sessionId],
      );

      const applyPipelineProgress = useCallback((progress) => {
        if (!progress) return;
        setPipelineProgress(progress);
        const stage = String(progress.stage || 'prepare');
        const activeIndex = stage === 'tts' ? 0 : stage === 'audio' || stage === 'voice' ? 1 : 2;
        setPipelineStatus((current) =>
          current.map((step, index) => {
            if (step.state === 'skip') return step;
            if (stage === 'done') return { ...step, state: 'ok' };
            if (stage === 'prepare') return { ...step, state: 'pending', path: undefined };
            if (stage === 'error') {
              if (step.state === 'ok') return step;
              return { ...step, state: 'fail' };
            }
            if (index < activeIndex) return { ...step, state: 'ok' };
            if (index === activeIndex) return { ...step, state: 'active', path: undefined };
            return { ...step, state: 'pending', path: undefined };
          }),
        );
      }, []);

      const runPipeline = useCallback(async () => {
        if (!project) return;
        const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const startedAt = Date.now();
        const totalScenes = (project.scenes ?? []).length;
        const initialProgress = {
          runId,
          projectId: project.id,
          running: true,
          stage: 'prepare',
          label: '准备生成',
          percent: 1,
          scene: 0,
          totalScenes,
          startedAt: new Date(startedAt).toISOString(),
          updatedAt: new Date(startedAt).toISOString(),
        };
        setBusy(true);
        setError(null);
        setNotice(null);
        setPipelineResult(null);
        setPipelineStatus([
          { name: 'edge-tts 配音', state: pipelineSkipTts ? 'skip' : 'pending' },
          { name: '音乐床混音', state: pipelineSkipMusic ? 'skip' : 'pending' },
          { name: 'MP4 编码', state: 'pending' },
        ]);
        applyPipelineProgress(initialProgress);
        let pollTimer = null;
        const stopProgressPolling = () => {
          if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
          }
        };
        const markProgressDone = () => {
          setPipelineProgress((current) => ({
            ...(current || initialProgress),
            running: false,
            stage: 'done',
            label: '生成完成',
            percent: 100,
            scene: totalScenes,
            totalScenes,
            error: undefined,
            updatedAt: new Date().toISOString(),
          }));
        };
        const markProgressFailed = (message) => {
          setPipelineProgress((current) => ({
            ...(current || initialProgress),
            running: false,
            stage: 'error',
            label: '生成失败',
            error: message,
            updatedAt: new Date().toISOString(),
          }));
          setPipelineStatus((current) =>
            current.map((step) => (step.state === 'ok' || step.state === 'skip' ? step : { ...step, state: 'fail' })),
          );
        };
        try {
          let activeProject = project;
          const payload = {
            projectId: project.id,
            baseRevision: project.revision,
            ratio,
            voice: pipelineVoice,
            rate: pipelineRate,
            pitch: pipelinePitch.trim() || undefined,
            ducking: pipelineDucking,
            edgeTtsPath: pipelineEdgeTtsPath.trim() || undefined,
            musicAssetId: pipelineMusicId || undefined,
            volume: Number(pipelineVolume),
            audioTarget: pipelineAudioTarget,
            gainDb: Number(pipelineGainDb),
            fadeIn: 1,
            fadeOut: 2,
            template: pipelineTemplate,
            skipTts: pipelineSkipTts,
            skipMusic: pipelineSkipMusic,
            progressRunId: runId,
          };

          const pathsResult = await call('paths', {});
          const dataRoot = pathsResult.ok ? String(pathsResult.data?.dataRoot ?? '') : '';
          const sep = dataRoot.includes('\\') ? '\\' : '/';
          const progressPath = dataRoot ? `${dataRoot.replace(/[\\/]+$/, '')}${sep}cache${sep}pipeline-${project.id}.json` : '';
          let hasRemoteProgress = false;
          const tick = async () => {
            if (progressPath) {
              const remote = await readProgressFile(progressPath);
              if (remote && remote.runId === runId) {
                hasRemoteProgress = true;
                applyPipelineProgress(remote);
                return;
              }
            }
            if (hasRemoteProgress) return;
            const elapsed = (Date.now() - startedAt) / 1000;
            const percent = Math.min(93, Math.max(1, 1 + elapsed * 0.7));
            let stage = 'render';
            let label = 'MP4 编码';
            if (!pipelineSkipTts && elapsed < 12) {
              stage = 'tts';
              label = 'edge-tts 配音';
            } else if (!pipelineSkipMusic && elapsed < (pipelineSkipTts ? 6 : 20)) {
              stage = 'audio';
              label = '音乐床混音';
            }
            applyPipelineProgress({ ...initialProgress, stage, label, percent, updatedAt: new Date().toISOString() });
          };
          pollTimer = setInterval(() => void tick(), 400);
          void tick();

          let result = await call('pipelinerender', payload);
          if (!result.ok && result.code === 'revision-conflict') {
            const fresh = await syncProject(project.id);
            if (fresh) {
              activeProject = fresh;
              setNotice('项目版本已更新，已自动重试。');
              result = await call('pipelinerender', { ...payload, baseRevision: fresh.revision });
            }
          }
          if (!result.ok) {
            if (result.code === 'unknown-action') {
              const fallback = await call('render', {
                projectId: activeProject.id,
                baseRevision: activeProject.revision,
                ratio,
                audioPath: activeProject?.audioMix?.path,
              });
              stopProgressPolling();
              if (!fallback.ok) {
                setError(fallback.message ?? '兼容渲染失败');
                setNotice('后台插件仍是旧版本，请完全退出并重启 DeepSeek Harness 后重试。');
                markProgressFailed(fallback.message ?? '兼容渲染失败');
                return;
              }
              const data = fallback.data;
              setProject(data.project);
              setBrandForm({ ...(data.project.brandKit ?? {}) });
              setRatio(data.project.renderPlan?.format || ratio);
              setPipelineResult({
                steps: [{ name: 'MP4 编码（兼容模式）', ok: true, path: data.render.video }],
                render: data.render,
                audio: activeProject?.audioMix?.path ?? null,
                tts: null,
              });
              setPipelineStatus([
                { name: 'edge-tts 配音', state: pipelineSkipTts ? 'skip' : 'fail' },
                { name: '音乐床混音', state: pipelineSkipMusic ? 'skip' : 'fail' },
                { name: 'MP4 编码（兼容模式）', state: 'ok', path: data.render.video },
              ]);
              markProgressDone();
              setNotice('后台插件旧版本，已降级为普通渲染；请完全重启 DeepSeek Harness 后使用完整流水线。');
              await refreshProjects();
              return;
            }
            stopProgressPolling();
            setError(result.message ?? '一键成片失败');
            markProgressFailed(result.message ?? '一键成片失败');
            return;
          }
          stopProgressPolling();
          const data = result.data;
          setProject(data.project);
          setBrandForm({ ...(data.project.brandKit ?? {}) });
          setRatio(data.project.renderPlan?.format || ratio);
          setPipelineResult(data);
          markProgressDone();
          setPipelineStatus((data.steps ?? []).map((step) => ({ name: step.name, state: 'ok', path: step.path })));
          setNotice('一键成片完成');
          await refreshProjects();
        } catch (failure) {
          stopProgressPolling();
          const message = failure?.message ?? '一键成片失败';
          setError(message);
          markProgressFailed(message);
        } finally {
          stopProgressPolling();
          setBusy(false);
        }
      }, [project, ratio, pipelineVoice, pipelineRate, pipelinePitch, pipelineDucking, pipelineEdgeTtsPath, pipelineMusicId, pipelineVolume, pipelineAudioTarget, pipelineGainDb, pipelineTemplate, pipelineSkipTts, pipelineSkipMusic, call, refreshProjects, syncProject, readProgressFile, applyPipelineProgress]);

      const pickCollectDir = useCallback((fileList) => {
        const first = fileList?.[0];
        if (!first) return;
        const picked = first.path || (first.webkitRelativePath ? first.webkitRelativePath.split('/')[0] : first.name);
        setCollectDir(picked);
        setNotice(`已选择目录：${picked}`);
      }, []);

      const stats = useMemo(
        () => ({
          strategies: project?.strategies?.length ?? 0,
          scenes: project?.scenes?.length ?? 0,
          assets: project?.assets?.length ?? 0,
          score: project?.qc?.score ?? '—',
        }),
        [project],
      );

      const studioView = () => {
        const scenes = project?.scenes ?? [];
        const images = (project?.assets ?? []).filter(isImageAsset);
        const audioAssets = (project?.assets ?? []).filter(isAudioAsset);
        const currentAudio = audioAssets[0] ?? null;
        const current = Math.max(0, Math.min(sceneIndex, scenes.length - 1));
        const scene = scenes[current] ?? null;
        const chosen = scene
          ? images.find((asset) => asset.id === scene.sourceRefs?.[0] || asset.name === scene.sourceRefs?.[0])
          : null;
        const previewImage = chosen || images[current % Math.max(1, images.length)] || null;
        const family = brandForm.fontFamily || 'Microsoft YaHei';
        const titleSize = Number(brandForm.titleFontSize) || 56;
        const subtitleSize = Number(brandForm.subtitleFontSize) || 48;
        const textColor = brandForm.textColor || '#ffffff';
        const totalDuration = scenes.reduce((sum, item) => sum + Number(item.duration || 0), 0);
        const devicePreset = DEVICE_PRESETS.find((item) => item.id === previewDevice) || DEVICE_PRESETS[0];
        const isDevicePreview = Boolean(devicePreset.width);
        const activeFx = project?.renderFx || 'hero';
        const canvasClass = [
          ratio === '16:9' ? 'shot-canvas-wide' : ratio === '1:1' ? 'shot-canvas-square' : '',
          isDevicePreview ? 'shot-device-frame' : '',
          devicePreset.kind ? `shot-device-${devicePreset.kind}` : '',
          `shot-fx-${activeFx}`,
        ].filter(Boolean).join(' ');
        const canvasStyle = isDevicePreview
          ? { width: `${devicePreset.width}px`, height: `${devicePreset.height}px`, transform: `scale(${previewZoom})` }
          : undefined;
        const shellStyle = isDevicePreview
          ? { width: `${Math.round(devicePreset.width * previewZoom)}px`, height: `${Math.round(devicePreset.height * previewZoom)}px` }
          : undefined;
        const setBrand = (patch) => setBrandForm((value) => ({ ...value, ...patch }));

        const canvas = h(
          'div',
          { className: `shot-canvas ${canvasClass}`, style: canvasStyle },
          previewImage && assetPreviews[previewImage.id]
            ? imageFit === 'blur'
              ? [
                  h('img', {
                    key: 'blur-bg',
                    className: 'shot-canvas-img shot-canvas-img-blur',
                    src: assetPreviews[previewImage.id],
                    alt: '',
                  }),
                  h('img', {
                    key: 'blur-fg',
                    className: 'shot-canvas-img shot-canvas-img-fit',
                    src: assetPreviews[previewImage.id],
                    alt: '',
                    onError: (event) => {
                      event.target.style.display = 'none';
                    },
                  }),
                ]
              : h('img', {
                  className: `shot-canvas-img ${imageFit === 'contain' ? 'shot-canvas-img-contain' : ''}`,
                  src: assetPreviews[previewImage.id],
                  alt: '',
                  onError: (event) => {
                    event.target.style.display = 'none';
                  },
                })
            : null,
          h('div', { className: 'shot-canvas-shade' }),
          brandForm.watermark ? h('div', { className: 'shot-canvas-watermark', style: { color: textColor } }, brandForm.watermark) : null,
          h(
            'div',
            {
              className: 'shot-canvas-title',
              style: { fontFamily: family, fontSize: `${Math.max(10, Math.round(titleSize * 0.28))}px`, color: textColor },
            },
            scene?.title || '未命名分镜',
          ),
          h(
            'div',
            {
              className: 'shot-canvas-subtitle',
              style: { fontFamily: family, fontSize: `${Math.max(12, Math.round(subtitleSize * 0.32))}px`, color: textColor },
            },
            scene?.subtitle || scene?.voice || '在右侧填写画面字幕',
          ),
        );

        return h(
          'div',
          { className: `shot-studio ${focusMode ? 'shot-studio-focus' : ''}` },
          h(
            'div',
            { className: 'shot-studio-rail' },
            h('div', { className: 'shot-studio-rail-head' }, '分镜列表', h('div', { className: 'shot-grow' }), `${scenes.length} 段`),
            scenes.length
              ? scenes.map((item, index) =>
                  h(
                    'button',
                    {
                      key: item.id,
                      className: `shot-scene-chip ${index === current ? 'shot-scene-chip-on' : ''}`,
                      onClick: () => setSceneIndex(index),
                    },
                    h('span', { className: 'shot-scene-chip-no' }, index + 1),
                    h(
                      'span',
                      { className: 'shot-scene-chip-main' },
                      h('span', { className: 'shot-scene-chip-title' }, item.title),
                      h('span', { className: 'shot-scene-chip-meta' }, `${item.duration || 0}s · ${item.transition || 'fade'}`),
                    ),
                  ),
                )
              : h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, '还没有分镜，点击下方添加。'),
            h('div', { className: 'shot-actions' }, h('button', { className: 'shot-btn', onClick: addScene }, '添加分镜')),
          ),
          h(
            'div',
            { className: 'shot-studio-stage' },
            h(
              'div',
              { className: 'shot-stage-head' },
              h('span', null, '实时预览'),
              h('span', { className: 'shot-tag' }, isDevicePreview ? `${devicePreset.width}×${devicePreset.height}` : ratio),
              h('div', { className: 'shot-grow' }),
              h(
                'select',
                {
                  className: 'shot-input shot-device-select',
                  value: previewDevice,
                  onChange: (event) => {
                    setPreviewDevice(event.target.value);
                    setPreviewZoom(1);
                    setImageFit('cover');
                  },
                },
                DEVICE_PRESETS.map((item) => h('option', { key: item.id, value: item.id }, item.label)),
              ),
              h(
                'select',
                {
                  className: 'shot-input shot-device-select shot-fx-select',
                  value: activeFx,
                  title: '动效风格（重新渲染后生效）',
                  disabled: busy,
                  onChange: (event) => void setRenderFx(event.target.value),
                },
                FX_OPTIONS.map(([value, label]) => h('option', { key: value, value }, `动效：${label}`)),
              ),
              isDevicePreview
                ? h(
                    'button',
                    {
                      className: 'shot-btn',
                      title: '缩小预览',
                      onClick: () => setPreviewZoom((value) => PREVIEW_ZOOMS[Math.max(0, PREVIEW_ZOOMS.indexOf(value) - 1)]),
                    },
                    '－',
                  )
                : null,
              isDevicePreview ? h('span', { className: 'shot-tag' }, `${Math.round(previewZoom * 100)}%`) : null,
              isDevicePreview
                ? h(
                    'button',
                    {
                      className: 'shot-btn',
                      title: '放大预览',
                      onClick: () => setPreviewZoom((value) => PREVIEW_ZOOMS[Math.min(PREVIEW_ZOOMS.length - 1, PREVIEW_ZOOMS.indexOf(value) + 1)]),
                    },
                    '＋',
                  )
                : null,
              h(
                'button',
                {
                  className: 'shot-btn',
                  title: '切换预览图片的显示方式',
                  onClick: () => setImageFit((value) => (value === 'cover' ? 'contain' : value === 'contain' ? 'blur' : 'cover')),
                },
                imageFit === 'cover' ? '裁切铺满' : imageFit === 'contain' ? '适应图片' : '模糊铺满',
              ),
              h('button', { className: 'shot-btn', onClick: () => setFocusMode((value) => !value) }, focusMode ? '退出专注' : '专注预览'),
              h('button', { className: 'shot-btn', onClick: () => setTab('assets') }, '素材管理'),
              h('button', { className: 'shot-btn', onClick: () => setTab('qc') }, '查看成片'),
            ),
            h(
              'div',
              { className: 'shot-stage-canvas' },
              isDevicePreview ? h('div', { className: 'shot-device-shell', style: shellStyle }, canvas) : canvas,
            ),
            h(
              'div',
              { className: 'shot-stage-foot' },
              `第 ${scenes.length ? current + 1 : 0} / ${scenes.length} 段`,
              ` · ${scene?.duration || 0}s`,
              h('div', { className: 'shot-grow' }),
              isDevicePreview ? `${devicePreset.width}×${devicePreset.height} 实际像素 · ` : '',
              `总时长 ${totalDuration}s`,
            ),
          ),
          h(
            'div',
            { className: 'shot-studio-inspector' },
            h(
              'div',
              { className: 'shot-inspector-section' },
              h('div', { className: 'shot-inspector-title' }, '画幅'),
              h(
                'div',
                { className: 'shot-seg' },
                RATIO_OPTIONS.map(([value, label]) =>
                  h('button', { key: value, className: ratio === value ? 'shot-seg-on' : '', onClick: () => setRatio(value) }, label),
                ),
              ),
            ),
            h(
              'div',
              { className: 'shot-inspector-section' },
              h('div', { className: 'shot-inspector-title' }, '文字样式'),
              h(
                'div',
                { className: 'shot-field' },
                h('label', null, '字体'),
                h(
                  'select',
                  { className: 'shot-input', value: family, onChange: (event) => setBrand({ fontFamily: event.target.value }) },
                  FONT_OPTIONS.map(([value, label]) => h('option', { key: value, value }, label)),
                ),
              ),
              h(
                'div',
                { className: 'shot-range-row' },
                h('label', null, '标题字号'),
                h('input', {
                  className: 'shot-range',
                  type: 'range',
                  min: 24,
                  max: 120,
                  value: titleSize,
                  onChange: (event) => setBrand({ titleFontSize: Number(event.target.value) }),
                }),
                h('output', null, titleSize),
              ),
              h(
                'div',
                { className: 'shot-range-row' },
                h('label', null, '字幕字号'),
                h('input', {
                  className: 'shot-range',
                  type: 'range',
                  min: 20,
                  max: 96,
                  value: subtitleSize,
                  onChange: (event) => setBrand({ subtitleFontSize: Number(event.target.value) }),
                }),
                h('output', null, subtitleSize),
              ),
              h(ColorField, { label: '文字颜色', value: textColor, onChange: (value) => setBrand({ textColor: value }) }),
            ),
            h(
              'div',
              { className: 'shot-inspector-section' },
              h('div', { className: 'shot-inspector-title' }, '当前分镜'),
              h(Field, { label: '标题', value: scene?.title ?? '', onChange: (value) => patchSceneAt(current, { title: value }) }),
              h(Field, {
                label: '画面字幕',
                value: scene?.subtitle ?? '',
                onChange: (value) => patchSceneAt(current, { subtitle: value }),
                multiline: true,
                hint: '会烧进视频',
              }),
              h(
                'div',
                { className: 'shot-field' },
                h('label', null, '画面素材'),
                h(
                  'select',
                  {
                    className: 'shot-input',
                    value: scene?.sourceRefs?.[0] ?? '',
                    onChange: (event) => patchSceneAt(current, { sourceRefs: event.target.value ? [event.target.value] : [] }),
                  },
                  h('option', { value: '' }, '（自动分配）'),
                  images.map((asset) => h('option', { key: asset.id, value: asset.id }, asset.name)),
                ),
              ),
              h(
                'div',
                { className: 'shot-range-row' },
                h('label', null, '时长'),
                h('input', {
                  className: 'shot-range',
                  type: 'range',
                  min: 2,
                  max: 15,
                  value: Number(scene?.duration) || 5,
                  onChange: (event) => patchSceneAt(current, { duration: Number(event.target.value) }),
                }),
                h('output', null, `${scene?.duration || 5}s`),
              ),
            ),
            h(
              'div',
              { className: 'shot-actions' },
              h('button', { className: 'shot-btn', disabled: current <= 0, onClick: () => moveScene(current, -1) }, '上移'),
              h('button', { className: 'shot-btn', disabled: current >= scenes.length - 1, onClick: () => moveScene(current, 1) }, '下移'),
              h('button', { className: 'shot-btn shot-btn-danger', disabled: !scene, onClick: () => removeScene(current) }, '删除'),
            ),
            h('div', { className: 'shot-actions' }, h('button', { className: 'shot-btn shot-btn-primary', onClick: () => void saveStudio() }, '保存创作台')),
          ),
          h(
            'div',
            { className: 'shot-timeline' },
            h(
              'div',
              { className: 'shot-timeline-head' },
              '时间线',
              h('div', { className: 'shot-grow' }),
              h('button', { className: 'shot-btn', onClick: addScene }, '+ 添加分镜'),
              h('button', { className: 'shot-btn shot-btn-primary', onClick: () => void saveStudio() }, '保存'),
            ),
            scenes.length
              ? h(
                  'div',
                  { className: 'shot-timeline-track' },
                  scenes.map((item, index) =>
                    h(
                      'button',
                      {
                        key: item.id,
                        className: `shot-timeline-clip ${index === current ? 'shot-timeline-clip-on' : ''}`,
                        onClick: () => setSceneIndex(index),
                      },
                      h('div', { className: 'shot-timeline-clip-title' }, `${index + 1}. ${item.title}`),
                      h('div', { className: 'shot-timeline-clip-meta' }, `${item.duration || 0}s · ${item.transition || 'fade'}`),
                    ),
                  ),
                )
              : h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, '时间线为空。'),
            h(
              'div',
              { className: 'shot-audio-track' },
              h('span', { className: 'shot-track-label' }, '音频轨'),
              currentAudio
                ? h('span', { className: 'shot-current-audio' }, currentAudio.name)
                : h('span', { style: { color: 'var(--shot-muted)' } }, '未添加音频'),
              h('div', { className: 'shot-grow' }),
              audioAssets.length > 1
                ? h(
                    'select',
                    {
                      className: 'shot-audio-select',
                      value: currentAudio?.id ?? '',
                      title: '切换背景音频',
                      onChange: (event) => void useAsBackground(event.target.value),
                    },
                    audioAssets.map((asset) => h('option', { key: asset.id, value: asset.id }, asset.name)),
                  )
                : null,
              h('button', { className: 'shot-btn', disabled: busy, onClick: () => studioAudioInputRef.current?.click() }, '添加音频'),
              h('input', {
                ref: studioAudioInputRef,
                type: 'file',
                accept: 'audio/*',
                multiple: true,
                style: { display: 'none' },
                onChange: (event) => {
                  void importFiles(event.target.files);
                  event.target.value = '';
                },
              }),
            ),
          ),
        );
      };

      const briefView = () =>
        h(
          'div',
          null,
          h(
            'div',
            { className: 'shot-card' },
            h(
              'div',
              { className: 'shot-card-head' },
              h('div', { className: 'shot-card-title' }, '产品事实库'),
              h('div', { className: 'shot-card-sub' }, '卖点必须有证据，禁用表述会进入质检'),
            ),
            h(
              'div',
              { className: 'shot-form' },
              h(Field, { label: '产品名称', value: briefForm.productName, onChange: (value) => setBriefForm({ ...briefForm, productName: value }) }),
              h(Field, { label: '目标用户', value: briefForm.audience, onChange: (value) => setBriefForm({ ...briefForm, audience: value }) }),
              h(Field, { label: '推广目标', value: briefForm.goal, onChange: (value) => setBriefForm({ ...briefForm, goal: value }) }),
              h(Field, { label: '语气风格', value: briefForm.tone, onChange: (value) => setBriefForm({ ...briefForm, tone: value }), placeholder: '专业但亲和' }),
              h(Field, { label: '一句话价值', value: briefForm.coreValue, onChange: (value) => setBriefForm({ ...briefForm, coreValue: value }), wide: true }),
              h(Field, { label: '核心卖点（逗号或换行分隔）', value: linesText(briefForm.features), onChange: (value) => setBriefForm({ ...briefForm, features: value }), multiline: true, wide: true, hint: '每行一条 · 自动增高' }),
              h(Field, { label: '证据来源', value: linesText(briefForm.proof), onChange: (value) => setBriefForm({ ...briefForm, proof: value }), multiline: true, wide: true, placeholder: 'README / 产品截图 / 用户评价', hint: '质检会检查是否为空' }),
              h(Field, { label: '禁用表述', value: linesText(briefForm.forbidden), onChange: (value) => setBriefForm({ ...briefForm, forbidden: value }), multiline: true, wide: true, placeholder: '包过 / 第一 / 100% 有效', hint: '每行一个 · 质检会拦截' }),
            ),
            h(
              'div',
              { className: 'shot-actions' },
              h(
                'button',
                {
                  className: 'shot-btn',
                  disabled: busy,
                  onClick: async () => {
                    const data = await wrap('update', { projectId: project.id, baseRevision: project.revision, patch: { brief: briefForm } });
                    if (data?.project) setProject(data.project);
                  },
                },
                '保存简报',
              ),
              h(
                'button',
                {
                  className: 'shot-btn shot-btn-primary',
                  disabled: busy,
                  onClick: async () => {
                    const data = await wrap('draft', { projectId: project.id, baseRevision: project.revision });
                    if (data?.project) {
                      setProject(data.project);
                      setTab('strategy');
                      setNotice('已生成五套推广策略和分镜草稿');
                    }
                  },
                },
                '生成推广草稿',
              ),
            ),
          ),
        );

      const brandView = () => {
        const currentTheme = BRAND_THEMES.find(
          (theme) => theme.primary === brandForm.primaryColor && theme.secondary === brandForm.secondaryColor,
        )?.id;
        return h(
          'div',
          null,
          h(
            'div',
            { className: 'shot-card' },
            h(
              'div',
              { className: 'shot-card-head' },
              h('div', { className: 'shot-card-title' }, '主题预设'),
              h('div', { className: 'shot-card-sub' }, '一键套用配色，也可以再单独微调'),
            ),
            h(
              'div',
              { className: 'shot-theme-list' },
              BRAND_THEMES.map((theme) =>
                h(
                  'button',
                  {
                    key: theme.id,
                    className: `shot-theme ${currentTheme === theme.id ? 'shot-theme-on' : ''}`,
                    onClick: () =>
                      setBrandForm((current) => ({
                        ...current,
                        primaryColor: theme.primary,
                        secondaryColor: theme.secondary,
                      })),
                  },
                  h(
                    'span',
                    { className: 'shot-theme-dots' },
                    h('span', { className: 'shot-theme-dot', style: { background: theme.primary } }),
                    h('span', { className: 'shot-theme-dot', style: { background: theme.secondary } }),
                  ),
                  theme.name,
                ),
              ),
            ),
          ),
          h(
            'div',
            { className: 'shot-card' },
            h(
              'div',
              { className: 'shot-card-head' },
              h('div', { className: 'shot-card-title' }, '品牌套件'),
              h('div', { className: 'shot-card-sub' }, '一次配置，长期复用到视频、封面和文案'),
            ),
            h(
              'div',
              { className: 'shot-form' },
              h(
                'div',
                { className: 'shot-field' },
                h('label', null, 'Logo 文件（可选）'),
                h(
                  'div',
                  { className: 'shot-file-row' },
                  h('input', {
                    className: 'shot-input',
                    value: brandForm.logo ?? '',
                    title: String(brandForm.logo ?? ''),
                    placeholder: '选择图片后自动填入本机路径',
                    onChange: (event) => setBrandForm({ ...brandForm, logo: event.target.value }),
                  }),
                  h('button', { className: 'shot-btn', disabled: busy, onClick: () => logoInputRef.current?.click() }, '选择'),
                  h('input', {
                    ref: logoInputRef,
                    type: 'file',
                    accept: 'image/*',
                    style: { display: 'none' },
                    onChange: (event) => {
                      void importBrandFile(event.target.files?.[0], 'logo', 'Logo');
                      event.target.value = '';
                    },
                  }),
                ),
              ),
              h(ColorField, { label: '主色', value: brandForm.primaryColor, onChange: (value) => setBrandForm({ ...brandForm, primaryColor: value }) }),
              h(ColorField, { label: '辅色', value: brandForm.secondaryColor, onChange: (value) => setBrandForm({ ...brandForm, secondaryColor: value }) }),
              h(
                'div',
                { className: 'shot-field' },
                h('label', null, '字体文件（可选）'),
                h(
                  'div',
                  { className: 'shot-file-row' },
                  h('input', {
                    className: 'shot-input',
                    value: brandForm.font ?? '',
                    title: String(brandForm.font ?? ''),
                    placeholder: '选择 TTF / OTF / TTC 字体',
                    onChange: (event) => setBrandForm({ ...brandForm, font: event.target.value }),
                  }),
                  h('button', { className: 'shot-btn', disabled: busy, onClick: () => fontInputRef.current?.click() }, '选择'),
                  h('input', {
                    ref: fontInputRef,
                    type: 'file',
                    accept: '.ttf,.otf,.ttc',
                    style: { display: 'none' },
                    onChange: (event) => {
                      void importBrandFile(event.target.files?.[0], 'font', '字体');
                      event.target.value = '';
                    },
                  }),
                ),
              ),
              h(Field, { label: '水印文字', value: brandForm.watermark, onChange: (value) => setBrandForm({ ...brandForm, watermark: value }), placeholder: '三尺讲台' }),
              h(Field, { label: '片尾署名', value: brandForm.outro, onChange: (value) => setBrandForm({ ...brandForm, outro: value }), placeholder: '短视频工坊' }),
              h(Field, { label: '统一 CTA', value: brandForm.cta, onChange: (value) => setBrandForm({ ...brandForm, cta: value }), wide: true, placeholder: '打开工作台，开始出片。' }),
            ),
            h(
              'div',
              { className: 'shot-actions' },
              h(
                'button',
                {
                  className: 'shot-btn shot-btn-primary',
                  disabled: busy,
                  onClick: async () => {
                    const data = await wrap('update', { projectId: project.id, baseRevision: project.revision, patch: { brandKit: brandForm } });
                    if (data?.project) {
                      setProject(data.project);
                      setNotice('品牌套件已保存');
                    }
                  },
                },
                '保存品牌套件',
              ),
            ),
          ),
        );
      };

      const strategyView = () =>
        h(
          'div',
          null,
          (project?.strategies ?? []).length === 0
            ? h('div', { className: 'shot-card', style: { textAlign: 'center', color: 'var(--shot-muted)' } }, '还没有策略。先到「项目简报」生成推广草稿。')
            : (project.strategies ?? []).map((item) =>
                h(
                  'div',
                  { className: 'shot-strategy', key: item.id },
                  h(
                    'div',
                    { className: 'shot-strategy-head' },
                    h('span', { className: 'shot-tag' }, item.type),
                    h('span', { style: { fontWeight: 700, fontSize: 12.5 } }, item.title),
                  ),
                  h('div', { className: 'shot-line' }, h('b', null, '钩子：'), item.hook),
                  h('div', { className: 'shot-line' }, h('b', null, '正文：'), item.body),
                  h('div', { className: 'shot-line' }, h('b', null, '证据：'), item.proof),
                  h('div', { className: 'shot-line' }, h('b', null, 'CTA：'), item.cta),
                ),
              ),
        );

      const scenesView = () => {
        const images = (project?.assets ?? []).filter(isImageAsset);
        const scenes = project?.scenes ?? [];
        const strategies = project?.strategies ?? [];
        const script = project?.script ?? {};
        const totalDuration = scenes.reduce((sum, scene) => sum + Number(scene.duration || 0), 0);
        const subtitleChars = scenes.reduce((sum, scene) => sum + String(scene.subtitle ?? '').length, 0);
        const activeStrategy = strategies.find((item) => item.id === activeStrategyId) ?? strategies[0] ?? null;
        const expandedSceneId = openSceneId === null ? (scenes[0]?.id ?? '') : openSceneId;
        const toggleScene = (id) =>
          setOpenSceneId((current) => {
            const actual = current === null ? (scenes[0]?.id ?? '') : current;
            return actual === id ? '' : id;
          });
        const patchScene = (index, patch) =>
          setProject((current) => ({
            ...current,
            scenes: (current.scenes ?? []).map((scene, at) => (at === index ? { ...scene, ...patch } : scene)),
          }));
        const generateDraft = async () => {
          if (!project) return;
          const data = await wrap('draft', { projectId: project.id, baseRevision: project.revision });
          if (data?.project) {
            setProject(data.project);
            setActiveStrategyId('');
            setNotice('已生成脚本初稿和五套推广角度');
          }
        };
        const metric = (label, value) => h('div', { className: 'shot-script-metric' }, `${label} `, h('b', null, value));
        return h(
          'div',
          { className: 'shot-script-view' },
          h(
            'div',
            { className: 'shot-script-toolbar' },
            h(
              'div',
              null,
              h('div', { className: 'shot-card-title' }, '内容工作台'),
              h('div', { className: 'shot-card-sub' }, '先定角度，再逐镜打磨字幕和口播'),
            ),
            h(
              'div',
              { className: 'shot-script-metrics' },
              metric('策略', strategies.length),
              metric('镜头', scenes.length),
              metric('时长', `${totalDuration}s`),
              metric('字幕字数', subtitleChars),
            ),
            h(
              'div',
              { className: 'shot-actions' },
              h('button', { className: 'shot-btn', disabled: busy, onClick: () => void generateDraft() }, '生成初稿'),
              h('button', { className: 'shot-btn', disabled: busy, onClick: addScene }, '添加镜头'),
              h('button', { className: 'shot-btn shot-btn-primary', disabled: busy, onClick: () => void saveScenes() }, '保存脚本'),
            ),
          ),
          h(
            'div',
            { className: 'shot-script-side' },
            h(
              'div',
              { className: 'shot-card' },
              h(
                'div',
                { className: 'shot-card-head' },
                h('div', { className: 'shot-card-title' }, '脚本结构'),
                h('div', { className: 'shot-card-sub' }, '钩子 · 正文 · CTA'),
              ),
              h(Field, { label: '脚本标题', value: script.title ?? '', onChange: (value) => patchScript({ title: value }), compact: true }),
              h(Field, { label: '开头钩子', value: script.hook ?? '', onChange: (value) => patchScript({ hook: value }), multiline: true, compact: true, hint: '前 3 秒' }),
              h(Field, { label: '结尾 CTA', value: script.cta ?? '', onChange: (value) => patchScript({ cta: value }), multiline: true, compact: true }),
              h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, '推广角度'),
              h(
                'div',
                { className: 'shot-strategy-chips' },
                strategies.map((item) =>
                  h(
                    'button',
                    {
                      key: item.id,
                      className: `shot-strategy-chip ${activeStrategy?.id === item.id ? 'on' : ''}`,
                      onClick: () => setActiveStrategyId(item.id),
                    },
                    item.type,
                  ),
                ),
              ),
              activeStrategy
                ? h(
                    'div',
                    { className: 'shot-script-preview' },
                    h('div', { className: 'shot-script-preview-title' }, activeStrategy.title),
                    h('div', { className: 'shot-line' }, activeStrategy.body),
                    h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, activeStrategy.proof),
                    h(
                      'button',
                      { className: 'shot-btn', style: { marginTop: 8 }, onClick: () => applyStrategy(activeStrategy) },
                      '采用此角度',
                    ),
                  )
                : h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, '还没有推广角度，点「生成初稿」创建。'),
            ),
            h(
              'div',
              { className: 'shot-card' },
              h(
                'div',
                { className: 'shot-card-head' },
                h('div', { className: 'shot-card-title' }, '镜头大纲'),
                h('div', { className: 'shot-card-sub' }, scenes.length ? `${scenes.length} 条` : '暂无'),
                scenes.length
                  ? h('button', { className: 'shot-btn', style: { padding: '3px 8px', fontSize: 10 }, onClick: () => setOpenSceneId('') }, '全部收起')
                  : null,
              ),
              scenes.length
                ? h(
                    'div',
                    { className: 'shot-script-outline' },
                    scenes.map((scene, index) =>
                      h(
                        'button',
                        {
                          key: scene.id,
                          className: `shot-script-outline-item ${expandedSceneId === scene.id ? 'on' : ''}`,
                          onClick: () => setOpenSceneId(expandedSceneId === scene.id ? '' : scene.id),
                        },
                        h('span', { className: 'shot-script-outline-no' }, index + 1),
                        h(
                          'span',
                          { className: 'shot-script-outline-main' },
                          h('span', { className: 'shot-script-outline-title' }, scene.title || `第 ${index + 1} 条`),
                          h('span', { className: 'shot-script-outline-sub' }, scene.subtitle || scene.voice || '未填写字幕'),
                        ),
                        h('span', { className: 'shot-script-outline-dur' }, `${scene.duration ?? 5}s`),
                      ),
                    ),
                  )
                : h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, '生成初稿后显示镜头大纲。'),
            ),
          ),
          h(
            'div',
            { className: 'shot-card' },
            h(
              'div',
              { className: 'shot-card-head' },
              h('div', { className: 'shot-card-title' }, '镜头脚本'),
              h('div', { className: 'shot-card-sub' }, '点击标题展开 / 收起 · 一条分镜 = 一张图 + 一句字幕 + 一段口播'),
            ),
            scenes.length === 0
              ? h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, '还没有分镜，点「生成初稿」或「添加镜头」。')
              : h(
                  'div',
                  { className: 'shot-script-list' },
                  scenes.map((scene, index) => {
                    const selectedId = scene.sourceRefs?.[0] ?? '';
                    const selected = images.find((asset) => asset.id === selectedId || asset.name === selectedId);
                    const isOpen = expandedSceneId === scene.id;
                    return h(
                      'div',
                      { className: `shot-script-scene ${isOpen ? '' : 'shot-script-scene-collapsed'}`, key: scene.id },
                      h(
                        'div',
                        { className: 'shot-script-scene-head', onClick: () => toggleScene(scene.id) },
                        h('div', { className: 'shot-script-scene-index' }, index + 1),
                        h(
                          'div',
                          { className: 'shot-script-scene-main' },
                          h('div', { className: 'shot-script-scene-title' }, scene.title || `第 ${index + 1} 条`),
                          !isOpen
                            ? h('div', { className: 'shot-script-scene-summary' }, scene.subtitle || scene.voice || '未填写字幕')
                            : null,
                        ),
                        h(
                          'div',
                          { className: 'shot-script-scene-tools' },
                          h('button', { title: '上移', onClick: (event) => { event.stopPropagation(); moveScene(index, -1); } }, '↑'),
                          h('button', { title: '下移', onClick: (event) => { event.stopPropagation(); moveScene(index, 1); } }, '↓'),
                          h('button', { title: '删除', onClick: (event) => { event.stopPropagation(); removeScene(index); } }, '×'),
                          h('button', { title: isOpen ? '收起' : '展开', onClick: (event) => { event.stopPropagation(); toggleScene(scene.id); } }, isOpen ? '▾' : '▸'),
                        ),
                      ),
                      isOpen
                        ? h(
                            'div',
                            { className: 'shot-script-scene-fields' },
                            h(Field, { label: '标题', value: scene.title ?? '', onChange: (value) => patchScene(index, { title: value }), compact: true }),
                            h(
                              'div',
                              { className: 'shot-field shot-field-compact' },
                              h('label', null, '画面素材'),
                              h(
                                'select',
                                {
                                  className: 'shot-input',
                                  value: selectedId,
                                  onChange: (event) => patchScene(index, { sourceRefs: event.target.value ? [event.target.value] : [] }),
                                },
                                h('option', { value: '' }, '（自动分配）'),
                                images.map((asset) => h('option', { key: asset.id, value: asset.id }, asset.name)),
                              ),
                            ),
                            h(Field, { label: '画面字幕', value: scene.subtitle ?? '', onChange: (value) => patchScene(index, { subtitle: value }), multiline: true, compact: true, hint: '≤18 字' }),
                            h(Field, { label: '口播说明', value: scene.voice ?? '', onChange: (value) => patchScene(index, { voice: value }), multiline: true, compact: true }),
                            h(Field, { label: '时长（秒）', value: String(scene.duration ?? 5), onChange: (value) => patchScene(index, { duration: Math.max(1, Number(value) || 5) }), compact: true }),
                          )
                        : null,
                      isOpen
                        ? h('div', { className: 'shot-script-scene-meta' }, `${scene.duration ?? 5}s`, ' · ', scene.transition ?? 'fade', ' · ', selected?.name ?? '自动素材')
                        : null,
                    );
                  }),
                ),
            ),
        );
      };

      const assetsView = () => {
        const audioAssets = (project?.assets ?? []).filter(isAudioAsset);
        const currentAudioId = audioAssets[0]?.id;
        const currentCoverId = project?.cover?.assetId || '';
        const collectCandidates = collectBatch?.candidates ?? [];
        const collectSelectedCount = collectCandidates.filter((candidate) => collectSelected[candidate.id]).length;
        const clearCollectBatch = () => {
          setCollectBatch(null);
          setCollectSelected({});
          setCollectCandidatePreviews({});
        };
        const discardCollectBatch = async (batchId) => {
          if (!batchId) return;
          try {
            await call('collectdiscard', { batchId });
          } catch {
            // Ignore cleanup failures; stale batches expire automatically.
          }
        };
        const collectWebImages = async (rawInput = collectUrlInput) => {
          if (!project) return;
          const target = normalizeLinkInput(rawInput);
          if (!target) {
            setError('没有识别到网页链接。请粘贴商品页、官网或文章链接，例如 example.com/product，不用手动找图片地址。');
            return;
          }
          setCollectUrlInput(target);
          if (collectBatch?.id) void discardCollectBatch(collectBatch.id);
          clearCollectBatch();
          const data = await wrap('collectpreview', { projectId: project.id, url: target, maxImages: 8 });
          if (data?.batch) {
            const batch = data.batch;
            const candidates = batch.candidates ?? [];
            const selected = {};
            candidates.forEach((candidate) => {
              if (candidate.recommended) selected[candidate.id] = true;
            });
            setCollectBatch({ ...batch, projectId: project.id });
            setCollectSelected(selected);
            const warnings = (batch.warnings ?? []).filter(Boolean);
            const warningText = warnings.length ? `；${warnings.join('；')}` : '';
            const skippedText = batch.skipped ? `；跳过 ${batch.skipped} 张已存在` : '';
            setNotice(`抓到 ${candidates.length} 张候选图，已按质量排序，请勾选后确认入库${skippedText}${warningText}`);
          } else if (data) {
            const warnings = (data.warnings ?? []).filter(Boolean);
            const skippedCount = data.skipped ?? 0;
            if (skippedCount) setNotice(`${skippedCount} 张图片已经在素材库里了，没有新的候选图`);
            else if (warnings.length) setError(warnings.join('；'));
          }
        };
        const confirmCollectCandidates = async () => {
          if (!project || !collectBatch || busy) return;
          const batch = collectBatch;
          const selectedCandidates = (batch.candidates ?? []).filter((candidate) => collectSelected[candidate.id]);
          if (!selectedCandidates.length) {
            setNotice('请至少勾选一张图片，再点「确认入库」');
            return;
          }
          const data = await wrap('collectcommit', {
            projectId: project.id,
            baseRevision: project.revision,
            batchId: batch.id,
            ids: selectedCandidates.map((candidate) => candidate.id),
          });
          if (data?.project) {
            const imported = data.imported ?? [];
            setProject(data.project);
            const previewsBySource = new Map(
              (batch.candidates ?? []).map((candidate) => [String(candidate.sourceUrl ?? '').toLowerCase(), collectCandidatePreviews[candidate.id]]),
            );
            setAssetPreviews((current) => {
              const next = { ...current };
              imported.forEach((asset) => {
                const preview = previewsBySource.get(String(asset.sourceUrl ?? '').toLowerCase());
                if (preview) next[asset.id] = preview;
              });
              return next;
            });
            clearCollectBatch();
            const skippedCount = data.skipped ?? 0;
            if (imported.length) {
              setNotice(`已确认入库 ${imported.length} 张素材${skippedCount ? `，跳过 ${skippedCount} 张已存在` : ''}；发布前请确认图片授权`);
            } else if (skippedCount) {
              setNotice('所选图片已经在素材库里了，没有重复导入');
            }
          }
        };
        const cancelCollectCandidates = async () => {
          if (collectBatch?.id) await discardCollectBatch(collectBatch.id);
          clearCollectBatch();
          setNotice('已取消本次抓图，候选图没有写入素材库');
        };
        const pasteWebLink = async () => {
          try {
            const text = await navigator.clipboard.readText();
            if (!String(text ?? '').trim()) {
              setNotice('剪贴板里没有内容，请先复制商品页或官网链接');
              return;
            }
            setCollectUrlInput(String(text).trim());
            const target = normalizeLinkInput(text);
            setNotice(target ? '链接已粘贴，点「按地址抓图」即可' : '剪贴板内容不像是网页链接，请检查后再试');
          } catch {
            setNotice('无法读取剪贴板，请直接在输入框里粘贴链接');
          }
        };
        const autoGrabFromInputOrClipboard = async () => {
          if (!project || busy) return;
          if (collectUrlInput.trim()) {
            await collectWebImages();
            return;
          }
          let text = '';
          try {
            text = await navigator.clipboard.readText();
          } catch {
            setError('请先复制商品页或官网链接，再点「按地址抓图」；也可以直接在输入框里粘贴链接。');
            collectUrlInputRef.current?.focus();
            return;
          }
          if (!String(text ?? '').trim()) {
            setError('剪贴板里没有内容，请先复制商品页或官网链接。');
            collectUrlInputRef.current?.focus();
            return;
          }
          const target = normalizeLinkInput(text);
          if (!target) {
            setError('剪贴板内容里没有识别到网页链接，请复制商品页或官网链接后再试。');
            collectUrlInputRef.current?.focus();
            return;
          }
          setCollectUrlInput(target);
          await collectWebImages(target);
        };
        const runCaptureCheck = async () => {
          const data = await wrap('capturecheck', {});
          if (data) setCaptureCheck(data);
        };
        const runDesktopCapture = async () => {
          if (!project || busy) return;
          let steps;
          try {
            steps = JSON.parse(captureScript);
            if (!Array.isArray(steps)) throw new Error('steps 必须是数组');
          } catch (parseError) {
            setError(`脚本不是合法的 JSON 数组：${parseError.message}`);
            return;
          }
          const data = await wrap('capturerecord', {
            projectId: project.id,
            baseRevision: project.revision,
            steps,
            durationMs: Math.max(1000, Math.min(60000, Math.round((Number(captureSeconds) || 6) * 1000))),
            windowTitle: captureWindowTitle.trim(),
            drawMouse: true,
          });
          if (data?.asset) setNotice(`桌面自动抓图完成：${data.asset.name}（${data.timeline?.length ?? 0} 步，已入库为待确认素材）`);
          else if (data) setNotice('桌面自动抓图动作已执行');
        };
        const modeBar = h(
          'div',
          { className: 'shot-card shot-asset-modes-card' },
          h(
            'div',
            { className: 'shot-card-head' },
            h('div', { className: 'shot-card-title' }, '获取素材'),
            h('div', { className: 'shot-card-sub' }, '三种方式任选其一，素材会直接参与预览和最终渲染'),
          ),
          h(
            'div',
            { className: 'shot-seg shot-asset-modes' },
            h('button', { className: assetMode === 'manual' ? 'shot-seg-on' : '', onClick: () => setAssetMode('manual') }, '① 自己抓图'),
            h('button', { className: assetMode === 'url' ? 'shot-seg-on' : '', onClick: () => setAssetMode('url') }, '② 填地址抓'),
            h('button', { className: assetMode === 'auto' ? 'shot-seg-on' : '', onClick: () => setAssetMode('auto') }, '③ 自动抓图'),
          ),
          h(
            'div',
            { className: 'shot-asset-mode-hint' },
            assetMode === 'manual'
              ? '自己截图或选本地文件：点「添加素材」上传图片/音频，或从本地文件夹批量导入；背景音频也在这里指定。'
              : assetMode === 'url'
                ? '填地址抓：粘贴商品页、官网或文章链接，系统自动打开网页抓取候选图，勾选确认后入库。'
                : '自动抓图：用 DSH 内置桌面自动化按脚本移动/点击/输入，并录下真实鼠标操作，无人值守完成界面演示。',
          ),
        );
        return h(
          'div',
          { className: 'shot-assets-view', 'data-asset-mode': assetMode },
          modeBar,
          h(
            'div',
            { className: 'shot-card shot-asset-mode-manual' },
            h(
              'div',
              { className: 'shot-card-head' },
              h('div', { className: 'shot-card-title' }, '素材管理'),
              h('div', { className: 'shot-card-sub' }, '添加 / 删除 / 来源可追溯'),
            ),
            h(
              'div',
              { className: 'shot-line', style: { color: 'var(--shot-muted)', marginBottom: 10 } },
              `当前项目已收录 ${project?.assets?.length ?? 0} 个素材。支持本地上传、链接自动抓图和文件夹批量导入；删除本地扫描素材不会动原文件。`,
            ),
            h(
              'div',
              { className: 'shot-actions' },
              h('button', { className: 'shot-btn shot-btn-primary', disabled: busy, onClick: () => assetInputRef.current?.click() }, '添加素材'),
              h('input', {
                ref: assetInputRef,
                type: 'file',
                multiple: true,
                accept: 'image/*,audio/*',
                style: { display: 'none' },
                onChange: (event) => {
                  void importFiles(event.target.files);
                  event.target.value = '';
                },
              }),
            ),
          ),
          h(
            'div',
            { className: 'shot-card shot-asset-mode-manual' },
            h(
              'div',
              { className: 'shot-card-head' },
              h('div', { className: 'shot-card-title' }, '背景音频'),
              h('div', { className: 'shot-card-sub' }, '渲染时自动使用第一段音频'),
            ),
            h(
              'div',
              { className: 'shot-line', style: { color: 'var(--shot-muted)', marginBottom: 10 } },
              '导入 MP3 / WAV / M4A，然后在下方音频素材点「设为背景音频」。多段音频会按列表顺序使用第一段。',
            ),
            h('input', {
              className: 'shot-file',
              type: 'file',
              accept: 'audio/*',
              disabled: busy,
              onChange: (event) => void importFiles(event.target.files),
            }),
          ),
          h(
            'div',
            { className: 'shot-card shot-asset-mode-url' },
            h(
              'div',
              { className: 'shot-card-head' },
              h('div', { className: 'shot-card-title' }, '填地址抓图'),
              h('div', { className: 'shot-card-sub' }, '粘贴链接，自动打开页面并抓取候选图'),
            ),
            h(
              'div',
              { className: 'shot-grab-box' },
              h(
                'div',
                { className: 'shot-field' },
                h('label', null, '商品页 / 官网链接'),
                h(
                  'div',
                  { className: 'shot-grab-row' },
                  h('input', {
                    ref: collectUrlInputRef,
                    className: 'shot-input',
                    value: collectUrlInput,
                    onChange: (event) => setCollectUrlInput(event.target.value),
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' && !busy && collectUrlInput.trim()) {
                        event.preventDefault();
                        void collectWebImages();
                      }
                    },
                    placeholder: '粘贴链接即可，例如 example.com/product（不用写 https://）',
                    disabled: busy,
                  }),
                  h('button', { className: 'shot-btn', disabled: busy, onClick: () => void pasteWebLink() }, '粘贴链接'),
                  h(
                    'button',
                    {
                      className: 'shot-btn shot-btn-primary',
                      disabled: busy,
                      onClick: () => void autoGrabFromInputOrClipboard(),
                    },
                    collectUrlInput.trim() ? '按地址抓图' : '粘贴并抓图',
                  ),
                ),
              ),
              h(
                'div',
                { className: 'shot-grab-steps' },
                h('span', { className: 'shot-grab-step' }, '1 复制商品页链接'),
                h('span', { className: 'shot-grab-step' }, '2 点「按地址抓图」'),
                h('span', { className: 'shot-grab-step' }, '3 勾选候选图后确认入库'),
              ),
              h(
                'div',
                { className: 'shot-grab-hint' },
                '支持商品页、官网、文章页和图片直链；不用写 https://，整段复制文案里的链接也能自动识别。输入框为空时，点主按钮会自动读取剪贴板里的链接并开始抓图。系统会自动调用本机 Chrome / Edge 打开网页，抓取页面图片并保存一张网页截图；抓完先按质量排序展示候选图，勾选确认后才写入素材库。未安装浏览器时只抓页面图片。抓到的图片来源可追溯，授权状态标记为「待确认」，发布前请确认。',
              ),
              collectBatch
                ? h(
                    'div',
                    { className: 'shot-candidates' },
                    h(
                      'div',
                      { className: 'shot-candidates-head' },
                      h(
                        'div',
                        null,
                        h('div', { className: 'shot-candidates-title' }, `抓取候选图（${collectCandidates.length} 张）`),
                        h(
                          'div',
                          { className: 'shot-candidates-sub' },
                          `已按清晰度、尺寸和构图排序，默认勾选推荐项；确认后才会写入素材库${collectBatch.skipped ? `（已跳过 ${collectBatch.skipped} 张已存在）` : ''}`,
                        ),
                      ),
                    ),
                    (collectBatch.warnings ?? []).filter(Boolean).length
                      ? h('div', { className: 'shot-candidates-warn' }, (collectBatch.warnings ?? []).filter(Boolean).join('；'))
                      : null,
                    h(
                      'div',
                      { className: 'shot-candidate-grid' },
                      collectCandidates.map((candidate) => {
                        const checked = Boolean(collectSelected[candidate.id]);
                        const preview = collectCandidatePreviews[candidate.id];
                        return h(
                          'label',
                          { className: `shot-candidate ${checked ? 'is-selected' : ''}`, key: candidate.id },
                          h('input', {
                            type: 'checkbox',
                            checked,
                            onChange: (event) => setCollectSelected((current) => ({ ...current, [candidate.id]: event.target.checked })),
                          }),
                          preview
                            ? h('img', { className: 'shot-candidate-thumb', src: preview, alt: '' })
                            : h('div', { className: 'shot-candidate-thumb-fallback' }, '预览加载中'),
                          h(
                            'div',
                            { className: 'shot-candidate-main' },
                            h(
                              'div',
                              { className: 'shot-candidate-title', title: candidate.name },
                              candidate.recommended ? h('span', { className: 'shot-candidate-badge' }, '推荐') : null,
                              candidate.kindLabel || '页面图片',
                            ),
                            h(
                              'div',
                              { className: 'shot-candidate-meta' },
                              `${candidate.width || '?'}×${candidate.height || '?'} · ${formatFileSize(candidate.bytes)}`,
                            ),
                            h(
                              'div',
                              { className: 'shot-candidate-url', title: candidate.sourceUrl || candidate.name },
                              shortUrlLabel(candidate.sourceUrl || candidate.name),
                            ),
                          ),
                        );
                      }),
                    ),
                    h(
                      'div',
                      { className: 'shot-candidate-foot' },
                      h('span', { className: 'shot-candidate-count' }, `已选 ${collectSelectedCount} / ${collectCandidates.length} 张`),
                      h('button', { className: 'shot-btn', disabled: busy, onClick: () => void cancelCollectCandidates() }, '取消'),
                      h(
                        'button',
                        {
                          className: 'shot-btn shot-btn-primary',
                          disabled: busy || !collectSelectedCount,
                          onClick: () => void confirmCollectCandidates(),
                        },
                        `确认入库（${collectSelectedCount}）`,
                      ),
                    ),
                  )
                : null,
            ),
          ),
          h(
            'div',
            { className: 'shot-card shot-asset-mode-auto' },
            h(
              'div',
              { className: 'shot-card-head' },
              h('div', { className: 'shot-card-title' }, '自动抓图（桌面演示）'),
              h('div', { className: 'shot-card-sub' }, '脚本自动点击 + 录真实光标，无人值守'),
            ),
            h(
              'div',
              { className: 'shot-line', style: { color: 'var(--shot-muted)', marginBottom: 10 } },
              '用 DSH 内置 Windows computer-use 按脚本自动移动/点击/输入，同时用 gdigrab 把真实鼠标指针与点击一起录成视频并入库。录到的画面含本机界面与账号信息，素材标记为「待确认」，发布前请人工复核。',
            ),
            h(
              'div',
              { className: 'shot-actions', style: { marginBottom: 10 } },
              h('button', { className: 'shot-btn', disabled: busy, onClick: () => void runCaptureCheck() }, '检测桌面抓图能力'),
              captureCheck
                ? h(
                    'span',
                    { className: 'shot-dir-chip', style: { marginTop: 0 } },
                    captureCheck.health?.uiAutomation && captureCheck.health?.sendInput
                      ? `底座就绪 · 可见窗口 ${captureCheck.windows?.length ?? 0} 个`
                      : '底座不可用',
                  )
                : null,
            ),
            captureCheck?.windows?.length
              ? h(
                  'div',
                  { className: 'shot-grab-hint', style: { marginBottom: 10 } },
                  `可见窗口：${captureCheck.windows.slice(0, 8).map((w) => w.name || '(无标题)').join('、')}`,
                )
              : null,
            h(
              'div',
              { className: 'shot-field' },
              h('label', null, '目标窗口标题（留空录整个桌面）'),
              h('input', {
                className: 'shot-input',
                value: captureWindowTitle,
                onChange: (event) => setCaptureWindowTitle(event.target.value),
                placeholder: '例如 DeepSeek Harness，留空则录制整个屏幕',
                disabled: busy,
              }),
            ),
            h(
              'div',
              { className: 'shot-field' },
              h('label', null, '录制时长（秒）'),
              h('input', {
                className: 'shot-input',
                value: captureSeconds,
                onChange: (event) => setCaptureSeconds(event.target.value),
                placeholder: '6',
                disabled: busy,
              }),
            ),
            h(
              'div',
              { className: 'shot-field' },
              h('label', null, '自动操作脚本（JSON 数组，坐标为物理像素）'),
              h('textarea', {
                className: 'shot-input',
                style: { minHeight: 120, fontFamily: 'monospace', fontSize: 11 },
                value: captureScript,
                onChange: (event) => setCaptureScript(event.target.value),
                disabled: busy,
              }),
            ),
            h(
              'div',
              { className: 'shot-actions' },
              h(
                'button',
                { className: 'shot-btn shot-btn-primary', disabled: busy || !project, onClick: () => void runDesktopCapture() },
                '按脚本自动抓图并录制',
              ),
            ),
          ),
          h(
            'div',
            { className: 'shot-card shot-asset-mode-manual' },
            h(
              'div',
              { className: 'shot-card-head' },
              h('div', { className: 'shot-card-title' }, '本地文件夹导入'),
              h('div', { className: 'shot-card-sub' }, '批量扫描图片 / 音频 / 视频'),
            ),
            h(
              'div',
              { className: 'shot-line', style: { color: 'var(--shot-muted)', marginBottom: 10 } },
              '从电脑里选择一个素材文件夹，只扫描当前文件夹，不修改原文件。',
            ),
            h(
              'div',
              { className: 'shot-field' },
              h(
                'div',
                { className: 'shot-field-head' },
                h('label', null, '本地素材文件夹'),
                h('span', { className: 'shot-field-hint' }, '通过目录选择指定'),
              ),
              h(
                'div',
                { className: 'shot-dir-chip', title: collectDir || '尚未选择目录' },
                collectDir ? `已选择目录：${collectDir}` : '尚未选择目录，请点击「选择目录」',
              ),
            ),
            h(
              'div',
              { className: 'shot-actions' },
              h('button', { className: 'shot-btn', disabled: busy, onClick: () => collectDirInputRef.current?.click() }, '选择目录'),
              h('button', {
                className: 'shot-btn',
                disabled: busy || !collectDir,
                onClick: () => {
                  setCollectDir('');
                  setNotice('已清空本地素材目录');
                },
              }, '清空'),
              h('input', {
                ref: collectDirInputRef,
                type: 'file',
                webkitdirectory: '',
                directory: '',
                style: { display: 'none' },
                onChange: (event) => {
                  pickCollectDir(event.target.files);
                  event.target.value = '';
                },
              }),
            ),
            h(
              'div',
              { className: 'shot-actions' },
              h(
                'button',
                {
                  className: 'shot-btn shot-btn-primary',
                  disabled: busy || !collectDir.trim(),
                  onClick: async () => {
                    const data = await wrap('collectlocal', { projectId: project.id, baseRevision: project.revision, dir: collectDir.trim(), max: 30 });
                    if (data?.project) {
                      setProject(data.project);
                      setNotice(`已从 ${collectDir.trim()} 导入 ${data.imported?.length ?? 0} 个素材`);
                    }
                  },
                },
                '开始扫描',
              ),
            ),
          ),
          h(
            'div',
            { className: 'shot-card' },
            h(
              'div',
              { className: 'shot-card-head' },
              h('div', { className: 'shot-card-title' }, '已收录素材'),
              h('div', { className: 'shot-card-sub' }, `${project?.assets?.length ?? 0} 个`),
            ),
            (project?.assets ?? []).length === 0
              ? h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, '还没有素材。点击上方「添加素材」开始。')
              : h(
                  'div',
                  { className: 'shot-asset-grid' },
                  project.assets.map((asset) => {
                    const isAudio = isAudioAsset(asset);
                    const isImage = isImageAsset(asset);
                    const isCurrentAudio = isAudio && asset.id === currentAudioId;
                    return h(
                      'div',
                      { className: 'shot-asset-card', key: asset.id },
                      isImage
                        ? assetPreviews[asset.id]
                          ? h('img', { className: 'shot-asset-thumb', src: assetPreviews[asset.id], alt: '' })
                          : h('div', { className: 'shot-asset-thumb-fallback' }, '加载中')
                        : h('div', { className: 'shot-asset-thumb-fallback' }, isAudio ? 'AUDIO' : 'FILE'),
                      h(
                        'div',
                        { className: 'shot-asset-card-main' },
                        h('div', { className: 'shot-asset-name', title: asset.name }, asset.name),
                        h(
                          'div',
                          { className: 'shot-asset-meta' },
                          isAudio ? (isCurrentAudio ? '当前背景音频' : '音频素材') : (isImage ? '图片素材' : '素材'),
                          ` · ${asset.source || '本地导入'} · 授权：${licenseLabel(asset.license)}`,
                        ),
                        h('div', { className: 'shot-asset-path', title: asset.path || '' }, asset.path || ''),
                        h(
                          'div',
                          { className: 'shot-asset-card-actions' },
                          isAudio && !isCurrentAudio
                            ? h('button', { className: 'shot-btn', disabled: busy, onClick: () => void useAsBackground(asset.id) }, '设为背景音频')
                            : null,
                          isImage && asset.id !== currentCoverId
                            ? h('button', { className: 'shot-btn', disabled: busy, onClick: () => void setCoverFromAsset(asset.id) }, '设为封面')
                            : isImage
                              ? h('span', { className: 'shot-line', style: { color: 'var(--shot-accent)', fontWeight: 700 } }, '当前封面')
                              : null,
                          h(
                            'button',
                            {
                              className: 'shot-btn shot-btn-danger',
                              disabled: busy,
                              title: '删除素材',
                              onClick: () => setAssetDeleteTarget(asset),
                            },
                            '删除',
                          ),
                        ),
                      ),
                    );
                  }),
                ),
          ),
        );
      };

      const qcView = () => {
        const qc = project?.qc;
        const imageAssets = (project?.assets ?? []).filter(isImageAsset);
        const coverAsset = (project?.assets ?? []).find((asset) => asset.id === project?.cover?.assetId);
        const selectedCoverId = imageAssets.some((asset) => asset.id === coverPicker) ? coverPicker : (coverAsset?.id || '');
        const coverPreviewSrc = coverAsset ? (assetPreviews[coverAsset.id] || localFileUrl(coverAsset.path)) : '';
        const outputSize = RATIO_SIZES[ratio] || RATIO_SIZES['9:16'];
        const latestRender = withDerivedPaths((project?.renders ?? []).slice(-1)[0]);
        const fileRow = (label, path) => h('div', null, `${label}：`, h(FileLink, { path, label: path || '(missing)' }));
        const statChips = h(
          'div',
          { className: 'shot-export-stat-chips' },
          h('span', { className: 'shot-export-stat-chip' }, '策略 ', h('b', null, stats.strategies)),
          h('span', { className: 'shot-export-stat-chip' }, '分镜 ', h('b', null, stats.scenes)),
          h('span', { className: 'shot-export-stat-chip' }, '素材 ', h('b', null, stats.assets)),
          h('span', { className: 'shot-export-stat-chip' }, '质检分 ', h('b', null, stats.score)),
        );

        const progressPercent = pipelineProgress ? Math.max(0, Math.min(100, Math.round(Number(pipelineProgress.percent) || 0))) : 0;
        const progressFailed = Boolean(pipelineProgress) && !pipelineProgress.running && (pipelineProgress.stage === 'error' || Boolean(pipelineProgress.error));
        const progressDone = Boolean(pipelineProgress) && !pipelineProgress.running && !progressFailed;
        const progressLabel = pipelineProgress
          ? pipelineProgress.running
            ? pipelineProgress.label || '正在生成'
            : progressFailed
              ? '生成失败'
              : '生成完成'
          : '';
        const progressPanel = pipelineProgress
          ? h(
              'div',
              { className: 'shot-render-progress' },
              h(
                'div',
                { className: 'shot-render-progress-head' },
                h('span', { className: 'shot-render-progress-label', title: progressLabel }, progressLabel),
                h('span', { className: 'shot-render-progress-num' }, `${progressPercent}%`),
              ),
              h(
                'div',
                { className: 'shot-render-progress-bar' },
                h('div', {
                  className: `shot-render-progress-fill${progressFailed ? ' fail' : progressDone ? ' done' : ''}`,
                  style: { width: `${progressPercent}%` },
                }),
              ),
              progressFailed && pipelineProgress.error
                ? h('div', { className: 'shot-render-progress-error' }, pipelineProgress.error)
                : null,
            )
          : null;

        const generateCard = h(
          'div',
          { className: 'shot-card' },
          h(
            'div',
            { className: 'shot-card-head' },
            h('div', { className: 'shot-card-title' }, '一键成片'),
            h('div', { className: 'shot-card-sub' }, `${outputSize[0]}×${outputSize[1]} · ${project?.name || '项目名称'}-${outputSize[0]}x${outputSize[1]}.mp4`),
          ),
          statChips,
          h(
            'div',
            { className: 'shot-export-controls' },
            h(
              'div',
              { className: 'shot-field' },
              h(
                'div',
                { className: 'shot-field-head' },
                h('label', null, '输出画幅'),
                h('span', { className: 'shot-field-hint' }, `${outputSize[0]}×${outputSize[1]}`),
              ),
              h(
                'div',
                { className: 'shot-seg' },
                RATIO_OPTIONS.map(([value, label]) =>
                  h('button', { key: value, className: ratio === value ? 'shot-seg-on' : '', onClick: () => setRatio(value) }, label),
                ),
              ),
            ),
            h('button', { className: 'shot-btn shot-btn-primary', disabled: busy, onClick: () => void runPipeline() }, busy ? '生成中...' : '一键成片'),
          ),
          progressPanel,
          h(
            'div',
            { className: 'shot-pipeline-steps' },
            pipelineStatus.length
              ? pipelineStatus.map((step) =>
                  h(
                    'div',
                    { className: `shot-step${step.state === 'active' ? ' active' : ''}`, key: step.name },
                    h('span', { className: `shot-step-dot ${step.state}` }),
                    h('span', null, step.name),
                    step.path ? h(FileLink, { path: step.path, className: 'shot-step-path', label: step.path }) : null,
                  ),
                )
              : h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, '点击「一键成片」后显示执行状态。'),
          ),
        );

        const coverCard = h(
          'div',
          { className: 'shot-card' },
          h(
            'div',
            { className: 'shot-card-head' },
            h('div', { className: 'shot-card-title' }, '封面与填充'),
            h('div', { className: 'shot-card-sub' }, coverAsset ? coverAsset.name : '当前使用首个镜头'),
          ),
          coverPreviewSrc
            ? h('img', { className: 'shot-cover-preview', src: coverPreviewSrc, alt: '封面预览' })
            : null,
          h(
            'div',
            { className: 'shot-form' },
            h(
              'div',
              { className: 'shot-field', style: { gridColumn: '1/-1' } },
              h('div', { className: 'shot-line' }, '封面来源'),
              h(
                'select',
                {
                  className: 'shot-input',
                  value: selectedCoverId,
                  disabled: busy || !imageAssets.length,
                  onChange: (event) => {
                    const value = event.target.value;
                    if (value) void setCoverFromAsset(value);
                    else void resetCover();
                  },
                },
                h('option', { value: '' }, '首个镜头（默认）'),
                imageAssets.map((asset) => h('option', { key: asset.id, value: asset.id }, asset.name)),
              ),
            ),
            h(
              'div',
              { className: 'shot-field', style: { gridColumn: '1/-1' } },
              h('div', { className: 'shot-line' }, '画面填充'),
              h(
                'div',
                { className: 'shot-fit-grid' },
                FIT_OPTIONS.map(([value, label, desc]) =>
                  h(
                    'button',
                    {
                      key: value,
                      className: `shot-fit-option ${(project?.renderFit || 'smart') === value ? 'on' : ''}`,
                      disabled: busy,
                      title: desc,
                      onClick: () => void setRenderFit(value),
                    },
                    h('span', { className: 'shot-fit-name' }, label),
                    h('span', { className: 'shot-fit-desc' }, desc),
                  ),
                ),
              ),
            ),
            h(
              'div',
              { className: 'shot-field', style: { gridColumn: '1/-1' } },
              h(
                'div',
                { className: 'shot-field-head' },
                h('div', { className: 'shot-line' }, '画面动效'),
                h('span', { className: 'shot-field-hint' }, '重新渲染后生效'),
              ),
              h(
                'div',
                { className: 'shot-fit-grid' },
                FX_OPTIONS.map(([value, label, desc]) =>
                  h(
                    'button',
                    {
                      key: value,
                      className: `shot-fit-option ${(project?.renderFx || 'hero') === value ? 'on' : ''}`,
                      disabled: busy,
                      title: desc,
                      onClick: () => void setRenderFx(value),
                    },
                    h('span', { className: 'shot-fit-name' }, label),
                    h('span', { className: 'shot-fit-desc' }, desc),
                  ),
                ),
              ),
            ),
          ),
          h(
            'div',
            { className: 'shot-actions' },
            h('button', { className: 'shot-btn', disabled: busy, onClick: () => coverInputRef.current?.click() }, '上传封面'),
            h('input', {
              type: 'file',
              accept: 'image/*',
              style: { display: 'none' },
              ref: coverInputRef,
              onChange: (event) => {
                const file = event.target.files?.[0];
                if (file) void uploadCover(file);
                event.target.value = '';
              },
            }),
            coverAsset ? h('button', { className: 'shot-btn', disabled: busy, onClick: () => void resetCover() }, '恢复默认') : null,
          ),
        );

        const qcCard = h(
          'div',
          { className: 'shot-card' },
          h(
            'div',
            { className: 'shot-card-head' },
            h('div', { className: 'shot-card-title' }, '自动质检'),
            h('div', { className: 'shot-card-sub' }, qc ? `评分 ${qc.score} · ${qc.ok ? '通过' : '需修改'} · ${qc.duration}s` : '尚未质检'),
          ),
          qc
            ? h(
                'div',
                { className: 'shot-issues' },
                (qc.issues ?? []).map((issue, index) =>
                  h(
                    'div',
                    { className: 'shot-issue', key: index },
                    h('span', { className: `shot-level shot-${issue.level}` }, issue.level),
                    h('span', null, issue.message),
                  ),
                ),
              )
            : h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, '还没有质检结果。'),
          h(
            'div',
            { className: 'shot-actions' },
            h(
              'button',
              {
                className: 'shot-btn',
                disabled: busy,
                onClick: async () => {
                  const data = await wrap('qc', { projectId: project.id, baseRevision: project.revision });
                  if (data?.project) setProject(data.project);
                },
              },
              '质检',
            ),
            h(
              'button',
              {
                className: 'shot-btn',
                disabled: busy,
                onClick: async () => {
                  const data = await wrap('renderplan', { projectId: project.id, baseRevision: project.revision, ratio });
                  if (data?.dir) setNotice(`已生成渲染计划：${data.dir}`);
                  if (data?.project) {
                    setProject(data.project);
                    setRatio(data.project.renderPlan?.format || ratio);
                  }
                },
              },
              '渲染计划',
            ),
            h(
              'button',
              {
                className: 'shot-btn',
                disabled: busy,
                onClick: async () => {
                  const data = await wrap('render', { projectId: project.id, baseRevision: project.revision, ratio });
                  if (data?.render?.video) setNotice(`已渲染视频与双封面：${data.render.video}`);
                  if (data?.project) setProject(data.project);
                },
              },
              '渲染 MP4',
            ),
            h(
              'button',
              {
                className: 'shot-btn shot-btn-primary',
                disabled: busy,
                onClick: async () => {
                  const data = await wrap('export', { projectId: project.id, baseRevision: project.revision });
                  if (data?.dir) setNotice(`已导出分发包：${data.dir}`);
                  if (data?.project) setProject(data.project);
                },
              },
              '分发包',
            ),
            h(
              'button',
              {
                className: 'shot-btn',
                disabled: busy || !project.renders?.length,
                title: '从最终 MP4 解码做全帧/音频技术验收，生成验收报告、分镜总览、抽帧验收图、配乐波形与 SHA256 清单',
                onClick: async () => {
                  const data = await wrap('verify', { projectId: project.id });
                  if (data?.report) {
                    setVerifyResult(data);
                    setNotice(`验收完成：${data.reportPath}`);
                  }
                },
              },
              '成片验收',
            ),
            h(
              'button',
              {
                className: 'shot-btn shot-btn-primary',
                disabled: busy || !project.renders?.length,
                title: '一键汇总成片、封面、SRT、抽帧总览、验收报告、发布文案、README 与 SHA256SUMS',
                onClick: async () => {
                  const data = await wrap('deliver', { projectId: project.id, baseRevision: project.revision });
                  if (data?.report) {
                    setVerifyResult(data);
                    setNotice(`交付包已完成：${data.dir}`);
                  }
                  if (data?.project) setProject(data.project);
                },
              },
              '一键交付',
            ),
          ),
          verifyResult?.report
            ? h(
                'div',
                { className: 'shot-pipeline-result' },
                h('div', { style: { fontWeight: 700, marginBottom: 4 } }, '成片技术验收'),
                h(
                  'div',
                  null,
                  `规格 ${verifyResult.report.probe?.width || '?'}×${verifyResult.report.probe?.height || '?'} · ${verifyResult.report.probe?.fps || 30}fps · ${verifyResult.report.probe?.duration || 0}s · 解码 ${verifyResult.report.decoded_video_frames} 帧`,
                ),
                h(
                  'div',
                  null,
                  `运动量均值 ${verifyResult.report.motion_mean} · 冻结段 ${(verifyResult.report.frozen_runs_ge_8_frames || []).length} · 首帧对封面 MAD ${verifyResult.report.first_frame_vs_cover_mad ?? '—'}`,
                ),
                h(
                  'div',
                  null,
                  `音频 RMS ${verifyResult.report.decoded_audio_rms_dbfs} dBFS · 峰值 ${verifyResult.report.decoded_audio_peak_dbfs} dBFS · 响度 ${verifyResult.report.final_ebur?.integrated_lufs ?? '—'} LUFS`,
                ),
                ...(verifyResult.files ?? []).map((name) =>
                  h('div', { key: name }, h(FileLink, { path: `${verifyResult.dir}/${name}`, label: name, className: 'shot-file-link' })),
                ),
              )
            : null,
        );

        const filesCard = h(
          'div',
          { className: 'shot-card' },
          h(
            'div',
            { className: 'shot-card-head' },
            h('div', { className: 'shot-card-title' }, '成片预览'),
            h('div', { className: 'shot-card-sub' }, '最近一次渲染 · 所有生成文件可直接打开'),
          ),
          project.renders?.length
            ? (() => {
                const latest = latestRender;
                const fileUrl = localFileUrl(latest.video);
                const videoSrc = videoPreviewUrl || fileUrl;
                const sizeMatch = String(latest.video ?? '').match(/-(\d+)x(\d+)\.mp4$/i);
                const renderWidth = Number(latest.width) || (sizeMatch ? Number(sizeMatch[1]) : 0);
                const renderHeight = Number(latest.height) || (sizeMatch ? Number(sizeMatch[2]) : 0);
                const isVertical = latest.format === '9:16' || (renderWidth && renderHeight && renderWidth < renderHeight) || (!renderWidth && ratio === '9:16');
                const showPhone = Boolean(isVertical && phonePreview);
                const activeFit = project?.renderFit || 'smart';
                const renderedFit = latest.fit || '';
                const fitPending = renderedFit !== activeFit;
                const fitName = (FIT_OPTIONS.find(([value]) => value === activeFit) || FIT_OPTIONS[0])[1];
                const renderedFitName = (FIT_OPTIONS.find(([value]) => value === renderedFit) || [null, '旧填充方式'])[1];
                const activeFx = project?.renderFx || 'hero';
                const renderedFx = latest.fx || '';
                const fxPending = renderedFx !== activeFx;
                const fxName = (FX_OPTIONS.find(([value]) => value === activeFx) || FX_OPTIONS[0])[1];
                const renderedFxName = (FX_OPTIONS.find(([value]) => value === renderedFx) || [null, '旧动效'])[1];
                const videoElement = videoSrc
                  ? h('video', {
                      className: showPhone ? '' : 'shot-video-preview',
                      controls: true,
                      playsInline: true,
                      src: videoSrc,
                      preload: 'metadata',
                      onError: () => setNotice('内嵌预览失败，请点击「用系统播放器打开」。'),
                    })
                  : h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, '正在加载成片预览…');
                return h(
                  'div',
                  { className: 'shot-export-preview-body' },
                  h(
                    'div',
                    { className: 'shot-export-preview-stage' },
                    showPhone
                      ? h('div', { className: 'shot-video-phone-stage' }, h('div', { className: 'shot-video-phone' }, videoElement))
                      : videoElement,
                    showPhone
                      ? h('div', { className: 'shot-video-phone-label' }, `手机效果 · ${renderWidth || 1440}×${renderHeight || 2560}`)
                      : null,
                  ),
                  h(
                    'div',
                    { className: 'shot-export-files-pane' },
                    fitPending || fxPending
                      ? h(
                          'div',
                          { className: 'shot-export-warn' },
                          [
                            fitPending
                              ? `当前视频是上次渲染结果（${renderedFitName}）。画面填充已设为「${fitName}」，点「一键成片」重新渲染后生效。`
                              : '',
                            fxPending
                              ? `${fitPending ? ' ' : ''}当前视频动效为「${renderedFxName}」，画面动效已设为「${fxName}」，点「一键成片」重新渲染后生效。`
                              : '',
                          ].join(''),
                        )
                      : null,
                    h(
                      'div',
                      { className: 'shot-actions' },
                      isVertical
                        ? h('button', { className: 'shot-btn', onClick: () => setPhonePreview((value) => !value) }, phonePreview ? '原始画幅' : '手机效果')
                        : null,
                      fileUrl
                        ? h('a', { className: 'shot-btn', href: fileUrl, target: '_blank', rel: 'noreferrer' }, '系统播放器')
                        : null,
                      latest.dir
                        ? h('button', { className: 'shot-btn', onClick: () => void openPath(latest.dir) }, '打开输出文件夹')
                        : null,
                    ),
                    h(
                      'div',
                      { className: 'shot-file-list' },
                      fileRow('视频', videoPreviewPath || latest.video),
                      fileRow('默认封面', latest.cover),
                      fileRow('竖版封面', latest.covers?.mobile),
                      fileRow('横版封面', latest.covers?.wide),
                      fileRow('字幕 SRT', latest.subtitles),
                    ),
                  ),
                );
              })()
            : h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, '还没有渲染记录，点击「一键成片」生成。'),
        );

        return h(
          'div',
          { className: 'shot-export-view' },
          h('div', { className: 'shot-export-main' }, filesCard),
          h('div', { className: 'shot-export-side' }, generateCard, coverCard, qcCard),
        );
      };

      const pipelineView = () => {
        const audioAssets = (project?.assets ?? []).filter(isAudioAsset);
        const templates = [
          { id: 'glass', name: '玻璃卡片', desc: '渐变字 + 半透明字幕底框，适合课程推广。' },
          { id: 'gradient', name: '渐变强调', desc: '大标题 + 强调色，适合产品海报。' },
          { id: 'progress', name: '进度线', desc: '字幕条 + 进度感，适合步骤讲解。' },
        ];
        return h(
          'div',
          { className: 'shot-pipeline' },
          h(
            'div',
            { className: 'shot-card' },
            h('div', { className: 'shot-card-head' }, h('div', { className: 'shot-card-title' }, '1. 画面模板'), h('div', { className: 'shot-card-sub' }, '可视化风格')),
            h(
              'div',
              { className: 'shot-template-grid' },
              templates.map((item) =>
                h(
                  'button',
                  {
                    key: item.id,
                    className: `shot-template ${pipelineTemplate === item.id ? 'shot-template-on' : ''}`,
                    onClick: () => setPipelineTemplate(item.id),
                  },
                  h('div', { className: 'shot-template-name' }, item.name),
                  h('div', { className: 'shot-template-desc' }, item.desc),
                ),
              ),
            ),
          ),
          h(
            'div',
            { className: 'shot-card' },
            h('div', { className: 'shot-card-head' }, h('div', { className: 'shot-card-title' }, '2. edge-tts 配音'), h('div', { className: 'shot-card-sub' }, '逐句合成 · 字幕对齐')),
            h(
              'div',
              { className: 'shot-form' },
              h(
                'div',
                { className: 'shot-field' },
                h('div', { className: 'shot-field-head' }, h('label', null, '音色')),
                h(
                  'select',
                  { className: 'shot-input', value: pipelineVoice, onChange: (event) => setPipelineVoice(event.target.value) },
                  ['zh-CN-XiaoxiaoNeural', 'zh-CN-XiaoyiNeural', 'zh-CN-YunxiNeural', 'zh-CN-YunjianNeural'].map((voice) => h('option', { key: voice, value: voice }, voice)),
                ),
              ),
              Field({ label: '语速', value: pipelineRate, onChange: setPipelineRate, placeholder: '例如：+8%' }),
              Field({ label: '音调', value: pipelinePitch, onChange: setPipelinePitch, placeholder: '例如：+2Hz，可留空' }),
              Field({ label: 'edge-tts 路径', value: pipelineEdgeTtsPath, onChange: setPipelineEdgeTtsPath, wide: true, placeholder: '留空则使用 PATH 中的 edge-tts' }),
            ),
          ),
          h(
            'div',
            { className: 'shot-card' },
            h('div', { className: 'shot-card-head' }, h('div', { className: 'shot-card-title' }, '3. 音乐床'), h('div', { className: 'shot-card-sub' }, '混音 · 淡入淡出 · 手机 -16 / 电脑 -14 LUFS')),
            h(
              'div',
              { className: 'shot-form' },
              h(
                'div',
                { className: 'shot-field' },
                h('div', { className: 'shot-field-head' }, h('label', null, '音乐床素材')),
                h(
                  'select',
                  { className: 'shot-input', value: pipelineMusicId, onChange: (event) => setPipelineMusicId(event.target.value) },
                  h('option', { value: '' }, '自动选择第一段音频'),
                  audioAssets.map((asset) => h('option', { key: asset.id, value: asset.id }, asset.name)),
                ),
              ),
              h(
                'div',
                { className: 'shot-field' },
                h('div', { className: 'shot-field-head' }, h('label', null, '音乐音量'), h('span', { className: 'shot-field-hint' }, `${Math.round(Number(pipelineVolume) * 100)}%`)),
                h('input', { type: 'range', min: '0', max: '0.6', step: '0.01', value: pipelineVolume, onChange: (event) => setPipelineVolume(Number(event.target.value)) }),
              ),
              h(
                'div',
                { className: 'shot-field' },
                h('div', { className: 'shot-field-head' }, h('label', null, '播放设备'), h('span', { className: 'shot-field-hint' }, pipelineAudioTarget === 'phone' ? '-16 LUFS' : '-14 LUFS')),
                h(
                  'div',
                  { className: 'shot-seg' },
                  h('button', { className: pipelineAudioTarget === 'phone' ? 'shot-seg-on' : '', onClick: () => setPipelineAudioTarget('phone') }, '手机'),
                  h('button', { className: pipelineAudioTarget === 'computer' ? 'shot-seg-on' : '', onClick: () => setPipelineAudioTarget('computer') }, '电脑/网页'),
                ),
              ),
              h(
                'div',
                { className: 'shot-field' },
                h('div', { className: 'shot-field-head' }, h('label', null, '整体音量'), h('span', { className: 'shot-field-hint' }, `${pipelineGainDb > 0 ? '+' : ''}${Number(pipelineGainDb).toFixed(1)} dB`)),
                h('input', { type: 'range', min: '-6', max: '6', step: '0.5', value: pipelineGainDb, onChange: (event) => setPipelineGainDb(Number(event.target.value)) }),
              ),
            ),
            h(
              'div',
              { className: 'shot-actions' },
              h('button', { className: 'shot-btn', disabled: busy, onClick: () => pipelineMusicInputRef.current?.click() }, '添加音乐床'),
              h('input', {
                ref: pipelineMusicInputRef,
                type: 'file',
                accept: 'audio/*',
                style: { display: 'none' },
                onChange: (event) => {
                  void importFiles(event.target.files);
                  event.target.value = '';
                },
              }),
            ),
          ),
          h(
            'div',
            { className: 'shot-card' },
            h('div', { className: 'shot-card-head' }, h('div', { className: 'shot-card-title' }, '4. 输出设置'), h('div', { className: 'shot-card-sub' }, '在最后一步执行生成')),
            h(
              'div',
              { className: 'shot-field' },
              h('div', { className: 'shot-field-head' }, h('label', null, '画幅')),
              h(
                'div',
                { className: 'shot-seg' },
                RATIO_OPTIONS.map(([value, label]) => h('button', { key: value, className: ratio === value ? 'shot-seg-on' : '', onClick: () => setRatio(value) }, label)),
              ),
            ),
            h('label', { className: 'shot-pipeline-check' }, h('input', { type: 'checkbox', checked: pipelineDucking, onChange: (event) => setPipelineDucking(event.target.checked) }), '旁白闪避（说话时自动压低配乐）'),
            h('label', { className: 'shot-pipeline-check' }, h('input', { type: 'checkbox', checked: pipelineSkipTts, onChange: (event) => setPipelineSkipTts(event.target.checked) }), '跳过配音（纯配乐成片）'),
            h('label', { className: 'shot-pipeline-check' }, h('input', { type: 'checkbox', checked: pipelineSkipMusic, onChange: (event) => setPipelineSkipMusic(event.target.checked) }), '跳过音乐床（仅编码）'),
            h(
              'div',
              { className: 'shot-actions' },
              h('button', { className: 'shot-btn shot-btn-primary', onClick: () => setTab('export') }, '下一步：预览导出'),
            ),
          ),
        );
      };

      const setupView = () => h('div', { className: 'shot-stack' }, briefView(), brandView());
      const views = {
        setup: setupView,
        script: scenesView,
        assets: assetsView,
        sound: pipelineView,
        export: qcView,
        studio: studioView,
        brief: briefView,
        brand: brandView,
        strategy: strategyView,
        scenes: scenesView,
        pipeline: pipelineView,
        qc: qcView,
      };
      const activeView = views[tab] ?? setupView;
      const activeStep = WIZARD.some((step) => step.key === tab)
        ? tab
        : tab === 'brand' || tab === 'brief'
          ? 'setup'
          : tab === 'scenes'
            ? 'script'
            : tab === 'pipeline'
              ? 'sound'
              : tab === 'qc'
                ? 'export'
                : null;
      const stepIndex = WIZARD.findIndex((step) => step.key === activeStep);
      const hasMedia = (project?.assets ?? []).some((asset) =>
        isImageAsset(asset) || isAudioAsset(asset) || /\.(mp4|mov|mkv|webm|m4v)$/i.test(asset.path || asset.name));

      const stepDone = {
        setup: Boolean(project?.ratio && project?.brandKit),
        script: (project?.scenes ?? []).length > 0 && (project?.scenes ?? []).some((scene) => String(scene.title || scene.subtitle || '').trim()),
        assets: hasMedia,
        sound: Boolean(pipelineResult || (project?.assets ?? []).some(isAudioAsset)),
        export: Boolean(project?.status === 'rendered' || project?.status === 'exported' || pipelineResult?.video || verifyResult),
      };
      const stepNav = (delta) => {
        const target = WIZARD[stepIndex + delta];
        if (target) setTab(target.key);
      };
      const heroView = () => {
        const meta = WIZARD_META[tab] ?? WIZARD_META.setup;
        const stepProgress = stepIndex >= 0 ? Math.round(((stepIndex + 1) / WIZARD.length) * 100) : 100;
        const generating = Boolean(busy && pipelineProgress?.running);
        const heroPercent = generating
          ? Math.max(0, Math.min(100, Math.round(Number(pipelineProgress.percent) || 0)))
          : stepProgress;
        const heroHead = generating ? `生成中 · ${pipelineProgress.label || '准备生成'}` : '流程步骤';
        const heroValue = generating ? `${heroPercent}%` : stepIndex >= 0 ? `${stepIndex + 1}/${WIZARD.length}` : '—';
        return h(
          'div',
          { className: 'shot-hero' },
          h(
            'div',
            { className: 'shot-hero-main' },
            h('div', { className: 'shot-hero-eyebrow' }, stepIndex >= 0 ? `Step ${String(stepIndex + 1).padStart(2, '0')} / ${String(WIZARD.length).padStart(2, '0')}` : 'Advanced'),
            h('div', { className: 'shot-hero-title' }, meta.title),
            h('div', { className: 'shot-hero-sub' }, meta.sub),
          ),
          h(
            'div',
            { className: 'shot-hero-progress', title: generating ? heroHead : '按向导步骤计算，不代表成片生成进度' },
            h('div', { className: 'shot-hero-progress-head' }, h('span', null, heroHead), h('span', null, heroValue)),
            h('div', { className: 'shot-hero-progress-bar' }, h('div', { className: 'shot-hero-progress-fill', style: { width: `${heroPercent}%` } })),
          ),
        );
      };

      return h(
        'div',
        { className: 'shot-root' },
        h(
          'div',
          { className: 'shot-top' },
          h(
            'div',
            { className: 'shot-brand' },
            h('span', { className: 'shot-brand-mark' }, h(ShotIcon)),
            TEXT.brand,
            h('span', { className: 'shot-sub' }, TEXT.tagline),
          ),
          h(
            'div',
            { className: 'shot-top-project' },
            h(
              'button',
              {
                className: 'shot-btn shot-project-trigger',
                title: project?.name || '选择项目',
                onClick: () => { setProjectQuery(''); setProjectMenuOpen((value) => !value); },
              },
              h('span', { className: 'shot-project-trigger-name' }, project?.name || '选择项目'),
              h('span', null, '▾'),
            ),
            projectMenuOpen
              ? h(
                  'div',
                  { className: 'shot-project-pop' },
                  projects.length > 4
                    ? h('input', {
                        className: 'shot-project-pop-search',
                        value: projectQuery,
                        onChange: (event) => setProjectQuery(event.target.value),
                        placeholder: '搜索项目名…',
                      })
                    : null,
                  projects.filter((item) => !projectQuery.trim() || String(item.name || '').toLowerCase().includes(projectQuery.trim().toLowerCase())).length
                    ? projects.filter((item) => !projectQuery.trim() || String(item.name || '').toLowerCase().includes(projectQuery.trim().toLowerCase())).map((item) =>
                        h(
                          'div',
                          { className: `shot-project-pop-row ${project?.id === item.id ? 'is-current' : ''}`, key: item.id },
                          h(
                            'button',
                            {
                              className: 'shot-project-pop-main',
                              onClick: () => void openProject(item.id),
                            },
                            h('div', { className: 'shot-project-pop-name' }, item.name),
                            h(
                              'div',
                              { className: 'shot-project-pop-meta' },
                              `r${item.revision ?? 0} · ${item.scenes ?? 0} 分镜 · ${item.assets ?? 0} 素材 · ${item.status === 'rendered' || item.status === 'exported' ? '已出片' : '草稿'}`,
                            ),
                          ),
                          h('button', { className: 'shot-project-delete', title: '删除项目', onClick: () => { setProjectMenuOpen(false); setDeleteTarget(item); } }, '×'),
                        ),
                      )
                    : h('div', { className: 'shot-line', style: { color: 'var(--shot-muted)' } }, projectQuery.trim() ? '没有匹配的项目' : '暂无项目'),
                  h(
                    'div',
                    { className: 'shot-actions' },
                    h('button', { className: 'shot-btn', onClick: () => { setProjectMenuOpen(false); setCreating(true); } }, '新建项目'),
                  ),
                )
              : null,
          ),
          h('div', { className: 'shot-grow' }),
          h(
            'button',
            {
              className: 'shot-btn',
              disabled: busy,
              onClick: async () => {
                const result = await call('paths', {});
                setNotice(result.ok ? `数据目录：${result.data.dataRoot}` : (result.message ?? '读取失败'));
              },
            },
            TEXT.paths,
          ),
          h('button', { className: 'shot-btn', disabled: busy, onClick: () => void refreshProjects() }, TEXT.refresh),
          h('button', { className: 'shot-btn shot-btn-primary', onClick: () => setCreating(true) }, TEXT.newProject),
          h(
            'button',
            {
              className: `shot-dev-toggle ${devOpen ? 'shot-dev-toggle-on' : ''}`,
              title: '开发小助手：通道诊断与重连',
              onClick: () => {
                setProjectMenuOpen(false);
                setDevOpen((current) => !current);
              },
            },
            '开发小助手',
          ),
          devOpen
            ? h(
                'div',
                { className: 'shot-dev' },
                h(
                  'div',
                  { className: 'shot-dev-head' },
                  h('span', { className: 'shot-dev-title' }, '开发小助手'),
                  h('span', { className: 'shot-grow' }),
                  h('button', { className: 'shot-btn shot-btn-ghost', onClick: () => void runDiag() }, '诊断'),
                  h(
                    'button',
                    {
                      className: 'shot-btn shot-btn-ghost',
                      disabled: busy,
                      onClick: () => {
                        readSession();
                        void refreshProjects();
                      },
                    },
                    '重连',
                  ),
                  h('button', { className: 'shot-dev-close', title: '收起', onClick: () => setDevOpen(false) }, '×'),
                ),
                h(
                  'div',
                  { className: 'shot-dev-body' },
                  h(
                    'div',
                    { className: 'shot-dev-status' },
                    h('span', { className: `shot-diag-pill ${ctx?.remote ? 'shot-diag-pill-ok' : ''}` }, `remote ${ctx?.remote ? '✓' : '✗'}`),
                    h('span', { className: `shot-diag-pill ${hasCommandChannel(ctx) ? 'shot-diag-pill-ok' : ''}` }, `commands ${hasCommandChannel(ctx) ? '✓' : '✗'}`),
                    h('span', { className: `shot-diag-pill ${sessionId ? 'shot-diag-pill-ok' : ''}` }, `session ${sessionId ? '✓' : '✗'}`),
                  ),
                  h('pre', { className: 'shot-dev-pre' }, diag || '点「诊断」看通道状态。'),
                ),
              )
            : null,
        ),
        hintDismissed
          ? h(
              'button',
              {
                className: 'shot-mode-chip',
                title: '展开出片模式说明',
                onClick: () => { setHintDismissed(false); try { window.sessionStorage.setItem('edu-shot-hint-dismissed', '0'); } catch { /* keep in memory */ } },
              },
              h('strong', null, '出片模式'),
              h('span', null, '· Agent 按本机资料出片，点此展开说明'),
            )
          : h(
              'div',
              { className: 'shot-mode-hint', title: '在 DSH 左上角模式下拉中选择出片模式' },
              h('strong', null, '出片模式'),
              h('span', null, '：想让 Agent 基于本机项目资料、真实素材与已确认卖点出片，请在 DSH 左上角模式下拉中选择「出片模式」。'),
              h(
                'button',
                {
                  className: 'shot-mode-close',
                  title: '收起提示',
                  onClick: () => { setHintDismissed(true); try { window.sessionStorage.setItem('edu-shot-hint-dismissed', '1'); } catch { /* keep in memory */ } },
                },
                '×',
              ),
            ),
        error ? h('div', { className: 'shot-error' }, error) : null,
        notice
          ? h(
              'div',
              { className: 'shot-notice' },
              h('span', null, notice),
              h('button', { className: 'shot-notice-close', title: '关闭提示', onClick: () => setNotice(null) }, '×'),
            )
          : null,
        project
          ? h(
              'div',
              { className: 'shot-body' },
              h(
                'div',
                { className: 'shot-main' },
                h(
                  'div',
                  { className: 'shot-wizard' },
                  WIZARD.flatMap((step, index) => [
                    index ? h('span', { key: `sep-${step.key}`, className: 'shot-wiz-sep' }) : null,
                    h(
                      'button',
                      {
                        key: step.key,
                        className: `shot-wiz-step ${activeStep === step.key ? 'shot-wiz-step-on' : ''} ${stepDone[step.key] && activeStep !== step.key ? 'shot-wiz-step-done' : ''}`,
                        onClick: () => setTab(step.key),
                      },
                      h('span', { className: 'shot-wiz-step-no' }, stepDone[step.key] && activeStep !== step.key ? '✓' : step.no),
                      h('span', { className: 'shot-wiz-step-label' }, step.label),
                      h('span', { className: 'shot-wiz-step-desc' }, step.desc),
                    ),
                  ]).filter(Boolean),
                  h(
                    'div',
                    { className: 'shot-wiz-extra' },
                    stepIndex >= 0
                      ? h(
                          'div',
                          { className: 'shot-wiz-nav' },
                          h('button', { className: 'shot-btn shot-btn-ghost', disabled: stepIndex <= 0, onClick: () => stepNav(-1) }, '← 上一步'),
                          h('button', {
                            className: 'shot-btn shot-btn-primary',
                            disabled: stepIndex >= WIZARD.length - 1,
                            onClick: () => stepNav(1),
                          }, '下一步 →'),
                        )
                      : null,
                    h('button', { className: `shot-btn shot-btn-ghost ${tab === 'studio' ? 'shot-wiz-step-on' : ''}`, onClick: () => setTab('studio') }, '高级工作台'),
                    h('button', { className: `shot-btn shot-btn-ghost ${tab === 'strategy' ? 'shot-wiz-step-on' : ''}`, onClick: () => setTab('strategy') }, '推广策略'),
                  ),
                ),
                h('div', { className: `shot-scroll ${tab === 'export' ? 'shot-export-scroll' : ''}` }, heroView(), activeView()),
              ),
            )
          : h(
              'div',
              { className: 'shot-empty' },
              h('div', { className: 'shot-empty-mark' }, h(ShotIcon)),
              h('div', { className: 'shot-empty-title' }, TEXT.emptyTitle),
              h('div', { className: 'shot-empty-sub' }, TEXT.emptyHint),
              h(
                'div',
                { className: 'shot-empty-chips' },
                h('span', { className: 'shot-empty-chip' }, '文案 → 镜头'),
                h('span', { className: 'shot-empty-chip' }, '截图 → 聚光灯'),
                h('span', { className: 'shot-empty-chip' }, '逐句配音'),
                h('span', { className: 'shot-empty-chip' }, '一键成片'),
              ),
              sessionId ? null : h('div', { className: 'shot-empty-sub' }, '（正在连接当前会话，打开一个对话后会自动恢复。）'),
              h(
                'div',
                { className: 'shot-empty-actions' },
                h('button', { className: 'shot-btn shot-btn-primary', onClick: () => setCreating(true) }, '新建短视频项目'),
              ),
              projects.length
                ? h(
                    'div',
                    { className: 'shot-empty-list' },
                    h('div', { className: 'shot-empty-list-head' }, `已有项目 · ${projects.length}`),
                    projects.map((item) =>
                      h(
                        'div',
                        { className: 'shot-empty-project-row', key: item.id },
                        h(
                          'button',
                          {
                            className: 'shot-empty-project',
                            onClick: () => void openProject(item.id),
                          },
                          h(
                            'div',
                            { className: 'shot-empty-project-main' },
                            h('div', { className: 'shot-empty-project-name' }, item.name),
                            h(
                              'div',
                              { className: 'shot-empty-project-meta' },
                              `r${item.revision ?? 0} · ${item.scenes ?? 0} 分镜 · ${item.assets ?? 0} 素材 · ${item.updatedAt ? new Date(item.updatedAt).toLocaleString() : ''}`,
                            ),
                          ),
                          h('span', { className: 'shot-badge' }, item.status === 'rendered' || item.status === 'exported' ? '已出片' : '未出片'),
                        ),
                        h('button', { className: 'shot-project-delete', title: '删除项目', onClick: () => setDeleteTarget(item) }, '×'),
                      ),
                    ),
                  )
                : null,
            ),
        creating
          ? h(CreateDialog, {
              value: newForm,
              onChange: setNewForm,
              onCancel: () => setCreating(false),
              onCreate: async () => {
                const theme = BRAND_THEMES.find((item) => item.id === newForm.style) || BRAND_THEMES[0];
                const data = await wrap('create', {
                  name: newForm.name || '未命名短视频项目',
                  brief: newForm.brief,
                  ratio: newForm.ratio,
                  template: newForm.template,
                  style: newForm.style,
                  brandKit: { primaryColor: theme.primary, secondaryColor: theme.secondary },
                });
                if (data?.project) {
                  setCreating(false);
                  setNewForm({ name: '', brief: { productName: '', audience: '', goal: '' }, ratio: '9:16', template: 'brand', style: 'night' });
                  await openProject(data.project.id);
                }
              },
            })
          : null,
        deleteTarget
          ? h(DeleteDialog, {
              value: deleteTarget,
              busy,
              onCancel: () => setDeleteTarget(null),
              onDelete: () => void deleteProject(),
            })
          : null,
        assetDeleteTarget
          ? h(AssetDeleteDialog, {
              value: assetDeleteTarget,
              busy,
              onCancel: () => setAssetDeleteTarget(null),
              onDelete: () => void deleteAsset(),
            })
          : null,
      );
    }

    return {
      inject: ['slots', 'uiSession', 'remote', 'remote.commands', 'remote.workspaceFiles'],
      apply(ctx) {
        ctx.effect(
          () => ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, () => h(PanelBoundary, null, h(Workbench, { ctx })))),
          'edu-shot: main panel',
        );
        ctx.effect(
          () =>
            ctx.slots.inject('sidebar.panellist', () =>
              ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 21, label: () => TEXT.brand }, ShotIcon),
            ),
          'edu-shot: sidebar entry',
        );
      },
    };
  }

  return { factory };
})();

window.__ModuleLoader__.load({
  id: 'dsh-edu-video',
  factory(require) {
    return window.SHOTClient.factory(require);
  },
});
