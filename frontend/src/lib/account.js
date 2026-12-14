import client from '../api/client';

/**
 * The token from an emailed link (/reset-password#token, /verify-email#token),
 * or '' when there is none.
 *
 * It rides after the # for the same reason an invite code does: the fragment
 * never leaves the browser, so the token stays out of server logs and Referer
 * headers, and reaches the API only in a request body.
 */
export function readLinkToken(hash) {
  const token = (hash ?? '').replace(/^#/, '').trim();
  return /^[A-Za-z0-9_-]{20,64}$/.test(token) ? token : '';
}

export const readResetToken = readLinkToken;

/**
 * Whether this account still has to confirm its email address before it can
 * use the app. Only an explicit `false` counts: a session stored before
 * verification existed says nothing either way, and every account from then
 * was marked verified. The server is what actually keeps an unverified
 * account out; this only decides which page to show.
 */
export function needsVerification(user) {
  return user?.emailVerified === false;
}

/**
 * Asks for the confirmation email again. Resolves to { sent, message }, the
 * message written to be shown as-is: the server's own words when it says to
 * wait (once a minute, a handful a day).
 */
export async function resendVerification() {
  try {
    await client.post('/api/account/verification/resend');
    return { sent: true, message: 'Sent. It can take a minute to arrive; look in the spam folder too.' };
  } catch (err) {
    const status = err?.response?.status;
    return {
      sent: false,
      message:
        status === 429
          ? (err.response.data?.error ?? 'Too many tries. Wait a minute, then try again.')
          : 'Couldn’t send the email just now. Check your connection and try again in a moment.',
    };
  }
}
