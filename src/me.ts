import { createContext, useContext } from 'react';
import type { Session } from '../shared/types.ts';

/** Who this device is signed in as and what its collection may do, read once at the door. */
export const SessionContext = createContext<{ session: Session; refresh: () => void } | null>(null);

export function useSession() {
  const s = useContext(SessionContext);
  if (!s) throw new Error('no session');
  return s;
}
