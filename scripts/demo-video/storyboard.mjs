export const VIDEO_CONFIG = {
  width: 1920,
  height: 1080,
  fps: 60,
  durationInFrames: 900, // 15.00s
  bpm: 132,
};

// Beat map in frames @ 60fps
export const BEATS = {
  intro: { start: 0, end: 132 },        // 0.00s - 2.20s (2.2s)
  docs: { start: 132, end: 336 },       // 2.20s - 5.60s (3.4s)
  codeBug: { start: 336, end: 636 },    // 5.60s - 10.60s (5.0s)
  montage: { start: 636, end: 768 },    // 10.60s - 12.80s (2.2s)
  outro: { start: 768, end: 900 },      // 12.80s - 15.00s (2.2s)
};

export const DOCS_SCENE = {
  selectedText: 'Idempotency-Key guarantees at-most-once execution across network retries',
  style: 'concise',
  fallbackExplanation:
    'Sending an **Idempotency-Key** lets the server recognize duplicate retry requests and return the **original result** instead of executing the payment or action twice.',
};

export const CODE_BUG_SCENE = {
  filename: 'checkout.ts',
  selectedText: 'return prices.sort().slice(0, 3);',
  style: 'code',
  fallbackExplanation:
    '**Root cause:** `Array.prototype.sort()` converts numbers to strings by default, so `[100, 20, 10]` sorts as `[10, 100, 20]`.\n\n**Fix:** Pass a numeric comparator:\n```ts\nreturn [...prices].sort((a, b) => a - b).slice(0, 3);\n```',
};

export const SCREENSHOT_SCENE = {
  prompt: 'TypeError: Cannot read properties of undefined (reading "map")',
  style: 'concise',
  fallbackExplanation:
    '`items` is `undefined` during the initial render before your fetch resolves. Default it or guard with optional chaining: `(items ?? []).map(...)`.',
};
