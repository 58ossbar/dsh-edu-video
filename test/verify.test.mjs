import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  analyzeGrayFrames,
  analyzePcm,
  buildDeliverReadme,
  buildPublishCopyMarkdown,
  buildSha256Sums,
  buildTimecodeTable,
  estimateBpm,
  parseEbur128,
  parseProbeJson,
  sampleTimecodes,
  sha256File,
  storyboardTimecodes,
  verifyFilm,
} from '../lib/verify.js';
import { buildTtsArgs, buildAudioMixArgs } from '../lib/pipeline.js';
import { buildRenderPlan, FORMAT_SIZES } from '../lib/model.js';
import { Store } from '../lib/store.js';
import { ShotService } from '../lib/service.js';

const VERIFIED_FFMPEG = 'C:/Users/sdgs2026/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin/ffmpeg.exe';

test('parseProbeJson extracts normalized video and audio fields', () => {
  const probe = parseProbeJson(JSON.stringify({
    format: { duration: '58.000000', size: '51034592', bit_rate: '7039254', tags: { title: 'Demo' } },
    streams: [
      { codec_type: 'video', width: 1080, height: 1920, r_frame_rate: '30/1', nb_frames: '1740', codec_name: 'h264', profile: 'High', pix_fmt: 'yuv420p', bit_rate: '6774359', color_space: 'bt709' },
      { codec_type: 'audio', codec_name: 'aac', sample_rate: '48000', channels: 2, bit_rate: '255887' },
    ],
  }));
  assert.equal(probe.width, 1080);
  assert.equal(probe.height, 1920);
  assert.equal(probe.fps, 30);
  assert.equal(probe.nb_frames, 1740);
  assert.equal(probe.duration, 58);
  assert.equal(probe.audio.sample_rate, 48000);
  assert.equal(probe.audio.channels, 2);
  assert.equal(probe.tags.title, 'Demo');
});

test('analyzeGrayFrames computes MAD, luma, freeze runs and first-frame/cover difference', () => {
  const width = 4;
  const height = 4;
  const size = width * height;
  const frames = Buffer.alloc(size * 12, 40);
  // Add motion only after frame 3 so the first 3 adjacent pairs look frozen.
  for (let f = 4; f < 12; f += 1) {
    for (let i = 0; i < size; i += 1) frames[f * size + i] = 40 + f * 10;
  }
  const cover = Buffer.alloc(size, 40);
  const result = analyzeGrayFrames(frames, width, height, 30, { coverFrame: cover });
  assert.equal(result.decoded_video_frames, 12);
  assert.equal(result.first_frame_vs_cover_mad, 0);
  assert.ok(result.motion_max > result.motion_mean);
  assert.equal(result.min_frame_mean_luma, 40);
  assert.ok(result.max_frame_mean_luma > 40);
  assert.equal(result.frozen_runs_ge_8_frames.length, 0, 'three frozen pairs are below 8 frames');
});

test('analyzePcm and estimateBpm report decoded audio metrics', () => {
  const sampleRate = 48000;
  const frames = sampleRate * 2;
  const pcm = Buffer.alloc(frames * 8);
  const floats = new Float32Array(pcm.buffer);
  for (let i = 0; i < frames; i += 1) {
    floats[i * 2] = Math.sin((i / sampleRate) * 2 * Math.PI * 440) * 0.5;
    floats[i * 2 + 1] = Math.sin((i / sampleRate) * 2 * Math.PI * 440) * 0.5;
  }
  const metrics = analyzePcm(pcm, sampleRate);
  assert.equal(metrics.decoded_audio_samples_per_channel, frames);
  assert.ok(metrics.decoded_audio_rms_dbfs < -5);
  assert.ok(metrics.decoded_audio_peak_dbfs < 0);
  assert.ok(Math.abs(metrics.stereo_correlation - 1) < 0.01);
  assert.equal(metrics.per_second_rms.length, 2);
  assert.equal(estimateBpm(metrics.per_second_rms), null, 'flat tone has no beat flux');
});

test('parseEbur128 reads integrated loudness, LRA and true peak', () => {
  const stderr = [
    '[Parsed_ebur128_0 @ 0x1] Summary:',
    '  Integrated loudness:',
    '    I:         -12.9 LUFS',
    '  Loudness range:',
    '    LRA:        3.0 LU',
    '  True peak:',
    '    Peak:       -1.1 dBFS',
  ].join('\n');
  assert.deepEqual(parseEbur128(stderr), { integrated_lufs: -12.9, lra_lu: 3, true_peak_dbfs: -1.1 });
});

test('timecode helpers and publish copy stay aligned with scenes', () => {
  const scenes = [
    { id: 'a', title: '开场', subtitle: '第一句', duration: 3 },
    { id: 'b', title: '演示', subtitle: '第二句', duration: 5 },
  ];
  assert.deepEqual(sampleTimecodes(8, 4), [1, 3, 5, 7]);
  assert.deepEqual(storyboardTimecodes(scenes, 2), [0.75, 2.25, 4.25, 6.75]);
  const table = buildTimecodeTable(scenes);
  assert.equal(table[0].start, '00:00');
  assert.equal(table[1].start, '00:03');
  const copy = buildPublishCopyMarkdown({ name: 'Demo', brief: { productName: '三尺讲台', goal: '演示' }, scenes });
  assert.ok(copy.includes('主推标题'));
  assert.ok(copy.includes('置顶评论'));
  assert.ok(copy.includes('安全与口径提醒'));
  assert.ok(copy.includes('制作备注（不对外）'));
  assert.ok(copy.includes('00:00–00:03'));
});

test('pitch, ducking and publishing preset are supported', () => {
  const ttsArgs = buildTtsArgs({ voice: 'zh-CN-XiaoxiaoNeural', rate: '+5%', pitch: '+2Hz', text: '你好', output: 'a.mp3' });
  assert.ok(ttsArgs.includes('--pitch'));
  assert.ok(ttsArgs.includes('+2Hz'));
  const mix = buildAudioMixArgs({ voicePath: 'v.mp3', musicPath: 'm.wav', ducking: true, loudnessTarget: -12.9, output: 'o.m4a' }).join(' ');
  assert.ok(mix.includes('sidechaincompress'));
  assert.ok(mix.includes('loudnorm=I=-12.9'));
  assert.deepEqual(FORMAT_SIZES['publish-9x16'], [1080, 1920]);
  const plan = buildRenderPlan({ id: 'p', name: 'Demo', brief: {}, scenes: [] }, { ratio: 'publish-9x16' });
  assert.equal(plan.canvas.width, 1080);
  assert.equal(plan.canvas.height, 1920);
});

test('SHA256 manifests match the actual files', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'edu-verify-hash-'));
  await fs.writeFile(path.join(dir, 'a.txt'), 'hello');
  await fs.writeFile(path.join(dir, 'b.txt'), 'world');
  const sums = await buildSha256Sums(['a.txt', 'b.txt'], dir);
  const hashA = await sha256File(path.join(dir, 'a.txt'));
  assert.ok(sums.includes(`${hashA}  a.txt`));
  assert.equal(buildDeliverReadme({ name: 'Demo', brief: {} }, { probe: {} }, ['a.txt']).includes('- a.txt'), true);
});

test('service.verify and service.deliver produce a full acceptance package from a real MP4', async (t) => {
  if (!existsSync(VERIFIED_FFMPEG)) {
    t.skip('verified ffmpeg not available on this machine');
    return;
  }
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'edu-verify-e2e-'));
  const store = new Store({ dataRoot: root });
  const service = new ShotService({ store, dataRoot: root, ffmpegPath: VERIFIED_FFMPEG });
  await service.init();
  const created = await service.create({
    name: '验收样片',
    brief: { productName: '三尺讲台', goal: '验收演示', proof: ['真实界面'], forbidden: ['保证提分'] },
  });
  const project = created.project;
  const renderDir = path.join(store.exportDir(project.id), 'render-test');
  await fs.mkdir(renderDir, { recursive: true });
  const video = path.join(renderDir, 'sample-1080x1920.mp4');
  const cover = path.join(renderDir, 'sample-cover.png');
  // Generate a 2s H.264 1080x1920 MP4 with audio and a matching cover PNG.
  const args = [
    '-y', '-v', 'error',
    '-f', 'lavfi', '-i', 'testsrc2=size=1080x1920:rate=30:duration=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-shortest', video,
  ];
  const encoded = spawnSync(VERIFIED_FFMPEG, args, { encoding: 'utf8' });
  assert.equal(encoded.status, 0, encoded.stderr);
  const frame = spawnSync(VERIFIED_FFMPEG, ['-y', '-v', 'error', '-i', video, '-frames:v', '1', cover], { encoding: 'utf8' });
  assert.equal(frame.status, 0, frame.stderr);

  const withRender = {
    ...project,
    renders: [{ dir: renderDir, video, cover, subtitles: path.join(renderDir, 'subtitles.srt'), width: 1080, height: 1920, audioPath: null }],
    scenes: [
      { id: 's1', title: '开场', subtitle: '第一句', duration: 1 },
      { id: 's2', title: '演示', subtitle: '第二句', duration: 1 },
    ],
    revision: project.revision + 1,
  };
  await store.writeProject(withRender, { expectedRevision: project.revision });

  const verified = await service.verify({ projectId: project.id });
  assert.equal(verified.report.probe.width, 1080);
  assert.equal(verified.report.probe.height, 1920);
  assert.equal(verified.report.decoded_video_frames, 60);
  assert.ok(verified.report.decoded_audio_samples_per_channel > 0);
  assert.ok(verified.report.first_frame_vs_cover_mad < 5);
  assert.ok(verified.files.includes('验收报告.json'));
  assert.ok(verified.files.includes('SHA256SUMS.txt'));
  const reportFromDisk = JSON.parse(await fs.readFile(verified.reportPath, 'utf8'));
  assert.deepEqual(reportFromDisk.delivery_files, verified.files, 'report lists the exact delivered filenames');

  const delivered = await service.deliver({ projectId: project.id, baseRevision: withRender.revision });
  assert.ok(delivered.files.some((name) => name.endsWith('.mp4')));
  assert.ok(delivered.files.some((name) => name.includes('封面')));
  assert.ok(delivered.files.some((name) => name.includes('分镜总览')));
  assert.ok(delivered.files.some((name) => name.includes('完整抽帧验收')));
  const sums = await fs.readFile(path.join(delivered.dir, 'SHA256SUMS.txt'), 'utf8');
  for (const name of delivered.files.filter((item) => item !== 'SHA256SUMS.txt')) {
    assert.ok(sums.includes(`  ${name}`), `SHA256SUMS contains ${name}`);
  }
  const reportFromDeliver = JSON.parse(await fs.readFile(path.join(delivered.dir, '验收报告.json'), 'utf8'));
  assert.deepEqual(reportFromDeliver.delivery_files, delivered.files, 'delivered report lists exact filenames');
  // Contact sheets must actually exist and be non-empty.
  const overview = await fs.stat(path.join(delivered.dir, `${'验收样片'}-分镜总览.jpg`));
  assert.ok(overview.size > 1000);
});

