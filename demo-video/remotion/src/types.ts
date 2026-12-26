export type ClipEvents = {
  recStart?: number;
  highlightStart?: number;
  shortcutPress?: number;
  cardVisible?: number;
  'stream-start'?: number;
  'first-token'?: number;
  'stream-done'?: number;
  copyClick?: number;
  screenshotStart?: number;
  lightTheme?: number;
  settingsDark?: number;
  ollamaTab?: number;
};

export type StageMeta = {
  name: string;
  totalSec: number;
  events: ClipEvents;
};

export type ExpobotDemoProps = {
  docs: StageMeta;
  codeBug: StageMeta;
  glassModes: StageMeta;
  enableAudio?: boolean;
};
