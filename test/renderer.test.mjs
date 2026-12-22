import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCoverArgs, buildFinalAudioFilter, buildSegmentArgs, buildVisualFilter, makeSolidBmp, resolveCoverImage } from '../lib/renderer.js';

test('makeSolidBmp creates a valid 24-bit BMP header', () => {
  const bmp = makeSolidBmp('#6d5bd0', 16);
  assert.equal(bmp.toString('ascii', 0, 2), 'BM');
  assert.equal(bmp.readUInt16LE(26), 1);
  assert.equal(bmp.readUInt16LE(28), 24);
  assert.equal(bmp.readInt32LE(18), 16);
});

test('buildCoverArgs fits the whole image into the requested cover size', () => {
  const args = buildCoverArgs({ image: 'source.png', width: 1920, height: 1080, output: 'cover-16x9.png', background: '#0f172a', fit: 'contain' });
  const joined = args.join(' ');
  assert.ok(joined.includes('scale=1920:1080:force_original_aspect_ratio=decrease'));
  assert.ok(joined.includes('pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0f172a'));
  assert.ok(args.includes('cover-16x9.png'));
});

test('buildCoverArgs fills the frame by default', () => {
  const args = buildCoverArgs({ image: 'source.png', width: 1920, height: 1080, output: 'cover.png', background: '#0f172a' });
  const joined = args.join(' ');
  assert.ok(joined.includes('scale=1920:1080:force_original_aspect_ratio=increase'));
  assert.ok(joined.includes('crop=1920:1080'));
  assert.ok(!joined.includes('gblur'));
});

test('buildCoverArgs can still use blurred full-screen background', () => {
  const args = buildCoverArgs({ image: 'source.png', width: 1920, height: 1080, output: 'cover.png', background: '#0f172a', fit: 'blur' });
  const joined = args.join(' ');
  assert.ok(joined.includes('-filter_complex'));
  assert.ok(joined.includes('split=2[bg][fg]'));
  assert.ok(joined.includes('gblur=sigma=24'));
  assert.ok(joined.includes('overlay=(W-w)/2:(H-h)/2'));
  assert.ok(args.includes('-map'));
  assert.ok(args.includes('[v]'));
});

test('smart fit blurs mismatched aspect ratios without cropping', () => {
  const visual = buildVisualFilter({ width: 1440, height: 2560, background: '#0f172a', fit: 'smart', imageRatio: 1080 / 1260 });
  assert.equal(visual.complex, true);
  assert.ok(visual.filter.includes('force_original_aspect_ratio=decrease'));
  assert.ok(visual.filter.includes('gblur=sigma=24'));
  assert.ok(visual.filter.includes('overlay=(W-w)/2:(H-h)/2'));
});

test('smart fit crops when the image ratio matches the target', () => {
  const visual = buildVisualFilter({ width: 1440, height: 2560, background: '#0f172a', fit: 'smart', imageRatio: 1080 / 1920 });
  assert.equal(visual.complex, false);
  assert.ok(visual.filter.includes('scale=1440:2560:force_original_aspect_ratio=increase'));
  assert.ok(visual.filter.includes('crop=1440:2560'));
  assert.ok(!visual.filter.includes('gblur'));
});

test('buildFinalAudioFilter uses phone loudness and manual gain', () => {
  const filter = buildFinalAudioFilter({ audioTarget: 'phone', gainDb: 3 });
  assert.ok(filter.includes('loudnorm=I=-16:TP=-1.5:LRA=11'));
  assert.ok(filter.includes('volume=3dB'));
  assert.ok(filter.includes('alimiter=limit=0.95'));
});

test('buildFinalAudioFilter supports computer loudness', () => {
  const filter = buildFinalAudioFilter({ audioTarget: 'computer', gainDb: 0 });
  assert.ok(filter.includes('loudnorm=I=-14:TP=-1.5:LRA=11'));
  assert.ok(!filter.includes('volume='));
});

test('resolveCoverImage prefers the configured cover asset', () => {
  const project = {
    assets: [
      { id: 'a1', path: 'C:/images/scene-01.png' },
      { id: 'a2', path: 'C:/images/cover.png' },
    ],
    cover: { assetId: 'a2', assetPath: 'C:/images/cover.png' },
  };
  assert.equal(resolveCoverImage(project), 'C:/images/cover.png');
  assert.equal(resolveCoverImage({ ...project, cover: null }), null);
});

test('buildSegmentArgs clean mode keeps image full-frame with bottom TV subtitle only', () => {
  const args = buildSegmentArgs({
    image: 'cover.png',
    duration: 5,
    width: 1080,
    height: 1920,
    title: '三尺讲台',
    subtitle: "老师: 100% 好用",
    fontFile: 'C:/Windows/Fonts/msyh.ttc',
    titleFontSize: 64,
    subtitleFontSize: 44,
    textColor: '#ffcc00',
    background: '#0f172a',
    fit: 'contain',
    fx: 'clean',
    output: 'scene-01.mp4',
  });
  const joined = args.join(' ');
  assert.ok(joined.includes('scale=1080:1920:force_original_aspect_ratio=decrease:flags=lanczos'));
  assert.ok(joined.includes('pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=0x0f172a'));
  assert.ok(!joined.includes('drawbox=x=0:y=0:w=iw:h=150'));
  assert.ok(!joined.includes('drawbox=x=0:y=ih-200:w=iw:h=200'));
  assert.ok(joined.includes('borderw='));
  assert.ok(joined.includes("x=(w-text_w)/2:y='h-"));
  assert.ok(joined.includes('100\\%'));
  assert.ok(joined.includes('fontfile='));
  assert.ok(joined.includes('drawtext='));
  assert.ok(joined.includes('fontcolor=#ffcc00'));
  assert.ok(joined.includes('-profile:v high'));
  assert.ok(joined.includes('-preset slow'));
  assert.ok(joined.includes('-crf 15'));
  assert.ok(joined.includes('aq-mode=3:aq-strength=0.9'));
  assert.ok(joined.includes('yuv420p'));
  assert.ok(!joined.includes('三尺讲台'));
  assert.ok(args.includes('cover.png'));
  assert.ok(args.includes('scene-01.mp4'));
});

test('buildSegmentArgs hero effect focuses on a large picture with bottom TV subtitle and high quality encoding', () => {
  const args = buildSegmentArgs({
    image: 'cover.png',
    duration: 4,
    width: 1440,
    height: 2560,
    title: '三尺讲台',
    subtitle: '把整个教学流程装进一个工作台',
    fontFile: 'C:/Windows/Fonts/msyh.ttc',
    titleFontSize: 56,
    subtitleFontSize: 48,
    textColor: '#ffffff',
    background: '#0f172a',
    accent: '#2f6feb',
    fit: 'smart',
    fx: 'hero',
    sceneIndex: 2,
    sceneTotal: 5,
    navItems: ['开场', '三尺讲台', '功能'],
    watermark: '三尺讲台',
    output: 'scene-02.mp4',
  });
  const joined = args.join(' ');
  assert.ok(joined.includes('-filter_complex'));
  assert.ok(joined.includes('gradients='));
  assert.ok(joined.includes('zoompan='));
  assert.ok(joined.includes('gblur=sigma=10'));
  assert.ok(joined.includes('overlay='));
  assert.ok(joined.includes('flags=lanczos'));
  assert.ok(joined.includes('borderw='));
  assert.ok(joined.includes("if(lt(t,0.16)"));
  assert.ok(joined.includes('fade=t=in'));
  assert.ok(joined.includes('fade=t=out'));
  assert.ok(joined.includes('把整个教学流程装进一个工作台'));
  assert.ok(!joined.includes('三尺讲台'));
  assert.ok(!joined.includes('开场'));
  assert.ok(!joined.includes('02 / 05'));
  assert.ok(!joined.includes('drawbox=x=0:y=0:w=iw:h=150'));
  assert.ok(!args.includes('-loop'));
  assert.ok(joined.includes('-preset slow'));
  assert.ok(joined.includes('-crf 15'));
  assert.ok(joined.includes('aq-mode=3:aq-strength=0.9'));
  assert.ok(args.includes('-t'));
  assert.ok(args.includes('4'));
});

test('buildSegmentArgs kinetic effect uses large framed fast zoom and clean has no motion filters', () => {
  const kinetic = buildSegmentArgs({
    image: 'cover.png',
    duration: 3,
    width: 1920,
    height: 1080,
    title: '功能亮点',
    subtitle: '一句话说清核心卖点',
    fontFile: 'C:/Windows/Fonts/msyh.ttc',
    titleFontSize: 56,
    subtitleFontSize: 48,
    textColor: '#ffffff',
    background: '#0f172a',
    accent: '#2f6feb',
    fit: 'smart',
    fx: 'kinetic',
    output: 'scene-01.mp4',
  });
  const kineticJoined = kinetic.join(' ');
  assert.ok(kineticJoined.includes('gradients='));
  assert.ok(kineticJoined.includes("zoompan=z='1.035+0.1*on/90'"));
  assert.ok(kineticJoined.includes('[cardglow]'));
  assert.ok(!kineticJoined.includes('[bgv][cardimg]overlay=0:0'));
  assert.ok(kineticJoined.includes('flags=lanczos'));
  assert.ok(kineticJoined.includes('borderw='));
  assert.ok(!kineticJoined.includes('功能亮点'));

  const clean = buildSegmentArgs({
    image: 'cover.png',
    duration: 3,
    width: 1920,
    height: 1080,
    title: '纯净版',
    subtitle: '无动效',
    fontFile: 'C:/Windows/Fonts/msyh.ttc',
    titleFontSize: 56,
    subtitleFontSize: 48,
    textColor: '#ffffff',
    background: '#0f172a',
    fit: 'contain',
    fx: 'clean',
    output: 'scene-clean.mp4',
  });
  const cleanJoined = clean.join(' ');
  assert.ok(clean.includes('-vf'));
  assert.ok(cleanJoined.includes('borderw='));
  assert.ok(!cleanJoined.includes('gradients='));
  assert.ok(!cleanJoined.includes('zoompan='));
  assert.ok(!cleanJoined.includes('fade=t='));
  assert.ok(!cleanJoined.includes('纯净版'));
});

test('buildSegmentArgs videoInput loops the video, avoids zoompan and never uses -loop 1', () => {
  const args = buildSegmentArgs({
    image: 'capture.mp4',
    duration: 5,
    width: 1080,
    height: 1920,
    title: '桌面自动抓图',
    subtitle: '点开插件市场',
    fontFile: 'C:/Windows/Fonts/msyh.ttc',
    background: '#0f172a',
    accent: '#2f6feb',
    fit: 'smart',
    fx: 'hero',
    output: 'scene-video.mp4',
    videoInput: true,
  });
  const joined = args.join(' ');
  assert.ok(args.includes('-stream_loop'));
  assert.ok(args.includes('-1'));
  assert.ok(!joined.includes('-loop 1'));
  assert.ok(!joined.includes('zoompan='));
  assert.ok(joined.includes('fps=30'));
  assert.ok(joined.includes('overlay=x='));
  assert.ok(args.includes('capture.mp4'));
});

test('buildSegmentArgs videoInput overrides clean fx with hero', () => {
  const args = buildSegmentArgs({
    image: 'capture.mp4',
    duration: 3,
    width: 1080,
    height: 1920,
    background: '#0f172a',
    fit: 'smart',
    fx: 'clean',
    output: 'scene-video.mp4',
    videoInput: true,
  });
  const joined = args.join(' ');
  assert.ok(joined.includes('gradients='));
  assert.ok(!joined.includes('-loop 1'));
});
