import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

export const VERIFIED_FFMPEG = 'C:/Users/sdgs2026/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin/ffmpeg.exe';

function runCommand(executable, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stdout?.on('data', () => {});
    child.stderr?.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(stderr);
      else reject(Object.assign(new Error(`command exited with ${code}: ${stderr.slice(-1200)}`), { code: 'command-failed', stderr }));
    });
  });
}

function capture(executable, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(executable, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stdout?.on('data', () => {});
    child.stderr?.on('data', (chunk) => { stderr += chunk; });
    child.on('error', () => resolve(''));
    child.on('close', () => resolve(stderr));
  });
}

async function canRun(executable, args) {
  if (!executable || typeof executable !== 'string') return false;
  return new Promise((resolve) => {
    const child = spawn(executable, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    child.on('error', () => resolve(false));
    child.on('close', (code) => resolve(code === 0));
  });
}

export async function resolveEdgeTts(preferred) {
  const candidates = [preferred, process.env.EDGE_TTS_PATH, 'edge-tts'].filter(Boolean);
  for (const candidate of candidates) {
    if (await canRun(candidate, ['--help'])) return { kind: 'cli', command: candidate, prefix: [] };
  }
  for (const python of ['python', 'py']) {
    if (await canRun(python, ['-m', 'edge_tts', '--help'])) {
      return { kind: 'python', command: python, prefix: ['-m', 'edge_tts'] };
    }
  }
  return null;
}

export function buildTtsArgs({ voice, rate, pitch, text, output }) {
  const pitchValue = String(pitch ?? '').trim();
  return [
    '--voice', String(voice || 'zh-CN-XiaoxiaoNeural'),
    '--rate', String(rate || '+0%'),
    ...(pitchValue ? ['--pitch', pitchValue] : []),
    '--text', String(text || ''),
    '--write-media', output,
  ];
}

export async function mediaDuration(executable, file, cwd) {
  const stderr = await capture(executable, ['-i', file], cwd);
  const match = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

export async function generateTts({ scenes = [], outputDir, voice, rate, pitch, edgeTtsPath, ffmpegPath, onProgress }) {
  const tts = await resolveEdgeTts(edgeTtsPath);
  if (!tts) {
    const error = new Error('未找到 edge-tts。请安装 edge-tts，或在流水线设置里填写 edge-tts 路径。');
    error.code = 'edge-tts-not-found';
    throw error;
  }
  await fs.mkdir(outputDir, { recursive: true });
  const files = [];
  for (let index = 0; index < scenes.length; index += 1) {
    const scene = scenes[index];
    const text = String(scene.voice || scene.subtitle || scene.title || '').trim();
    if (!text) continue;
    const output = path.join(outputDir, `voice-${String(index + 1).padStart(2, '0')}.mp3`);
    const args = [...tts.prefix, ...buildTtsArgs({ voice, rate, pitch, text, output })];
    await runCommand(tts.command, args, outputDir);
    const duration = await mediaDuration(ffmpegPath || VERIFIED_FFMPEG, output, outputDir);
    files.push({ sceneId: scene.id, path: output, text, duration });
    if (typeof onProgress === 'function') {
      try {
        onProgress({ index: index + 1, total: Math.max(1, scenes.length), sceneId: scene.id });
      } catch {
        // Progress callbacks must never interrupt TTS generation.
      }
    }
  }
  if (!files.length) {
    const error = new Error('没有可配音的文本，请先填写分镜口播或字幕。');
    error.code = 'tts-no-text';
    throw error;
  }
  return files;
}

export async function concatVoiceFiles({ files, listFile, output, cwd, ffmpegPath }) {
  const list = files.map((file) => `file '${String(file.path).replace(/\\/g, '/').replace(/'/g, "\\'")}'`).join('\n');
  await fs.writeFile(listFile, `${list}\n`, 'utf8');
  await runCommand(ffmpegPath || VERIFIED_FFMPEG, ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', output], cwd);
  return output;
}

export function buildAudioMixArgs({ voicePath, musicPath, volume, fadeIn, fadeOut, fadeOutAt, ducking, loudnessTarget, output }) {
  const safeVolume = Math.max(0, Math.min(1, Number(volume) || 0.18));
  const safeFadeIn = Math.max(0, Number(fadeIn) || 0);
  const safeFadeOut = Math.max(0, Number(fadeOut) || 0);
  const target = Math.max(-24, Math.min(-9, Number(loudnessTarget) || -14));
  const filters = [`volume=${safeVolume}`, `afade=t=in:st=0:d=${safeFadeIn}`];
  if (safeFadeOut > 0) filters.push(`afade=t=out:st=${Math.max(0, Number(fadeOutAt) || 0)}:d=${safeFadeOut}`);
  const filterComplex = ducking
    ? `[0:a]asplit=2[voice][sc];[1:a]${filters.join(',')}[bed];[bed][sc]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=350[ducked];[voice][ducked]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=${target}:TP=-1.5:LRA=11[a]`
    : `[1:a]${filters.join(',')}[bed];[0:a][bed]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=${target}:TP=-1.5:LRA=11[a]`;
  return [
    '-y',
    '-i', voicePath,
    '-stream_loop', '-1',
    '-i', musicPath,
    '-filter_complex', filterComplex,
    '-map', '[a]',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-ac', '2',
    output,
  ];
}

export async function composeAudio({ files, musicPath, volume, fadeIn, fadeOut, ducking, loudnessTarget, outputDir, ffmpegPath }) {
  if (!files?.length) {
    const error = new Error('还没有配音文件，请先生成配音或选择已有音轨。');
    error.code = 'tts-missing';
    throw error;
  }
  if (!musicPath) {
    const error = new Error('还没有选择音乐床，请先添加或选择一段音频素材。');
    error.code = 'music-bed-missing';
    throw error;
  }
  await fs.mkdir(outputDir, { recursive: true });
  const listFile = path.join(outputDir, 'voice-list.txt');
  const voicePath = path.join(outputDir, 'voice-concat.mp3');
  await concatVoiceFiles({ files, listFile, output: voicePath, cwd: outputDir, ffmpegPath });
  const totalDuration = files.reduce((sum, file) => sum + Number(file.duration || 0), 0);
  const output = path.join(outputDir, 'audio-mix.m4a');
  const args = buildAudioMixArgs({
    voicePath,
    musicPath,
    volume,
    fadeIn,
    fadeOut,
    ducking,
    loudnessTarget,
    fadeOutAt: totalDuration ? Math.max(0, totalDuration - (Number(fadeOut) || 0)) : 0,
    output,
  });
  const executable = ffmpegPath || VERIFIED_FFMPEG;
  await runCommand(executable, args, outputDir);
  return { audio: output, voice: voicePath, duration: totalDuration };
}
