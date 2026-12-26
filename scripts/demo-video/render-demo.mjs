#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const BUILD_DIR = path.join(ROOT, 'demo-video', 'build');
const OUTPUT_DIR = path.join(ROOT, 'demo-video', 'output');
const REMOTION_DIR = path.join(ROOT, 'demo-video', 'remotion');
const PUBLIC_MEDIA = path.join(REMOTION_DIR, 'public', 'media');
const FRAMES_DIR = path.join(BUILD_DIR, 'frames');
const QA_DIR = path.join(OUTPUT_DIR, 'qa');

const TOTAL_FRAMES = 1620; // 27.00s @ 60fps
const MODE_VIDEO_ONLY = process.argv.includes('--video-only');
const MODE_MUX_AUDIO = process.argv.includes('--mux-audio');

fs.mkdirSync(OUTPUT_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_MEDIA, { recursive: true });
fs.mkdirSync(QA_DIR, { recursive: true });

const GPU_ENV = {
  ...process.env,
  __NV_PRIME_RENDER_OFFLOAD: '1',
  __GLX_VENDOR_LIBRARY_NAME: 'nvidia',
  __EGL_VENDOR_LIBRARY_FILENAMES: '/usr/share/glvnd/egl_vendor.d/10_nvidia.json',
  NODE_OPTIONS: '--dns-result-order=ipv4first',
};

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: GPU_ENV,
    ...opts,
  });
  if (res.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} exited with code ${res.status}`);
  }
}

function stageMedia(includeMusic = true) {
  const files = [
    [path.join(BUILD_DIR, 'clips', 'docs-live.mp4'), 'docs-live.mp4'],
    [path.join(BUILD_DIR, 'clips', 'code-bug-live.mp4'), 'code-bug-live.mp4'],
    [path.join(BUILD_DIR, 'clips', 'glass-modes-live.mp4'), 'glass-modes-live.mp4'],
    [path.join(BUILD_DIR, 'sfx', 'key.mp3'), 'key.mp3'],
    [path.join(BUILD_DIR, 'sfx', 'pop.mp3'), 'pop.mp3'],
    [path.join(BUILD_DIR, 'sfx', 'whoosh.mp3'), 'whoosh.mp3'],
    [path.join(BUILD_DIR, 'sfx', 'swell.mp3'), 'swell.mp3'],
  ];
  if (includeMusic && fs.existsSync(path.join(BUILD_DIR, 'music.mp3'))) {
    files.push([path.join(BUILD_DIR, 'music.mp3'), 'music.mp3']);
  }
  for (const [src, dstName] of files) {
    fs.copyFileSync(src, path.join(PUBLIC_MEDIA, dstName));
  }
}

function normalizeAndDetectFrames(dir) {
  const files = fs.readdirSync(dir).filter((f) => /^element-\d+\.jpe?g$/i.test(f));
  if (files.length === 0) {
    throw new Error(`No rendered JPEG frames found in ${dir}`);
  }
  // Remotion pads frame numbers to 3 digits (<1000) or 4 digits (>=1000); normalize all to 4 digits for ffmpeg
  let ext = 'jpeg';
  for (const f of files) {
    const m = f.match(/^element-(\d+)\.(jpe?g)$/i);
    if (!m) continue;
    ext = m[2].toLowerCase();
    const padded = `element-${String(Number(m[1])).padStart(4, '0')}.${ext}`;
    if (f !== padded) {
      fs.renameSync(path.join(dir, f), path.join(dir, padded));
    }
  }
  return { pattern: `element-%04d.${ext}`, count: files.length, startNumber: 0 };
}

function buildProps(timeline, enableAudio) {
  const propsPath = path.join(BUILD_DIR, enableAudio ? 'remotion-props-audio.json' : 'remotion-props-video.json');
  fs.writeFileSync(
    propsPath,
    JSON.stringify(
      {
        docs: { name: timeline.docs.name, totalSec: timeline.docs.totalSec, events: timeline.docs.events },
        codeBug: { name: timeline.codeBug.name, totalSec: timeline.codeBug.totalSec, events: timeline.codeBug.events },
        glassModes: { name: timeline.glassModes.name, totalSec: timeline.glassModes.totalSec, events: timeline.glassModes.events },
        enableAudio,
      },
      null,
      2,
    ),
  );
  return propsPath;
}

function bundleOnce(bundleDir) {
  fs.rmSync(bundleDir, { recursive: true, force: true });
  console.log('[render] Bundling Remotion studio once...');
  run(
    'npx',
    ['--no-install', 'remotion', 'bundle', 'src/index.ts', `--out-dir=${bundleDir}`, '--log=warn'],
    { cwd: REMOTION_DIR },
  );
}

function generateQa(videoPath) {
  const contactSheet = path.join(QA_DIR, 'contact-sheet-v2.jpg');
  run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', videoPath,
    '-vf', 'fps=16/27,scale=640:-1,tile=4x4:padding=8:margin=8:color=0x090b10',
    '-frames:v', '1',
    '-q:v', '2',
    contactSheet,
  ]);

  const heroTimes = [
    ['v2-1-intro.png', 1.8],
    ['v2-2-docs.png', 5.8],
    ['v2-3-codebug.png', 12.6],
    ['v2-4a-screenshot.png', 17.0],
    ['v2-4b-light.png', 19.6],
    ['v2-4c-ollama.png', 21.8],
    ['v2-5-outro.png', 25.8],
  ];
  for (const [fname, sec] of heroTimes) {
    run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-ss', String(sec),
      '-i', videoPath,
      '-frames:v', '1',
      path.join(QA_DIR, fname),
    ]);
  }
  console.log(`[qa] Wrote contact-sheet-v2.jpg + ${heroTimes.length} hero stills to ${QA_DIR}`);
}

async function main() {
  const timeline = JSON.parse(fs.readFileSync(path.join(BUILD_DIR, 'timeline.json'), 'utf8'));
  const bundleDir = path.join(BUILD_DIR, 'bundle');
  const glMode = 'egl';

  if (!MODE_MUX_AUDIO) {
    // Phase A: Pure visual frame render on RTX 3050 before music generation
    stageMedia(false);
    const propsVideoPath = buildProps(timeline, false);
    bundleOnce(bundleDir);

    fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
    fs.mkdirSync(FRAMES_DIR, { recursive: true });

    const commonRemotionFlags = [
      `--props=${propsVideoPath}`,
      '--browser-executable=/usr/bin/chromium',
      '--hardware-acceleration=if-possible',
      '--offthreadvideo-video-threads=2',
      '--offthreadvideo-cache-size-in-bytes=536870912',
      '--concurrency=6',
      '--enable-multiprocess-on-linux',
      '--port=3111',
      '--timeout=90000',
      '--log=warn',
    ];

    const chunks = ['0-299', '300-599', '600-899', '900-1199', '1200-1499', '1500-1619'];
    const tRender0 = Date.now();
    for (const range of chunks) {
      console.log(`[render] Rendering chunk ${range} (1920x1080 @ 60fps) on RTX 3050 (--gl=${glMode})...`);
      run(
        'npx',
        [
          '--no-install', 'remotion', 'render', bundleDir, 'ExpobotDemo1080p60',
          FRAMES_DIR,
          '--sequence', '--image-format=jpeg', '--jpeg-quality=98',
          `--frames=${range}`,
          `--gl=${glMode}`,
          ...commonRemotionFlags,
        ],
        { cwd: REMOTION_DIR },
      );
    }
    console.log(`[render] All ${TOTAL_FRAMES} frames finished in ${((Date.now() - tRender0) / 1000).toFixed(1)}s`);

    const { pattern, count, startNumber } = normalizeAndDetectFrames(FRAMES_DIR);
    console.log(`[render] Found ${count} frames (${pattern}, start=${startNumber})`);
    if (count !== TOTAL_FRAMES) {
      throw new Error(`Expected ${TOTAL_FRAMES} rendered frames, found ${count}`);
    }

    const previewMp4 = path.join(BUILD_DIR, 'preview-silent.mp4');
    run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-framerate', '60',
      '-start_number', String(startNumber),
      '-i', path.join(FRAMES_DIR, pattern),
      '-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', '17', '-b:v', '0',
      '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart',
      previewMp4,
    ]);
    console.log(`[render] Silent preview encoded on NVENC -> ${previewMp4}`);
    generateQa(previewMp4);

    if (MODE_VIDEO_ONLY) {
      console.log('[done] Phase A complete (video-only). Proceed to Visual QA before generating music.');
      return;
    }
  }

  // Phase C: Re-bundle with finalized music.mp3, export WAV audio mix, mux on NVENC + -16 LUFS master + README GIF
  stageMedia(true);
  const propsAudioPath = buildProps(timeline, true);
  bundleOnce(bundleDir);

  const { pattern, count, startNumber } = normalizeAndDetectFrames(FRAMES_DIR);
  if (count !== TOTAL_FRAMES) {
    throw new Error(`Expected ${TOTAL_FRAMES} rendered frames in ${FRAMES_DIR}, found ${count}`);
  }

  const audioWav = path.join(BUILD_DIR, 'audio.wav');
  console.log('[render] Exporting 27.00s mixed audio track (WAV)...');
  run(
    'npx',
    [
      '--no-install', 'remotion', 'render', bundleDir, 'ExpobotDemo1080p60',
      audioWav,
      '--codec=wav',
      `--props=${propsAudioPath}`,
      `--gl=${glMode}`,
      '--browser-executable=/usr/bin/chromium',
      '--enable-multiprocess-on-linux',
      '--port=3111',
      '--timeout=90000',
      '--log=warn',
    ],
    { cwd: REMOTION_DIR },
  );

  const finalMp4 = path.join(OUTPUT_DIR, 'expobot-demo-1080p60.mp4');
  const tEnc0 = Date.now();
  console.log('[render] Encoding final 27s 1080p60 MP4 with NVIDIA NVENC + -16 LUFS loudnorm...');
  run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-framerate', '60',
    '-start_number', String(startNumber),
    '-i', path.join(FRAMES_DIR, pattern),
    '-i', audioWav,
    '-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', '17', '-b:v', '0',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k',
    '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',
    '-shortest',
    '-movflags', '+faststart',
    finalMp4,
  ]);
  console.log(`[render] NVENC encode finished in ${((Date.now() - tEnc0) / 1000).toFixed(1)}s -> ${finalMp4}`);

  // Optimized looping README GIF (720px, 12fps, 2-pass palettegen/paletteuse, target < 8 MB)
  const palettePng = path.join(BUILD_DIR, 'palette-v2.png');
  const finalGif = path.join(OUTPUT_DIR, 'expobot-demo.gif');
  console.log('[render] Generating optimized 2-pass README GIF (720px, 12fps)...');
  run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', finalMp4,
    '-vf', 'fps=12,scale=720:-1:flags=lanczos,palettegen=max_colors=128:stats_mode=diff',
    palettePng,
  ]);
  run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', finalMp4, '-i', palettePng,
    '-lavfi', 'fps=12,scale=720:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    '-loop', '0',
    finalGif,
  ]);

  const probeJson = execFileSync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration,size:stream=codec_name,codec_type,width,height,r_frame_rate',
    '-of', 'json', finalMp4,
  ], { encoding: 'utf8' });
  console.log('[qa] ffprobe:', probeJson.trim());

  const vol = spawnSync('ffmpeg', [
    '-hide_banner', '-i', finalMp4, '-af', 'volumedetect', '-f', 'null', '-',
  ], { encoding: 'utf8' });
  const volLines = (vol.stderr || '').split('\n').filter((l) => /mean_volume|max_volume/.test(l));
  console.log('[qa] loudness:', volLines.join(' | '));

  const gifBytes = fs.statSync(finalGif).size;
  const mp4Bytes = fs.statSync(finalMp4).size;
  console.log(`[done] MP4=${(mp4Bytes / 1024 / 1024).toFixed(2)} MB | GIF=${(gifBytes / 1024 / 1024).toFixed(2)} MB`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
