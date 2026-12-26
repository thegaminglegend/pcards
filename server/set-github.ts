/**
 * `npm run set-github`: asks for the GitHub OAuth app's client id and secret and the admin's GitHub
 * username, and writes them to data/site.env (readable by this user only, never in git). The site
 * reads that file when it starts.
 */
import { createInterface } from 'node:readline/promises';
import { saveSiteEnv } from './site-env.ts';

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (q: string) => (await rl.question(q)).trim();

const id = await ask('Client ID: ');
const secret = await ask('Client secret: ');
const admin = (await ask('Your GitHub username (the admin): ')).replace(/^@/, '');
rl.close();
if (!/^[\w.-]{10,80}$/.test(id) || !/^[\w.-]{20,120}$/.test(secret) || !/^[A-Za-z\d-]{1,39}$/.test(admin)) {
  console.error("One of those doesn't look right. Nothing changed.");
  process.exit(1);
}
// Other settings in the file (Google's, PUBLIC_ORIGIN) are kept.
saveSiteEnv({ GITHUB_CLIENT_ID: id, GITHUB_CLIENT_SECRET: secret, ADMIN_GITHUB: admin });
console.log('Saved to data/site.env. Restart the site for it to take effect.');
