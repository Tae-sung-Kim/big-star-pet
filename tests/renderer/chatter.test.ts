import { describe, expect, it } from 'vitest';
import {
  CHAR_LINES,
  chatterLine,
  chatterPool,
  DEV_LINES,
  PET_LINES,
  pick,
  SLEEP_LINES,
  timedLines,
  WAKE_LINES,
} from '../../src/renderer/pet/chatter';

// 2026-01-05 is a Monday, -07 Wednesday, -09 Friday, -10 Saturday, -11 Sunday.
const at = (day: number, hour: number) => new Date(2026, 0, day, hour, 30);

describe('timedLines', () => {
  it.each([
    [7, 9, ['커피 수혈 시간', '아침부터 코딩? 멋있어요']],
    [7, 11, ['점심 메뉴 고민 중… 뭐 드실 거예요?']],
    [7, 12, ['점심시간! 코드는 도망 안 가요', '밥은 드시고 해요']],
    [7, 15, ['3시의 졸음… 버텨요!', '당 떨어져요… 간식 어때요?']],
    [7, 18, ['퇴근각 재는 중이세요?', '저녁 뭐 드세요?']],
    [7, 23, ['밤 코딩 감성 인정', '이 시간에 짠 코드는 내일 다시 봐요']],
    [7, 1, ['밤 코딩 감성 인정', '이 시간에 짠 코드는 내일 다시 봐요']],
    [7, 3, ['지금 몇 시인지 아세요…?', '새벽 코딩은 버그를 부른대요', '이제 자요… 진짜로…']],
    [7, 7, []],
    [7, 13, []],
    [7, 20, []],
  ])('Wed day %i %i:30', (day, hour, want) => {
    expect(timedLines(at(day, hour))).toEqual(want);
  });

  it('weekday extras', () => {
    expect(timedLines(at(5, 7))).toEqual(['월요일… 화이팅…']);
    expect(timedLines(at(5, 13))).toEqual([]); // Monday afternoon
    expect(timedLines(at(9, 7))).toEqual(['불금이에요! 배포는 하지 마요', '금요일 배포 = 주말 출근']);
    expect(timedLines(at(10, 7))).toEqual(['주말에도 코딩? 진짜 멋있어요', '주말인데… 쉬셔도 돼요']);
    expect(timedLines(at(11, 7))).toEqual(['주말에도 코딩? 진짜 멋있어요', '주말인데… 쉬셔도 돼요']);
  });
});

describe('chatterPool', () => {
  it('= dev lines + character lines + time lines twice', () => {
    const pool = chatterPool('poop', at(7, 9));
    expect(pool).toEqual([...DEV_LINES, ...CHAR_LINES.poop, ...timedLines(at(7, 9)), ...timedLines(at(7, 9))]);
    expect(pool.filter((l) => l === '커피 수혈 시간')).toHaveLength(2);
  });

  it('has lines for every character', () => {
    for (const lines of Object.values(CHAR_LINES)) expect(lines.length).toBeGreaterThanOrEqual(4);
    expect(CHAR_LINES.tofu).toContain('저는 두부. 멘탈도 두부예요');
    expect(CHAR_LINES.sock).toContain('어제 신었던 거 아니에요… 그제예요');
  });
});

describe('pick / chatterLine', () => {
  it('uses the injected random source', () => {
    expect(pick(['a', 'b', 'c'], () => 0)).toBe('a');
    expect(pick(['a', 'b', 'c'], () => 0.999)).toBe('c');
    const pool = chatterPool('mug', at(7, 9));
    expect(chatterLine('mug', at(7, 9), () => 0.999)).toBe(pool[pool.length - 1]);
  });

  it('keeps the SPEC lists', () => {
    expect(DEV_LINES).toHaveLength(22);
    expect(SLEEP_LINES).toHaveLength(4);
    expect(PET_LINES).toHaveLength(12);
    expect(WAKE_LINES).toEqual([
      '앗, 깼어요!',
      '5분만 더…',
      '꿈에서 버그 잡고 있었는데요!',
      '저 안 잤어요. 눈만 감았어요',
    ]);
  });
});
