package com.mordi.backend.exception;

// The confirmation email was asked for again too soon, or too many times in
// a day. The message says which and what to do, written for the person.
// Mapped to HTTP 429 Too Many Requests by GlobalExceptionHandler

public class VerificationEmailLimitException extends RuntimeException {
    public VerificationEmailLimitException(String message) {
        super(message);
    }
}
