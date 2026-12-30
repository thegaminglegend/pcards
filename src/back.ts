import { useEffect, useRef } from 'react';

/**
 * Screens that open over the list (a card's page, the add screen, a set inside it, settings) each
 * take a step in the browser's history, so the phone's own back (the swipe from the edge on an
 * iPhone, the back button on Android) closes the top one instead of leaving the site. `goBack()`
 * is what the on-screen Back buttons call: the same thing the swipe does.
 */
const layers: (() => void)[] = [];
/** Steps back we made ourselves, whose popstate must not close anything more. */
let ours = 0;
/** Steps to give back once everything closing in this moment has closed: one move, however many. */
let due = 0;

addEventListener('popstate', () => {
  if (ours > 0) {
    ours--;
    return;
  }
  layers.pop()?.();
});

export const goBack = () => history.back();

export function useBackLayer(onBack: () => void) {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => {
    const close = () => latest.current();
    layers.push(close);
    // A screen that opens as another closes takes over its step.
    if (due > 0) due--;
    else history.pushState({ layer: layers.length }, '');
    return () => {
      // Closed some other way than back (a card removed, say): take our step out of the history too.
      const i = layers.indexOf(close);
      if (i >= 0) {
        layers.splice(i, 1);
        due++;
        // Two separate steps back at the same instant can count as one, which leaves Back one step out.
        if (due === 1)
          queueMicrotask(() => {
            if (due > 0) {
              ours++;
              history.go(-due);
            }
            due = 0;
          });
      }
    };
  }, []);
}
