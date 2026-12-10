package com.mordi.backend.dto;

import lombok.Data;

@Data
public class LabelRequest {
    // 1 to 24 characters once trimmed. Absent on an update leaves it alone.
    private String name;
    // One of the nine colour keys ("red", "blue"…). Absent on an update
    // leaves it alone.
    private String color;
}
