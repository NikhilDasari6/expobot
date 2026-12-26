import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import type { TransitionPresentation, TransitionPresentationComponentProps } from '@remotion/transitions';

const smoothEase = (t: number): number => {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

const ZoomThroughPresentation: React.FC<
  TransitionPresentationComponentProps<Record<string, never>>
> = ({ children, presentationDirection, presentationProgress }) => {
  const e = smoothEase(presentationProgress);
  const isEntering = presentationDirection === 'entering';

  if (isEntering) {
    const scale = interpolate(e, [0, 1], [0.93, 1.0]);
    const translateY = interpolate(e, [0, 1], [26, 0]);
    const opacity = interpolate(e, [0, 0.85, 1], [0, 0.98, 1]);
    return (
      <AbsoluteFill
        style={{
          opacity,
          transform: `translate3d(0, ${translateY}px, 0) scale(${scale})`,
          transformOrigin: 'center center',
        }}
      >
        {children}
      </AbsoluteFill>
    );
  }

  const scale = interpolate(e, [0, 1], [1.0, 1.12]);
  const opacity = interpolate(e, [0, 0.72, 1], [1, 0.25, 0]);
  const blur = interpolate(e, [0, 1], [0, 8]);
  return (
    <AbsoluteFill
      style={{
        opacity,
        transform: `scale(${scale})`,
        transformOrigin: 'center center',
        filter: blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : 'none',
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

export const zoomThrough = (): TransitionPresentation<Record<string, never>> => {
  return {
    component: ZoomThroughPresentation,
    props: {},
  };
};

const DepthSlidePresentation: React.FC<
  TransitionPresentationComponentProps<Record<string, never>>
> = ({ children, presentationDirection, presentationProgress }) => {
  const e = smoothEase(presentationProgress);
  const isEntering = presentationDirection === 'entering';

  if (isEntering) {
    const translateX = interpolate(e, [0, 1], [100, 0]);
    const scale = interpolate(e, [0, 1], [0.96, 1.0]);
    const radius = interpolate(e, [0, 0.85, 1], [28, 10, 0]);
    return (
      <AbsoluteFill
        style={{
          transform: `translate3d(${translateX}%, 0, 0) scale(${scale})`,
          transformOrigin: 'center center',
          borderRadius: radius,
          overflow: 'hidden',
          boxShadow: e < 0.98 ? '-28px 0 80px rgba(0, 0, 0, 0.55)' : 'none',
        }}
      >
        {children}
      </AbsoluteFill>
    );
  }

  const translateX = interpolate(e, [0, 1], [0, -100]);
  const scale = interpolate(e, [0, 1], [1.0, 0.94]);
  const opacity = interpolate(e, [0, 1], [1, 0.45]);
  const radius = interpolate(e, [0, 1], [0, 26]);
  return (
    <AbsoluteFill
      style={{
        opacity,
        transform: `translate3d(${translateX}%, 0, 0) scale(${scale})`,
        transformOrigin: 'center center',
        borderRadius: radius,
        overflow: 'hidden',
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

export const depthSlide = (): TransitionPresentation<Record<string, never>> => {
  return {
    component: DepthSlidePresentation,
    props: {},
  };
};
