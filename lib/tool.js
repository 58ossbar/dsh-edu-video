import { SHOT_ACTIONS, runShotAction } from './actions.js';

export const SHOT_TOOL_NAME = 'shot_workbench';

export const SHOT_TOOL_DESCRIPTION = [
  '短视频工坊：读写本机短视频项目、产品 Brief、真实素材、推广策略、分镜、质检、渲染计划与分发包。',
  '用法：先用 action=paths 看数据目录，action=list 看项目列表，action=get 取项目与 revision。',
  '任何写入都必须带 baseRevision —— 用你刚 get 到的 project.revision；遇到 revision-conflict 先重新 get，不要盲目重试。',
  `action 取值：${SHOT_ACTIONS.join('|')}。`,
  'create 传 { name, brief }；update 传 { projectId, baseRevision, patch }，patch.brief 会按字段合并，patch.cover 可设置 { assetId, assetPath } 或 null。',
  'draft 传 { projectId, baseRevision, renderer? }，生成五套推广策略与分镜草稿，不直接发布。',
  'assetsimport 传 { projectId, baseRevision, files:[{ name, base64, mime?, source?, sourceUrl?, license? }] }。',
  'collectlocal 传 { projectId, baseRevision, dir, max? }，只扫描用户指定目录中的图片/音频/视频，不递归、不联网。',
  'collecturl 传 { projectId, baseRevision, url, maxImages?, screenshot? }，可自动补全 https://、从复制的整段文字里识别链接，并抓取公开网页主图、img / lazy 图片或图片直链，最多 8 张；静态 HTML 无图时用本机 Chrome / Edge 渲染 DOM 后再提取，并保存一张网页截图；记录来源 URL，授权标记为 needs-review，不绕过登录、验证码或付费墙。需要先让用户确认候选图时，用 collectpreview 暂存并按质量排序，collectcandidatepreview 取缩略图，collectcommit 传 ids 勾选入库，collectdiscard 丢弃。',
  'qc 传 { projectId, baseRevision }；renderplan 可传 { projectId, baseRevision, ratio:"9:16"|"16:9"|"1:1" }；render 可传 { projectId, baseRevision, ratio?, ffmpegPath?, fontFile? }；renderpreview 传 { projectId, index? }；export 传 { projectId, baseRevision }。',
  '原则：卖点必须有证据，禁止编造数量与效果；素材来源必须可追溯；不执行无确认发布。',
].join(' ');

export function createShotTool({ service }) {
  return {
    name: SHOT_TOOL_NAME,
    description: SHOT_TOOL_DESCRIPTION,
    parameters: {
      action: {
        type: 'string',
        required: true,
        description: '要执行的动作，见工具描述中的 action 列表。',
      },
      payload: {
        type: 'object',
        additionalProperties: true,
        description: '动作参数，例如 {"projectId":"s-xxx","baseRevision":1}。',
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (args) => runShotAction(service, args?.action, args?.payload ?? {}),
  };
}
