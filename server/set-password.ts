/** `npm run set-password`: asks for the wish list's password twice (hidden) and stores its hash. */
import { setPassword } from './auth.ts';

/** Typed characters not yet used: when the input is piped in, both lines can arrive at once. */
let waiting = '';

function ask(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    const { stdin } = process;
    if (stdin.isTTY) stdin.setRawMode(true);
    let typed = '';
    const take = () => {
      while (waiting.length) {
        const ch = waiting[0]!;
        waiting = waiting.slice(1);
        if (ch === '\r' || ch === '\n') {
          if (stdin.isTTY) stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stdout.write('\n');
          resolve(typed);
          return true;
        }
        if (ch === '\u0003') process.exit(1);
        if (ch === '\u007f' || ch === '\b') typed = typed.slice(0, -1);
        else typed += ch;
      }
      return false;
    };
    const onData = (chunk: Buffer) => {
      waiting += chunk.toString('utf8');
      take();
    };
    if (take()) return;
    stdin.on('data', onData);
    stdin.resume();
  });
}

const first = await ask('New password (at least 8 characters): ');
if (first.length < 8) {
  console.error('Too short: use at least 8 characters.');
  process.exit(1);
}
if ((await ask('Again: ')) !== first) {
  console.error("Those didn't match. Nothing changed.");
  process.exit(1);
}
setPassword(first);
console.log('Password set. Every device is signed out and will ask for it.');
