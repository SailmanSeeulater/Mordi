import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { needsVerification, readLinkToken, resendVerification } from '../lib/account';
import { useAuth } from '../context/useAuth';
import useDocumentTitle from '../hooks/useDocumentTitle';
import client from '../api/client';
import AuthPage from '../components/AuthPage';

/*
 * A link works once, so it must be spent once: React's development mode runs
 * an effect twice, and a second request for the same token would come back
 * "already used" and turn a good link into an error page. Every mount of the
 * page shares the one request.
 */
const spent = new Map();

function spend(token) {
  if (!spent.has(token)) {
    const request = client.post('/api/auth/verify', { token });
    spent.set(token, request);
    // A request that never reached the server spent nothing: let it be tried
    // again. One the server answered, either way, is final.
    request.catch((err) => {
      if (!err?.response || err.response.status >= 500 || err.response.status === 429) spent.delete(token);
    });
  }
  return spent.get(token);
}

const TITLES = {
  checking: 'Confirming your email',
  done: 'Your email is confirmed',
  expired: 'This link has expired',
  failed: 'Couldn’t confirm just now',
};

/**
 * Where the emailed link lands: /verify-email#<token>. A good token confirms
 * the address. If this browser is signed in to that account it goes straight
 * into the app; if nobody is signed in it goes to sign in, since the link
 * alone does not open an account. A missing, used, superseded or expired one
 * explains itself and offers a new link.
 */
export default function VerifyEmail() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, restoring, setVerified } = useAuth();
  const token = readLinkToken(location.hash);

  const [state, setState] = useState(token ? 'checking' : 'expired');
  const [email, setEmail] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [resent, setResent] = useState(null); // null | { sent, message }
  const [sending, setSending] = useState(false);
  useDocumentTitle(
    state === 'expired' && user && !needsVerification(user) ? 'You’re already confirmed' : TITLES[state],
  );

  useEffect(() => {
    if (!token) return undefined;
    let live = true;
    spend(token)
      .then((res) => {
        if (!live) return;
        setEmail(res.data?.email ?? '');
        setState('done');
      })
      .catch((err) => {
        if (!live) return;
        const status = err?.response?.status;
        setState(status === 410 || status === 400 ? 'expired' : 'failed');
      });
    return () => {
      live = false;
    };
  }, [token, attempt]);

  // Confirmed: carry on to wherever this browser can go from here.
  const signedInAs = user?.email ?? null;
  useEffect(() => {
    if (state !== 'done' || restoring) return;
    if (signedInAs && signedInAs === email) {
      setVerified(true);
      navigate('/dashboard', { replace: true });
    } else if (!signedInAs) {
      navigate('/login', {
        replace: true,
        state: { notice: 'Your email is confirmed. Sign in to start using Mordi.' },
      });
    }
  }, [state, restoring, signedInAs, email, setVerified, navigate]);

  const sendAnother = async () => {
    if (sending) return;
    setSending(true);
    setResent(await resendVerification());
    setSending(false);
  };

  if (state === 'expired') {
    const waiting = needsVerification(user);
    // The server gives one answer for expired, used and replaced links. To
    // someone signed in and confirmed, which of them it was hardly matters.
    const settled = Boolean(user) && !waiting;
    return (
      <AuthPage
        title={settled ? 'You’re already confirmed' : TITLES.expired}
        footer={
          user ? (
            <>Signed in as {user.email}.</>
          ) : (
            <>
              Already confirmed? <Link to="/login">Sign in</Link>
            </>
          )
        }
      >
        <div className="app-form">
          <p className="auth__lead">
            {settled
              ? 'This link has done its job, or was replaced by a newer one. Your address is confirmed and there is nothing more to do.'
              : waiting
                ? 'Confirmation links work once, for 24 hours, and only the newest one sent. Ask for a new one and open it from the newest email.'
                : 'Confirmation links work once, for 24 hours, and only the newest one sent. If you opened it before, your address is already confirmed: just sign in. If not, sign in and we’ll send a new one.'}
          </p>
          {resent && (
            <p className={resent.sent ? 'app-form__notice' : 'app-form__error'} role={resent.sent ? 'status' : 'alert'}>
              {resent.message}
            </p>
          )}
          {waiting ? (
            <button className="app-btn app-btn--block" type="button" onClick={sendAnother} disabled={sending}>
              {sending ? 'Sending…' : 'Send a new link'}
            </button>
          ) : user ? (
            <Link className="app-btn app-btn--block" to="/dashboard">
              Continue to Mordi
            </Link>
          ) : (
            <Link className="app-btn app-btn--block" to="/login" state={{ from: { pathname: '/dashboard' } }}>
              Sign in to get a new link
            </Link>
          )}
        </div>
      </AuthPage>
    );
  }

  if (state === 'failed') {
    return (
      <AuthPage title={TITLES.failed} footer={<Link to="/">Back to Mordi</Link>}>
        <div className="app-form">
          <p className="auth__lead">
            The link may be fine: we couldn’t reach Mordi to check it. Check your connection and try again.
          </p>
          <button
            className="app-btn app-btn--block"
            type="button"
            onClick={() => {
              setState('checking');
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      </AuthPage>
    );
  }

  if (state === 'done' && signedInAs && signedInAs !== email) {
    // Confirmed, but this browser is signed in to some other account.
    return (
      <AuthPage title={TITLES.done} footer={<>Signed in here as {signedInAs}.</>}>
        <div className="app-form">
          <p className="auth__done" role="status">
            <strong>{email}</strong> is confirmed. To use that account, sign out of this one and sign in to it.
          </p>
          <Link className="app-btn app-btn--block" to="/dashboard">
            Continue as {signedInAs}
          </Link>
        </div>
      </AuthPage>
    );
  }

  return (
    <AuthPage title={TITLES[state]} footer={<Link to="/">Mordi</Link>}>
      <div className="app-form">
        <p className="auth__lead" role="status">
          {state === 'done' ? 'Confirmed. Taking you in…' : 'One moment…'}
        </p>
      </div>
    </AuthPage>
  );
}
