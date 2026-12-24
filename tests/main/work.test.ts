import { expect, it } from 'vitest';
import { createHost } from '../../src/main/work';

const line = (o: object) => `${JSON.stringify(o)}\n`;
const asks = (id: string) => line({ type: 'control_request', request_id: id, request: { subtype: 'can_use_tool' } });

it('a permission request is denied only after its card has been gone for a while', () => {
  const sent: string[] = [];
  let card = false;
  const host = createHost(
    (l) => sent.push(l),
    () => card,
    () => {},
  );
  const t = Date.now();
  host.feed(asks('r1'));
  host.tick(t + 1000); // the hook hasn't made its card yet
  card = true;
  host.tick(t + 200_000); // the user is thinking
  card = false;
  host.tick(t + 202_000); // answered: Claude cancels its own request
  expect(sent).toEqual([]);
  host.feed(line({ type: 'control_cancel_request', request_id: 'r1' }));
  host.tick(t + 300_000);
  expect(sent).toEqual([]);

  host.feed(asks('r2'));
  host.tick(Date.now() + 6000); // no card at all, or closed without an answer
  expect(sent).toHaveLength(1);
  expect(JSON.parse(sent[0] ?? '').response).toMatchObject({ request_id: 'r2', response: { behavior: 'deny' } });
});

it('result: split chunks, errors, junk lines', () => {
  let ends = 0;
  const host = createHost(
    () => {},
    () => false,
    () => ends++,
  );
  const out = `not json\n${line({ type: 'result', is_error: true, result: '한도 초과' })}`;
  host.feed(out.slice(0, 20));
  expect(host.result()).toBeNull();
  host.feed(out.slice(20));
  expect(host.result()).toEqual({ ok: false, error: '한도 초과' });
  expect(ends).toBe(1);
});
