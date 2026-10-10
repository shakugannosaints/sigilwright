import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { output, generated, scratch, filmName, film, dirs, run } from './common.mjs';

await dirs();
const appleScene = film.scenes.find(s => s.id === 'badapple');
const appleCheckStart = appleScene.start + 1;
film.scenes.forEach((s, i) => assert.equal(s.start, i ? film.scenes[i - 1].end : 0, 'Gap or overlap in timeline'));
assert.equal(film.scenes.at(-1).end, film.duration);
assert.ok(!film.scenes.some(s => s.id === 'flower'), 'Removed flower segment is still present');
const file = path.join(output, `${filmName}.mp4`), qa = path.join(output, '验收');
await fs.mkdir(qa, { recursive: true });
const probe = JSON.parse((await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file])).stdout);
const video = probe.streams.find(s => s.codec_type === 'video'), audio = probe.streams.find(s => s.codec_type === 'audio');
assert.equal(video.codec_name, 'h264'); assert.equal(video.width, film.width); assert.equal(video.height, film.height);
assert.equal(video.pix_fmt, 'yuv420p'); assert.equal(video.r_frame_rate, `${film.fps}/1`); assert.equal(Number(video.nb_frames), film.duration * film.fps);
assert.equal(audio.codec_name, 'aac'); assert.equal(Number(audio.sample_rate), 48000); assert.equal(audio.channels, 2);
assert.ok(Math.abs(Number(probe.format.duration) - film.duration) < .04);
const checks = await Promise.all([
  run('ffmpeg', ['-hide_banner', '-v', 'error', '-i', file, '-f', 'null', '-']),
  run('ffmpeg', ['-hide_banner', '-i', file, '-vn', '-af', 'loudnorm=I=-18:TP=-1.5:LRA=9:print_format=json', '-f', 'null', '-']),
  run('ffmpeg', ['-hide_banner', '-i', file, '-an', '-vf', 'blackdetect=d=0.1:pix_th=0.015:pic_th=0.995', '-f', 'null', '-']),
  run('ffmpeg', ['-hide_banner', '-ss', String(appleCheckStart), '-i', file, '-t', '10', '-vn', '-af', 'loudnorm=I=-19:TP=-1.5:LRA=9:print_format=json', '-f', 'null', '-']),
]);
const loudness = stderr => JSON.parse(stderr.match(/\{\s*"input_i"[\s\S]*?\}/g).at(-1));
assert.equal(checks[0].stderr.trim(), '', 'Decode errors');
const mix = loudness(checks[1].stderr), ending = loudness(checks[3].stderr);
assert.ok(Number(mix.input_i) >= -19 && Number(mix.input_i) <= -17, `Unexpected loudness ${mix.input_i}`);
assert.ok(Number(mix.input_tp) <= -1.5, `True peak too high: ${mix.input_tp}`);
assert.ok(Number(ending.input_i) <= -17.8, `Ending is unexpectedly loud: ${ending.input_i}`);
const black = [...checks[2].stderr.matchAll(/black_start:([\d.]+) black_end:([\d.]+) black_duration:([\d.]+)/g)]
  .map(m => ({ start: Number(m[1]), end: Number(m[2]), duration: Number(m[3]) }));
assert.ok(black.every(b => b.start >= film.duration - .8), 'Unexpected black segment before planned ending fade');
const availableAssets = JSON.parse(await fs.readFile(path.join(generated, 'artworks.json'), 'utf8'));
const assets = film.scenes.filter(s => s.file).map(s => {
  const a = availableAssets.find(a => a.id === s.id);
  assert.ok(a, `Missing asset for ${s.id}`); assert.equal(a.source, s.file);
  return a;
});
// AAC must preserve the master timing, including the shifted Bad Apple switch.
const waveforms = [path.join(scratch, 'verify-master.f32'), path.join(scratch, 'verify-encoded.f32')];
await Promise.all([path.join(generated, 'master.wav'), file].map((source, i) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', source, '-vn', '-ar', '8000', '-ac', '1', '-f', 'f32le', waveforms[i]])));
const buffers = await Promise.all(waveforms.map(f => fs.readFile(f)));
const arrays = buffers.map(b => new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4));
assert.ok(Math.abs(arrays[0].length - arrays[1].length) <= 200, 'Audio duration differs from the master');
let xx = 0, yy = 0, xy = 0;
for (let i = 0; i < Math.min(arrays[0].length, arrays[1].length); i++) { const x = arrays[0][i], y = arrays[1][i]; xx += x*x; yy += y*y; xy += x*y; }
const audioCorrelation = xy / Math.sqrt(xx * yy);
assert.ok(audioCorrelation > .995, `Encoded audio does not align with master: ${audioCorrelation}`);
assert.equal(assets.length, 8);
assert.deepEqual(assets.filter(a => a.displayTitle).map(a => a.displayTitle), ['三柱', '幸运星']);
assert.equal(assets.find(a => a.id === 'lucky').primitives.segment, 4901);
assert.equal(assets.find(a => a.id === 'nested').definitions, 3);
const report = {
  file, bytes: (await fs.stat(file)).size, sha256: crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex'),
  duration: Number(probe.format.duration), frames: Number(video.nb_frames), fps: film.fps, dimensions: [video.width, video.height],
  codec: `${video.codec_name}/${video.pix_fmt} + ${audio.codec_name}/${audio.sample_rate}Hz/${audio.channels}ch`,
  integratedLufs: Number(mix.input_i), truePeakDbtp: Number(mix.input_tp), loudnessRangeLu: Number(mix.input_lra),
  badAppleLufs: Number(ending.input_i), badAppleMeasurement: { start: appleCheckStart, end: appleCheckStart + 10 },
  audioCorrelation, blackSegments: black, decodeErrors: [],
  submissions: assets.map(a => ({ id: a.id, source: a.source, sha256: a.sourceHash, shapes: a.shapes })),
};
await fs.writeFile(path.join(qa, 'verification.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
