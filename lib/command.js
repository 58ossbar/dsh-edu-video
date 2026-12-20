import { runShotAction } from './actions.js';

const badCommand = (message) => Object.assign(new Error(message), { code: 'bad-command' });

export function parseShotLine(line) {
  const text = String(line ?? '').trim();
  const rest = text.replace(/^\/?shot\b/i, '').trim();
  if (!rest) throw badCommand('missing action');
  const split = rest.search(/\s/);
  const action = split === -1 ? rest : rest.slice(0, split);
  const rawPayload = split === -1 ? '' : rest.slice(split + 1).trim();
  let payload = {};
  if (rawPayload) {
    try {
      payload = JSON.parse(rawPayload);
    } catch (error) {
      throw badCommand(`payload is not JSON: ${error.message}`);
    }
  }
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw badCommand('payload must be a JSON object');
  }
  return { action, payload };
}

export async function runShotLine(service, line) {
  let parsed;
  try {
    parsed = parseShotLine(line);
  } catch (error) {
    return { kind: 'error', text: JSON.stringify({ ok: false, code: error.code ?? 'bad-command', message: error.message }) };
  }
  const result = await runShotAction(service, parsed.action, parsed.payload);
  return { kind: result?.ok ? 'success' : 'error', text: JSON.stringify(result) };
}

function normalizeInput(input) {
  if (typeof input === 'string') return input;
  if (input && typeof input === 'object') {
    return input.rawInput ?? input.input ?? input.line ?? input.text ?? '';
  }
  return '';
}

export function createShotCommand({ service, description }) {
  return {
    name: 'shot',
    description: description ?? '短视频工坊：创建短视频项目、生成策略分镜、质检并导出分发包。',
    input: { hint: '<action> <json>' },
    handler: async (input) => runShotLine(service, normalizeInput(input)),
  };
}
