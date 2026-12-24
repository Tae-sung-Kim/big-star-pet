// Seasonal costume by date (SPEC 4-10).
export type Season = 'santa' | 'party' | 'witch';

export function seasonFor(d: Date): Season | null {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if (m === 12) return 'santa';
  if (m === 1 && day <= 15) return 'party';
  if (m === 10 && day >= 20) return 'witch';
  return null;
}
