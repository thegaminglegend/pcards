/**
 * `npm run set-google`: asks for the Google OAuth client's id and secret and writes them to
 * data/site.env (readable by this user only, never in git), keeping whatever else is there. The site
 * reads that file when it starts, and offers "Sign in with Google" only when both are set.
 * How to make the client in Google Cloud Console is in the README.
 */
import { createInterface } from 'node:readline/promises';
import { saveSiteEnv } from './site-env.ts';

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (q: string) => (await rl.question(q)).trim();

const id = await ask('Client ID (ends in .apps.googleusercontent.com): ');
const secret = await ask('Client secret: ');
rl.close();
if (!/^[\w.-]{20,120}\.apps\.googleusercontent\.com$/.test(id) || !/^[\w.-]{20,120}$/.test(secret)) {
  console.error("One of those doesn't look right. Nothing changed.");
  process.exit(1);
}
saveSiteEnv({ GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret });
console.log('Saved to data/site.env. Restart the site for it to take effect.');
