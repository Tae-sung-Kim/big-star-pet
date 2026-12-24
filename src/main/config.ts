// The live app config shared by every main-process module.
import { loadConfig, saveConfig } from '@shared/config';

export const config = loadConfig();

export function save(): void {
  try {
    saveConfig(config);
  } catch {
    // best effort: a failed save must not break the pet
  }
}
