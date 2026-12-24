// Notifications + system sound when Claude needs you or finished while you looked away (SPEC 6).

import { join } from 'node:path';
import type { PetState } from '@shared/types';
import { app, Notification, nativeImage, powerMonitor } from 'electron';

export interface Note {
  title: string;
  body: string;
}

const LONG_MS = 30_000;
const IDLE_SEC = 30;

/**
 * Pure. `starts` (session → request start ts) is updated even when notifications are off,
 * so turning them on mid-task still measures correctly.
 */
export function decideNotify(s: PetState, starts: Map<string, number>, idleSec: number, enabled: boolean): Note | null {
  const key = s.session || 'default';
  if (s.event === 'UserPromptSubmit') {
    starts.set(key, s.ts);
    return null;
  }
  const where = s.project ? ` · ${s.project}` : '';
  if (s.event === 'Stop') {
    const took = s.ts - (starts.get(key) ?? s.ts);
    starts.delete(key);
    if (!enabled || (took < LONG_MS && idleSec < IDLE_SEC)) return null;
    const min = Math.floor(took / 60_000);
    return {
      title: `✓ 작업 끝${where}`,
      body: min >= 1 ? `${min}분 걸렸어요. 결과 확인해 보세요` : '결과 확인해 보세요',
    };
  }
  // Claude Code sends its own Notification for the same prompt a few seconds later if nobody answered.
  if (s.event === 'PermissionRequest') return null;
  if (s.state === 'waiting' && enabled) return { title: `? 확인 필요${where}`, body: s.message };
  return null;
}

const starts = new Map<string, number>();
const live = new Set<Notification>(); // keep references so click handlers aren't garbage-collected

export function notifyState(s: PetState, enabled: boolean, onClick: () => void): void {
  let idle = 0;
  try {
    idle = powerMonitor.getSystemIdleTime();
  } catch {
    // not available on some Linux setups; treat as active
  }
  const note = decideNotify(s, starts, idle, enabled && Notification.isSupported());
  if (!note) return;
  const n = new Notification({
    ...note,
    silent: false,
    icon: nativeImage.createFromPath(join(app.getAppPath(), 'resources/icon.png')),
  });
  n.on('click', onClick);
  n.on('close', () => live.delete(n));
  live.add(n);
  n.show();
}
