package com.mordi.backend.dto;

import lombok.Data;
import java.time.LocalDate;

@Data
public class BehaviorRequest {
    private Long goalId;
    private String note;
    private boolean completed;
    private String mood;
    private LocalDate logDate;
    private Double latitude;
    private Double longitude;
    private String placeName;
    private Integer durationSeconds;
    // Optional: when it happened, if not now (a timer sends its start).
    private java.time.Instant loggedAt;
    // Optional: one of the person's own labels to put on it. Absent or null
    // for none.
    private Long labelId;
}
