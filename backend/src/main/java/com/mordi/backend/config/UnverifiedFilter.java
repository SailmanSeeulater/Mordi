package com.mordi.backend.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Set;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.UrlPathHelper;

/**
 * Keeps an account out of the app until its email address is confirmed.
 *
 * This is the lock; the "check your email" page in the browser is only the
 * sign on the door. Such an account holds a real session (it has to, to ask
 * for the link again or correct a mistyped address), so every request it
 * makes is refused here unless it is one of the few that get it verified.
 * Everything else, whatever is added to the API later, is closed to it
 * without anyone having to remember this list.
 *
 * Answers 403 with "unverified": true, which the app reads to show the
 * "check your email" page rather than an error.
 */
@Component
public class UnverifiedFilter extends OncePerRequestFilter {

    /** The authority JwtFilter gives the requests of an account awaiting verification. */
    public static final GrantedAuthority UNVERIFIED = new SimpleGrantedAuthority("UNVERIFIED");

    /** Sign-in, sign-out, refresh, reset and the link itself: open to anyone already. */
    static final String AUTH_PREFIX = "/api/auth/";

    static final Set<String> ALLOWED = Set.of(
        "GET /api/account/verification",
        "POST /api/account/verification/resend",
        "PUT /api/account/verification/email");

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain filterChain
    ) throws ServletException, IOException {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.getAuthorities().contains(UNVERIFIED)) {
            filterChain.doFilter(request, response);
            return;
        }

        String path = path(request);
        if (path.startsWith(AUTH_PREFIX) || ALLOWED.contains(request.getMethod().toUpperCase() + " " + path)) {
            filterChain.doFilter(request, response);
            return;
        }

        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write(
            "{\"status\":403,\"unverified\":true,\"error\":\"Confirm your email address to use Mordi.\"}");
    }

    /** Decoded, without a trailing slash, as RateLimitFilter and GuestFilter read it. */
    private static String path(HttpServletRequest request) {
        String path = UrlPathHelper.defaultInstance.getPathWithinApplication(request);
        while (path.length() > 1 && path.endsWith("/")) {
            path = path.substring(0, path.length() - 1);
        }
        return path;
    }
}
