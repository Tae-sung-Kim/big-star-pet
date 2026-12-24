import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHost } from '../../src/main/work';
import { answerRequest, listRequests, removeRequest } from '../../src/shared/requests';

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'pet-work-'));
  vi.stubEnv('BIG_STAR_PET_HOME', home);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

const line = (o: object) => `${JSON.stringify(o)}\n`;
const asks = (id: string, command: string) =>
  line({
    type: 'control_request',
    request_id: id,
    request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command } },
  });
const DAY = 86_400_000;

it('a card of pet work waits as long as it takes, comes back if cleared, and is never answered for the user', () => {
  const sent: string[] = [];
  const host = createHost(
    's1',
    'game',
    (l) => sent.push(l),
    () => {},
  );
  host.feed(asks('r1', 'ls'));
  host.tick();
  const [card] = listRequests(Date.now() + DAY);
  expect(card).toMatchObject({ session: 's1', project: 'game', tool: 'Bash', detail: 'command: ls', work: true });
  removeRequest(card?.id ?? '');
  host.tick();
  expect(listRequests(Date.now() + DAY)).toHaveLength(1);
  expect(sent).toEqual([]);

  answerRequest(card?.id ?? '', { behavior: 'allow' }, Date.now());
  host.tick();
  expect(JSON.parse(sent[0] ?? '').response).toEqual({
    subtype: 'success',
    request_id: 'r1',
    response: { behavior: 'allow', updatedInput: { command: 'ls' } },
  });

  host.feed(asks('r2', 'a') + asks('r3', 'b'));
  host.tick();
  host.feed(line({ type: 'control_cancel_request', request_id: 'r2' }));
  expect(listRequests(Date.now()).map((r) => r.detail)).toEqual(['command: b']);
  host.close();
  expect(listRequests(Date.now())).toEqual([]);
  expect(sent).toHaveLength(1);
});

it('result: split chunks, errors, junk lines', () => {
  let ends = 0;
  const host = createHost(
    's1',
    'game',
    () => {},
    () => ends++,
  );
  const out = `not json\n${line({ type: 'result', is_error: true, result: '한도 초과' })}`;
  host.feed(out.slice(0, 20));
  expect(host.result()).toBeNull();
  host.feed(out.slice(20));
  expect(host.result()).toEqual({ ok: false, error: '한도 초과' });
  expect(ends).toBe(1);
});
