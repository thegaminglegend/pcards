/**
 * data/site.env: the settings that must not be in git (sign-in ids and secrets, who the admins are),
 * one NAME=value a line, readable by this user only. The site reads it when it starts (db.ts).
 * Saving some settings keeps every other line as it was.
 */
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from './db.ts';

export function saveSiteEnv(values: Record<string, string>) {
  const file = join(DATA_DIR, 'site.env');
  const kept = existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .filter((line) => line.trim() && !Object.keys(values).some((name) => line.startsWith(`${name}=`)))
    : [];
  writeFileSync(file, [...kept, ...Object.entries(values).map(([name, value]) => `${name}=${value}`)].join('\n') + '\n', { mode: 0o600 });
  chmodSync(file, 0o600);
}
