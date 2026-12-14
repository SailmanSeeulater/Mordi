import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/useAuth';
import client from '../api/client';
import { resendVerification } from '../lib/account';
import { sessionUser } from '../lib/guest';
import useDocumentTitle from '../hooks/useDocumentTitle';
import AuthPage from './AuthPage';

/**
 * What a signed-in account sees until its email address is confirmed: where
 * the link went, and the three ways out. Send it again (the server holds that
 * to once a minute and a handful a day), correct a mistyped address, or sign
 * out.
 *
 * The link is usually opened in another tab or on a phone, so this page asks
 * the server where things stand whenever it comes back into view, and lets
 * the person in the moment the answer is yes.
 */
export default function CheckEmail() {
  useDocumentTitle('Check your email');

  const { user, login, logout, setVerified } = useAuth();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState('');

  const checking = useRef(false);
  /** Resolves to true when the address turned out to be confirmed. */
  const check = useCallback(async () => {
    if (checking.current) return null;
    checking.current = true;
    try {
      const res = await client.get('/api/account/verification');
      if (res.data?.verified) {
        setVerified(true);
        return true;
      }
      return false;
    } catch {
      return null;
    } finally {
      checking.current = false;
    }
  }, [setVerified]);

  useEffect(() => {
    // Once on arrival too: the link may have been opened on a phone since
    // this browser last heard anything.
    check();
    const onReturn = () => {
      if (document.visibilityState === 'visible') check();
    };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [check]);

  const say = (good, bad = '') => {
    setNotice(good);
    setError(bad);
  };

  const resend = async () => {
    if (busy) return;
    setBusy(true);
    say('');
    const result = await resendVerification();
    if (result.sent) say(result.message);
    else say('', result.message);
    setBusy(false);
  };

  const carryOn = async () => {
    if (busy) return;
    setBusy(true);
    say('');
    const verified = await check();
    if (verified === false) {
      say('', 'Not confirmed yet. Open the link in the newest email from Mordi, then come back.');
    } else if (verified === null) {
      say('', 'Couldn’t check just now. Check your connection and try again in a moment.');
    }
    setBusy(false);
  };

  const changeAddress = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    say('');
    try {
      const res = await client.put('/api/account/verification/email', { email });
      // The session names the address, so a new address is a new session.
      login(sessionUser(res.data), res.data.token);
      setEditing(false);
      setEmail('');
      say(`Sent to ${res.data.email}. It can take a minute to arrive.`);
    } catch (err) {
      const status = err?.response?.status;
      say(
        '',
        status === 409
          ? 'There’s already an account with that address. If it’s yours, sign out and sign in to it.'
          : status === 429
            ? (err.response.data?.error ?? 'Too many tries. Wait a minute, then try again.')
            : status === 400
              ? 'That doesn’t look like an email address we can use. Check it and try again.'
              : 'Couldn’t change the address just now. Check your connection and try again in a moment.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthPage
      title="Check your email"
      footer={
        <>
          Not you?{' '}
          <button type="button" className="auth__linkbtn" onClick={logout}>
            Sign out
          </button>
        </>
      }
    >
      <div className="app-form">
        <p className="auth__done">
          We sent a link to <strong>{user?.email}</strong>. Open it to confirm the address and start using
          Mordi. It works for 24 hours.
        </p>
        <p className="auth__lead">
          Your account is saved, and opens as soon as the address is confirmed.
        </p>

        {notice && (
          <p className="app-form__notice" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="app-form__error" role="alert">
            {error}
          </p>
        )}

        {editing ? (
          <form onSubmit={changeAddress}>
            <div className="app-field">
              <label htmlFor="verify-new-email">The right address</label>
              <input
                id="verify-new-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoFocus
                required
              />
            </div>
            <button className="app-btn app-btn--block" type="submit" disabled={busy}>
              {busy ? 'Sending…' : 'Send the link there'}
            </button>
            <p className="auth__aside">
              <button
                type="button"
                className="auth__linkbtn"
                onClick={() => {
                  setEditing(false);
                  say('');
                }}
              >
                Keep {user?.email}
              </button>
            </p>
          </form>
        ) : (
          <>
            <button className="app-btn app-btn--block" type="button" onClick={resend} disabled={busy}>
              {busy ? 'One moment…' : 'Send it again'}
            </button>
            <p className="app-field__hint auth__options">
              Mistyped it?{' '}
              <button
                type="button"
                className="auth__linkbtn"
                onClick={() => {
                  setEditing(true);
                  say('');
                }}
              >
                Use a different address
              </button>
              . Already opened the link?{' '}
              <button type="button" className="auth__linkbtn" onClick={carryOn}>
                Continue
              </button>
              .
            </p>
          </>
        )}
      </div>
    </AuthPage>
  );
}
