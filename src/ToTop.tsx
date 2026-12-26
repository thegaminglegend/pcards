import { useEffect, useState, type RefObject } from 'react';
import { t } from './i18n/index.ts';
import { Icon } from './Icon.tsx';

/** A round button that appears once you've scrolled a way down and takes you back to the top: of the page, or of `target` when the scrolling happens inside a screen. */
export function ToTop({ target, className = '' }: { target?: RefObject<HTMLElement | null>; className?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = target?.current;
    const from: HTMLElement | Window = el ?? window;
    const onScroll = () => setShow((el ? el.scrollTop : scrollY) > 500);
    from.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => from.removeEventListener('scroll', onScroll);
  }, [target]);
  return (
    <button className={`to-top ${show ? 'is-on' : ''} ${className}`} aria-label={t.app.toTop} tabIndex={show ? 0 : -1} onClick={() => (target?.current ?? window).scrollTo({ top: 0, behavior: 'smooth' })}>
      <Icon name="up" />
    </button>
  );
}
