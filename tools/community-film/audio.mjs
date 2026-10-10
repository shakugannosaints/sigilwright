import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { input, repo, generated, scratch, film, dirs, run } from './common.mjs';

await dirs();
const appleScene = film.scenes.find(s => s.id === 'badapple');
const at = (id, offset) => film.scenes.find(s => s.id === id).start + offset;
const audioSources = path.join(generated, 'audio');
await fs.mkdir(audioSources, { recursive: true });
const workshopSource = path.join(audioSources, 'workshop-source.mp3');
const appleSource = path.join(audioSources, 'badapple-50-62-source.flac');
if (existsSync(path.join(repo, 'public/audio/workshop_night.mp3'))) await fs.copyFile(path.join(repo, 'public/audio/workshop_night.mp3'), workshopSource);
if (existsSync(path.join(input, 'bad-apple-full.mp4'))) await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '50', '-i', path.join(input, 'bad-apple-full.mp4'), '-t', '12', '-vn', '-c:a', 'flac', appleSource]);
const measurements = {};
function parseLoudness(stderr) {
  const blocks = stderr.match(/\{\s*"input_i"[\s\S]*?\}/g);
  if (!blocks?.length) throw new Error('FFmpeg did not return a loudness measurement');
  return JSON.parse(blocks.at(-1));
}
async function normalize(id, sourceArgs, target, destination) {
  const filter = `loudnorm=I=${target}:TP=-1.5:LRA=9`;
  const first = await run('ffmpeg', ['-hide_banner', ...sourceArgs, '-vn', '-af', `${filter}:print_format=json`, '-f', 'null', '-']);
  const m = parseLoudness(first.stderr);
  const second = await run('ffmpeg', ['-hide_banner', '-y', ...sourceArgs, '-vn', '-af', `${filter}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true:print_format=json`, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s24le', destination]);
  measurements[id] = { target, before: m, after: parseLoudness(second.stderr) };
  console.log(`${id}: ${m.input_i} → ${measurements[id].after.output_i} LUFS`);
}
const bgm = path.join(scratch, 'workshop-normalized.wav'), bad = path.join(scratch, 'badapple-normalized.wav');
await normalize('workshop', ['-i', workshopSource, '-t', String(appleScene.start + .6)], -18, bgm);
await normalize('badApple', ['-i', appleSource], -19, bad);

// Quiet deterministic pencil sounds and small bell overtones, with no sharp impact transient.
const rate = 48000, frames = rate * film.duration, samples = new Float32Array(frames * 2);
const cues = [
  { at: at('simple', .28), length: .75, hz: 523.25, gain: .007, noise: .002 },
  { at: at('simple', 1.20), length: .80, hz: 659.25, gain: .006, noise: .001 },
  { at: at('nested', .30), length: 1.1, hz: 783.99, gain: .006, noise: 0 },
  { at: at('hollow', 1.05), length: 1.2, hz: 392.00, gain: .005, noise: .0015 },
  { at: at('sun', .50), length: 1.4, hz: 659.25, gain: .007, noise: .001 },
  { at: at('sentries', .45), length: .40, hz: 261.63, gain: .008, noise: .001 },
  { at: at('lucky', 3.40), length: 1.2, hz: 783.99, gain: .006, noise: 0 },
];
let seed = 73417;
for (const cue of cues) {
  let lowNoise = 0;
  for (let i = 0; i < cue.length * rate; i++) {
    const t = i / rate, attack = 1 - Math.exp(-t * 42), decay = Math.exp(-t * 5.3), release = Math.min(1, (cue.length - t) / .16);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    lowNoise = lowNoise * .90 + (seed / 4294967296 * 2 - 1) * .10;
    const tone = Math.sin(2 * Math.PI * cue.hz * t) + .22 * Math.sin(2 * Math.PI * cue.hz * 2 * t);
    const v = attack * decay * release * (tone * cue.gain + lowNoise * cue.noise);
    const j = (Math.round(cue.at * rate) + i) * 2;
    samples[j] += v; samples[j + 1] += v * .94;
  }
}
const pcm = Buffer.alloc(samples.length * 2);
samples.forEach((v, i) => pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
const header = Buffer.alloc(44);
header.write('RIFF'); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22); header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 4, 28);
header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
const sfx = path.join(scratch, 'quiet-sfx.wav'); await fs.writeFile(sfx, Buffer.concat([header, pcm]));
const mix = path.join(scratch, 'premaster.wav');
await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', bgm, '-i', bad, '-i', sfx,
  '-filter_complex', `[0:a]afade=t=in:st=0:d=0.45,afade=t=out:st=${appleScene.start}:d=0.6[a];[1:a]afade=t=in:st=0:d=0.6,afade=t=out:st=11.2:d=0.8,adelay=${appleScene.start * 1000}|${appleScene.start * 1000}[b];[a][b][2:a]amix=inputs=3:duration=longest:normalize=0,atrim=duration=${film.duration}[m]`,
  '-map', '[m]', '-ar', '48000', '-c:a', 'pcm_s24le', mix]);
await normalize('master', ['-i', mix], -18, path.join(generated, 'master.wav'));
await fs.writeFile(path.join(generated, 'audio-report.json'), JSON.stringify({ ...measurements, cues,
  crossfade: { start: appleScene.start, end: appleScene.start + .6 }, endFade: { start: film.duration - .8, end: film.duration }, voiceover: false }, null, 2));
