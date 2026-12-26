import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

export const LogoOutro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const squircleIn = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 24, stiffness: 120, mass: 0.9 },
  });
  const backCardIn = spring({
    frame: Math.max(0, frame - 18),
    fps,
    config: { damping: 22, stiffness: 135, mass: 0.85 },
  });
  const frontCardIn = spring({
    frame: Math.max(0, frame - 28),
    fps,
    config: { damping: 22, stiffness: 140, mass: 0.85 },
  });
  const barIn = spring({
    frame: Math.max(0, frame - 38),
    fps,
    config: { damping: 22, stiffness: 160, mass: 0.78 },
  });
  const titleIn = spring({
    frame: Math.max(0, frame - 42),
    fps,
    config: { damping: 24, stiffness: 120, mass: 0.9 },
  });
  const pillIn = spring({
    frame: Math.max(0, frame - 58),
    fps,
    config: { damping: 24, stiffness: 125, mass: 0.9 },
  });

  const gentleFade = interpolate(frame, [178, 200], [1, 0.94], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        background:
          'radial-gradient(920px 600px at 50% 42%, rgba(73, 157, 255, 0.22), transparent 64%), #090B10',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: gentleFade,
      }}
    >
      <div
        style={{
          width: 204,
          height: 204,
          marginBottom: 32,
          transform: `scale(${interpolate(squircleIn, [0, 1], [0.78, 1])})`,
          opacity: squircleIn,
          filter: 'drop-shadow(0 30px 72px rgba(0, 0, 0, 0.65))',
        }}
      >
        <svg width="204" height="204" viewBox="0 0 512 512" fill="none">
          <defs>
            <linearGradient id="outroSquircle" x1="88" y1="48" x2="432" y2="464" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#2A303B" />
              <stop offset="52%" stopColor="#1B2028" />
              <stop offset="100%" stopColor="#11151C" />
            </linearGradient>
            <linearGradient id="outroBack" x1="114" y1="182" x2="348" y2="378" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#7D8591" />
              <stop offset="100%" stopColor="#6A727E" />
            </linearGradient>
          </defs>

          <rect x="32" y="32" width="448" height="448" rx="112" fill="url(#outroSquircle)" />
          <rect
            x="33"
            y="33"
            width="446"
            height="446"
            rx="111"
            stroke="#FFFFFF"
            strokeOpacity="0.14"
            strokeWidth="2"
          />

          <g
            style={{
              opacity: backCardIn,
              transform: `translateY(${interpolate(backCardIn, [0, 1], [32, 0])}px)`,
              transformOrigin: 'center',
            }}
          >
            <rect x="114" y="182" width="234" height="196" rx="28" fill="url(#outroBack)" />
            <rect
              x="115"
              y="183"
              width="232"
              height="194"
              rx="27"
              stroke="#FFFFFF"
              strokeOpacity="0.18"
              strokeWidth="2"
            />
          </g>

          <g
            style={{
              opacity: frontCardIn,
              transform: `translate(${interpolate(frontCardIn, [0, 1], [-22, 0])}px, ${interpolate(frontCardIn, [0, 1], [26, 0])}px)`,
              transformOrigin: 'center',
            }}
          >
            <rect x="164" y="134" width="234" height="196" rx="28" fill="#FFFFFF" />
          </g>

          <rect
            x="194"
            y="166"
            width={interpolate(barIn, [0, 1], [8, 80])}
            height="11"
            rx="5.5"
            fill="#499DFF"
            opacity={barIn}
          />
        </svg>
      </div>

      <div
        style={{
          fontFamily: '"Adwaita Sans", system-ui, sans-serif',
          fontSize: 96,
          fontWeight: 700,
          letterSpacing: '-0.045em',
          color: '#ffffff',
          lineHeight: 1.0,
          opacity: titleIn,
          transform: `translateY(${interpolate(titleIn, [0, 1], [24, 0])}px)`,
        }}
      >
        Expobot
      </div>

      <div
        style={{
          fontFamily: '"Adwaita Sans", system-ui, sans-serif',
          fontSize: 34,
          fontWeight: 500,
          letterSpacing: '-0.02em',
          color: 'rgba(226, 232, 244, 0.82)',
          marginTop: 18,
          opacity: titleIn,
          transform: `translateY(${interpolate(titleIn, [0, 1], [18, 0])}px)`,
        }}
      >
        Highlight. Shortcut. Understood.
      </div>

      <div
        style={{
          marginTop: 36,
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          opacity: pillIn,
          transform: `translateY(${interpolate(pillIn, [0, 1], [18, 0])}px)`,
        }}
      >
        <div
          style={{
            padding: '13px 28px',
            borderRadius: 9999,
            background: 'rgba(73, 157, 255, 0.16)',
            border: '1px solid rgba(116, 184, 255, 0.44)',
            color: '#9ed0ff',
            fontFamily: '"Adwaita Sans", system-ui, sans-serif',
            fontSize: 22,
            fontWeight: 600,
            letterSpacing: '-0.015em',
          }}
        >
          Open Source · Free · MIT
        </div>
        <div
          style={{
            padding: '13px 28px',
            borderRadius: 9999,
            background: 'rgba(255, 255, 255, 0.065)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            color: 'rgba(242, 246, 255, 0.90)',
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: 21,
            fontWeight: 500,
          }}
        >
          github.com/NikhilDasari6/expobot
        </div>
      </div>
    </AbsoluteFill>
  );
};
