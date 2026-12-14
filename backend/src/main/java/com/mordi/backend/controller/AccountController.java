package com.mordi.backend.controller;

import com.mordi.backend.config.JwtUtil;
import com.mordi.backend.dto.AuthRequest;
import com.mordi.backend.dto.AuthResponse;
import com.mordi.backend.dto.ChangeEmailRequest;
import com.mordi.backend.dto.ChangePasswordRequest;
import com.mordi.backend.dto.DeleteAccountRequest;
import com.mordi.backend.model.User;
import com.mordi.backend.service.AccountExportService;
import com.mordi.backend.service.AccountExportService.AccountExport;
import com.mordi.backend.service.AccountService;
import com.mordi.backend.service.EmailVerificationService;
import com.mordi.backend.service.GuestService;
import com.mordi.backend.service.PasswordService;
import com.mordi.backend.service.PreferencesService;
import com.mordi.backend.service.PreferencesService.Preferences;
import com.mordi.backend.service.RefreshTokenService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in person's own account. */
@RestController
@RequestMapping("/api/account")
@RequiredArgsConstructor
public class AccountController {

    private final PasswordService passwordService;
    private final AccountService accountService;
    private final GuestService guestService;
    private final EmailVerificationService verificationService;
    private final AccountExportService exportService;
    private final PreferencesService preferencesService;
    private final RefreshTokenService refreshTokenService;
    private final JwtUtil jwtUtil;
    private final SessionCookies cookies;

    /**
     * Changes the password. That signs every device out, so the reply carries
     * a fresh session for this one, exactly as a sign-in does.
     */
    @PutMapping("/password")
    public ResponseEntity<AuthResponse> changePassword(
            @AuthenticationPrincipal String email,
            @Valid @RequestBody ChangePasswordRequest request) {
        User user = passwordService.change(email, request.getCurrentPassword(), request.getNewPassword());
        AuthResponse body = AuthResponse.of(jwtUtil.generateToken(user.getEmail(), user.getId()), user);
        String refresh = refreshTokenService.issueFor(user.getEmail());
        return ResponseEntity.ok()
            .header(HttpHeaders.SET_COOKIE, cookies.refresh(refresh).toString())
            .body(body);
    }

    /**
     * Saves a guest ("Try it") account under the person's own address and
     * password, keeping everything in it. Like a password change, it ends
     * every other session and hands this device a fresh one.
     */
    @PostMapping("/claim")
    public ResponseEntity<AuthResponse> claim(
            @AuthenticationPrincipal String email,
            @Valid @RequestBody AuthRequest request) {
        AuthResponse body = guestService.claim(email, request);
        String refresh = refreshTokenService.issueFor(body.getEmail());
        return ResponseEntity.ok()
            .header(HttpHeaders.SET_COOKIE, cookies.refresh(refresh).toString())
            .body(body);
    }

    /*
     * The three things an account can still do while its address waits to be
     * confirmed (see UnverifiedFilter): ask where it stands, ask for the
     * email again, and correct the address.
     */

    /** Whether the address is confirmed yet, for a "check your email" page left open. */
    @GetMapping("/verification")
    public EmailVerificationService.Status verification(@AuthenticationPrincipal String email) {
        return verificationService.status(email);
    }

    @PostMapping("/verification/resend")
    public ResponseEntity<Void> resendVerification(@AuthenticationPrincipal String email) {
        verificationService.resend(email);
        return ResponseEntity.noContent().build();
    }

    /**
     * Corrects a mistyped address before it is confirmed. The access token
     * names the address, so the reply carries a new one; the refresh cookie
     * belongs to the account and carries on.
     */
    @PutMapping("/verification/email")
    public AuthResponse changeUnverifiedEmail(
            @AuthenticationPrincipal String email,
            @Valid @RequestBody ChangeEmailRequest request) {
        User user = verificationService.changeAddress(email, request.getEmail());
        return AuthResponse.of(jwtUtil.generateToken(user.getEmail(), user.getId()), user);
    }

    /** Settings that follow the person from device to device. */
    @GetMapping("/preferences")
    public Preferences preferences(@AuthenticationPrincipal String email) {
        return preferencesService.get(email);
    }

    @PutMapping("/preferences")
    public Preferences updatePreferences(
            @AuthenticationPrincipal String email,
            @RequestBody Preferences request) {
        return preferencesService.update(email, request);
    }

    /** Everything kept about this person, for "Download my data". */
    @GetMapping("/export")
    public AccountExport export(@AuthenticationPrincipal String email) {
        return exportService.export(email);
    }

    /**
     * Deletes the account and everything in it, now. The refresh cookie is
     * cleared on the way out; the session it named went with the account.
     */
    @DeleteMapping
    public ResponseEntity<Void> delete(
            @AuthenticationPrincipal String email,
            @Valid @RequestBody DeleteAccountRequest request) {
        accountService.delete(email, request.getPassword());
        return ResponseEntity.noContent()
            .header(HttpHeaders.SET_COOKIE, cookies.cleared().toString())
            .build();
    }
}
