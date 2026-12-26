#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
for (const script of ['generate-sfx.mjs', 'capture-live.mjs', 'render-demo.mjs']) {
  console.log(`\n=== Running ${script} ===`);
  execFileSync('node', [path.join(__dirname, script)], { stdio: 'inherit' });
}
