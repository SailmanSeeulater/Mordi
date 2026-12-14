package com.mordi.backend.service;

import com.mordi.backend.exception.EmailAlreadyExistsException;
import com.mordi.backend.exception.LinkExpiredException;
import com.mordi.backend.exception.VerificationEmailLimitException;
import com.mordi.backend.mail.Email;
import com.mordi.backend.mail.ResendMailer;
import com.mordi.backend.model.User;
import com.mordi.backend.model.UserToken;
import com.mordi.backend.repository.UserRepository;
import com.mordi.backend.repository.UserTokenRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import static com.mordi.backend.model.UserToken.Purpose.EMAIL_VERIFICATION;
import static com.mordi.backend.model.UserToken.Purpose.PASSWORD_RESET;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Verification from sign-up to the opened link, over the real UserTokenService
 * (a list standing in for its table) and a clock that can be moved, so that
 * single use, expiry and the resend limits are the real rules and not a
 * mock's say-so.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class EmailVerificationServiceTest {

    private static final ZoneId UTC = ZoneId.of("UTC");
    private static final Instant T0 = Instant.parse("2026-12-14T09:00:00Z");
    private static final Pattern LINK = Pattern.compile("https://mordi\\.test/verify-email#([A-Za-z0-9_-]+)");

    /** A clock the test moves by hand. */
    private static final class MovableClock extends Clock {
        private Instant now = T0;

        void advance(Duration by) {
            now = now.plus(by);
        }

        @Override public ZoneId getZone() { return UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    @Mock private UserRepository users;
    @Mock private UserTokenRepository tokenTable;
    @Mock private ResendMailer mailer;

    private MovableClock clock;
    private List<UserToken> rows;
    private UserTokenService tokens;
    private EmailVerificationService service;
    private User ana;

    @BeforeEach
    void setUp() {
        clock = new MovableClock();
        rows = new ArrayList<>();

        when(tokenTable.save(any(UserToken.class))).thenAnswer(inv -> {
            UserToken token = inv.getArgument(0);
            if (!rows.contains(token)) {
                rows.add(token);
            }
            return token;
        });
        when(tokenTable.findByTokenHash(anyString())).thenAnswer(inv ->
            rows.stream().filter(t -> t.getTokenHash().equals(inv.getArgument(0))).findFirst());
        when(tokenTable.retireOutstanding(any(), any(), any())).thenAnswer(inv -> {
            int retired = 0;
            for (UserToken token : rows) {
                if (token.getUser() == inv.getArgument(0) && token.getPurpose() == inv.getArgument(1)
                        && !token.isUsed()) {
                    token.setUsedAt(inv.getArgument(2));
                    retired++;
                }
            }
            return retired;
        });
        when(tokenTable.findFirstByUserAndPurposeAndUsedAtIsNullOrderByCreatedAtDesc(any(), any()))
            .thenAnswer(inv -> rows.stream()
                .filter(t -> t.getUser() == inv.getArgument(0) && t.getPurpose() == inv.getArgument(1))
                .filter(t -> !t.isUsed())
                .max(Comparator.comparing(UserToken::getCreatedAt)));
        when(tokenTable.countByUserAndPurposeAndCreatedAtAfter(any(), any(), any())).thenAnswer(inv -> {
            LocalDateTime since = inv.getArgument(2);
            return rows.stream()
                .filter(t -> t.getUser() == inv.getArgument(0) && t.getPurpose() == inv.getArgument(1))
                .filter(t -> t.getCreatedAt().isAfter(since))
                .count();
        });

        tokens = new UserTokenService(tokenTable, clock);
        // Trailing slash on purpose: the link must not come out with two.
        service = new EmailVerificationService(users, tokens, mailer, "https://mordi.test/", clock);

        ana = new User();
        ana.setId(1L);
        ana.setEmail("ana@example.com");
        ana.setName("Ana");
        when(users.findByEmail("ana@example.com")).thenReturn(Optional.of(ana));
    }

    /** Every email sent so far, oldest first. */
    private List<Email> sent() {
        ArgumentCaptor<Email> captor = ArgumentCaptor.forClass(Email.class);
        verify(mailer, atLeastOnce()).send(captor.capture());
        return captor.getAllValues();
    }

    /** The token in the link of the newest email. */
    private String newestToken() {
        List<Email> all = sent();
        Matcher match = LINK.matcher(all.get(all.size() - 1).text());
        assertThat(match.find()).as("a verify-email link in the message").isTrue();
        return match.group(1);
    }

    private LocalDateTime now() {
        return LocalDateTime.ofInstant(clock.instant(), UTC);
    }

    @Nested
    class SigningUp {

        @Test
        void emailsALinkToTheAddressWithTheTokenAfterTheHash() {
            service.begin(ana);

            Email email = sent().get(0);
            assertThat(email.to()).isEqualTo("ana@example.com");
            assertThat(email.subject()).containsIgnoringCase("confirm");
            assertThat(email.text()).containsPattern(LINK);
            assertThat(email.html()).containsPattern(LINK);
        }

        @Test
        void keepsOnlyAHashOfTheToken() {
            service.begin(ana);

            String raw = newestToken();
            assertThat(rows).hasSize(1);
            UserToken stored = rows.get(0);
            assertThat(stored.getTokenHash()).isEqualTo(Tokens.hash(raw)).isNotEqualTo(raw).hasSize(64);
            assertThat(stored.getPurpose()).isEqualTo(EMAIL_VERIFICATION);
            assertThat(stored.getExpiresAt()).isEqualTo(now().plus(EmailVerificationService.LINK_TTL));
        }

        @Test
        void leavesTheAccountUnverifiedUntilTheLinkIsOpened() {
            service.begin(ana);

            assertThat(ana.isAwaitingVerification()).isTrue();
            assertThat(service.status("ana@example.com"))
                .isEqualTo(new EmailVerificationService.Status("ana@example.com", false));
        }
    }

    @Nested
    class OpeningTheLink {

        @Test
        void verifiesTheAccountAsOfThatMoment() {
            service.begin(ana);
            clock.advance(Duration.ofMinutes(10));

            User verified = service.verify(newestToken());

            assertThat(verified).isSameAs(ana);
            assertThat(ana.getEmailVerifiedAt()).isEqualTo(now());
            assertThat(ana.isAwaitingVerification()).isFalse();
            verify(users).save(ana);
            assertThat(service.status("ana@example.com").verified()).isTrue();
        }

        @Test
        void aLinkWorksOnce() {
            service.begin(ana);
            String raw = newestToken();
            service.verify(raw);

            assertThatThrownBy(() -> service.verify(raw)).isInstanceOf(LinkExpiredException.class);
            // The first opening stands.
            assertThat(ana.isAwaitingVerification()).isFalse();
        }

        @Test
        void aLinkStillWorksJustInsideADay() {
            service.begin(ana);
            clock.advance(EmailVerificationService.LINK_TTL.minusSeconds(1));

            service.verify(newestToken());

            assertThat(ana.isAwaitingVerification()).isFalse();
        }

        @Test
        void anExpiredLinkVerifiesNothing() {
            service.begin(ana);
            String raw = newestToken();
            clock.advance(EmailVerificationService.LINK_TTL);

            assertThatThrownBy(() -> service.verify(raw)).isInstanceOf(LinkExpiredException.class);
            assertThat(ana.isAwaitingVerification()).isTrue();
            verify(users, never()).save(any());
        }

        @Test
        void anUnknownOrMissingTokenIsRefusedTheSameWay() {
            service.begin(ana);

            assertThatThrownBy(() -> service.verify("never-issued")).isInstanceOf(LinkExpiredException.class);
            assertThatThrownBy(() -> service.verify("")).isInstanceOf(LinkExpiredException.class);
            assertThatThrownBy(() -> service.verify(null)).isInstanceOf(LinkExpiredException.class);
            assertThat(ana.isAwaitingVerification()).isTrue();
        }

        @Test
        void aPasswordResetLinkDoesNotVerify() {
            String reset = tokens.issue(ana, PASSWORD_RESET, Duration.ofMinutes(30));

            assertThatThrownBy(() -> service.verify(reset)).isInstanceOf(LinkExpiredException.class);
            assertThat(ana.isAwaitingVerification()).isTrue();
        }

        @Test
        void onlyTheNewestLinkWorks() {
            service.begin(ana);
            String first = newestToken();
            clock.advance(Duration.ofMinutes(2));
            service.resend("ana@example.com");
            String second = newestToken();

            assertThat(second).isNotEqualTo(first);
            assertThatThrownBy(() -> service.verify(first)).isInstanceOf(LinkExpiredException.class);
            assertThat(ana.isAwaitingVerification()).isTrue();

            service.verify(second);
            assertThat(ana.isAwaitingVerification()).isFalse();
        }
    }

    @Nested
    class SendingItAgain {

        @Test
        void isHeldBackForAMinuteAfterTheLastEmail() {
            service.begin(ana);
            clock.advance(EmailVerificationService.RESEND_COOLDOWN.minusSeconds(1));

            assertThatThrownBy(() -> service.resend("ana@example.com"))
                .isInstanceOf(VerificationEmailLimitException.class)
                .hasMessageContaining("minute");

            verify(mailer, times(1)).send(any());
            assertThat(rows).hasSize(1);
        }

        @Test
        void sendsAFreshLinkOnceTheMinuteIsUp() {
            service.begin(ana);
            clock.advance(EmailVerificationService.RESEND_COOLDOWN);

            service.resend("ana@example.com");

            assertThat(sent()).hasSize(2);
        }

        @Test
        void stopsAtTheDailyCapHoweverPatientlyItIsAsked() {
            service.begin(ana);
            for (int i = 1; i < EmailVerificationService.MAX_PER_DAY; i++) {
                clock.advance(Duration.ofMinutes(5));
                service.resend("ana@example.com");
            }
            assertThat(sent()).hasSize(EmailVerificationService.MAX_PER_DAY);

            clock.advance(Duration.ofMinutes(5));
            assertThatThrownBy(() -> service.resend("ana@example.com"))
                .isInstanceOf(VerificationEmailLimitException.class)
                .hasMessageContaining("tomorrow");
            verify(mailer, times(EmailVerificationService.MAX_PER_DAY)).send(any());

            // A day after the first of them, there is room again.
            clock.advance(Duration.ofHours(24));
            service.resend("ana@example.com");
            verify(mailer, times(EmailVerificationService.MAX_PER_DAY + 1)).send(any());
        }

        @Test
        void anAccountAlreadyVerifiedIsSentNothing() {
            ana.setEmailVerifiedAt(now());

            service.resend("ana@example.com");

            verify(mailer, never()).send(any());
            assertThat(rows).isEmpty();
        }
    }

    @Nested
    class CorrectingTheAddress {

        @Test
        void movesTheAccountAndSendsTheLinkToTheNewAddressAtOnce() {
            service.begin(ana);
            // Seconds later: well inside the resend cooldown, which does not apply.
            clock.advance(Duration.ofSeconds(10));

            User changed = service.changeAddress("ana@example.com", "  Ana.Lima@Example.com ");

            assertThat(changed.getEmail()).isEqualTo("ana.lima@example.com");
            verify(users).save(ana);
            List<Email> all = sent();
            assertThat(all).hasSize(2);
            assertThat(all.get(1).to()).isEqualTo("ana.lima@example.com");
            assertThat(ana.isAwaitingVerification()).isTrue();
        }

        @Test
        void theLinkSentToTheMistypedAddressStopsWorking() {
            service.begin(ana);
            String toTheTypo = newestToken();

            service.changeAddress("ana@example.com", "ana.lima@example.com");

            assertThatThrownBy(() -> service.verify(toTheTypo)).isInstanceOf(LinkExpiredException.class);
            assertThat(ana.isAwaitingVerification()).isTrue();
        }

        @Test
        void anAddressSomeoneElseHasIsRefusedAndNothingChanges() {
            service.begin(ana);
            when(users.existsByEmail("taken@example.com")).thenReturn(true);

            assertThatThrownBy(() -> service.changeAddress("ana@example.com", "taken@example.com"))
                .isInstanceOf(EmailAlreadyExistsException.class);

            assertThat(ana.getEmail()).isEqualTo("ana@example.com");
            verify(mailer, times(1)).send(any());
        }

        @Test
        void aMadeUpGuestAddressIsRefused() {
            service.begin(ana);

            assertThatThrownBy(() -> service.changeAddress("ana@example.com", "x" + GuestService.GUEST_DOMAIN))
                .isInstanceOf(IllegalArgumentException.class);
            assertThat(ana.getEmail()).isEqualTo("ana@example.com");
        }

        @Test
        void aVerifiedAccountCannotChangeItsAddressThisWay() {
            ana.setEmailVerifiedAt(now());

            assertThatThrownBy(() -> service.changeAddress("ana@example.com", "other@example.com"))
                .isInstanceOf(IllegalArgumentException.class);

            assertThat(ana.getEmail()).isEqualTo("ana@example.com");
            verify(mailer, never()).send(any());
        }

        @Test
        void countsTowardTheDailyCap() {
            service.begin(ana);
            for (int i = 1; i < EmailVerificationService.MAX_PER_DAY; i++) {
                String next = "ana" + i + "@example.com";
                String current = ana.getEmail();
                when(users.findByEmail(current)).thenReturn(Optional.of(ana));
                service.changeAddress(current, next);
            }
            String current = ana.getEmail();
            when(users.findByEmail(current)).thenReturn(Optional.of(ana));

            assertThatThrownBy(() -> service.changeAddress(current, "one-more@example.com"))
                .isInstanceOf(VerificationEmailLimitException.class);

            // Refused before the address moved: there would be no link for it.
            assertThat(ana.getEmail()).isEqualTo(current);
            verify(mailer, times(EmailVerificationService.MAX_PER_DAY)).send(any());
        }

        @Test
        void theSameAddressAgainIsJustAResendCooldownIncluded() {
            service.begin(ana);

            assertThatThrownBy(() -> service.changeAddress("ana@example.com", "ANA@example.com"))
                .isInstanceOf(VerificationEmailLimitException.class);

            clock.advance(EmailVerificationService.RESEND_COOLDOWN);
            service.changeAddress("ana@example.com", "ANA@example.com");
            assertThat(sent()).hasSize(2);
            verify(users, never()).save(any());
        }
    }
}
