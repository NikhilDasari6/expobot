#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const SFX_DIR = path.join(ROOT, 'demo-video', 'build', 'sfx');

fs.mkdirSync(SFX_DIR, { recursive: true });

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    stdio: 'inherit',
  });
}

// 1. key.mp3 (0.07s): crisp mechanical keycap click for Alt+Shift+E
const keyPath = path.join(SFX_DIR, 'key.mp3');
ffmpeg([
  '-f', 'lavfi',
  '-i', "aevalsrc='(0.75*sin(2*PI*1650*t)*exp(-115*t)+0.45*sin(2*PI*380*t)*exp(-75*t)+0.18*sin(2*PI*3400*t)*exp(-210*t))':s=48000:d=0.07",
  '-af', 'highpass=f=120,lowpass=f=5600,afade=t=in:st=0:d=0.002,afade=t=out:st=0.045:d=0.025,volume=1.1,aformat=channel_layouts=stereo',
  '-c:a', 'libmp3lame', '-b:a', '192k', keyPath,
]);

// 2. pop.mp3 (0.09s): clean glass/wood tactile UI click
const popPath = path.join(SFX_DIR, 'pop.mp3');
ffmpeg([
  '-f', 'lavfi',
  '-i', "aevalsrc='(0.68*sin(2*PI*920*t)*exp(-52*t)+0.32*sin(2*PI*2400*t)*exp(-95*t))':s=48000:d=0.09",
  '-af', 'lowpass=f=4200,afade=t=in:st=0:d=0.004,afade=t=out:st=0.06:d=0.03,aformat=channel_layouts=stereo',
  '-c:a', 'libmp3lame', '-b:a', '192k', popPath,
]);

// 3. whoosh.mp3 (0.38s): smooth tight band-passed pink-noise sweep
const whooshPath = path.join(SFX_DIR, 'whoosh.mp3');
ffmpeg([
  '-f', 'lavfi',
  '-i', 'anoisesrc=color=pink:duration=0.38:sample_rate=48000:amplitude=0.72',
  '-af', "highpass=f=220,lowpass=f=2600,bandpass=f=880:w=600,volume='sin(PI*t/0.38)*sin(PI*t/0.38)*1.7':eval=frame,afade=t=in:st=0:d=0.04,afade=t=out:st=0.22:d=0.16,aformat=channel_layouts=stereo",
  '-c:a', 'libmp3lame', '-b:a', '192k', whooshPath,
]);

// 4. swell.mp3 (1.10s): warm harmonic chord decay (D4 + A4 + F#5)
const swellPath = path.join(SFX_DIR, 'swell.mp3');
ffmpeg([
  '-f', 'lavfi',
  '-i', "aevalsrc='(0.32*sin(2*PI*293.66*t)+0.28*sin(2*PI*440.0*t)+0.22*sin(2*PI*739.99*t))*exp(-1.35*t)':s=48000:d=1.10",
  '-af', 'lowpass=f=2100,afade=t=in:st=0:d=0.14,afade=t=out:st=0.62:d=0.48,volume=0.95,aformat=channel_layouts=stereo',
  '-c:a', 'libmp3lame', '-b:a', '192k', swellPath,
]);

for (const file of [keyPath, popPath, whooshPath, swellPath]) {
  const dur = execFileSync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file,
  ], { encoding: 'utf8' }).trim();
  console.log(`Generated ${path.basename(file)} (${Number(dur).toFixed(3)}s)`);
}
