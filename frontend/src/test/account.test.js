import { describe, it, expect, vi, beforeEach } from 'vitest';
import { needsVerification, readLinkToken, readResetToken, resendVerification } from '../lib/account';
import client from '../api/client';

vi.mock('../api/client', () => ({
  default: { post: vi.fn() },
}));

const TOKEN = 'Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6';

describe('readResetToken', () => {
  it('reads the token after the #', () => {
    expect(readResetToken('#' + TOKEN)).toBe(TOKEN);
  });

  it('tolerates a missing # and surrounding whitespace', () => {
    expect(readResetToken(TOKEN)).toBe(TOKEN);
    expect(readResetToken('# ' + TOKEN + ' ')).toBe(TOKEN);
  });

  it('gives nothing for an empty, short or malformed fragment', () => {
    expect(readResetToken('')).toBe('');
    expect(readResetToken(undefined)).toBe('');
    expect(readResetToken('#')).toBe('');
    expect(readResetToken('#tooshort')).toBe('');
    expect(readResetToken('#' + TOKEN + '/../x')).toBe('');
    expect(readResetToken('#<script>' + TOKEN)).toBe('');
  });
});

describe('readLinkToken', () => {
  it('is the same reader, for the link that confirms an address', () => {
    expect(readLinkToken('#' + TOKEN)).toBe(TOKEN);
    expect(readLinkToken('#tooshort')).toBe('');
  });
});

describe('needsVerification', () => {
  it('is true only when the session says the address is not confirmed', () => {
    expect(needsVerification({ email: 'a@b.c', emailVerified: false })).toBe(true);
    expect(needsVerification({ email: 'a@b.c', emailVerified: true })).toBe(false);
  });

  it('lets through a session stored before verification existed, and nobody at all', () => {
    expect(needsVerification({ email: 'a@b.c', name: 'A' })).toBe(false);
    expect(needsVerification(null)).toBe(false);
    expect(needsVerification(undefined)).toBe(false);
  });
});

describe('resendVerification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('asks the server and says it was sent', async () => {
    client.post.mockResolvedValueOnce({ status: 204 });

    const result = await resendVerification();

    expect(client.post).toHaveBeenCalledWith('/api/account/verification/resend');
    expect(result.sent).toBe(true);
    expect(result.message).toMatch(/^Sent\./);
  });

  it('passes on the server’s reason when it says to wait', async () => {
    client.post.mockRejectedValueOnce({
      response: { status: 429, data: { error: 'That’s as many confirmation emails as we send in a day.' } },
    });

    expect(await resendVerification()).toEqual({
      sent: false,
      message: 'That’s as many confirmation emails as we send in a day.',
    });
  });

  it('has words of its own for a 429 without any, and for no connection', async () => {
    client.post.mockRejectedValueOnce({ response: { status: 429, data: {} } });
    expect((await resendVerification()).message).toMatch(/Wait a minute/);

    client.post.mockRejectedValueOnce(new Error('offline'));
    const offline = await resendVerification();
    expect(offline.sent).toBe(false);
    expect(offline.message).toMatch(/connection/);
  });
});
