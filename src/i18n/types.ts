import type { ReactNode } from 'react';
import type { en } from './en.ts';

/**
 * The shape every language must fill. English (`en.ts`) is the source: a word there that is missing
 * from Chinese, or a sentence there that takes different values, is a type error in `zh.ts`.
 */
export type Widen<T> = T extends (...a: infer A) => infer R
  ? (...a: A) => R extends string ? string : ReactNode
  : T extends string
    ? string
    : T extends readonly (infer U)[]
      ? Widen<U>[]
      : { [K in keyof T]: Widen<T[K]> };

export type Words = Widen<typeof en>;
export type Lang = 'en' | 'zh';
