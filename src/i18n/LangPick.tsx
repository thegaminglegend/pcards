import { LANGS, setLang, useLang, type Lang } from './index.ts';

/** English | 中文, as the app's own segmented control (Settings). */
export function LangPick() {
  const lang = useLang();
  return (
    <div className="seg">
      {(Object.keys(LANGS) as Lang[]).map((l) => (
        <button key={l} className={lang === l ? 'on' : ''} aria-pressed={lang === l} lang={l === 'zh' ? 'zh-Hans' : 'en'} onClick={() => setLang(l)}>
          {LANGS[l]}
        </button>
      ))}
    </div>
  );
}

/** The other language's name as a small quiet link, for the sign-in page. */
export function LangLink({ className = '' }: { className?: string }) {
  const other: Lang = useLang() === 'zh' ? 'en' : 'zh';
  return (
    <button className={`lang-link ${className}`} lang={other === 'zh' ? 'zh-Hans' : 'en'} onClick={() => setLang(other)}>
      {LANGS[other]}
    </button>
  );
}
