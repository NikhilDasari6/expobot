import React from 'react';
import { TransitionSeries, linearTiming } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { zoomThrough } from './transitions';

type GlassShowcaseProps = {
  screenshotStartSec?: number;
  lightThemeStartSec?: number;
  ollamaTabStartSec?: number;
};

const OS_BADGES = ['Linux', 'Windows', 'macOS'];

const ShowcasePill: React.FC<{ text: string; accent?: string }> = ({ text, accent }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 26, stiffness: 120, mass: 0.9 },
  });

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        bottom: 66,
        transform: `translate3d(-50%, ${interpolate(s, [0, 1], [22, 0])}px, 0)`,
        opacity: s,
        padding: '14px 30px',
        borderRadius: 9999,
        background: 'rgba(15, 18, 25, 0.90)',
        border: '1px solid rgba(116, 184, 255, 0.30)',
        boxShadow: '0 22px 54px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.22)',
        color: '#f7f9fd',
        fontFamily: '"Adwaita Sans", system-ui, sans-serif',
        fontSize: 28,
        fontWeight: 600,
        letterSpacing: '-0.02em',
        whiteSpace: 'nowrap',
      }}
    >
      {text} {accent ? <span style={{ color: '#6db5ff' }}>{accent}</span> : null}
    </div>
  );
};

const StillSlide: React.FC<{ imgFile: string; text: string; accent?: string; endScale?: number }> = ({
  imgFile,
  text,
  accent,
  endScale = 1.07,
}) => {
  const frame = useCurrentFrame();
  const scale = interpolate(frame, [0, 150], [1.01, endScale], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill style={{ background: '#090B10', overflow: 'hidden' }}>
      <Img
        src={staticFile(`media/${imgFile}`)}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
        }}
      />
      <ShowcasePill text={text} accent={accent} />
    </AbsoluteFill>
  );
};

const LightDarkSplitSlide: React.FC = () => {
  const frame = useCurrentFrame();
  const scale = interpolate(frame, [0, 150], [1.01, 1.06], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  // Gentle cross-reveal from Dark screenshot card to Light Pearl Glass card
  const lightOpacity = interpolate(frame, [28, 72], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill style={{ background: '#090B10', overflow: 'hidden' }}>
      <Img
        src={staticFile('media/slide-screenshot.png')}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `scale(${scale})`,
        }}
      />
      <Img
        src={staticFile('media/slide-light.png')}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          opacity: lightOpacity,
          transform: `scale(${scale})`,
        }}
      />
      <ShowcasePill text="Light & Dark" accent="liquid glass." />
    </AbsoluteFill>
  );
};

const PlatformDockSlide: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const titleIn = spring({
    frame,
    fps,
    config: { damping: 26, stiffness: 115, mass: 0.9 },
  });

  return (
    <AbsoluteFill
      style={{
        background:
          'radial-gradient(960px 620px at 50% 48%, rgba(90, 169, 255, 0.17), transparent 65%), #090B10',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          fontFamily: '"Adwaita Sans", system-ui, sans-serif',
          fontSize: 48,
          fontWeight: 600,
          letterSpacing: '-0.03em',
          color: 'rgba(226, 232, 244, 0.78)',
          marginBottom: 46,
          opacity: titleIn,
          transform: `translateY(${interpolate(titleIn, [0, 1], [18, 0])}px)`,
        }}
      >
        Native everywhere you work.
      </div>
      <div style={{ display: 'flex', gap: 30 }}>
        {OS_BADGES.map((osName, i) => {
          const s = spring({
            frame: Math.max(0, frame - (8 + i * 10)),
            fps,
            config: { damping: 22, stiffness: 150, mass: 0.85 },
          });
          return (
            <div
              key={osName}
              style={{
                padding: '32px 62px',
                borderRadius: 28,
                background: 'rgba(22, 26, 35, 0.94)',
                border: '1px solid rgba(255, 255, 255, 0.17)',
                boxShadow:
                  '0 30px 72px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.24)',
                fontFamily: '"Adwaita Sans", system-ui, sans-serif',
                fontSize: 46,
                fontWeight: 700,
                letterSpacing: '-0.03em',
                color: '#ffffff',
                opacity: s,
                transform: `translateY(${interpolate(s, [0, 1], [28, 0])}px) scale(${interpolate(s, [0, 1], [0.92, 1])})`,
              }}
            >
              {osName}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// 4 calm 150f scenes joined by 3 smooth 24f cross-dissolves = 600 - 72 = 528 frames (8.80s)
export const GlassShowcase: React.FC<GlassShowcaseProps> = () => {
  return (
    <TransitionSeries>
      <TransitionSeries.Sequence durationInFrames={150}>
        <StillSlide imgFile="slide-screenshot.png" text="Drop any" accent="screenshot." endScale={1.08} />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition
        presentation={fade()}
        timing={linearTiming({ durationInFrames: 24 })}
      />
      <TransitionSeries.Sequence durationInFrames={150}>
        <LightDarkSplitSlide />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition
        presentation={fade()}
        timing={linearTiming({ durationInFrames: 24 })}
      />
      <TransitionSeries.Sequence durationInFrames={150}>
        <StillSlide
          imgFile="slide-ollama.png"
          text="Free Gemini ·"
          accent="100% Offline Ollama."
          endScale={1.06}
        />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition
        presentation={zoomThrough()}
        timing={linearTiming({ durationInFrames: 24 })}
      />
      <TransitionSeries.Sequence durationInFrames={150}>
        <PlatformDockSlide />
      </TransitionSeries.Sequence>
    </TransitionSeries>
  );
};
