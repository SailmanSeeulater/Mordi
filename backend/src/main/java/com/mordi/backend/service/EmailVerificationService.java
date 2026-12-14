package com.mordi.backend.service;

import com.mordi.backend.exception.EmailAlreadyExistsException;
import com.mordi.backend.exception.InvalidCredentialsException;
import com.mordi.backend.exception.VerificationEmailLimitException;
import com.mordi.backend.mail.AccountEmails;
import com.mordi.backend.mail.ResendMailer;
import com.mordi.backend.model.User;
import com.mordi.backend.model.UserToken;
import com.mordi.backend.repository.UserRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Confirming that an account's address is real and its owner's.
 *
 * Signing up (or saving a "Try it" account) leaves the account unverified and
 * emails a link. Until the link is opened the account can sign in and do
 * nothing else: UnverifiedFilter refuses the rest. The link is a UserToken,
 * so it is single-use, expires, and is stored only as a hash; and since
 * issuing one retires the last, only the newest email's link works, which is
 * also what stops a link sent to a mistyped address from confirming the
 * corrected one.
 */
@Service
public class EmailVerificationService {

    /** How long a link works. A day: long enough to find the email in the morning. */
    static final Duration LINK_TTL = Duration.ofHours(24);

    /** How long after one email "send it again" is held back. */
    static final Duration RESEND_COOLDOWN = Duration.ofMinutes(1);

    /**
     * The most emails one account is sent in a day, the first included. The
     * address is whatever the person typed, so without a cap an account is a
     * way to send mail to a stranger, or to a new stranger each time the
     * address is "corrected".
     */
    static final int MAX_PER_DAY = 5;

    /** Whether an account's address is confirmed, for the "check your email" page. */
    public record Status(String email, boolean verified) {}

    private final UserRepository users;
    private final UserTokenService tokens;
    private final ResendMailer mailer;
    private final String appUrl;
    private final Clock clock;

    @Autowired
    public EmailVerificationService(
            UserRepository users,
            UserTokenService tokens,
            ResendMailer mailer,
            @Value("${mordi.app.url:https://mordi.latesailor.dev}") String appUrl) {
        this(users, tokens, mailer, appUrl, Clock.systemDefaultZone());
    }

    /** For tests, so the moment of verification can be fixed. */
    EmailVerificationService(
            UserRepository users,
            UserTokenService tokens,
            ResendMailer mailer,
            String appUrl,
            Clock clock) {
        this.users = users;
        this.tokens = tokens;
        this.mailer = mailer;
        this.appUrl = appUrl.endsWith("/") ? appUrl.substring(0, appUrl.length() - 1) : appUrl;
        this.clock = clock;
    }

    /**
     * The first email, for an account that has just been given an address:
     * a sign-up, or a guest account being saved.
     */
    @Transactional
    public void begin(User user) {
        send(user);
    }

    /**
     * "Send it again", asked by the signed-in person themselves, so unlike a
     * password reset it can say when it will not: too soon after the last
     * one, or too many today. An account already verified has nothing to
     * send, and that is not an error.
     */
    @Transactional
    public void resend(String email) {
        User user = signedIn(email);
        if (!user.isAwaitingVerification()) {
            return;
        }
        sendAgain(user);
    }

    /**
     * Corrects a mistyped address on an account that is still unverified, and
     * sends the link to the new one. Not held to the cooldown: noticing the
     * typo seconds after signing up is the usual case. It does count toward
     * the day's cap.
     *
     * Only before verification. Changing a confirmed address is a different
     * thing, with the old address to tell, and is not offered here.
     */
    @Transactional
    public User changeAddress(String currentEmail, String requested) {
        User user = signedIn(currentEmail);
        if (!user.isAwaitingVerification()) {
            throw new IllegalArgumentException("This account's email is already confirmed");
        }
        String email = EmailAddresses.normalize(requested);
        GuestService.refuseGuestAddress(email);
        if (email.equals(user.getEmail())) {
            sendAgain(user);
            return user;
        }
        if (users.existsByEmail(email)) {
            throw new EmailAlreadyExistsException("Email already registered");
        }
        refuseOverTheDailyCap(user);
        user.setEmail(email);
        users.save(user);
        send(user);
        return user;
    }

    /**
     * Opens a link: the account it was sent for is verified from now on.
     * Unknown, expired, used and superseded links all fail the same way, with
     * LinkExpiredException.
     */
    @Transactional
    public User verify(String rawToken) {
        User user = tokens.consume(rawToken, UserToken.Purpose.EMAIL_VERIFICATION);
        if (user.getEmailVerifiedAt() == null) {
            user.setEmailVerifiedAt(LocalDateTime.now(clock));
            users.save(user);
        }
        return user;
    }

    @Transactional(readOnly = true)
    public Status status(String email) {
        User user = signedIn(email);
        return new Status(user.getEmail(), !user.isAwaitingVerification());
    }

    private void sendAgain(User user) {
        if (tokens.issuedWithin(user, UserToken.Purpose.EMAIL_VERIFICATION, RESEND_COOLDOWN)) {
            throw new VerificationEmailLimitException(
                "We just sent one. Give it a minute to arrive, then try again.");
        }
        refuseOverTheDailyCap(user);
        send(user);
    }

    private void refuseOverTheDailyCap(User user) {
        long today = tokens.countIssuedWithin(user, UserToken.Purpose.EMAIL_VERIFICATION, Duration.ofDays(1));
        if (today >= MAX_PER_DAY) {
            throw new VerificationEmailLimitException(
                "That's as many confirmation emails as we send in a day. Try again tomorrow.");
        }
    }

    /**
     * The token rides after a # so it stays out of server logs and Referers,
     * as reset links and invite codes do.
     */
    private void send(User user) {
        String raw = tokens.issue(user, UserToken.Purpose.EMAIL_VERIFICATION, LINK_TTL);
        String link = appUrl + "/verify-email#" + raw;
        mailer.send(AccountEmails.verifyEmail(user.getEmail(), user.getName(), link, LINK_TTL));
    }

    private User signedIn(String email) {
        return users.findByEmail(email).orElseThrow(() -> new InvalidCredentialsException("Not signed in"));
    }
}
