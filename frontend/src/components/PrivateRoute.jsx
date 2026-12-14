import { lazy } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { needsVerification } from '../lib/account';

// Seen once per account at most, so it stays out of the first bundle.
const CheckEmail = lazy(() => import('./CheckEmail'));

/**
 * A page for people who are signed in, and whose email address is confirmed.
 *
 * Someone signed in but not yet confirmed gets "check your email" in place of
 * the page, at the page's own address: once they confirm, the page they were
 * headed for (an invite link, say) is simply there. This is the sign on the
 * door, not the lock. The server refuses an unverified account everything
 * regardless (UnverifiedFilter), so getting past this shows an empty app.
 */
export default function PrivateRoute({ children }) {
  const { user, restoring } = useAuth();
  const location = useLocation();
  // While a stored-nothing load is still trying the refresh cookie, render
  // nothing rather than bouncing a signed-in person to the sign-in page.
  if (restoring) return null;
  // Remember where they were headed (an invite link, say), so signing in or
  // signing up brings them back to it.
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (needsVerification(user)) return <CheckEmail />;
  return children;
}
