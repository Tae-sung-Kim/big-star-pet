import { homedir } from 'node:os';
import { join } from 'node:path';

// Read env on every call so tests can point these at temp folders.
export const petHome = (): string => process.env.BIG_STAR_PET_HOME || join(homedir(), '.big-star-pet');
export const claudeDir = (): string => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');

export const paths = {
  state: () => join(petHome(), 'state.json'),
  sessions: () => join(petHome(), 'sessions.json'),
  petSessions: () => join(petHome(), 'pet-sessions.json'),
  workSessions: () => join(petHome(), 'work-sessions.json'),
  config: () => join(petHome(), 'config.json'),
  command: () => join(petHome(), 'command.json'),
  events: () => join(petHome(), 'events'),
  requests: () => join(petHome(), 'requests'),
  next: () => join(petHome(), 'next'),
  appPid: () => join(petHome(), 'app.pid'),
  settings: () => join(claudeDir(), 'settings.json'),
  projects: () => join(claudeDir(), 'projects'),
};
