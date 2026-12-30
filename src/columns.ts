import { useRef, useState } from 'react';

/**
 * On a phone the shelf is two cards across, or three or four smaller ones for looking through a lot quickly
 * (owner, 25 Dec 2026: two fingers pinched together for one more across, spread apart for one fewer, one step a gesture). The choice is kept on the device,
 * one for your own cards and one for found cards (owner, 29 Dec 2026: the same pinch where cards are added).
 */
export type Shelf = 'gridCols' | 'hitCols';
export const columnsOf = (shelf: Shelf) => Math.min(4, Math.max(2, Number(localStorage.getItem(shelf)) || 2));

export function useColumns(shelf: Shelf) {
  const [across, setAcross] = useState(() => columnsOf(shelf));
  const apart = useRef(0);
  const span = (t: React.TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
  const step = (by: number) => {
    const next = Math.min(4, Math.max(2, across + by));
    apart.current = 0; // one step for each gesture: lift the fingers to go further
    if (next === across) return;
    setAcross(next);
    localStorage.setItem(shelf, String(next));
    navigator.vibrate?.(10);
  };
  return {
    across,
    onTouchStart: (e: React.TouchEvent) => void (apart.current = e.touches.length === 2 ? span(e.touches) : 0),
    onTouchMove: (e: React.TouchEvent) => {
      if (e.touches.length !== 2 || !apart.current) return;
      const by = span(e.touches) / apart.current;
      // Pinching in makes the cards smaller, so more fit across; spreading makes them bigger. The way a photo app works.
      if (by < 0.8) step(1);
      else if (by > 1.25) step(-1);
    },
    onTouchEnd: () => void (apart.current = 0),
  };
}
