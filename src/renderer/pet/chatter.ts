// Idle chatter and click lines (SPEC 4-11). Pure: time and randomness are injected.
import type { CharacterId } from '@shared/types';

export type Rand = () => number;

export const pick = <T>(a: readonly T[], rand: Rand = Math.random): T => a[Math.floor(rand() * a.length)] as T;

export const DEV_LINES = [
  '커밋 메시지에 "fix"만 쓰지 마세요…',
  'console.log 다 지우셨죠?',
  '버그 아니고 기능이에요. 그렇다고 해요',
  'Ctrl+S 누르셨어요?',
  '오늘의 운세: 머지 충돌 주의',
  'it works on my machine ✨',
  'git push --force 는 사랑이 아니에요',
  '세미콜론 하나에 3시간 쓴 적 있죠?',
  "1 + '1' = '11' … 자바스크립트 너란 녀석",
  'node_modules 무게 = 블랙홀',
  '리팩토링은… 다음 생에',
  'TODO 주석이 벌써 몇 개예요',
  '변수 이름 짓기가 제일 어려워요',
  'Stack Overflow 여셨죠? 다 보여요',
  '타입 에러는 친구예요. 친구예요…',
  '지금 아무것도 안 하는 중이에요. 같이 쉴래요?',
  '저 방금 빈둥거리기 레벨업 했어요',
  'CSS 가운데 정렬 성공하면 소원 비세요',
  '테스트 코드는 짜셨어요? …저도 안 짰어요',
  '어제의 내가 짠 코드가 제일 무서워요',
  '배포 버튼은 무겁게 눌러요',
  '오늘도 무사히 퇴근 기원',
];

export const SLEEP_LINES = ['음냐… 버그 잡았어요…', 'zzZ… 배포… 성공…', '드르렁… 세미콜론…', '…5분만…'];

export const PET_LINES = [
  '헤헤, 간지러워요!',
  '코딩 화이팅!',
  '커밋은 하셨어요?',
  '물 한 잔 마셔요',
  '오늘도 수고하셨어요',
  '스트레칭 한 번!',
  '찌르지 마세요… 버그 나와요',
  '저 지금 쉬는 중인데요?',
  '한 번만 더 누르면 커밋할 거예요',
  '꺄르르',
  '오늘 코드 예쁘네요',
  '어깨 펴세요!',
];

export const WAKE_LINES = ['앗, 깼어요!', '5분만 더…', '꿈에서 버그 잡고 있었는데요!', '저 안 잤어요. 눈만 감았어요'];

export const CHAR_LINES: Record<CharacterId, string[]> = {
  tofu: ['저는 두부. 멘탈도 두부예요', '세게 누르면 부서져요…', '간장 한 방울이 제 자존심', '말랑말랑한 코드가 좋아요'],
  potato: ['감자는 오늘도 굴러가요', '저 원래 고구마 아니에요', '튀겨지기 싫어요…', '감자칩 될 바엔 개발자 할래요'],
  mug: ['카페인 충전 100%', '저 식기 전에 일 끝내세요', '리필은 셀프', '오늘 몇 잔째예요?'],
  booger: [
    '방금 콧구멍에서 탈출했어요',
    '손가락 조심하세요. 저 끈적해요',
    '저 끈적해서 버그도 붙잡아요',
    '휴지 말고 저를 봐 주세요',
    '책상 밑에 붙이지 마세요…',
    '코 파다가 코딩하면 안 돼요',
    '저는 자연산이에요',
    '에취! …아 죄송해요',
  ],
  poop: [
    '뿌직!',
    '코드가 똥이라고요? 저한텐 칭찬이에요',
    '물 내리지 마세요…',
    '냄새는 기분 탓이에요',
    '레거시 코드… 저랑 친척이래요',
    '파리야 그만 따라와',
    '똥손이라고요? 저 손 없는데요',
    '오늘 쾌변하셨나요?',
  ],
  sock: [
    '세탁기 가기 싫어요',
    '짝 잃은 양말… 그게 저예요',
    '킁킁… 제 냄새 아니에요',
    '빨래통 탈출 3일차',
    '발가락 삐져나온 거 모른 척해 주세요',
    '냄새도 실력이에요',
    '건조기는 무서워요',
    '어제 신었던 거 아니에요… 그제예요',
  ],
};

/** Lines that fit the hour / weekday. */
export function timedLines(d: Date): string[] {
  const h = d.getHours();
  const day = d.getDay(); // 0 Sun … 6 Sat
  const t: string[] = [];
  if (h >= 8 && h < 10) t.push('커피 수혈 시간', '아침부터 코딩? 멋있어요');
  if (h === 11) t.push('점심 메뉴 고민 중… 뭐 드실 거예요?');
  if (h === 12) t.push('점심시간! 코드는 도망 안 가요', '밥은 드시고 해요');
  if (h >= 14 && h < 16) t.push('3시의 졸음… 버텨요!', '당 떨어져요… 간식 어때요?');
  if (h >= 17 && h < 19) t.push('퇴근각 재는 중이세요?', '저녁 뭐 드세요?');
  if (h >= 21 || h < 2) t.push('밤 코딩 감성 인정', '이 시간에 짠 코드는 내일 다시 봐요');
  if (h >= 2 && h < 6) t.push('지금 몇 시인지 아세요…?', '새벽 코딩은 버그를 부른대요', '이제 자요… 진짜로…');
  if (day === 1 && h < 12) t.push('월요일… 화이팅…');
  if (day === 5) t.push('불금이에요! 배포는 하지 마요', '금요일 배포 = 주말 출근');
  if (day === 0 || day === 6) t.push('주말에도 코딩? 진짜 멋있어요', '주말인데… 쉬셔도 돼요');
  return t;
}

/** Time lines are listed twice so they come up more often. */
export function chatterPool(character: CharacterId, d: Date): string[] {
  const timed = timedLines(d);
  return [...DEV_LINES, ...CHAR_LINES[character], ...timed, ...timed];
}

export const chatterLine = (character: CharacterId, d: Date, rand: Rand = Math.random): string =>
  pick(chatterPool(character, d), rand);
