// The live app config shared by every main-process module.
import { loadConfig, saveConfig } from '@shared/config';
import { CHARACTER_NAMES, type CharacterInfo } from '@shared/types';

export const config = loadConfig();

export const characterInfo = (): CharacterInfo => ({
  id: config.character,
  name: config.petName || CHARACTER_NAMES[config.character],
});

export function save(): void {
  try {
    saveConfig(config);
  } catch {
    // best effort: a failed save must not break the pet
  }
}
