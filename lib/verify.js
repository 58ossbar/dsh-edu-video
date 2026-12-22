/**
 * Decoded-level film verification and delivery packaging.
 *
 * The two real deliverables (install-kit, library-film-v5) both end with the
 * same expensive manual loop: probe the final MP4, decode every frame for
 * motion/freeze/luma checks, compare the cover with frame 0, decode audio for
 * RMS/peak/loudness, build contact sheets from exact timecodes, and ship a
 * README + publish copy + acceptance report + SHA256SUMS with matching names.
 * Everything here is pure Node + the local ffmpeg/ffprobe binaries.
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export function resolveFfprobe(ffmpegPath, preferred) {
  const candidates = [];
  if (preferred) candidates.push(preferred);
  if (process.env.FFPROBE_PATH) candidates.push(process.env.FFPROBE_PATH);
  if (ffmpegPath) {
    const dir = path.dirname(ffmpegPath);
    const base = path.basename(ffmpegPath, path.extname(ffmpegPath));
    candidates.push(path.join(dir, `${base === 'ffmpeg' ? 'ffprobe' : `${base}-probe`}${path.extname(ffmpegPath)}`));
    candidates.push(path.join(dir, 'ffprobe.exe'));
    candidates.push(path.join(dir, 'ffprobe'));
  }
  candidates.push('ffprobe');
  return [...new Set(candidates.filter(Boolean))];
}

function spawnBinary(executable, args, onChunk) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stdout?.on('data', (chunk) => {
      if (typeof onChunk === 'function') onChunk(chunk);
    });
    child.stderr?.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(stderr);
      else reject(Object.assign(new Error(`ffprobe/ffmpeg exited with ${code}: ${stderr.slice(-1200)}`), { code: 'media-tool-failed', stderr }));
    });
  });
}

export function parseProbeJson(raw) {
  const data = JSON.parse(String(raw || '{}'));
  const format = data.format ?? {};
  const video = (data.streams ?? []).find((stream) => stream.codec_type === 'video') ?? {};
  const audio = (data.streams ?? []).find((stream) => stream.codec_type === 'audio') ?? {};
  const [rateNum, rateDen] = String(video.r_frame_rate || video.avg_frame_rate || '0/1').split('/').map(Number);
  const fps = rateNum && rateDen ? Math.round((rateNum / rateDen) * 1000) / 1000 : 0;
  return {
    width: Number(video.width) || 0,
    height: Number(video.height) || 0,
    fps,
    nb_frames: Number(video.nb_frames) || 0,
    codec: video.codec_name || '',
    profile: video.profile || '',
    level: video.level || null,
    pix_fmt: video.pix_fmt || '',
    color_space: video.color_space || '',
    field_order: video.field_order || '',
    video_bit_rate: Number(video.bit_rate) || 0,
    duration: Number(format.duration) || Number(video.duration) || 0,
    size: Number(format.size) || 0,
    bit_rate: Number(format.bit_rate) || 0,
    audio: {
      codec: audio.codec_name || '',
      profile: audio.profile || '',
      sample_rate: Number(audio.sample_rate) || 0,
      channels: Number(audio.channels) || 0,
      channel_layout: audio.channel_layout || '',
      bit_rate: Number(audio.bit_rate) || 0,
      nb_frames: Number(audio.nb_frames) || 0,
      duration: Number(audio.duration) || 0,
    },
    tags: format.tags ?? {},
  };
}

export async function probeVideo(ffmpegPath, videoPath, preferredProbe) {
  const candidates = resolveFfprobe(ffmpegPath, preferredProbe);
  let lastError = null;
  for (const probe of candidates) {
    let stdout = '';
    try {
      await spawnBinary(probe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', videoPath], (chunk) => {
        stdout += chunk.toString();
      });
      return parseProbeJson(stdout);
    } catch (error) {
      lastError = error;
      if (error.code === 'media-tool-failed' && /exited with \d+/.test(error.message)) break;
    }
  }
  throw Object.assign(new Error(`ffprobe 不可用：${lastError?.message ?? 'not found'}`), { code: 'ffprobe-not-found' });
}

/** Analyze decoded gray frames: mean luma, adjacent MAD, freeze runs, lowest motion. */
export function analyzeGrayFrames(frames, width, height, fps = 30, options = {}) {
  const frameSize = width * height;
  const count = Math.floor(frames.length / frameSize);
  const coverMad = options.coverFrame ? Buffer.alloc(frameSize) : null;
  if (coverMad && options.coverFrame.length >= frameSize) options.coverFrame.copy(coverMad, 0, 0, frameSize);
  const motion = [];
  const luma = [];
  let prev = null;
  let first = null;
  let frozenRun = 0;
  const frozenRuns = [];
  const threshold = Number(options.freezeThreshold ?? 0.6);
  for (let index = 0; index < count; index += 1) {
    const frame = frames.subarray(index * frameSize, (index + 1) * frameSize);
    if (!first) first = frame;
    let sum = 0;
    for (let i = 0; i < frameSize; i += 1) sum += frame[i];
    luma.push(sum / frameSize);
    if (prev) {
      let diff = 0;
      for (let i = 0; i < frameSize; i += 1) diff += Math.abs(frame[i] - prev[i]);
      const mad = diff / frameSize;
      motion.push(mad);
      if (mad < threshold) {
        frozenRun += 1;
        if (index === count - 1) frozenRuns.push({ start: (index - frozenRun + 1) / fps, frames: frozenRun });
      } else {
        if (frozenRun >= 8) frozenRuns.push({ start: (index - frozenRun) / fps, frames: frozenRun });
        frozenRun = 0;
      }
    }
    prev = frame;
  }
  const meanOf = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
  const round = (value) => Math.round(value * 10000) / 10000;
  let firstVsCover = null;
  if (coverMad && first) {
    let diff = 0;
    for (let i = 0; i < frameSize; i += 1) diff += Math.abs(first[i] - coverMad[i]);
    firstVsCover = round(diff / frameSize);
  }
  const lowest = motion
    .map((mad, index) => ({ at: round((index + 1) / fps), mad: round(mad) }))
    .sort((a, b) => a.mad - b.mad)
    .slice(0, 8)
    .map((item) => item.at);
  return {
    decoded_video_frames: count,
    motion_mean: round(meanOf(motion)),
    motion_min: motion.length ? round(Math.min(...motion)) : 0,
    motion_max: motion.length ? round(Math.max(...motion)) : 0,
    frozen_runs_ge_8_frames: frozenRuns,
    min_frame_mean_luma: luma.length ? round(Math.min(...luma)) : 0,
    max_frame_mean_luma: luma.length ? round(Math.max(...luma)) : 0,
    lowest_motion_times_s: lowest,
    ...(firstVsCover === null ? {} : { first_frame_vs_cover_mad: firstVsCover }),
  };
}

/** Decode video (and optionally the cover) to low-res gray frames for analysis. */
export async function decodeVideoMetrics(ffmpegPath, videoPath, coverPath = null, options = {}) {
  const width = options.width ?? 96;
  const height = options.height ?? 171;
  let coverFrame = null;
  if (coverPath) {
    const coverChunks = [];
    await spawnBinary(ffmpegPath, ['-v', 'error', '-i', coverPath, '-vf', `scale=${width}:${height},format=gray`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], (chunk) => {
      coverChunks.push(chunk);
    });
    coverFrame = Buffer.concat(coverChunks);
  }
  const chunks = [];
  await spawnBinary(ffmpegPath, ['-v', 'error', '-i', videoPath, '-vf', `scale=${width}:${height},format=gray`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], (chunk) => {
    chunks.push(chunk);
  });
  const fps = Number(options.fps) || 30;
  return analyzeGrayFrames(Buffer.concat(chunks), width, height, fps, { coverFrame });
}

/** Analyze decoded 48 kHz stereo PCM: samples, RMS, peak, channel correlation, per-second RMS. */
export function analyzePcm(buffer, sampleRate = 48000) {
  const floats = new Float32Array(buffer.buffer, buffer.byteOffset, Math.floor(buffer.length / 4));
  const frames = Math.floor(floats.length / 2);
  let sumL = 0;
  let sumR = 0;
  let sumLL = 0;
  let sumRR = 0;
  let sumLR = 0;
  let peak = 0;
  const perSecond = [];
  const spf = sampleRate;
  let secSum = 0;
  let secCount = 0;
  for (let i = 0; i < frames; i += 1) {
    const l = floats[i * 2];
    const r = floats[i * 2 + 1];
    sumL += l * l;
    sumR += r * r;
    sumLL += l * l;
    sumRR += r * r;
    sumLR += l * r;
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
    const energy = (l * l + r * r) / 2;
    secSum += energy;
    secCount += 1;
    if (secCount >= spf) {
      perSecond.push(10 * Math.log10(Math.max(1e-12, secSum / secCount)));
      secSum = 0;
      secCount = 0;
    }
  }
  if (secCount > 0) perSecond.push(10 * Math.log10(Math.max(1e-12, secSum / secCount)));
  const rms = frames ? Math.sqrt((sumL + sumR) / (frames * 2)) : 0;
  const corr = sumLL > 0 && sumRR > 0 ? sumLR / Math.sqrt(sumLL * sumRR) : 0;
  const round = (value) => Math.round(value * 10000) / 10000;
  return {
    decoded_audio_samples_per_channel: frames,
    decoded_audio_rms_dbfs: frames ? round(20 * Math.log10(Math.max(1e-12, rms))) : 0,
    decoded_audio_peak_dbfs: peak ? round(20 * Math.log10(peak)) : 0,
    stereo_correlation: round(corr),
    per_second_rms: perSecond.map(round),
  };
}

export function parseEbur128(stderr) {
  const summary = stderr.slice(stderr.lastIndexOf('Summary:'));
  const pick = (label) => {
    const match = new RegExp(`${label}:\\s*(-?[\\d.]+)\\s*([A-Za-z/]+)`).exec(summary);
    return match ? { value: Number(match[1]), unit: match[2] } : null;
  };
  const integrated = pick('I');
  const lra = pick('LRA');
  const peak = pick('Peak') || pick('True peak');
  return {
    integrated_lufs: integrated?.value ?? null,
    lra_lu: lra?.value ?? null,
    true_peak_dbfs: peak?.value ?? null,
  };
}

/** Rough BPM estimate from per-second RMS flux; returns null when too flat. */
export function estimateBpm(perSecondRms) {
  if (!Array.isArray(perSecondRms) || perSecondRms.length < 4) return null;
  const flux = perSecondRms.slice(1).map((value, index) => Math.max(0, value - perSecondRms[index]));
  const mean = flux.reduce((a, b) => a + b, 0) / flux.length;
  if (mean <= 0) return null;
  const centered = flux.map((value) => value - mean);
  let best = 0;
  let bestLag = 0;
  for (let lag = 1; lag <= Math.min(12, centered.length - 1); lag += 1) {
    let score = 0;
    for (let i = 0; i + lag < centered.length; i += 1) score += centered[i] * centered[i + lag];
    if (score > best) {
      best = score;
      bestLag = lag;
    }
  }
  return bestLag > 0 ? Math.round((60 / bestLag) * 100) / 100 : null;
}

export async function decodeAudioMetrics(ffmpegPath, videoPath) {
  const pcm = [];
  await spawnBinary(ffmpegPath, ['-v', 'error', '-i', videoPath, '-vn', '-ac', '2', '-ar', '48000', '-f', 'f32le', '-'], (chunk) => {
    pcm.push(chunk);
  });
  const metrics = analyzePcm(Buffer.concat(pcm));
  let loudness = {};
  try {
    const stderr = await spawnBinary(ffmpegPath, ['-hide_banner', '-nostats', '-i', videoPath, '-vn', '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-']);
    loudness = parseEbur128(stderr);
  } catch {
    // An ebur128 failure must not discard the PCM measurements.
  }
  return {
    ...metrics,
    final_ebur: loudness,
    estimated_bpm: estimateBpm(metrics.per_second_rms),
  };
}

/** Generate exact timecodes evenly across the film, or use caller-provided ones. */
export function sampleTimecodes(duration, count) {
  const total = Math.max(0, Number(duration) || 0);
  const n = Math.max(1, Math.min(200, Math.round(Number(count) || 12)));
  if (total <= 0) return [];
  return Array.from({ length: n }, (_, index) => Math.round(((index + 0.5) / n) * total * 1000) / 1000);
}

export function storyboardTimecodes(scenes, shotsPerScene = 5) {
  let cursor = 0;
  const times = [];
  for (const scene of scenes ?? []) {
    const duration = Math.max(0.5, Number(scene.duration) || 1);
    for (let i = 0; i < shotsPerScene; i += 1) {
      times.push(Math.round((cursor + (duration * (i + 0.5)) / shotsPerScene) * 1000) / 1000);
    }
    cursor += duration;
  }
  return times;
}

/** Build one contact sheet JPEG from decoded frames at exact timecodes. */
export async function buildContactSheet(ffmpegPath, videoPath, times, output, options = {}) {
  const list = (Array.isArray(times) ? times : []).filter((value) => Number.isFinite(Number(value)) && Number(value) >= 0);
  if (!list.length) return null;
  const cols = Math.max(1, Math.min(12, Number(options.cols) || 8));
  const rows = Math.ceil(list.length / cols);
  const cellWidth = Number(options.cellWidth) || 180;
  const cellHeight = Number(options.cellHeight) || 320;
  const frameDir = path.join(path.dirname(output), `${path.basename(output, path.extname(output))}-frames`);
  await fs.mkdir(frameDir, { recursive: true });
  for (let index = 0; index < list.length; index += 1) {
    const frame = path.join(frameDir, `frame-${String(index + 1).padStart(3, '0')}.jpg`);
    await spawnBinary(ffmpegPath, [
      '-y', '-v', 'error',
      '-ss', String(list[index]), '-i', videoPath,
      '-frames:v', '1', '-vf', `scale=${cellWidth}:${cellHeight}:force_original_aspect_ratio=decrease,pad=${cellWidth}:${cellHeight}:(ow-iw)/2:(oh-ih)/2,format=yuvj420p`,
      '-q:v', '3', frame,
    ]);
  }
  await spawnBinary(ffmpegPath, [
    '-y', '-v', 'error',
    '-framerate', '1', '-start_number', '1',
    '-i', path.join(frameDir, 'frame-%03d.jpg'),
    '-vf', `tile=${cols}x${rows}:padding=4:margin=4:color=0x0f172a,format=yuvj420p`,
    '-frames:v', '1', '-q:v', '3', output,
  ]);
  return { file: output, frames: list.length, cols, rows, times: list };
}

export async function buildWaveform(ffmpegPath, audioPath, output, options = {}) {
  const width = Number(options.width) || 1080;
  const height = Number(options.height) || 240;
  const color = options.color || '0x2f6feb';
  await spawnBinary(ffmpegPath, [
    '-y', '-v', 'error', '-i', audioPath,
    '-filter_complex', `showwavespic=s=${width}x${height}:colors=${color}`,
    '-frames:v', '1', output,
  ]);
  return output;
}

export async function sha256File(filePath) {
  const buffer = await fs.readFile(filePath);
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export async function buildSha256Sums(files, dir) {
  const lines = [];
  for (const name of files) {
    const full = path.isAbsolute(name) ? name : path.join(dir, name);
    try {
      const hash = await sha256File(full);
      lines.push(`${hash}  ${path.basename(name)}`);
    } catch {
      // Skip files that were not produced.
    }
  }
  return `${lines.join('\n')}\n`;
}

function shortTimecode(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (value) => String(value).padStart(2, '0');
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(secs)}` : `${pad(minutes)}:${pad(secs)}`;
}

export function buildTimecodeTable(scenes) {
  let cursor = 0;
  return (scenes ?? []).map((scene, index) => {
    const start = cursor;
    const duration = Math.max(0, Number(scene.duration) || 0);
    cursor += duration;
    return {
      index: index + 1,
      title: scene.title || `镜头 ${index + 1}`,
      start: shortTimecode(start),
      end: shortTimecode(cursor),
      duration,
    };
  });
}

export function buildPublishCopyMarkdown(project) {
  const brief = project.brief ?? {};
  const product = brief.productName || project.name || '本片';
  const strategies = project.strategies ?? [];
  const titles = [
    `${product} · ${brief.goal || '一镜看懂核心功能'}`,
    ...strategies.map((item) => item.hook || item.title).filter(Boolean),
    `${brief.audience || '老师'}必看：${product}怎么用`,
  ].filter(Boolean).slice(0, 6);
  const uniqueTitles = [...new Set(titles)];
  const table = buildTimecodeTable(project.scenes);
  const hashtags = (strategies[0]?.hashtags ?? []).join(' ') || '#三尺讲台 #教育工具 #短视频';
  const cta = project.brandKit?.cta || strategies[0]?.cta || '打开三尺讲台，开始出片。';
  return [
    `# ${product} · 发布文案`,
    '',
    '## 主推标题',
    uniqueTitles[0] || product,
    '',
    '## 标题备选',
    ...uniqueTitles.slice(1).map((title, index) => `${index + 1}. ${title}`),
    '',
    '## 简介（主推版）',
    `${brief.coreValue || brief.goal || product}。${brief.audience ? `面向${brief.audience}，` : ''}本片按镜头演示真实界面与关键步骤，建议收藏备用。`,
    '',
    '## 简介（精简版）',
    `${product}：${brief.goal || '真实界面演示'}，${table.length} 个镜头一次看明白。`,
    '',
    '## 置顶评论',
    `${cta} 有使用问题欢迎留言，我们按高频问题继续出教程。`,
    '',
    '## 话题标签',
    hashtags,
    '',
    '## 分段时间码',
    ...table.map((row) => `- ${row.start}–${row.end}　${row.title}`),
    '',
    '## 口播 / 字幕',
    ...(project.scenes ?? []).map((scene, index) => `${index + 1}. ${scene.subtitle || scene.voice || ''}`),
    '',
    '## 安全与口径提醒',
    '- 只展示已获授权的真实界面与数据；示意画面须在画面或说明中标注。',
    '- 不出现第三方账号隐私、联系方式或未公开的课程信息。',
    '- 发布前在手机端实际播放并试听一遍。',
    '',
    '## 制作备注（不对外）',
    `- 事实口径：${(brief.proof ?? []).join('；') || '待补充'}`,
    `- 禁用表述：${(brief.forbidden ?? []).join('；') || '无'}`,
  ].join('\n');
}

export function buildDeliverReadme(project, report, files) {
  const brief = project.brief ?? {};
  const product = brief.productName || project.name || '本片';
  const probe = report?.probe ?? {};
  const size = probe.width && probe.height ? `${probe.width}×${probe.height}` : '未知分辨率';
  const duration = probe.duration ? `${Math.round(probe.duration * 1000) / 1000} s` : '未知时长';
  return [
    `# ${product} · 成片交付包`,
    '',
    `- 规格：${size} / ${probe.fps || 30} fps / ${duration} / ${probe.codec || 'H.264'}`,
    `- 音效：${probe.audio?.codec || 'AAC'} ${probe.audio?.sample_rate || 48000} Hz ${probe.audio?.channels || 2} 声道`,
    `- 时长：${duration}；校验：见 SHA256SUMS.txt`,
    '',
    '## 交付文件',
    ...files.map((name) => `- ${name}`),
    '',
    '## 真实与示意口径',
    ...(brief.proof ?? []).map((item) => `- 真实：${item}`),
    ...(brief.forbidden ?? []).map((item) => `- 禁止声称：${item}`),
    '',
    '## 复现与验收',
    '本包由短视频工坊「一键交付」生成：成片编码、全帧解码验收、抽帧总览、响度检测与 SHA-256 清单均在同一次运行中完成，报告与清单的文件名与交付文件一致。',
  ].join('\n');
}

/**
 * Full verification + delivery run against an existing final MP4.
 * Writes contact sheets, acceptance report, publish copy, README and SHA256SUMS.
 */
export async function verifyFilm(options) {
  const { ffmpegPath, videoPath, coverPath, audioPath, project, outDir } = options;
  if (!ffmpegPath) throw Object.assign(new Error('未找到 ffmpeg'), { code: 'ffmpeg-not-found' });
  if (!videoPath) throw Object.assign(new Error('缺少成片路径'), { code: 'video-missing' });
  await fs.mkdir(outDir, { recursive: true });
  const base = String(project?.name || path.basename(videoPath, path.extname(videoPath)))
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60) || 'film';

  const probe = await probeVideo(ffmpegPath, videoPath);
  const video = await decodeVideoMetrics(ffmpegPath, videoPath, coverPath, { fps: probe.fps || 30 });
  const audio = await decodeAudioMetrics(ffmpegPath, videoPath);

  const keyTimes = options.keyTimes ?? sampleTimecodes(probe.duration, options.keyframeCount ?? 12);
  const storyboardTimes = options.storyboardTimes ?? storyboardTimecodes(project?.scenes, options.shotsPerScene ?? 5);
  const overviewName = `${base}-分镜总览.jpg`;
  const contactName = `${base}-完整抽帧验收.jpg`;
  const overview = await buildContactSheet(ffmpegPath, videoPath, keyTimes, path.join(outDir, overviewName), { cols: 4 });
  const contact = await buildContactSheet(ffmpegPath, videoPath, storyboardTimes, path.join(outDir, contactName), { cols: 8 });
  let waveformName = null;
  if (audioPath) {
    waveformName = `${base}-配乐波形.png`;
    await buildWaveform(ffmpegPath, audioPath, path.join(outDir, waveformName));
  }

  const report = {
    schema: 'edu-shot-acceptance/v1',
    generatedAt: new Date().toISOString(),
    projectId: project?.id ?? null,
    projectName: project?.name ?? null,
    probe,
    ...video,
    ...audio,
    srt_cues: (project?.scenes ?? []).length,
    key_times: keyTimes,
    storyboard_times: storyboardTimes,
    contact_sheets: { overview: overviewName, full: contactName },
    ...(waveformName ? { waveform: waveformName } : {}),
  };
  const reportName = '验收报告.json';
  const copyName = '发布文案.md';
  const checksumsName = 'SHA256SUMS.txt';
  const readmeName = 'README.md';
  const mediaFiles = [];
  for (const media of options.mediaFiles ?? []) {
    if (!media?.from || !media?.to) continue;
    const target = path.join(outDir, path.basename(media.to));
    try {
      await fs.copyFile(media.from, target);
      mediaFiles.push(path.basename(target));
    } catch {
      // Missing optional media must not break the delivery package.
    }
  }
  const files = [...mediaFiles, copyName, readmeName, overviewName, contactName, reportName, ...(waveformName ? [waveformName] : []), checksumsName];
  report.delivery_files = files;
  await fs.writeFile(path.join(outDir, reportName), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  await fs.writeFile(path.join(outDir, copyName), `${buildPublishCopyMarkdown(project)}\n`, 'utf8');
  await fs.writeFile(path.join(outDir, readmeName), `${buildDeliverReadme(project, report, files)}\n`, 'utf8');
  await fs.writeFile(path.join(outDir, checksumsName), await buildSha256Sums(files, outDir), 'utf8');
  return { dir: outDir, report, reportPath: path.join(outDir, reportName), files, overview, contact };
}
