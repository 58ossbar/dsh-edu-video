export const SHOT_ACTIONS = [
  'paths',
  'openpath',
  'list',
  'get',
  'create',
  'update',
  'delete',
  'draft',
  'assetsimport',
  'assetsdelete',
  'assetpreview',
  'collectlocal',
  'collecturl',
  'collectpreview',
  'collectcandidatepreview',
  'collectcommit',
  'collectdiscard',
  'qc',
  'renderplan',
  'render',
  'renderpreview',
  'tts',
  'composeaudio',
  'pipelinerender',
  'pipelineprogress',
  'export',
  'verify',
  'deliver',
  'capturecheck',
  'capturerecord',
  'status',
];

function fail(code, message, extra = {}) {
  return { ok: false, code, message, ...extra };
}

export async function runShotAction(service, action, payload = {}) {
  if (typeof action !== 'string' || !SHOT_ACTIONS.includes(action)) {
    return fail('unknown-action', `unknown action: ${action ?? '(empty)'}`);
  }
  try {
    const data = await service[action](payload);
    return { ok: true, action, data };
  } catch (error) {
    return fail(error.code ?? 'action-failed', error.message ?? String(error), {
      action,
      current: error.current ?? null,
    });
  }
}
