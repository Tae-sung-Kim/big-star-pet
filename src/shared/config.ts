import { readJson, writeJsonAtomic } from './files';
import { paths } from './paths';
import { CHARACTER_IDS, type CharacterId, type Config, PET_NAME_MAX } from './types';

export const SCALE_MIN = 0.4;
export const SCALE_MAX = 1.4;

export const DEFAULT_CONFIG: Readonly<Config> = {
  x: null,
  y: null,
  petScale: 0.75,
  character: 'tofu',
  petName: '',
  alwaysOnTop: true,
  popOnAlert: true,
  hidden: false,
  fun: true,
  chatter: true,
  notify: true,
  reactions: true,
  season: true,
  chatX: null,
  chatY: null,
  chatW: 380,
  chatH: 560,
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** One line, trimmed, at most 12 characters (emoji count as one). */
export const cleanName = (s: string): string => [...s.replace(/\s+/g, ' ').trim()].slice(0, PET_NAME_MAX).join('');

/** Merge saved values over defaults, dropping anything with the wrong type. */
export function normalizeConfig(raw: unknown): Config {
  const c: Config = { ...DEFAULT_CONFIG };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return c;
  const r = raw as Record<string, unknown>;
  const out = c as unknown as Record<string, unknown>;
  for (const [key, def] of Object.entries(DEFAULT_CONFIG)) {
    const v = r[key];
    if (def === null ? v === null || isNum(v) : typeof v === typeof def && (typeof v !== 'number' || isNum(v))) {
      out[key] = v;
    }
  }
  if (!CHARACTER_IDS.includes(c.character as CharacterId)) c.character = 'tofu';
  c.petName = cleanName(c.petName);
  c.petScale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, c.petScale));
  return c;
}

export const loadConfig = (): Config => normalizeConfig(readJson(paths.config(), null));
export const saveConfig = (c: Config): void => writeJsonAtomic(paths.config(), c, 2);
