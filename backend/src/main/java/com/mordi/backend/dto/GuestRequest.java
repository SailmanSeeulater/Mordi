package com.mordi.backend.dto;

import lombok.Data;

/** Starting a "Try it" account. The zone may be left out. */
@Data
public class GuestRequest {

    // IANA zone from the browser, so the account's days are the person's
    // own. Anything unrecognised is read as UTC.
    private String timeZone;
}
