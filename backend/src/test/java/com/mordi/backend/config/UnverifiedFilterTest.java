package com.mordi.backend.config;

import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import static org.assertj.core.api.Assertions.assertThat;

class UnverifiedFilterTest {

    private final UnverifiedFilter filter = new UnverifiedFilter();

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private void signedIn(List<GrantedAuthority> marks) {
        SecurityContextHolder.getContext().setAuthentication(
            new UsernamePasswordAuthenticationToken("ana@example.com", null, marks));
    }

    private record Outcome(MockHttpServletResponse response, boolean passed) {}

    private Outcome run(String method, String path) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest(method, path);
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        return new Outcome(response, chain.getRequest() != null);
    }

    @Test
    void anUnverifiedAccountIsRefusedEverythingInTheApp() throws Exception {
        signedIn(List.of(UnverifiedFilter.UNVERIFIED));
        for (String[] route : new String[][] {
            {"GET", "/api/goals"},
            {"POST", "/api/goals"},
            {"POST", "/api/behaviors"},
            {"GET", "/api/todos"},
            {"GET", "/api/notes"},
            {"GET", "/api/events"},
            {"GET", "/api/reports"},
            {"POST", "/api/invites/accept"},
            {"POST", "/api/goals/12/messages"},
            {"POST", "/api/calendar-feeds"},
            {"POST", "/api/push/subscribe"},
            {"GET", "/api/account/preferences"},
            {"PUT", "/api/account/preferences"},
            {"GET", "/api/account/export"},
            {"PUT", "/api/account/password"},
            {"DELETE", "/api/account"},
            {"GET", "/api/admin/stats"},
            // Not on any list: closed by default, whatever is added later.
            {"GET", "/api/something-new"},
            {"GET", "/actuator/metrics"},
        }) {
            Outcome outcome = run(route[0], route[1]);
            assertThat(outcome.passed()).as(route[0] + " " + route[1]).isFalse();
            assertThat(outcome.response().getStatus()).as(route[0] + " " + route[1]).isEqualTo(403);
        }
    }

    @Test
    void theRefusalSaysWhySoTheAppCanShowCheckYourEmail() throws Exception {
        signedIn(List.of(UnverifiedFilter.UNVERIFIED));

        MockHttpServletResponse response = run("GET", "/api/goals").response();

        assertThat(response.getContentType()).startsWith("application/json");
        assertThat(response.getContentAsString())
            .contains("\"status\":403")
            .contains("\"unverified\":true")
            .contains("Confirm your email");
    }

    @Test
    void itCanStillGetItselfVerifiedAndSignOut() throws Exception {
        signedIn(List.of(UnverifiedFilter.UNVERIFIED));
        for (String[] route : new String[][] {
            {"GET", "/api/account/verification"},
            {"POST", "/api/account/verification/resend"},
            {"PUT", "/api/account/verification/email"},
            {"POST", "/api/auth/verify"},
            {"POST", "/api/auth/refresh"},
            {"POST", "/api/auth/logout"},
            {"POST", "/api/auth/forgot"},
            // A trailing slash reaches the same controller method.
            {"POST", "/api/account/verification/resend/"},
        }) {
            assertThat(run(route[0], route[1]).passed()).as(route[0] + " " + route[1]).isTrue();
        }
    }

    @Test
    void theAllowedPathsAreExactNotPrefixesOrOtherMethods() throws Exception {
        signedIn(List.of(UnverifiedFilter.UNVERIFIED));

        assertThat(run("DELETE", "/api/account/verification").passed()).isFalse();
        assertThat(run("GET", "/api/account/verification/../export").passed()).isFalse();
        assertThat(run("GET", "/api/authors").passed()).isFalse();
        assertThat(run("POST", "/api/account/verification/email").passed()).isFalse();
    }

    @Test
    void anEncodedPathIsReadAsTheControllerWillReadIt() throws Exception {
        signedIn(List.of(UnverifiedFilter.UNVERIFIED));
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/%67oals");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(chain.getRequest()).isNull();
        assertThat(response.getStatus()).isEqualTo(403);
    }

    @Test
    void verifiedAccountsGuestsAndStrangersAreNotItsBusiness() throws Exception {
        signedIn(List.of());
        assertThat(run("GET", "/api/goals").passed()).isTrue();

        // A guest has no address to confirm; GuestFilter holds it to its own limits.
        signedIn(List.of(GuestFilter.GUEST));
        assertThat(run("POST", "/api/goals").passed()).isTrue();

        // Not signed in at all: Spring Security answers 401 further on.
        SecurityContextHolder.clearContext();
        assertThat(run("GET", "/api/goals").passed()).isTrue();
    }
}
