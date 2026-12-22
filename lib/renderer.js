import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { buildSubtitles, normalizeRenderFx } from './model.js';
import { VERIFIED_FFMPEG } from './pipeline.js';

const FONT_FILE_MAP = {
  'Microsoft YaHei': 'C:/Windows/Fonts/msyh.ttc',
  'SimHei': 'C:/Windows/Fonts/simhei.ttf',
  'SimSun': 'C:/Windows/Fonts/simsun.ttc',
  'Georgia': 'C:/Windows/Fonts/georgia.ttf',
  'Arial': 'C:/Windows/Fonts/arial.ttf',
};

function which(executable) {
  return new Promise((resolve) => {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    const child = spawn(cmd, [executable], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout?.on('data', (chunk) => { out += chunk; });
    child.on('error', () => resolve(null));
    child.on('close', (code) => {
      const first = out.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
      resolve(code === 0 && first ? first : null);
    });
  });
}

async function canRun(candidate) {
  if (!candidate || typeof candidate !== 'string') return false;
  return new Promise((resolve) => {
    const child = spawn(candidate, ['-version'], { stdio: ['ignore', 'pipe', 'pipe'] });
    child.on('error', () => resolve(false));
    child.on('close', (code) => resolve(code === 0));
  });
}

export async function resolveFfmpeg(preferred) {
  const candidates = [preferred, process.env.DSH_EDU_SHOT_FFMPEG, VERIFIED_FFMPEG, 'ffmpeg'];
  try {
    const mod = await import('ffmpeg-static');
    const value = mod?.default ?? mod?.path ?? mod;
    if (typeof value === 'string') candidates.push(value);
  } catch {
    // ffmpeg-static is optional.
  }
  const found = await which('ffmpeg');
  if (found) candidates.push(found);
  for (const candidate of candidates) {
    if (await canRun(candidate)) return candidate;
  }
  return null;
}

function runCommand(executable, args, cwd, onTime) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    let stdout = '';
    child.stdout?.on('data', (chunk) => {
      if (typeof onTime !== 'function') return;
      stdout += chunk.toString();
      const lines = stdout.split(/\r?\n/);
      stdout = lines.pop() ?? '';
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const micro = /^out_time_us=(\d+)/.exec(line);
        if (micro) {
          onTime(Number(micro[1]) / 1000000);
          continue;
        }
        const clock = /^out_time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line);
        if (clock) onTime(Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]));
      }
    });
    child.stderr?.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve({ code, stderr });
      else reject(Object.assign(new Error(`ffmpeg exited with ${code}: ${stderr.slice(-1200)}`), { code: 'ffmpeg-failed', stderr }));
    });
  });
}

function withProgressArgs(args) {
  if (!Array.isArray(args) || !args.length) return args;
  return [...args.slice(0, -1), '-progress', 'pipe:1', '-nostats', args[args.length - 1]];
}

function escapeFilterText(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/:/g, '\\:')
    .replace(/%/g, '\\%')
    .replace(/\r?\n/g, ' ')
    .slice(0, 160);
}

function escapeFilterPath(file) {
  return String(file).replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

function safeFileBase(value) {
  return String(value ?? '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '-')
    .replace(/[^\w\u4e00-\u9fa5-]/g, '')
    .trim()
    .slice(0, 60) || 'video';
}

function filterColor(value, fallback = '0x0f172a') {
  const raw = String(value ?? '').trim();
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.replace('#', '0x');
  return raw || fallback;
}

function parseColor(value, fallback = [15, 23, 42]) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(value ?? ''));
  if (!match) return fallback;
  const int = parseInt(match[1], 16);
  return [(int >> 16) & 255, (int >> 8) & 255, int & 255];
}

function hexColor(value, fallback = '#0f172a') {
  const raw = String(value ?? '').trim();
  return /^#[0-9a-f]{6}$/i.test(raw) ? raw.toLowerCase() : fallback;
}

function rgbHex([r, g, b]) {
  return `#${[r, g, b].map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('')}`;
}

function mixHex(from, to, amount = 0.5) {
  const a = parseColor(hexColor(from));
  const b = parseColor(hexColor(to));
  const t = Math.max(0, Math.min(1, Number(amount) || 0));
  return rgbHex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
}

function ffColor(value, fallback = '#0f172a') {
  return `0x${hexColor(value, fallback).slice(1)}`;
}

function fitFontSize(text, maxWidth, preferred, minSize, maxSize) {
  const count = Math.max(1, Array.from(String(text ?? '')).length);
  const fitted = Math.floor(Number(maxWidth) / (count * 1.04));
  return Math.max(minSize, Math.min(maxSize, Math.round(preferred), fitted));
}

function visualCharUnits(char) {
  return /[\u0000-\u007f]/.test(char) ? 0.55 : 1;
}

/** 按可用宽度把长字幕折成多行，避免单行 drawtext 超出画布被裁成一半。 */
function wrapSubtitleLines(text, maxUnits) {
  const limit = Math.max(6, Number(maxUnits) || 24);
  const lines = [];
  let current = '';
  let units = 0;
  for (const ch of Array.from(String(text ?? '').trim())) {
    if (ch === '\n') {
      if (current) lines.push(current);
      current = '';
      units = 0;
      continue;
    }
    const w = visualCharUnits(ch);
    if (units + w > limit && current) {
      lines.push(current);
      current = '';
      units = 0;
    }
    current += ch;
    units += w;
  }
  if (current) lines.push(current);
  return lines.slice(0, 4);
}

function buildWrappedSubtitleDraws({ text, fontSize, fontPrefix, color, borderW, maxWidth, bottomMargin, shadowY, animated, rise, delay, dur }) {
  const lines = wrapSubtitleLines(text, Math.max(6, Math.floor((maxWidth * 0.96) / fontSize)));
  const lineHeight = Math.round(fontSize * 1.32);
  const base = Math.max(24, Math.round(bottomMargin));
  return lines.map((line, index) => {
    const lineOffset = (lines.length - 1 - index) * lineHeight;
    const staticY = `h-${base + lineOffset}-text_h`;
    const common = `drawtext=${fontPrefix}text='${escapeFilterText(line)}':fontsize=${fontSize}:fontcolor=${color}:borderw=${borderW}:bordercolor=black@0.9:x=(w-text_w)/2`;
    const tail = `:shadowcolor=black@0.5:shadowx=0:shadowy=${shadowY}`;
    if (!animated) return `${common}:y='${staticY}'${tail}`;
    const y = `${staticY}+${rise}*(1-min(max(t-${delay},0)/${dur},1))`;
    return `${common}:y='${y}':alpha='if(lt(t,${delay}),0,min(1,(t-${delay})/${dur}))'${tail}`;
  }).join(',');
}

function computeFxLayout({ width, height, subtitle, subtitleFontSize, imageRatio }) {
  const W = width;
  const H = height;
  const aspect = W / H;
  const mode = aspect < 0.83 ? 'portrait' : aspect > 1.25 ? 'wide' : 'square';
  const subText = String(subtitle ?? '').trim();
  const subBase = Number(subtitleFontSize) || 48;
  const safeRatio =
    imageRatio !== null && Number.isFinite(imageRatio) && imageRatio > 0.2
      ? Math.max(0.35, Math.min(3.2, imageRatio))
      : aspect;
  let marginX;
  let cardTop;
  let cardBottom;
  let subtitleBottomMargin;
  let preferredSubtitle;
  let maxSubtitle;
  let minSubtitle;
  if (mode === 'portrait') {
    marginX = Math.round(W * 0.055);
    cardTop = Math.round(H * 0.055);
    cardBottom = Math.round(H * 0.845);
    subtitleBottomMargin = Math.round(H * 0.058);
    preferredSubtitle = Math.max(44, Math.round(subBase * 1.15));
    maxSubtitle = 64;
    minSubtitle = 28;
  } else if (mode === 'wide') {
    marginX = Math.round(W * 0.075);
    cardTop = Math.round(H * 0.05);
    cardBottom = Math.round(H * 0.82);
    subtitleBottomMargin = Math.round(H * 0.055);
    preferredSubtitle = Math.max(34, Math.round(subBase * 0.95));
    maxSubtitle = 48;
    minSubtitle = 22;
  } else {
    marginX = Math.round(W * 0.065);
    cardTop = Math.round(H * 0.05);
    cardBottom = Math.round(H * 0.825);
    subtitleBottomMargin = Math.round(H * 0.055);
    preferredSubtitle = Math.max(36, Math.round(subBase * 0.98));
    maxSubtitle = 52;
    minSubtitle = 24;
  }
  const maxW = Math.max(64, W - marginX * 2);
  const maxH = Math.max(64, cardBottom - cardTop);
  let cw = maxW;
  let ch = cw / safeRatio;
  if (ch > maxH) {
    ch = maxH;
    cw = ch * safeRatio;
  }
  const card = {
    x: Math.round((W - cw) / 2),
    y: Math.round(cardTop + (maxH - ch) / 2),
    w: Math.max(2, Math.round(cw)),
    h: Math.max(2, Math.round(ch)),
  };
  const subtitleSize = fitFontSize(subText, maxW, preferredSubtitle, minSubtitle, maxSubtitle);
  return { mode, marginX, card, subtitleSize, subtitleBottomMargin, maxWidth: maxW };
}

function buildAuroraFilter({ width, height, duration, fps, background, accent, fx }) {
  const primary = hexColor(background, '#0f172a');
  const accentHex = hexColor(accent, '#2f6feb');
  const base = mixHex('#030712', primary, 0.22);
  const glow = mixHex('#081a36', accentHex, 0.46);
  const teal = mixHex('#041a24', '#22d3ee', 0.34);
  const deep = mixHex('#0b1030', primary, 0.5);
  const speed = fx === 'kinetic' ? 0.08 : 0.032;
  const type = fx === 'kinetic' ? 2 : 1;
  return `gradients=s=${width}x${height}:r=${fps}:d=${duration}:c0=${ffColor(base)}:c1=${ffColor(glow)}:c2=${ffColor(teal)}:c3=${ffColor(deep)}:n=4:speed=${speed}:type=${type},format=rgba,vignette=PI/4.5,eq=brightness=-0.04[bgv]`;
}

function buildFxCardChains({ card, frames, fps, accent, fx, videoInput = false }) {
  const cw = card.w;
  const ch = card.h;
  const fast = fx === 'kinetic';
  const oversample = fast ? 1.22 : 1.16;
  const sw = Math.max(64, Math.round(cw * oversample));
  const sh = Math.max(64, Math.round(ch * oversample));
  const borderColor = ffColor(mixHex(accent, '#ffffff', 0.55), '#9cc2ff');
  const border = `drawbox=x=0:y=0:w=iw:h=ih:color=${borderColor}@0.82:t=${Math.max(2, Math.round(cw * 0.0022))}`;
  if (videoInput) {
    return [
      `[0:v]scale=${cw}:${ch}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${cw}:${ch}:(ow-iw)/2:(oh-ih)/2:color=0x0f172a,fps=${fps},format=rgba,${border}[card]`,
    ];
  }
  const zoompan = `zoompan=z='${fast ? '1.035' : '1.015'}+${fast ? 0.1 : 0.05}*on/${Math.max(1, frames)}':x='(iw-iw/zoom)/2+${fast ? 16 : 8}*sin(on/${fast ? 42 : 72})':y='(ih-ih/zoom)/2+${fast ? 10 : 6}*cos(on/${fast ? 52 : 86})':d=${frames}:s=${cw}x${ch}:fps=${fps}`;
  return [
    `[0:v]scale=${sw}:${sh}:force_original_aspect_ratio=increase:flags=lanczos,crop=${sw}:${sh},${zoompan},format=rgba,${border}[card]`,
  ];
}

function buildTvSubtitleDraw({ layout, subtitleText, textColor, fontPrefix, height, animated, fx }) {
  const color = hexColor(textColor, '#ffffff');
  const borderW = Math.max(2, Math.round(height * 0.0012));
  const shadowY = Math.max(2, Math.round(height * 0.0018));
  const fast = fx === 'kinetic';
  return buildWrappedSubtitleDraws({
    text: subtitleText,
    fontSize: layout.subtitleSize,
    fontPrefix,
    color,
    borderW,
    maxWidth: layout.maxWidth || height * 0.9,
    bottomMargin: layout.subtitleBottomMargin,
    shadowY,
    animated,
    rise: Math.max(8, Math.round(layout.subtitleSize * 0.35)),
    delay: fast ? 0.08 : 0.16,
    dur: fast ? 0.22 : 0.32,
  });
}

function buildFxDraws({ layout, duration, fx, height, subtitleText, textColor, fontPrefix }) {
  const D = Math.max(0.5, Number(duration) || 1);
  const fast = fx === 'kinetic';
  const draws = [];
  if (subtitleText) {
    draws.push(buildTvSubtitleDraw({ layout, subtitleText, textColor, fontPrefix, height, animated: true, fx }));
  }
  const fadeIn = Math.min(D * 0.22, fast ? 0.16 : 0.28);
  const fadeOut = Math.min(D * 0.2, fast ? 0.14 : 0.24);
  const fadeOutStart = Math.max(0, D - fadeOut);
  draws.push(`fade=t=in:st=0:d=${Number(fadeIn.toFixed(3))}`);
  draws.push(`fade=t=out:st=${Number(fadeOutStart.toFixed(3))}:d=${Number(fadeOut.toFixed(3))}`);
  draws.push('format=yuv420p');
  return draws;
}

function buildFxFilter({ width, height, duration, fps, fx, background, accent, draws, card, frames, videoInput = false }) {
  const chains = [];
  const fast = fx === 'kinetic';
  chains.push(buildAuroraFilter({ width, height, duration, fps, background, accent, fx }));
  chains.push(...buildFxCardChains({ card, frames, fps, accent, fx, videoInput }));
  chains.push('[card]split=2[cardglow][cardmain]');
  const gw = Math.max(8, Math.round(card.w / 4));
  const gh = Math.max(8, Math.round(card.h / 4));
  chains.push(`[cardglow]scale=${gw}:${gh},gblur=sigma=10,scale=${card.w}:${card.h},colorchannelmixer=aa=${fast ? 0.5 : 0.36}[cardglow2]`);
  const floatX = Math.max(3, Math.round(width * 0.004));
  const floatY = Math.max(4, Math.round(height * 0.004));
  const enter = Math.max(18, Math.round(height * 0.022));
  const enterDur = fast ? 0.45 : 0.7;
  const xExpr = `${card.x}+${floatX}*sin(t*0.8)`;
  const yExpr = `${card.y}+${enter}*(1-min(t/${enterDur},1))+${floatY}*sin(t*1.0)`;
  const glowYExpr = `${card.y + Math.max(10, Math.round(height * 0.006))}+${enter}*(1-min(t/${enterDur},1))+${floatY}*sin(t*1.0)`;
  chains.push(`[bgv][cardglow2]overlay=x='${xExpr}':y='${glowYExpr}'[bgsh]`);
  chains.push(`[bgsh][cardmain]overlay=x='${xExpr}':y='${yExpr}'[withcard]`);
  chains.push(`[withcard]${draws.join(',')}[v]`);
  return { complex: true, filter: chains.join(';') };
}

export function makeSolidBmp(color = '#0f172a', size = 16) {
  const [r, g, b] = parseColor(color);
  const rowSize = Math.ceil((size * 3) / 4) * 4;
  const pixelSize = rowSize * size;
  const buffer = Buffer.alloc(14 + 40 + pixelSize);
  buffer.write('BM', 0, 'ascii');
  buffer.writeUInt32LE(14 + 40 + pixelSize, 2);
  buffer.writeUInt32LE(14 + 40, 10);
  buffer.writeUInt32LE(40, 14);
  buffer.writeInt32LE(size, 18);
  buffer.writeInt32LE(size, 22);
  buffer.writeUInt16LE(1, 26);
  buffer.writeUInt16LE(24, 28);
  buffer.writeUInt32LE(pixelSize, 34);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = 14 + 40 + y * rowSize + x * 3;
      buffer[offset] = b;
      buffer[offset + 1] = g;
      buffer[offset + 2] = r;
    }
  }
  return buffer;
}

function imageAspect(imagePath) {
  try {
    const buffer = fsSync.readFileSync(imagePath);
    if (buffer.toString('ascii', 1, 4) === 'PNG') {
      const width = buffer.readUInt32BE(16);
      const height = buffer.readUInt32BE(20);
      return height ? width / height : null;
    }
    if (buffer[0] === 0xff && buffer[1] === 0xd8) {
      let offset = 2;
      while (offset < buffer.length - 9) {
        if (buffer[offset] !== 0xff) {
          offset += 1;
          continue;
        }
        const marker = buffer[offset + 1];
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          offset += 2;
          continue;
        }
        const length = buffer.readUInt16BE(offset + 2);
        if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
          const height = buffer.readUInt16BE(offset + 5);
          const width = buffer.readUInt16BE(offset + 7);
          return height ? width / height : null;
        }
        offset += 2 + length;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function findImageForScene(project, scene, index, targetRatio) {
  const refs = scene?.sourceRefs ?? [];
  for (const ref of refs) {
    const asset = (project.assets ?? []).find((item) => item.id === ref || item.name === ref);
    if (asset?.path && /\.(png|jpe?g|gif|bmp|webp)$/i.test(asset.path)) return asset.path;
  }
  const images = (project.assets ?? []).filter((asset) => /\.(png|jpe?g|gif|bmp|webp)$/i.test(asset.path || asset.name));
  if (!images.length) return null;
  if (targetRatio) {
    const scored = images
      .map((asset) => {
        const aspect = imageAspect(asset.path);
        return { asset, diff: aspect ? Math.abs(aspect - targetRatio) : null };
      })
      .filter((item) => item.diff !== null)
      .sort((a, b) => a.diff - b.diff);
    if (scored.length) {
      const bestDiff = scored[0].diff;
      const matches = scored.filter((item) => item.diff <= bestDiff + 0.01);
      return matches[index % matches.length].asset.path;
    }
  }
  return images[index % images.length]?.path ?? null;
}

const VIDEO_EXT = /\.(mp4|mov|mkv|webm|m4v)$/i;

function findSceneMedia(project, scene, index, targetRatio) {
  const refs = scene?.sourceRefs ?? [];
  for (const ref of refs) {
    const asset = (project.assets ?? []).find((item) => item.id === ref || item.name === ref);
    if (asset?.path && VIDEO_EXT.test(asset.path)) return { path: asset.path, videoInput: true };
  }
  const image = findImageForScene(project, scene, index, targetRatio);
  if (image) return { path: image, videoInput: false };
  for (const ref of refs) {
    const asset = (project.assets ?? []).find((item) => item.id === ref || item.name === ref);
    if (asset?.path && VIDEO_EXT.test(asset.path)) return { path: asset.path, videoInput: true };
  }
  const video = (project.assets ?? []).find((asset) => asset.path && VIDEO_EXT.test(asset.path));
  return video ? { path: video.path, videoInput: true } : null;
}

function findAudio(project) {
  return (project.assets ?? []).find((asset) => /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(asset.path || asset.name)) ?? null;
}

function isImagePath(value) {
  return /\.(png|jpe?g|gif|bmp|webp)$/i.test(String(value ?? ''));
}

function normalizeFit(fit) {
  const value = String(fit ?? 'smart').trim();
  return ['smart', 'blur', 'contain', 'cover'].includes(value) ? value : 'smart';
}

const AUDIO_TARGETS = {
  phone: { i: -16, tp: -1.5, lra: 11 },
  computer: { i: -14, tp: -1.5, lra: 11 },
};

export function buildFinalAudioFilter({ audioTarget, gainDb } = {}) {
  const preset = AUDIO_TARGETS[audioTarget] || AUDIO_TARGETS.phone;
  const gain = Math.max(-12, Math.min(12, Number(gainDb) || 0));
  const parts = [`loudnorm=I=${preset.i}:TP=${preset.tp}:LRA=${preset.lra}`];
  if (gain) parts.push(`volume=${gain}dB`);
  parts.push('alimiter=limit=0.95');
  return parts.join(',');
}

export function buildVisualFilter({ width, height, background, fit, draws = [], imageRatio = null }) {
  const mode = normalizeFit(fit);
  const color = filterColor(background);
  const tail = draws.length ? `,${draws.join(',')}` : '';
  const targetRatio = width / height;
  const ratioMismatch = imageRatio !== null && Math.abs(imageRatio - targetRatio) > 0.03;
  const useBlur = mode === 'blur' || (mode === 'smart' && ratioMismatch);
  if (useBlur) {
    const filter = [
      '[0:v]split=2[bg][fg]',
      `[bg]scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height},gblur=sigma=24,eq=brightness=-0.10:saturation=0.7[bgblur]`,
      `[fg]scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos[fgfit]`,
      `[bgblur][fgfit]overlay=(W-w)/2:(H-h)/2:format=auto${tail}[v]`,
    ].join(';');
    return { complex: true, filter };
  }
  if (mode === 'cover' || mode === 'smart') {
    return {
      complex: false,
      filter: [
        `scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos`,
        `crop=${width}:${height}`,
        ...draws,
      ].join(','),
    };
  }
  return {
    complex: false,
    filter: [
      `scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos`,
      `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=${color}`,
      ...draws,
    ].join(','),
  };
}

export function resolveCoverImage(project) {
  const cover = project?.cover ?? {};
  if (cover.assetId) {
    const asset = (project.assets ?? []).find((item) => item.id === cover.assetId);
    if (asset?.path && isImagePath(asset.path)) return asset.path;
  }
  if (cover.assetPath && isImagePath(cover.assetPath)) return cover.assetPath;
  return null;
}

export function buildCoverArgs({ image, width, height, output, background, fit }) {
  const visual = buildVisualFilter({ width, height, background, fit, imageRatio: imageAspect(image) });
  return [
    '-y',
    '-loop', '1',
    '-i', image,
    '-frames:v', '1',
    ...(visual.complex ? ['-filter_complex', visual.filter, '-map', '[v]'] : ['-vf', visual.filter]),
    output,
  ];
}

export function buildSegmentArgs({
  image,
  duration,
  width,
  height,
  title,
  subtitle,
  fontFile,
  fontFamily,
  titleFontSize,
  subtitleFontSize,
  textColor,
  background,
  accent = '#2f6feb',
  fit,
  fx = 'hero',
  sceneIndex = 1,
  sceneTotal = 1,
  navItems = [],
  watermark = '',
  videoInput = false,
  output,
}) {
  const resolvedFont = fontFile || FONT_FILE_MAP[String(fontFamily ?? '').trim()] || '';
  const fontPrefix = resolvedFont ? `fontfile='${escapeFilterPath(resolvedFont)}':` : '';
  const color = hexColor(textColor, '#ffffff');
  const effect = videoInput && normalizeRenderFx(fx) === 'clean' ? 'hero' : normalizeRenderFx(fx);
  const durationSec = Math.max(0.5, Number(duration) || 1);
  const subtitleText = String(subtitle ?? '').trim();
  const imageRatio = imageAspect(image);
  const qualityArgs = ['-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '15', '-x264-params', 'aq-mode=3:aq-strength=0.9', '-pix_fmt', 'yuv420p'];

  // Full-bleed video shot: keep the entire captured frame intact (contain) over a
  // softly blurred fill of the same frame, so nothing is cropped and no black bars
  // appear; wrap long subtitles onto multiple lines so the full caption is visible.
  if (videoInput && fit === 'cover') {
    const fps = 30;
    const fontSize = Math.max(30, Math.min(56, Math.round(width * 0.032)));
    const borderW = Math.max(2, Math.round(width * 0.0016));
    const marginX = Math.round(width * 0.06);
    const subtitle = subtitleText
      ? buildWrappedSubtitleDraws({
          text: subtitleText,
          fontSize,
          fontPrefix,
          color,
          borderW,
          maxWidth: width - marginX * 2,
          bottomMargin: Math.round(height * 0.055),
          shadowY: 3,
          animated: false,
        })
      : '';
    const fadeOutStart = Math.max(0, durationSec - 0.2).toFixed(3);
    const filter = [
      '[0:v]split=2[bg][fg]',
      `[bg]scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height},gblur=sigma=26,eq=brightness=-0.12:saturation=0.65[bgblur]`,
      `[fg]scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos[fgfit]`,
      `[bgblur][fgfit]overlay=(W-w)/2:(H-h)/2:format=auto,fps=${fps},format=yuv420p,fade=t=in:st=0:d=0.2,fade=t=out:st=${fadeOutStart}:d=0.2${subtitle ? `,${subtitle}` : ''}[v]`,
    ].join(';');
    return [
      '-y',
      '-stream_loop', '-1',
      '-i', image,
      '-filter_complex', filter,
      '-map', '[v]',
      '-t', String(durationSec),
      ...qualityArgs,
      '-r', String(fps),
      output,
    ];
  }

  if (effect !== 'clean') {
    const layout = computeFxLayout({
      width,
      height,
      subtitle: subtitleText,
      subtitleFontSize,
      imageRatio,
    });
    const draws = buildFxDraws({
      layout,
      duration: durationSec,
      fx: effect,
      height,
      subtitleText,
      textColor: color,
      fontPrefix,
    });
    const fps = 30;
    const frames = Math.max(1, Math.round(durationSec * fps));
    const visual = buildFxFilter({
      width,
      height,
      duration: durationSec,
      fps,
      fx: effect,
      background: hexColor(background, '#0f172a'),
      accent: hexColor(accent, '#2f6feb'),
      draws,
      card: layout.card,
      frames,
      videoInput,
    });
    return [
      '-y',
      ...(videoInput ? ['-stream_loop', '-1'] : []),
      '-i', image,
      '-filter_complex', visual.filter,
      '-map', '[v]',
      '-t', String(durationSec),
      ...qualityArgs,
      '-r', String(fps),
      output,
    ];
  }

  const layout = computeFxLayout({
    width,
    height,
    subtitle: subtitleText,
    subtitleFontSize,
    imageRatio,
  });
  const draws = [];
  if (subtitleText) {
    draws.push(buildTvSubtitleDraw({ layout, subtitleText, textColor: color, fontPrefix, height, animated: false }));
  }
  const bgColor = filterColor(background, '0xffffff');
  const visual = buildVisualFilter({ width, height, background: bgColor, fit, draws, imageRatio });
  return [
    '-y',
    '-loop', '1',
    '-framerate', '30',
    '-t', String(durationSec),
    '-i', image,
    ...(visual.complex ? ['-filter_complex', visual.filter, '-map', '[v]'] : ['-vf', visual.filter]),
    ...qualityArgs,
    '-r', '30',
    output,
  ];
}

export async function renderVideo(project, options = {}) {
  const executable = options.ffmpegPath || (await resolveFfmpeg(options.preferredFfmpeg));
  if (!executable) {
    const error = new Error('未找到 ffmpeg。请安装 ffmpeg，或设置 DSH_EDU_SHOT_FFMPEG，或安装可选依赖 ffmpeg-static。');
    error.code = 'ffmpeg-not-found';
    throw error;
  }
  const plan = project.renderPlan ?? options.plan;
  if (!plan) {
    const error = new Error('缺少渲染计划，请先执行 renderplan。');
    error.code = 'render-plan-missing';
    throw error;
  }
  const outDir = options.outDir;
  if (!outDir) {
    const error = new Error('renderVideo 需要 outDir。');
    error.code = 'missing-out-dir';
    throw error;
  }
  const segmentsDir = path.join(outDir, 'segments');
  await fs.mkdir(segmentsDir, { recursive: true });
  const width = plan.canvas?.width || 1080;
  const height = plan.canvas?.height || 1920;
  const targetRatio = width / height;
  const backgroundColor = plan.style?.background || '#0f172a';
  const accentColor = plan.style?.accent || project.brandKit?.secondaryColor || '#2f6feb';
  const renderFit = project.renderFit || options.fit || 'smart';
  const renderFx = normalizeRenderFx(options.fx ?? project.renderFx ?? plan.style?.fx);
  const watermark = plan.style?.watermark || project.name || '';
  const navItems = (project.scenes ?? []).map((scene) => scene.title || '');
  const fontFile = options.fontFile || plan.style?.fontFile || '';
  const placeholder = path.join(segmentsDir, 'placeholder.bmp');
  await fs.writeFile(placeholder, makeSolidBmp(backgroundColor));

  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  const report = (event) => {
    if (!onProgress) return;
    try {
      onProgress(event);
    } catch {
      // Progress reporting must never break rendering.
    }
  };
  const segments = [];
  const scenes = project.scenes ?? [];
  const totalDuration = Math.max(0.5, scenes.reduce((sum, scene) => sum + Math.max(0.5, Number(scene.duration) || 1), 0));
  let elapsedDuration = 0;
  report({ phase: 'segment', fraction: 0, scene: 0, totalScenes: scenes.length });
  for (let index = 0; index < scenes.length; index += 1) {
    const scene = scenes[index];
    const media = findSceneMedia(project, scene, index, targetRatio);
    const image = media?.path || placeholder;
    const videoInput = Boolean(media?.videoInput);
    const output = path.join(segmentsDir, `scene-${String(index + 1).padStart(2, '0')}.mp4`);
    const sceneDuration = Math.max(0.5, Number(scene.duration) || 1);
    const sceneArgs = buildSegmentArgs({
      image,
      videoInput,
      duration: scene.duration,
      width,
      height,
      title: scene.title,
      subtitle: scene.subtitle || scene.voice || '',
      fontFile,
      fontFamily: plan.style?.fontFamily,
      titleFontSize: plan.style?.titleFontSize,
      subtitleFontSize: plan.style?.subtitleFontSize,
      textColor: plan.style?.textColor,
      background: backgroundColor,
      accent: accentColor,
      fit: renderFit,
      fx: renderFx,
      sceneIndex: index + 1,
      sceneTotal: scenes.length,
      navItems,
      watermark,
      output,
    });
    await runCommand(
      executable,
      withProgressArgs(sceneArgs),
      outDir,
      (seconds) => {
        const within = Math.min(sceneDuration, Math.max(0, Number(seconds) || 0));
        report({
          phase: 'segment',
          fraction: Math.min(1, (elapsedDuration + within) / totalDuration),
          scene: index + 1,
          totalScenes: scenes.length,
        });
      },
    );
    elapsedDuration += sceneDuration;
    report({ phase: 'segment', fraction: Math.min(1, elapsedDuration / totalDuration), scene: index + 1, totalScenes: scenes.length });
    segments.push(output);
  }
  if (!segments.length) {
    const error = new Error('项目没有可渲染的分镜。');
    error.code = 'no-scenes';
    throw error;
  }

  report({ phase: 'concat', fraction: 0 });
  const listFile = path.join(segmentsDir, 'concat.txt');
  const list = segments.map((file) => `file '${String(file).replace(/\\/g, '/').replace(/'/g, "\\'")}'`).join('\n');
  await fs.writeFile(listFile, `${list}\n`, 'utf8');
  const silentVideo = path.join(outDir, 'video-silent.mp4');
  await runCommand(executable, ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', '-movflags', '+faststart', silentVideo], outDir);
  report({ phase: 'concat', fraction: 1 });

  const base = safeFileBase(project.name);
  const finalVideo = path.join(outDir, `${base}-${width}x${height}.mp4`);
  const audio = options.audioPath ? { path: options.audioPath } : findAudio(project);
  report({ phase: 'audio', fraction: 0 });
  if (audio?.path) {
    await runCommand(
      executable,
      ['-y', '-i', silentVideo, '-i', audio.path, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-shortest', '-af', buildFinalAudioFilter({ audioTarget: options.audioTarget, gainDb: options.gainDb }), '-movflags', '+faststart', finalVideo],
      outDir,
    );
  } else {
    await fs.copyFile(silentVideo, finalVideo);
  }
  report({ phase: 'audio', fraction: 1 });

  const firstImage = resolveCoverImage(project) || findImageForScene(project, project.scenes?.[0], 0, targetRatio) || placeholder;
  const cover = path.join(outDir, `${base}-cover.png`);
  const coverMobile = path.join(outDir, `${base}-cover-9x16.png`);
  const coverWide = path.join(outDir, `${base}-cover-16x9.png`);
  report({ phase: 'cover', fraction: 0 });
  await runCommand(executable, buildCoverArgs({ image: firstImage, width, height, output: cover, background: backgroundColor, fit: renderFit }), outDir);
  report({ phase: 'cover', fraction: 1 / 3 });
  await runCommand(executable, buildCoverArgs({ image: firstImage, width: 1440, height: 2560, output: coverMobile, background: backgroundColor, fit: renderFit }), outDir);
  report({ phase: 'cover', fraction: 2 / 3 });
  await runCommand(executable, buildCoverArgs({ image: firstImage, width: 1920, height: 1080, output: coverWide, background: backgroundColor, fit: renderFit }), outDir);
  report({ phase: 'srt', fraction: 0 });
  const srt = path.join(outDir, 'subtitles.srt');
  await fs.writeFile(srt, buildSubtitles(project), 'utf8');
  report({ phase: 'srt', fraction: 1 });
  report({ phase: 'done', fraction: 1 });

  return {
    dir: outDir,
    executable,
    video: finalVideo,
    silentVideo,
    cover,
    covers: {
      default: cover,
      mobile: coverMobile,
      wide: coverWide,
    },
    subtitles: srt,
    segments,
    fx: renderFx,
    hasAudio: Boolean(audio?.path),
  };
}
