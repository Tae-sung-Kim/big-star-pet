/** Korean particle after a name: `josa('별', '이', '가')` → "별이", `josa('두부', '이', '가')` → "두부가". */
export function josa(name: string, afterConsonant: string, afterVowel: string): string {
  const syllable = name.charCodeAt(name.length - 1) - 0xac00; // Hangul syllables; every 28th has no final consonant
  return name + (syllable >= 0 && syllable < 11172 && syllable % 28 > 0 ? afterConsonant : afterVowel);
}
