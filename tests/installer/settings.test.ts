import { describe, expect, it } from 'vitest';
import {
  applyHooks,
  EVENTS,
  hookCommand,
  isConnected,
  isPetHook,
  isPetStatusLine,
  restoreStatusLine,
  type Settings,
} from '../../src/installer/settings';

const CMD = hookCommand('D:\\dev\\big-star-pet\\out\\hook\\index.cjs');
const V1 = { type: 'command', command: 'node "D:/claude-pet/hook.js"', timeout: 5 };
const OTHER = { type: 'command', command: 'echo hi' };

const petCount = (s: Settings) =>
  Object.values(s.hooks ?? {})
    .flat()
    .flatMap((g) => g.hooks ?? [])
    .filter(isPetHook).length;

describe('isConnected', () => {
  it('true after installing with the same command', () => {
    expect(isConnected(applyHooks({}, { command: CMD }), CMD)).toBe(true);
  });
  it('false when empty, removed, or pointing at another pet (v1 / other folder)', () => {
    expect(isConnected({}, CMD)).toBe(false);
    expect(isConnected(applyHooks(applyHooks({}, { command: CMD }), { remove: true }), CMD)).toBe(false);
    expect(isConnected(applyHooks({}, { command: V1.command }), CMD)).toBe(false);
  });
  it('false when an event is missing, survives junk', () => {
    const s = applyHooks({}, { command: CMD });
    delete s.hooks?.Stop;
    expect(isConnected(s, CMD)).toBe(false);
    expect(isConnected({ hooks: { Stop: 'x' } } as unknown as Settings, CMD)).toBe(false);
  });
});

describe('hookCommand', () => {
  it('uses forward slashes and quotes the path', () => {
    expect(CMD).toBe('node "D:/dev/big-star-pet/out/hook/index.cjs"');
  });
});

describe('isPetHook', () => {
  it('matches current and older pet paths only', () => {
    expect(isPetHook({ command: 'node "D:/project/claude-pet-v2/out/hook/index.cjs"' })).toBe(true);
    expect(isPetHook({ command: 'node "C:/Program Files/Claude Pet/resources/out/hook/index.cjs"' })).toBe(true);
    expect(isPetHook(V1)).toBe(true);
    expect(isPetHook({ command: CMD })).toBe(true);
    expect(
      isPetHook({ command: 'node "C:/Program Files/big-star-pet/resources/app.asar.unpacked/out/hook/index.cjs"' }),
    ).toBe(true);
    expect(isPetHook(OTHER)).toBe(false);
    expect(isPetHook({ command: 'node claude-pet/statusline.js' })).toBe(false);
    expect(isPetHook(null)).toBe(false);
  });
});

describe('applyHooks', () => {
  it('registers exactly the 11 events, matcher only on tool events', () => {
    const s = applyHooks({}, { command: CMD });
    expect(Object.keys(s.hooks ?? {})).toEqual(EVENTS);
    expect(EVENTS).toHaveLength(11);
    for (const ev of EVENTS) {
      const groups = s.hooks?.[ev] ?? [];
      expect(groups).toHaveLength(1);
      expect(groups[0]).toEqual({
        ...(['PreToolUse', 'PostToolUse', 'PostToolUseFailure'].includes(ev) ? { matcher: '*' } : {}),
        hooks: [{ type: 'command', command: CMD, timeout: ev === 'PermissionRequest' ? 310 : 5 }],
      });
    }
  });

  it('is idempotent', () => {
    const once = applyHooks({}, { command: CMD });
    const twice = applyHooks(once, { command: CMD });
    expect(twice).toEqual(once);
    expect(petCount(twice)).toBe(11);
  });

  it('keeps other hooks and unrelated settings', () => {
    const s = applyHooks(
      { model: 'opus', hooks: { Stop: [{ hooks: [OTHER] }], CustomEvent: [{ hooks: [OTHER] }] } },
      { command: CMD },
    );
    expect(s.model).toBe('opus');
    expect(s.hooks?.Stop).toEqual([{ hooks: [OTHER] }, { hooks: [{ type: 'command', command: CMD, timeout: 5 }] }]);
    expect(s.hooks?.CustomEvent).toEqual([{ hooks: [OTHER] }]);
  });

  it('replaces the v1 hook', () => {
    const s = applyHooks(
      { hooks: { Stop: [{ hooks: [V1] }], PreToolUse: [{ matcher: '*', hooks: [V1, OTHER] }] } },
      { command: CMD },
    );
    expect(JSON.stringify(s)).not.toContain('claude-pet/hook.js');
    expect(s.hooks?.PreToolUse?.[0]).toEqual({ matcher: '*', hooks: [OTHER] });
    expect(petCount(s)).toBe(11);
  });

  it('does not mutate the input', () => {
    const input: Settings = { hooks: { Stop: [{ hooks: [V1] }] } };
    const copy = structuredClone(input);
    applyHooks(input, { command: CMD });
    expect(input).toEqual(copy);
  });

  it('remove: only pet hooks go, others stay', () => {
    const installed = applyHooks({ hooks: { Stop: [{ hooks: [OTHER] }] } }, { command: CMD });
    const s = applyHooks(installed, { remove: true });
    expect(s.hooks).toEqual({ Stop: [{ hooks: [OTHER] }] });
  });

  it('remove: deletes the hooks key when nothing is left', () => {
    const s = applyHooks(applyHooks({ model: 'x' }, { command: CMD }), { remove: true });
    expect(s).toEqual({ model: 'x' });
  });

  it('leaves groups it does not understand alone', () => {
    const weird = { hooks: { Stop: [{ matcher: 'x' }], Odd: 'not-an-array' } } as unknown as Settings;
    const s = applyHooks(weird, { remove: true });
    expect(s).toEqual(weird);
  });
});

describe('restoreStatusLine', () => {
  const PET_SL = { type: 'command', command: 'node "D:/claude-pet/statusline.js"' };
  const MINE = { type: 'command', command: 'ccstatus' };
  const NEWER = { type: 'command', command: 'newer' };

  it('never touches a non-pet statusLine', () => {
    const s = { statusLine: MINE };
    expect(restoreStatusLine(s, [{ statusLine: NEWER }])).toEqual({ settings: s, action: 'none' });
    expect(isPetStatusLine(MINE)).toBe(false);
  });

  it('restores from the oldest backup with a non-pet statusLine', () => {
    const r = restoreStatusLine({ statusLine: PET_SL, model: 'x' }, [
      { statusLine: PET_SL },
      { statusLine: MINE },
      { statusLine: NEWER },
    ]);
    expect(r).toEqual({ settings: { statusLine: MINE, model: 'x' }, action: 'restored' });
  });

  it('removes the pet statusLine if no backup has another one', () => {
    const r = restoreStatusLine({ statusLine: PET_SL, model: 'x' }, [{ statusLine: PET_SL }, {}, null]);
    expect(r).toEqual({ settings: { model: 'x' }, action: 'removed' });
  });
});
