#!/usr/bin/env node
// Checks a walkthrough MP4 against the fixed output spec.
//
// Usage:
//   node qa-video.cjs <video.mp4> [--json <out.json>] [--fps 60] [--seconds 60] [--lufs -16] [--tolerance 1.5]
//
// Checks: H.264 High, 1920x1080, --fps (default 60), --seconds (default 60) worth of frames ±1 (3600), the duration (±0.05 s),
// yuv420p, BT.709 tags, AAC 48 kHz, integrated loudness at --lufs ±--tolerance (default −16 ±1.5 LUFS) and true
// peak at or below −1 dBTP, no black stretch over 0.3 s and no frozen one over 3 s (the closing hold is shorter).
// Exit 0: all pass. Exit 1: a check failed. Exit 2: usage error or ffprobe/ffmpeg missing.

'use strict';
const fs = require('fs');
const { spawnSync } = require('child_process');

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i > -1 ? args[i + 1] : fallback;
};
const video = args.find((arg, i) => !arg.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
if (!video || !fs.existsSync(video)) {
  console.error('Usage: node qa-video.cjs <video.mp4> [--json out.json] [--fps 60] [--seconds 60] [--lufs -16] [--tolerance 1.5]');
  process.exit(2);
}
const targetFps = Number(option('fps', '60'));
const targetSeconds = Number(option('seconds', '60'));
const targetFrames = Math.round(targetFps * targetSeconds);
const targetLufs = Number(option('lufs', '-16'));
const tolerance = Number(option('tolerance', '1.5'));

function run(cmd, cmdArgs) {
  const result = spawnSync(cmd, cmdArgs, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) {
    console.error(`${cmd} could not run: ${result.error.message}`);
    process.exit(2);
  }
  return result;
}

const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', video]).stdout || '{}');
const videoStream = (probe.streams || []).find(s => s.codec_type === 'video') || {};
const audioStream = (probe.streams || []).find(s => s.codec_type === 'audio') || {};

let frames = Number(videoStream.nb_frames);
if (!Number.isFinite(frames) || frames <= 0) {
  const counted = run('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', video]);
  frames = Number(String(counted.stdout).trim());
}
const fps = (rate => {
  const [n, d] = String(rate || '0/1').split('/').map(Number);
  return d ? n / d : 0;
})(videoStream.avg_frame_rate || videoStream.r_frame_rate);
const duration = Number(probe.format?.duration);

// Loudness: EBU R128 integrated loudness and true peak, from ffmpeg's ebur128 summary.
const loud = run('ffmpeg', ['-hide_banner', '-nostats', '-i', video, '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-']);
const summary = String(loud.stderr).split('Summary:').pop() || '';
const integrated = Number((summary.match(/I:\s*(-?[\d.]+)\s*LUFS/) || [])[1]);
const truePeak = Number((summary.match(/True peak:\s*[\s\S]*?Peak:\s*(-?[\d.]+|-inf)\s*dBFS/) || [])[1]);

// Broken renders: black frames, or a picture that stops moving.
const scan = String(run('ffmpeg', ['-hide_banner', '-nostats', '-i', video, '-an', '-vf', 'scale=640:-2,blackdetect=d=0.3:pix_th=0.08,freezedetect=n=-60dB:d=3', '-f', 'null', '-']).stderr);
const black = [...scan.matchAll(/black_start:([\d.]+)/g)].map(m => `${m[1]} s`);
const frozen = [...scan.matchAll(/freeze_start: ([\d.]+)/g)].map(m => `${m[1]} s`);

const checks = [
  ['video codec H.264 High', videoStream.codec_name === 'h264' && /high/i.test(videoStream.profile || ''), `${videoStream.codec_name} ${videoStream.profile}`],
  ['1920x1080', videoStream.width === 1920 && videoStream.height === 1080, `${videoStream.width}x${videoStream.height}`],
  [`${targetFps} fps`, Math.abs(fps - targetFps) < 0.01, fps.toFixed(3)],
  [`${targetFrames} frames ±1`, Math.abs(frames - targetFrames) <= 1, String(frames)],
  [`${targetSeconds}.0 s ±0.05`, Math.abs(duration - targetSeconds) <= 0.05, String(duration)],
  ['yuv420p', videoStream.pix_fmt === 'yuv420p', videoStream.pix_fmt],
  ['BT.709 tags', videoStream.color_space === 'bt709' && videoStream.color_primaries === 'bt709' && videoStream.color_transfer === 'bt709',
    `${videoStream.color_space}/${videoStream.color_primaries}/${videoStream.color_transfer}`],
  ['AAC audio', audioStream.codec_name === 'aac', audioStream.codec_name || 'none'],
  ['48 kHz', Number(audioStream.sample_rate) === 48000, String(audioStream.sample_rate)],
  [`loudness ${targetLufs} ±${tolerance} LUFS`, Number.isFinite(integrated) && Math.abs(integrated - targetLufs) <= tolerance, `${integrated} LUFS`],
  ['true peak ≤ −1 dBTP', Number.isFinite(truePeak) && truePeak <= -1, `${truePeak} dBTP`],
  ['no black stretch', !black.length, black.length ? `at ${black.join(', ')}` : 'none'],
  ['no frozen stretch', !frozen.length, frozen.length ? `at ${frozen.join(', ')}` : 'none'],
];

const failed = checks.filter(([, pass]) => !pass);
checks.forEach(([name, pass, value]) => console.log(`${pass ? 'PASS' : 'FAIL'}  ${name.padEnd(30)} ${value}`));
console.log(`\n${checks.length - failed.length} pass · ${failed.length} fail`);

const out = option('json');
if (out) {
  fs.writeFileSync(out, JSON.stringify({
    video, frames, fps, duration, integratedLufs: integrated, truePeakDbtp: truePeak,
    checks: checks.map(([name, pass, value]) => ({ name, pass, value })),
  }, null, 2));
}
process.exit(failed.length ? 1 : 0);
