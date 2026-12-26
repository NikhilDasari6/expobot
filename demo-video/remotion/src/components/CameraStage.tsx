import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

type KeyframeTarget = {
  atFrame: number;
  scale: number;
  panX: number;
  panY: number;
  rotateX?: number;
  rotateY?: number;
  radius?: number;
};

type CameraStageProps = {
  children: React.ReactNode;
  keyframes: KeyframeTarget[];
  restingScale?: number;
  restingRadius?: number;
};

// Clamp pan offsets based on current zoom scale so the 1920x1080 frame never exposes dark edges
function clampPan(pan: number, scale: number): number {
  const maxPan = Math.max(0, ((scale - 1) / (2 * scale)) * 100 - 0.8);
  return Math.max(-maxPan, Math.min(maxPan, pan));
}

export const CameraStage: React.FC<CameraStageProps> = ({
  children,
  keyframes,
  restingScale = 1.0,
  restingRadius = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  let scale = restingScale;
  let panX = 0;
  let panY = 0;
  let rotateX = 0;
  let rotateY = 0;
  let radius = restingRadius;

  for (let i = 0; i < keyframes.length; i++) {
    const kf = keyframes[i];
    if (frame < kf.atFrame) continue;
    const prev =
      i === 0
        ? { scale: restingScale, panX: 0, panY: 0, rotateX: 0, rotateY: 0, radius: restingRadius }
        : keyframes[i - 1];

    // Silky cinema-lens dolly spring — deliberate, zero twitchy bounce
    const p = spring({
      frame: frame - kf.atFrame,
      fps,
      config: { damping: 34, stiffness: 62, mass: 1.1 },
    });

    scale = interpolate(p, [0, 1], [prev.scale, kf.scale]);
    panX = interpolate(p, [0, 1], [prev.panX, kf.panX]);
    panY = interpolate(p, [0, 1], [prev.panY, kf.panY]);
    rotateX = interpolate(p, [0, 1], [prev.rotateX ?? 0, kf.rotateX ?? 0]);
    rotateY = interpolate(p, [0, 1], [prev.rotateY ?? 0, kf.rotateY ?? 0]);
    radius = interpolate(p, [0, 1], [prev.radius ?? restingRadius, kf.radius ?? 0]);
  }

  // Subtle living breathing motion while strictly clamped inside safe bleed
  const rawPanX = panX + Math.sin(frame / 72) * 0.18;
  const rawPanY = panY + Math.cos(frame / 86) * 0.14;
  const safePanX = scale > 1.02 ? clampPan(rawPanX, scale) : 0;
  const safePanY = scale > 1.02 ? clampPan(rawPanY, scale) : 0;

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        perspective: 2000,
        background: '#090B10',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: 1920,
          height: 1080,
          position: 'relative',
          borderRadius: Math.max(0, radius),
          overflow: 'hidden',
          border: radius > 2 ? '1px solid rgba(255, 255, 255, 0.13)' : 'none',
          boxShadow:
            radius > 2
              ? '0 40px 100px rgba(0, 0, 0, 0.68), inset 0 1px 0 rgba(255, 255, 255, 0.18)'
              : 'none',
          transform: `scale(${scale}) translate3d(${safePanX}%, ${safePanY}%, 0) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`,
          transformOrigin: 'center center',
          willChange: 'transform',
        }}
      >
        {children}
      </div>
    </div>
  );
};
