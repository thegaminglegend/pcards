import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { inChinese } from './server.ts';

/** Every `error: '…'` the server's code can send, with `${…}` filled by something of the right kind. */
function serverMessages(): string[] {
  const out = new Set<string>();
  for (const file of readdirSync('server').filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))) {
    const code = readFileSync(`server/${file}`, 'utf8');
    for (const m of code.matchAll(/error: (?:[^,;\n]*\? )?('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)(?: : ('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"))?/g)) {
      for (const lit of [m[1], m[2]]) {
        if (!lit) continue;
        const text = lit
          .slice(1, -1)
          .replace(/\\(['"`])/g, '$1')
          .replace(/\$\{why\(err\)\}/g, 'no answer')
          .replace(/\$\{HOUSEHOLD_MAX\}/g, '4')
          .replace(/\$\{[^}]*\}/g, 'someone');
        out.add(text);
      }
    }
  }
  return [...out];
}

test('the server sends messages at all (the reader above still finds them)', () => {
  expect(serverMessages().length).toBeGreaterThan(60);
});

test('every message the server can send has Chinese', () => {
  const missing = serverMessages().filter((text) => inChinese(text) === text);
  expect(missing).toEqual([]);
});

test('names and numbers are carried over', () => {
  expect(inChinese('kai can already sign in.')).toBe('kai 已经可以登录了。');
  expect(inChinese("Couldn't read that card (503 from api.tcgdex.net).")).toBe('没能读取这张卡（api.tcgdex.net 返回 503）。');
  expect(inChinese('Something nobody wrote Chinese for.')).toBe('Something nobody wrote Chinese for.');
});
