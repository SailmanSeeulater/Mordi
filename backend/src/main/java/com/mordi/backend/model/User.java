package com.mordi.backend.model;

import jakarta.persistence.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import lombok.Data;

import com.fasterxml.jackson.annotation.JsonIgnore;

@Data
@Entity
@Table(name = "users")
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(unique = true, nullable = false)
    private String email;

    @JsonIgnore
    @Column(nullable = false)
    private String password;

    @Column(nullable = false)
    private String name;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    // IANA zone name from the browser, e.g. "America/Los_Angeles". Used to
    // send a reminder at the person's own hour, not the server's.
    @JsonIgnore
    @Column(name = "time_zone", length = 64)
    private String timeZone;

    // Hour of the day (0-23) to send the reminder; null means reminders off.
    @JsonIgnore
    @Column(name = "reminder_hour")
    private Short reminderHour;

    // The local date a reminder last went out, so it goes at most once a day.
    @JsonIgnore
    @Column(name = "last_reminded_on")
    private LocalDate lastRemindedOn;

    // The Terms version agreed to at sign-up; null for older accounts.
    @JsonIgnore
    @Column(name = "terms_version", length = 20)
    private String termsVersion;

    @JsonIgnore
    @Column(name = "terms_accepted_at")
    private LocalDateTime termsAcceptedAt;

    // The last UTC day the person used Mordi: a date, never a time, and only
    // ever the latest one. Counts how many people are active, nothing more.
    @JsonIgnore
    @Column(name = "last_active_on")
    private LocalDate lastActiveOn;

    // The day the person's week starts on, "monday" or "sunday". Every weekly
    // count runs from it, not only the calendar's layout (see Weeks).
    @JsonIgnore
    @Column(name = "week_start", nullable = false, length = 6)
    private String weekStart = "monday";

    // When a "Try it" account is deleted on its own; null for every ordinary
    // account. Saving a guest account clears it. See GuestService.
    @JsonIgnore
    @Column(name = "guest_until")
    private LocalDateTime guestUntil;

    // When the person opened the link sent to this address, which is the
    // only proof that mail to it reaches them. Null until then. Accounts made
    // before verification existed were all given their sign-up day (V28).
    @JsonIgnore
    @Column(name = "email_verified_at")
    private LocalDateTime emailVerifiedAt;

    /** A "Try it" account the person has not saved yet. */
    @JsonIgnore
    public boolean isGuest() {
        return guestUntil != null;
    }

    /**
     * An account whose address nobody has confirmed yet. It can sign in, ask
     * for the link again and correct the address, and nothing else: see
     * UnverifiedFilter. Never a guest, which has no address to confirm.
     */
    @JsonIgnore
    public boolean isAwaitingVerification() {
        return !isGuest() && emailVerifiedAt == null;
    }

    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
    }
}
