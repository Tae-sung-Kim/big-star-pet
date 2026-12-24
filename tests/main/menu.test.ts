import type { MenuItemConstructorOptions } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { buildMenuTemplate, lastSignalLabel, type MenuActions, type MenuContext } from '../../src/main/menu';
import { DEFAULT_CONFIG } from '../../src/shared/config';
import type { Config } from '../../src/shared/types';

const actions = (): MenuActions => ({
  openChat: vi.fn(),
  openGeneral: vi.fn(),
  setCharacter: vi.fn(),
  setScale: vi.fn(),
  setOption: vi.fn(),
  openDevTools: vi.fn(),
  toggle: vi.fn(),
  resetAll: vi.fn(),
  quit: vi.fn(),
  setClaudeConnected: vi.fn(),
  setAutoStart: vi.fn(),
});

const build = (cfg: Partial<Config> = {}, visible = true, a = actions(), more: Partial<MenuContext> = {}) =>
  buildMenuTemplate(
    { ...DEFAULT_CONFIG, ...cfg },
    { lastSignal: '마지막 신호: 아직 없음', visible, connected: false, autoStart: null, ...more },
    a,
  );

const sub = (items: MenuItemConstructorOptions[], label: string) =>
  (items.find((i) => i.label === label)?.submenu ?? []) as MenuItemConstructorOptions[];
const labels = (items: MenuItemConstructorOptions[]) => items.map((i) => (i.type === 'separator' ? '─' : i.label));

describe('buildMenuTemplate', () => {
  it('follows SPEC 4-3 layout', () => {
    expect(labels(build())).toEqual([
      '마지막 신호: 아직 없음',
      '─',
      '질문하기 (캐릭터 더블클릭)',
      '새 작업',
      '작업 목록',
      '변경·커밋',
      'Claude 새 채팅 열기',
      '─',
      '캐릭터',
      '설정',
      '─',
      '숨기기',
      '전체 초기화 (크기·위치)',
      '종료',
    ]);
    expect(build()[0]?.enabled).toBe(false);
    expect(labels(sub(build(), '캐릭터'))).toEqual([
      '두부 (두부)',
      '감자 (감자)',
      '라떼 (커피잔)',
      '코딱이 (코딱지)',
      '뿌직이 (똥)',
      '킁킁이 (냄새나는 양말)',
      '─',
      '크기: 작게',
      '크기: 보통',
      '크기: 크게',
      '─',
      '시즌 코스튬 (산타 모자 등)',
      '웃긴 소품 (야근 머리띠, 선글라스…)',
      '─',
      '이름 바꾸기…',
    ]);
    expect(labels(sub(build(), '설정'))).toEqual([
      'Claude Code 연결 (hooks 설치)',
      '컴퓨터 켜면 자동 실행',
      '─',
      '끝나거나 허락 필요하면 알림 (소리)',
      '숨겨도 확인 필요하면 나타나기',
      '─',
      '커밋·테스트 리액션',
      '심심할 때 혼잣말',
      '─',
      '항상 위에 표시',
      '개발자 도구 열기',
    ]);
  });

  it('checks the current character and size', () => {
    const chars = sub(build({ character: 'poop', petScale: 1 }), '캐릭터');
    expect(chars.filter((i) => i.type === 'radio' && i.checked).map((i) => i.label)).toEqual([
      '뿌직이 (똥)',
      '크기: 크게',
    ]);
    expect(sub(build({ petScale: 0.62 }), '캐릭터').filter((i) => i.type === 'radio' && i.checked)).toHaveLength(1); // only character
  });

  it('reflects option checkboxes', () => {
    const t = build({ notify: false, fun: false, alwaysOnTop: false });
    const s = [...sub(t, '캐릭터'), ...sub(t, '설정')];
    const checked = Object.fromEntries(s.filter((i) => i.type === 'checkbox').map((i) => [i.label, i.checked]));
    expect(checked).toEqual({
      'Claude Code 연결 (hooks 설치)': false,
      '컴퓨터 켜면 자동 실행': false,
      '끝나거나 허락 필요하면 알림 (소리)': false,
      '숨겨도 확인 필요하면 나타나기': true,
      '웃긴 소품 (야근 머리띠, 선글라스…)': false,
      '커밋·테스트 리액션': true,
      '시즌 코스튬 (산타 모자 등)': true,
      '심심할 때 혼잣말': true,
      '항상 위에 표시': false,
    });
  });

  it('Claude Code 연결 / 자동 실행 follow the context; 자동 실행 is disabled in dev', () => {
    const a = actions();
    const s = sub(build({}, true, a, { connected: true, autoStart: true }), '설정');
    const conn = s.find((i) => i.label === 'Claude Code 연결 (hooks 설치)');
    const auto = s.find((i) => i.label === '컴퓨터 켜면 자동 실행');
    expect([conn?.checked, auto?.checked, auto?.enabled]).toEqual([true, true, true]);
    const click = (i: MenuItemConstructorOptions | undefined) =>
      (i?.click as unknown as ((m: { checked: boolean }) => void) | undefined)?.({ checked: false });
    click(conn);
    click(auto);
    expect(a.setClaudeConnected).toHaveBeenCalledWith(false);
    expect(a.setAutoStart).toHaveBeenCalledWith(false);
    expect(sub(build(), '설정').find((i) => i.label === '컴퓨터 켜면 자동 실행')?.enabled).toBe(false);
  });

  it('shows 보이기 when hidden, with the shortcut', () => {
    const item = build({}, false).find((i) => i.label === '보이기');
    expect(item?.accelerator).toBe('CommandOrControl+Alt+M');
  });

  it('wires clicks to actions', () => {
    const a = actions();
    const t = build({}, true, a);
    const click = (i: MenuItemConstructorOptions | undefined, checked?: boolean) =>
      (i?.click as unknown as ((m: { checked?: boolean }) => void) | undefined)?.({ checked });
    click(sub(t, '캐릭터').find((i) => i.label === '감자 (감자)'));
    click(sub(t, '캐릭터').find((i) => i.label === '크기: 작게'));
    click(
      sub(t, '설정').find((i) => i.label === '심심할 때 혼잣말'),
      false,
    );
    click(t.find((i) => i.label === '종료'));
    click(t.find((i) => i.label === '변경·커밋'));
    expect(a.openChat).toHaveBeenLastCalledWith('changes');
    expect(a.setCharacter).toHaveBeenCalledWith('potato');
    expect(a.setScale).toHaveBeenCalledWith(0.55);
    expect(a.setOption).toHaveBeenCalledWith('chatter', false);
    expect(a.quit).toHaveBeenCalled();
  });
});

describe('lastSignalLabel', () => {
  const now = 10_000_000;
  it('formats seconds / minutes / hours', () => {
    expect(lastSignalLabel(null, now)).toBe('마지막 신호: 아직 없음');
    expect(lastSignalLabel({ ts: now - 5_000, event: 'Stop', state: 'done' }, now)).toBe('마지막 신호: 5초 전 (Stop)');
    expect(lastSignalLabel({ ts: now - 180_000, event: '', state: 'idle' }, now)).toBe('마지막 신호: 3분 전 (idle)');
    expect(lastSignalLabel({ ts: now - 7_200_000, event: 'X', state: 'idle' }, now)).toBe('마지막 신호: 2시간 전 (X)');
  });
});
