package com.mordi.backend.exception;

// Thrown when a label doesn't exist or belongs to another user. Both share one
// message, so label ids from other accounts can't be probed.
// Mapped to HTTP 404 Not Found by GlobalExceptionHandler.

public class LabelNotFoundException extends RuntimeException {
    public LabelNotFoundException() {
        super("Label not found");
    }
}
