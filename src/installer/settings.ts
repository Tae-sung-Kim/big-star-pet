// Pure merge/remove logic for ~/.claude/settings.json (SPEC 3-1). Input object → new object.

import { WAIT_MS } from '@shared/types';

export interface HookEntry {
  type?: string;
  command?: string;
  timeout?: number;
}
export interface HookGroup {
  matcher?: string;
  hooks?: HookEntry[];
}
export interface Settings {
  hooks?: Record<string, HookGroup[]>;
  statusLine?: { command?: string; [k: string]: unknown };
  [k: string]: unknown;
}

// Only events every recent Claude Code knows: unknown keys can make it reject the whole file.
export const EVENTS = [
  'SessionStart',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'PermissionRequest',
  'Notification',
  'Stop',
  'SubagentStop',
  'PreCompact',
  'SessionEnd',
];
/** Seconds. Longer than the hook itself waits for the pet's button. */
export const PERMISSION_TIMEOUT = WAIT_MS / 1000 + 10;
const NEEDS_MATCHER = new Set(['PreToolUse', 'PostToolUse', 'PostToolUseFailure']);

// Ours: "big-star-pet/.../hook/index.cjs". Older names to replace: v1 "claude-pet/hook.js", "claude-pet-v2/...", "Claude Pet/..."
const PET_RE = /(claude|big[-_ ]?star)[-_ ]?pet/i;
const cmdOf = (h: unknown): string =>
  h && typeof h === 'object' && typeof (h as HookEntry).command === 'string'
    ? ((h as HookEntry).command as string)
    : '';

export const isPetHook = (h: unknown): boolean => PET_RE.test(cmdOf(h)) && /hook/i.test(cmdOf(h));
export const isPetStatusLine = (sl: unknown): boolean => PET_RE.test(cmdOf(sl));

/** Hook command line. Forward slashes so it also works from Git Bash on Windows. */
export const hookCommand = (hookPath: string): string => `node "${hookPath.replace(/\\/g, '/')}"`;

/** Every event has a hook with exactly this command (another pet folder / v1 doesn't count). */
export const isConnected = (settings: Settings, command: string): boolean =>
  EVENTS.every((ev) => {
    const groups = settings.hooks?.[ev];
    return (
      Array.isArray(groups) && groups.some((g) => Array.isArray(g?.hooks) && g.hooks.some((h) => cmdOf(h) === command))
    );
  });

/** Remove every pet hook, then (unless `remove`) add ours for each event. Other hooks are kept as-is. */
export function applyHooks(settings: Settings, opts: { command?: string; remove?: boolean }): Settings {
  const hooks: Record<string, HookGroup[]> = {};
  for (const [ev, groups] of Object.entries(settings.hooks ?? {})) {
    if (!Array.isArray(groups)) {
      hooks[ev] = groups;
      continue;
    }
    const kept = groups.flatMap((g) => {
      if (!Array.isArray(g?.hooks) || !g.hooks.some(isPetHook)) return [g];
      const rest = g.hooks.filter((h) => !isPetHook(h));
      return rest.length ? [{ ...g, hooks: rest }] : [];
    });
    if (kept.length) hooks[ev] = kept;
  }

  if (!opts.remove && opts.command) {
    for (const ev of EVENTS) {
      const group: HookGroup = {
        ...(NEEDS_MATCHER.has(ev) ? { matcher: '*' } : {}),
        hooks: [
          { type: 'command', command: opts.command, timeout: ev === 'PermissionRequest' ? PERMISSION_TIMEOUT : 5 },
        ],
      };
      hooks[ev] = [...(hooks[ev] ?? []), group];
    }
  }

  const { hooks: _old, ...rest } = settings;
  return Object.keys(hooks).length ? { ...rest, hooks } : rest;
}

/**
 * The pet never sets statusLine. If v1 replaced it, put back the one from the oldest
 * backup that isn't the pet's (that backup may have had none → remove the key).
 * `backups` are parsed backup files, oldest first; unreadable ones are null.
 */
export function restoreStatusLine(
  settings: Settings,
  backups: unknown[],
): { settings: Settings; action: 'none' | 'restored' | 'removed' } {
  if (!isPetStatusLine(settings.statusLine)) return { settings, action: 'none' };
  const { statusLine: _pet, ...rest } = settings;
  for (const b of backups) {
    if (!b || typeof b !== 'object') continue;
    const sl = (b as Settings).statusLine;
    if (isPetStatusLine(sl)) continue;
    return sl ? { settings: { ...rest, statusLine: sl }, action: 'restored' } : { settings: rest, action: 'removed' };
  }
  return { settings: rest, action: 'removed' };
}
