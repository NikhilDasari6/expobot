import React from 'react';
import { Composition } from 'remotion';
import { ExpobotDemo } from './ExpobotDemo';
import type { ExpobotDemoProps } from './types';

const DEFAULT_PROPS: ExpobotDemoProps = {
  docs: {
    name: 'docs-live',
    totalSec: 2.77,
    events: { highlightStart: 0.833, shortcutPress: 1.54, cardVisible: 1.54, 'stream-done': 1.8 },
  },
  codeBug: {
    name: 'code-bug-live',
    totalSec: 3.57,
    events: { highlightStart: 0.737, shortcutPress: 1.427, cardVisible: 1.427, 'stream-done': 1.979, copyClick: 2.829 },
  },
  glassModes: {
    name: 'glass-modes-live',
    totalSec: 3.37,
    events: { 'stream-done': 0.215, lightTheme: 1.072, ollamaTab: 2.529 },
  },
  enableAudio: true,
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="ExpobotDemo1080p60"
      component={ExpobotDemo}
      durationInFrames={1620}
      fps={60}
      width={1920}
      height={1080}
      defaultProps={DEFAULT_PROPS}
    />
  );
};
