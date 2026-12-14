package com.mordi.backend.dto;

import com.mordi.backend.model.User;
import java.time.LocalDateTime;
import lombok.Data;

@Data
public class AuthResponse {

    private String token;
    private String email;
    private String name;

    /**
     * When a "Try it" account will be deleted, for the banner that says so;
     * null for an ordinary account. A server time, without a zone like every
     * other, so the browser shows only its date.
     */
    private LocalDateTime guestUntil;

    /**
     * False only for an account whose address is still waiting to be
     * confirmed: the app shows "check your email" instead of itself, and the
     * server refuses everything else such an account asks for. True for a
     * guest, which has no address to confirm.
     */
    private boolean emailVerified;

    public AuthResponse(String token, String email, String name) {
        this.token = token;
        this.email = email;
        this.name = name;
    }

    /** The answer to anything that hands out a session for this account. */
    public static AuthResponse of(String token, User user) {
        AuthResponse body = new AuthResponse(token, user.getEmail(), user.getName());
        body.setGuestUntil(user.getGuestUntil());
        body.setEmailVerified(!user.isAwaitingVerification());
        return body;
    }
}
