# 短视频工坊数据格式

## 1. 数据目录

默认位置：

```text
~/Documents/EDU出片工坊/
  index.json
  plugin-status.json
  projects/
    <projectId>.json
  assets/
    <projectId>/
  exports/
    <projectId>/
      plan/
      pack-<timestamp>/
  cache/
  trash/
```

## 2. 项目格式

```json
{
  "schema": "edu-shot-project/v1",
  "id": "s-xxxxxxxx",
  "name": "招生短片",
  "revision": 1,
  "status": "draft",
  "createdAt": "2026-12-20T00:00:00.000Z",
  "updatedAt": "2026-12-20T00:00:00.000Z",
  "brief": {
    "productName": "短视频工坊",
    "audience": "教师、课程团队",
    "goal": "产品推广",
    "tone": "专业但亲和",
    "coreValue": "把资料变成可传播内容",
    "features": ["痛点提炼", "脚本分镜"],
    "proof": ["README.md", "真实界面截图"],
    "forbidden": ["包过", "100%有效"],
    "note": ""
  },
  "brandKit": {
    "logo": "",
    "primaryColor": "#6d5bd0",
    "secondaryColor": "#2f6feb",
    "font": "",
    "fontFamily": "Microsoft YaHei",
    "titleFontSize": 56,
    "subtitleFontSize": 48,
    "textColor": "#ffffff",
    "watermark": "",
    "outro": "短视频工坊",
    "cta": ""
  },
  "strategies": [],
  "scenes": [],
  "assets": [],
  "qc": null,
  "renders": [],
  "exports": []
}
```

## 3. 分镜格式

```json
{
  "id": "sc-xxxxxxxx",
  "title": "痛点开场",
  "visual": "screen:home",
  "voice": "课程资料散落各处，推广又不会写？",
  "subtitle": "课程资料散落各处，推广又不会写？",
  "duration": 5,
  "transition": "fade",
  "sourceRefs": []
}
```

## 4. 渲染计划格式

```json
{
  "schema": "edu-shot-render-plan/v1",
  "projectId": "s-xxxxxxxx",
  "projectName": "招生短片",
  "format": "9:16",
  "canvas": { "width": 1080, "height": 1920, "fps": 30 },
  "audio": { "mode": "source", "loudnessTarget": -14 },
  "style": {
    "safeArea": 120,
    "subtitleMaxChars": 18,
    "background": "#0f172a",
    "accent": "#6d5bd0"
  },
  "scenes": [],
  "subtitles": { "file": "subtitles.srt" },
  "outputs": ["video.mp4", "cover.png", "cover-9x16.png", "cover-16x9.png", "copy.md"]
}
```

## 5. revision 约定

- 新建项目：`revision = 1`。
- 任何写入都必须带当前 `baseRevision`。
- 写入成功后 `revision += 1`。
- 若 `baseRevision` 不等于磁盘当前值，返回 `revision-conflict`。
- 冲突时必须重新 `get`，不要盲目重试。

## 6. 安全边界

- 素材路径只在项目数据目录内使用。
- 导出包中的素材为副本，不修改原文件。
- 当前版本不执行视频编码，只生成渲染计划。
- 后续接入 ffmpeg / Remotion 时应读取 `render-plan.json`，不要绕过项目数据模型。
