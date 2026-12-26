import React from 'react';
import { TransitionSeries, linearTiming, springTiming } from '@remotion/transitions';
import {
  AbsoluteFill,
  Audio,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { CameraStage } from './components/CameraStage';
import { GlassShowcase } from './components/GlassShowcase';
import { KeycapOverlay } from './components/KeycapOverlay';
import { LogoOutro } from './components/LogoOutro';
import { TabChaosIntro } from './components/TabChaosIntro';
import { depthSlide, zoomThrough } from './components/transitions';
import type { ExpobotDemoProps } from './types';

const CaptionPill: React.FC<{
  text: string;
  accent?: string;
  enterFrame: number;
  exitFrame: number;
}> = ({ text, accent, enterFrame, exitFrame }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < enterFrame || frame > exitFrame) return null;

  const s = spring({
    frame: frame - enterFrame,
    fps,
    config: { damping: 26, stiffness: 120, mass: 0.9 },
  });
  const out = interpolate(frame, [exitFrame - 18, exitFrame], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        bottom: 52,
        transform: `translate3d(-50%, ${interpolate(s, [0, 1], [22, 0])}px, 0)`,
        opacity: Math.min(s, out),
        padding: '14px 30px',
        borderRadius: 9999,
        background: 'rgba(15, 18, 25, 0.90)',
        border: '1px solid rgba(255, 255, 255, 0.16)',
        boxShadow: '0 18px 46px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.18)',
        color: '#f7f9fd',
        fontFamily: '"Adwaita Sans", system-ui, sans-serif',
        fontSize: 28,
        fontWeight: 600,
        letterSpacing: '-0.02em',
        zIndex: 32,
        whiteSpace: 'nowrap',
      }}
    >
      {text} {accent ? <span style={{ color: '#6db5ff' }}>{accent}</span> : null}
    </div>
  );
};

// Total duration = 210 + 348 + 450 + 528 + 200 - (28 + 30 + 28 + 30) = 1620 frames (27.00s @ 60fps)
export const ExpobotDemo: React.FC<ExpobotDemoProps> = ({
  docs,
  codeBug,
  glassModes,
  enableAudio = true,
}) => {
  const { fps, durationInFrames } = useVideoConfig();

  // Compute exact event frames inside Scene 2 (Docs, 348f) and Scene 3 (Code Bug, 450f)
  const docsStartOffsetSec = Math.max(0, (docs.events.highlightStart ?? 0.83) - 0.55);
  const docsShortcutLocal = Math.max(
    46,
    Math.round(((docs.events.shortcutPress ?? 1.54) - docsStartOffsetSec) * fps),
  );
  const docsCardLocal = Math.max(
    docsShortcutLocal,
    Math.round(((docs.events.cardVisible ?? 1.54) - docsStartOffsetSec) * fps),
  );

  const codeStartOffsetSec = Math.max(0, (codeBug.events.highlightStart ?? 0.74) - 0.55);
  const codeShortcutLocal = Math.max(
    52,
    Math.round(((codeBug.events.shortcutPress ?? 1.43) - codeStartOffsetSec) * fps),
  );
  const codeCopyLocal = Math.min(
    360,
    Math.max(
      codeShortcutLocal + 72,
      Math.round(((codeBug.events.copyClick ?? 2.83) - codeStartOffsetSec) * fps),
    ),
  );

  // Absolute scene start frames for audio cues (accounting for overlapping transitions)
  const s2Start = 210 - 28;        // 182 (3.03s)
  const s3Start = s2Start + 348 - 30; // 500 (8.33s)
  const s4Start = s3Start + 450 - 28; // 922 (15.37s)
  const s5Start = s4Start + 528 - 30; // 1420 (23.67s)

  // Verify Ollama button is fully highlighted in 4c (ollamaTab + 0.30s)
  const screenshotStartSec = Math.max(0, (glassModes.events['stream-done'] ?? 0.22) + 0.12);
  const lightThemeStartSec = Math.max(0, (glassModes.events.lightTheme ?? 1.07) + 0.22);
  const ollamaTabStartSec = Math.max(0, (glassModes.events.ollamaTab ?? 2.53) + 0.30);

  return (
    <AbsoluteFill style={{ background: '#090B10' }}>
      {enableAudio && (
        <>
          <Audio
            src={staticFile('media/music.mp3')}
            volume={(f) =>
              interpolate(
                f,
                [0, 12, durationInFrames - 48, durationInFrames],
                [0.25, 0.88, 0.88, 0],
                { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
              )
            }
          />

          {/* Scene 1 cascading tab pops */}
          {[6, 18, 30, 42, 54].map((f) => (
            <Sequence key={`tab-pop-${f}`} from={f} durationInFrames={12}>
              <Audio src={staticFile('media/pop.mp3')} volume={0.34} />
            </Sequence>
          ))}

          {/* Smooth transition micro-whooshes */}
          <Sequence from={s2Start - 6} durationInFrames={24}>
            <Audio src={staticFile('media/whoosh.mp3')} volume={0.38} />
          </Sequence>
          <Sequence from={s3Start - 6} durationInFrames={24}>
            <Audio src={staticFile('media/whoosh.mp3')} volume={0.42} />
          </Sequence>
          <Sequence from={s4Start - 6} durationInFrames={24}>
            <Audio src={staticFile('media/whoosh.mp3')} volume={0.36} />
          </Sequence>
          <Sequence from={s5Start - 6} durationInFrames={24}>
            <Audio src={staticFile('media/whoosh.mp3')} volume={0.34} />
          </Sequence>

          {/* Scene 2 shortcut & reveal */}
          <Sequence from={s2Start + docsShortcutLocal} durationInFrames={10}>
            <Audio src={staticFile('media/key.mp3')} volume={0.68} />
          </Sequence>
          <Sequence from={s2Start + docsCardLocal + 4} durationInFrames={12}>
            <Audio src={staticFile('media/pop.mp3')} volume={0.48} />
          </Sequence>

          {/* Scene 3 shortcut, reveal & Copy checkmark */}
          <Sequence from={s3Start + codeShortcutLocal} durationInFrames={10}>
            <Audio src={staticFile('media/key.mp3')} volume={0.72} />
          </Sequence>
          <Sequence from={s3Start + codeShortcutLocal + 4} durationInFrames={12}>
            <Audio src={staticFile('media/pop.mp3')} volume={0.50} />
          </Sequence>
          <Sequence from={s3Start + codeCopyLocal} durationInFrames={12}>
            <Audio src={staticFile('media/pop.mp3')} volume={0.64} />
          </Sequence>

          {/* Scene 5 outro harmonic swell */}
          <Sequence from={s5Start + 14} durationInFrames={68}>
            <Audio src={staticFile('media/swell.mp3')} volume={0.58} />
          </Sequence>
        </>
      )}

      <TransitionSeries>
        {/* SCENE 1 (210f / 3.5s): Breathable tab chaos intro */}
        <TransitionSeries.Sequence durationInFrames={210}>
          <TabChaosIntro />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={zoomThrough()}
          timing={springTiming({ config: { damping: 28, stiffness: 80 }, durationInFrames: 28 })}
        />

        {/* SCENE 2 (348f / 5.8s): Live Docs Highlight + Alt+Shift+E */}
        <TransitionSeries.Sequence durationInFrames={348}>
          <CameraStage
            restingScale={1.0}
            restingRadius={0}
            keyframes={[
              { atFrame: 0, scale: 1.0, panX: 0, panY: 0, rotateX: 0, rotateY: 0, radius: 0 },
              {
                atFrame: 24,
                scale: 1.24,
                panX: 8,
                panY: 2,
                rotateX: 0.6,
                rotateY: -0.9,
                radius: 0,
              },
              {
                atFrame: docsCardLocal + 6,
                scale: 1.36,
                panX: -6.5,
                panY: 1.5,
                rotateX: 0.4,
                rotateY: 0.8,
                radius: 0,
              },
            ]}
          >
            <OffthreadVideo
              src={staticFile('media/docs-live.mp4')}
              startFrom={Math.max(0, Math.round(docsStartOffsetSec * fps))}
              muted
              style={{ width: 1920, height: 1080 }}
            />
          </CameraStage>

          <KeycapOverlay triggerFrame={docsShortcutLocal} durationFrames={84} bottom={128} />
          <CaptionPill
            text="Highlight. Shortcut."
            accent="Instant answer."
            enterFrame={docsCardLocal + 16}
            exitFrame={330}
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={depthSlide()}
          timing={springTiming({ config: { damping: 28, stiffness: 80 }, durationInFrames: 30 })}
        />

        {/* SCENE 3 (450f / 7.5s): Live Code Bug Hero */}
        <TransitionSeries.Sequence durationInFrames={450}>
          <CameraStage
            restingScale={1.0}
            restingRadius={0}
            keyframes={[
              { atFrame: 0, scale: 1.0, panX: 0, panY: 0, rotateX: 0, rotateY: 0, radius: 0 },
              {
                atFrame: 26,
                scale: 1.34,
                panX: 10,
                panY: 7,
                rotateX: 0.8,
                rotateY: -1.1,
                radius: 0,
              },
              {
                atFrame: codeShortcutLocal + 8,
                scale: 1.42,
                panX: -8,
                panY: 3,
                rotateX: 0.5,
                rotateY: 1.1,
                radius: 0,
              },
              {
                atFrame: Math.max(codeShortcutLocal + 78, codeCopyLocal - 24),
                scale: 1.54,
                panX: -12,
                panY: 6,
                rotateX: 0.3,
                rotateY: 0.9,
                radius: 0,
              },
            ]}
          >
            <OffthreadVideo
              src={staticFile('media/code-bug-live.mp4')}
              startFrom={Math.max(0, Math.round(codeStartOffsetSec * fps))}
              muted
              style={{ width: 1920, height: 1080 }}
            />
          </CameraStage>

          <KeycapOverlay triggerFrame={codeShortcutLocal} durationFrames={76} bottom={128} />
          <CaptionPill
            text="Fix bugs"
            accent="right beside your code."
            enterFrame={codeShortcutLocal + 24}
            exitFrame={430}
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={zoomThrough()}
          timing={linearTiming({ durationInFrames: 28 })}
        />

        {/* SCENE 4 (528f / 8.8s): 4 calm cross-dissolved feature scenes */}
        <TransitionSeries.Sequence durationInFrames={528}>
          <GlassShowcase
            screenshotStartSec={screenshotStartSec}
            lightThemeStartSec={lightThemeStartSec}
            ollamaTabStartSec={ollamaTabStartSec}
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={zoomThrough()}
          timing={linearTiming({ durationInFrames: 30 })}
        />

        {/* SCENE 5 (200f / 3.33s): Real Expobot SVG assembly logo outro */}
        <TransitionSeries.Sequence durationInFrames={200}>
          <LogoOutro />
        </TransitionSeries.Sequence>
      </TransitionSeries>
    </AbsoluteFill>
  );
};
