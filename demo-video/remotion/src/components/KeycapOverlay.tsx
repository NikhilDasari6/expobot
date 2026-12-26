import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

type KeycapOverlayProps = {
  triggerFrame: number;
  durationFrames?: number;
  bottom?: number;
  keys?: string[];
};

export const KeycapOverlay: React.FC<KeycapOverlayProps> = ({
  triggerFrame,
  durationFrames = 62,
  bottom = 116,
  keys = ['Alt', 'Shift', 'E'],
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const local = frame - triggerFrame;
  if (local < -6 || local > durationFrames) return null;

  const enter = spring({
    frame: Math.max(0, local + 6),
    fps,
    config: { damping: 18, stiffness: 210, mass: 0.72 },
  });
  const exit = interpolate(local, [durationFrames - 14, durationFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const pressWave =
    local >= 0 && local <= 18
      ? Math.sin(Math.min(1, local / 18) * Math.PI)
      : 0;

  const opacity = Math.min(enter, exit);
  const scale = interpolate(enter, [0, 1], [0.88, 1]) - pressWave * 0.04;
  const translateY = interpolate(enter, [0, 1], [24, 0]) + pressWave * 6;

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        bottom,
        transform: `translate3d(-50%, ${translateY}px, 0) scale(${scale})`,
        opacity,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '14px 22px',
        borderRadius: 24,
        background: 'rgba(19, 22, 29, 0.88)',
        backdropFilter: 'blur(26px)',
        border: `1px solid rgba(116, 184, 255, ${0.22 + pressWave * 0.56})`,
        boxShadow: `0 22px 54px rgba(0, 0, 0, 0.58), 0 0 ${pressWave * 42}px rgba(90, 169, 255, ${pressWave * 0.52}), inset 0 1px 0 rgba(255, 255, 255, 0.24)`,
        zIndex: 35,
      }}
    >
      {keys.map((label, i) => {
        const isLast = i === keys.length - 1;
        return (
          <React.Fragment key={label}>
            <div
              style={{
                minWidth: label.length === 1 ? 68 : 96,
                height: 64,
                padding: '0 22px',
                borderRadius: 16,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: '"Adwaita Sans", system-ui, sans-serif',
                fontSize: 27,
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: isLast ? '#ffffff' : 'rgba(242, 246, 255, 0.96)',
                background: isLast
                  ? 'linear-gradient(180deg, #6db5ff 0%, #3d91ff 100%)'
                  : 'linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.06) 100%)',
                border: isLast
                  ? '1px solid rgba(255,255,255,0.42)'
                  : '1px solid rgba(255,255,255,0.2)',
                boxShadow: isLast
                  ? `0 ${6 - pressWave * 4}px 0 #1f64c4, 0 10px 26px rgba(61,145,255,0.45), inset 0 1px 0 rgba(255,255,255,0.5)`
                  : `0 ${6 - pressWave * 4}px 0 rgba(8,10,16,0.9), inset 0 1px 0 rgba(255,255,255,0.26)`,
                transform: `translateY(${pressWave * 4}px)`,
              }}
            >
              {label}
            </div>
            {i < keys.length - 1 && (
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 600,
                  color: 'rgba(196, 205, 222, 0.45)',
                }}
              >
                +
              </span>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
