import { useEffect, useState } from 'react';
import type { JoinOffer } from '../shared/types.ts';
import { api } from './api.ts';
import { t } from './i18n/index.ts';
import { clearJoin, pendingJoin, tidyAddress } from './join.ts';
import { Faces } from './People.tsx';
import { DIM, useDim } from './theme.ts';

/**
 * Someone opened an invite link to share a collection's lists (see join.ts). Once they have signed
 * in, this reads what the link leads to and asks before anything happens. `bare` is for the door,
 * where it sits in the page; inside the site it is a dialog.
 */
export function JoinOffered({ onJoined, bare, onGone }: { onJoined: () => void; bare?: boolean; onGone?: () => void }) {
  const [token] = useState(pendingJoin);
  const [offer, setOffer] = useState<JoinOffer | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const drop = () => {
    clearJoin();
    setGone(true);
    onGone?.();
  };
  useEffect(() => {
    if (!token) return;
    tidyAddress();
    api.peekLink(token).then(
      (o) => (o.already ? drop() : setOffer(o)),
      (e: Error) => setError(e.message),
    );
  }, [token]);
  const showing = !!token && !gone && !!(offer || error);
  useDim(DIM.veil, showing && !bare);
  if (!token || !showing) return null;
  const join = () => {
    setBusy(true);
    api
      .useLink(token, true)
      .then(() => {
        clearJoin();
        onJoined();
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  const body = (
    <>
      {offer && (
        <>
          <div className="join-who">
            <Faces avatars={offer.avatars} size={40} />
            <h2>{t.join.joinWhose(offer.name)}</h2>
          </div>
          <p className="join-says">{t.join.says(offer.yours)}</p>
          {offer.leaving && <p className="join-says join-cost">{t.join.leaving}</p>}
          {offer.full && <p className="note note--bad">{t.join.full}</p>}
        </>
      )}
      {error && (
        <p className="note note--bad" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        {offer && !offer.full && (
          <button className="btn btn--primary" disabled={busy} onClick={join}>
            {busy ? t.join.joining : offer.leaving ? t.join.leaveAndJoin : t.join.join}
          </button>
        )}
        <button className="btn" onClick={drop}>
          {offer ? t.common.notNow : t.common.close}
        </button>
      </div>
    </>
  );
  if (bare) return <div className="door-form join">{body}</div>;
  return (
    <div className="veil">
      <div className="dialog join" role="dialog" aria-modal="true" aria-label={t.join.label}>
        {body}
      </div>
    </div>
  );
}
