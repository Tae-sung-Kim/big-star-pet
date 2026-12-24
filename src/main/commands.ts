// command.json from `pnpm run show | hide | toggle | reset` (polled by main).
import { readJson } from '@shared/files';
import { paths } from '@shared/paths';

export type CommandName = 'show' | 'hide' | 'toggle' | 'reset';

/** Returns a tick function that runs each new command once. Commands older than app start are ignored. */
export function commandPoller(handlers: Record<CommandName, () => void>, startedAt = Date.now()): () => void {
  let seen = startedAt;
  return () => {
    const c = readJson(paths.command()) as { cmd?: unknown; ts?: unknown } | null;
    if (!c || typeof c.ts !== 'number' || c.ts <= seen) return;
    seen = c.ts;
    if (typeof c.cmd === 'string' && Object.hasOwn(handlers, c.cmd)) handlers[c.cmd as CommandName]();
  };
}
