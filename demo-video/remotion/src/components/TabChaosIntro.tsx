import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

const TABS = [
  { label: 'New Chat', sub: 'chatgpt.com', x: -350, y: -162, rot: -5.2, delay: 6 },
  { label: 'Copy → Alt+Tab', sub: 'clipboard', x: 310, y: -148, rot: 4.5, delay: 18 },
  { label: 'Paste Context', sub: 'New Tab #9', x: -260, y: 126, rot: -3.0, delay: 30 },
  { label: 'Explain this bug...', sub: 'claude.ai/new', x: 268, y: 124, rot: 3.8, delay: 42 },
  { label: 'New Chat #14', sub: 'another tab', x: 0, y: -10, rot: -1.2, delay: 54 },
];

export const TabChaosIntro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const titleIn = spring({
    frame: Math.max(0, frame - 66),
    fps,
    config: { damping: 26, stiffness: 110, mass: 0.95 },
  });

  const dimTabs = interpolate(frame, [62, 92], [1, 0.22], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        background:
          'radial-gradient(960px 640px at 50% 42%, rgba(90, 169, 255, 0.14), transparent 64%), #090B10',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {/* Subtle architectural hairline grid */}
      <AbsoluteFill
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)',
          backgroundSize: '88px 88px',
          maskImage: 'radial-gradient(circle at 50% 50%, black 22%, transparent 76%)',
        }}
      />

      {/* Deliberate cascading curved browser tabs */}
      {TABS.map((tab, idx) => {
        const s = spring({
          frame: Math.max(0, frame - tab.delay),
          fps,
          config: { damping: 22, stiffness: 145, mass: 0.85 },
        });
        const opacity = interpolate(frame, [tab.delay, tab.delay + 10], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const scale = interpolate(s, [0, 1], [1.14, 1]);
        const y = tab.y + interpolate(s, [0, 1], [-32, 0]);
        return (
          <div
            key={tab.label}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: 486,
              padding: '22px 28px',
              borderRadius: 22,
              background: 'rgba(21, 25, 34, 0.94)',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              boxShadow: '0 26px 68px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.22)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              opacity: opacity * dimTabs,
              transform: `translate(-50%, -50%) translate3d(${tab.x}px, ${y}px, 0) rotate(${tab.rot}deg) scale(${scale})`,
              filter: frame > 66 && idx < 4 ? 'blur(2.5px)' : 'none',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: idx === 4 ? '#ff7b82' : 'rgba(226, 232, 244, 0.72)',
                  fontSize: 18,
                  fontWeight: 700,
                }}
              >
                +
              </div>
              <div>
                <div
                  style={{
                    fontFamily: '"Adwaita Sans", system-ui, sans-serif',
                    fontSize: 22,
                    fontWeight: 600,
                    color: '#f5f8ff',
                    letterSpacing: '-0.02em',
                  }}
                >
                  {tab.label}
                </div>
                <div
                  style={{
                    fontFamily: '"JetBrains Mono", monospace',
                    fontSize: 13.5,
                    color: 'rgba(196, 205, 222, 0.55)',
                    marginTop: 2,
                  }}
                >
                  {tab.sub}
                </div>
              </div>
            </div>
            <div style={{ fontSize: 18, color: 'rgba(196, 205, 222, 0.35)' }}>✕</div>
          </div>
        );
      })}

      {/* Calm, bold Apple/Google-style headline hold */}
      <div
        style={{
          position: 'relative',
          zIndex: 10,
          textAlign: 'center',
          opacity: titleIn,
          transform: `translateY(${interpolate(titleIn, [0, 1], [30, 0])}px) scale(${interpolate(titleIn, [0, 1], [0.95, 1])})`,
        }}
      >
        <div
          style={{
            fontFamily: '"Adwaita Sans", system-ui, sans-serif',
            fontSize: 104,
            fontWeight: 700,
            letterSpacing: '-0.04em',
            lineHeight: 1.04,
            color: '#ffffff',
            textShadow: '0 24px 72px rgba(0, 0, 0, 0.78)',
          }}
        >
          Stop opening
          <br />
          <span
            style={{
              background: 'linear-gradient(180deg, #8cc7ff 0%, #499dff 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            new AI tabs.
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
