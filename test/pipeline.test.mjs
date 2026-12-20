import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAudioMixArgs, buildTtsArgs, VERIFIED_FFMPEG } from '../lib/pipeline.js';

test('buildTtsArgs carries voice, rate, text and output', () => {
  const args = buildTtsArgs({
    voice: 'zh-CN-XiaoxiaoNeural',
    rate: '+8%',
    text: '三尺讲台',
    output: 'voice-01.mp3',
  });
  assert.deepEqual(args, [
    '--voice', 'zh-CN-XiaoxiaoNeural',
    '--rate', '+8%',
    '--text', '三尺讲台',
    '--write-media', 'voice-01.mp3',
  ]);
});

test('buildAudioMixArgs normalizes volume, fades and 48kHz stereo output', () => {
  const args = buildAudioMixArgs({
    voicePath: 'voice.mp3',
    musicPath: 'bed.wav',
    volume: 2,
    fadeIn: 1,
    fadeOut: 2,
    fadeOutAt: 25,
    output: 'mix.m4a',
  });
  const joined = args.join(' ');
  assert.ok(joined.includes('volume=1'));
  assert.ok(joined.includes('afade=t=in:st=0:d=1'));
  assert.ok(joined.includes('afade=t=out:st=25:d=2'));
  assert.ok(joined.includes('loudnorm=I=-14:TP=-1.5:LRA=11'));
  assert.ok(joined.includes('-ar 48000'));
  assert.ok(joined.includes('-ac 2'));
  assert.ok(args.includes('mix.m4a'));
});

test('verified ffmpeg path is recorded', () => {
  assert.match(VERIFIED_FFMPEG, /ffmpeg\.exe$/i);
});
