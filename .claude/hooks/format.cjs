#!/usr/bin/env node
// Claude Code PostToolUse hook: run Biome (format + safe fixes) on the file Claude just edited.
// Silent, never blocks, skips reference/ and files Biome doesn't handle (biome.json excludes *.md).
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

let input = '';
process.stdin.on('data', (c) => (input += c));
process.stdin.on('end', () => {
  try {
    const d = JSON.parse(input || '{}');
    const file = d.tool_input && (d.tool_input.file_path || d.tool_input.notebook_path);
    if (!file || !fs.existsSync(file)) return process.exit(0);
    const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
    const rel = path.relative(root, file).replace(/\\/g, '/');
    if (rel.startsWith('..') || /^(reference|node_modules|out|dist)\//.test(rel)) return process.exit(0);
    if (!/\.(ts|tsx|js|cjs|mjs|mts|json|css|html|svg)$/.test(file)) return process.exit(0);
    const bin = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'biome.cmd' : 'biome');
    if (!fs.existsSync(bin)) return process.exit(0); // not installed yet
    spawnSync(bin, ['check', '--write', '--no-errors-on-unmatched', '--files-ignore-unknown=true', file], {
      cwd: root,
      stdio: 'ignore',
      timeout: 15000,
      shell: process.platform === 'win32',
    });
  } catch (_) {}
  process.exit(0);
});
setTimeout(() => process.exit(0), 20000).unref();
