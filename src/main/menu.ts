// Right-click / tray menu (SPEC 4-3). Pure: config + context → template. No Electron runtime import.

import type { CharacterId, ChatPanel, Config, PetState } from '@shared/types';
import type { MenuItemConstructorOptions } from 'electron';

export const HIDE_SHORTCUT = 'CommandOrControl+Alt+M'; // Ctrl+Alt+M (Win) / Cmd+Option+M (Mac)

const CHARACTER_LABELS: [CharacterId, string][] = [
  ['tofu', '두부 (두부)'],
  ['potato', '감자 (감자)'],
  ['mug', '라떼 (커피잔)'],
  ['booger', '코딱이 (코딱지)'],
  ['poop', '뿌직이 (똥)'],
  ['sock', '킁킁이 (냄새나는 양말)'],
];
const SCALES: [string, number][] = [
  ['작게', 0.55],
  ['보통', 0.75],
  ['크게', 1.0],
];

export type OptionKey = 'notify' | 'popOnAlert' | 'fun' | 'reactions' | 'season' | 'chatter' | 'alwaysOnTop';

export interface MenuActions {
  openChat(panel?: ChatPanel): void;
  openGeneral(): void;
  setCharacter(id: CharacterId): void;
  setScale(scale: number): void;
  setOption(key: OptionKey, on: boolean): void;
  openDevTools(): void;
  toggle(): void;
  resetAll(): void;
  quit(): void;
  setClaudeConnected(on: boolean): void;
  setAutoStart(on: boolean): void;
}

export interface MenuContext {
  lastSignal: string;
  visible: boolean;
  /** pet hooks in ~/.claude/settings.json point at this app */
  connected: boolean;
  /** null = not available (dev mode) */
  autoStart: boolean | null;
}

export function lastSignalLabel(s: Pick<PetState, 'ts' | 'event' | 'state'> | null, now: number): string {
  if (!s?.ts) return '마지막 신호: 아직 없음';
  const sec = Math.round((now - s.ts) / 1000);
  const ago =
    sec < 60 ? `${sec}초 전` : sec < 3600 ? `${Math.round(sec / 60)}분 전` : `${Math.round(sec / 3600)}시간 전`;
  return `마지막 신호: ${ago} (${s.event || s.state})`;
}

export function buildMenuTemplate(cfg: Config, ctx: MenuContext, a: MenuActions): MenuItemConstructorOptions[] {
  const check = (label: string, key: OptionKey): MenuItemConstructorOptions => ({
    label,
    type: 'checkbox',
    checked: cfg[key],
    click: (i) => a.setOption(key, i.checked),
  });
  const sep: MenuItemConstructorOptions = { type: 'separator' };

  return [
    { label: ctx.lastSignal, enabled: false },
    sep,
    { label: '질문하기 (캐릭터 더블클릭)', click: () => a.openChat() },
    { label: '새 작업', click: () => a.openChat('work') },
    { label: '작업 목록', click: () => a.openChat('list') },
    { label: '변경·커밋', click: () => a.openChat('changes') },
    { label: 'Claude 새 채팅 열기', click: () => a.openGeneral() },
    sep,
    {
      label: '캐릭터',
      submenu: [
        ...CHARACTER_LABELS.map(
          ([id, label]): MenuItemConstructorOptions => ({
            label,
            type: 'radio',
            checked: cfg.character === id,
            click: () => a.setCharacter(id),
          }),
        ),
        sep,
        ...SCALES.map(
          ([label, sc]): MenuItemConstructorOptions => ({
            label: `크기: ${label}`,
            type: 'radio',
            checked: Math.abs(cfg.petScale - sc) < 0.01,
            click: () => a.setScale(sc),
          }),
        ),
        sep,
        check('시즌 코스튬 (산타 모자 등)', 'season'),
        check('웃긴 소품 (야근 머리띠, 선글라스…)', 'fun'),
        sep,
        { label: '이름 바꾸기…', click: () => a.openChat('name') },
      ],
    },
    {
      label: '설정',
      submenu: [
        {
          label: 'Claude Code 연결 (hooks 설치)',
          type: 'checkbox',
          checked: ctx.connected,
          click: (i) => a.setClaudeConnected(i.checked),
        },
        {
          label: '컴퓨터 켜면 자동 실행',
          type: 'checkbox',
          checked: ctx.autoStart === true,
          enabled: ctx.autoStart !== null,
          click: (i) => a.setAutoStart(i.checked),
        },
        sep,
        check('끝나거나 허락 필요하면 알림 (소리)', 'notify'),
        check('숨겨도 확인 필요하면 나타나기', 'popOnAlert'),
        sep,
        check('커밋·테스트 리액션', 'reactions'),
        check('심심할 때 혼잣말', 'chatter'),
        sep,
        check('항상 위에 표시', 'alwaysOnTop'),
        { label: '개발자 도구 열기', click: () => a.openDevTools() },
      ],
    },
    sep,
    { label: ctx.visible ? '숨기기' : '보이기', accelerator: HIDE_SHORTCUT, click: () => a.toggle() },
    { label: '전체 초기화 (크기·위치)', click: () => a.resetAll() },
    { label: '종료', click: () => a.quit() },
  ];
}
