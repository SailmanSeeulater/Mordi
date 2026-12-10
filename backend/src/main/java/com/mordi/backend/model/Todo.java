package com.mordi.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import lombok.Data;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Data
@Entity
@Table(name = "todos")
public class Todo {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, length = 200)
    private String text;

    @Column(nullable = false)
    private boolean done = false;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    // The moment it was ticked off, rendered by the browser in the person's
    // own zone. Null while open.
    @Column(name = "completed_at")
    private Instant completedAt;

    // The person's own day it was ticked off on: where it sits in Lately and
    // which week's report counts it.
    @Column(name = "completed_on")
    private LocalDate completedOn;

    // Taken off the list by "Clear done" but kept as history.
    @JsonIgnore
    @Column(name = "cleared_at")
    private Instant clearedAt;

    // Removed from the list. Kept for History, where it shows as removed;
    // the list, Lately and the reports leave it out.
    @Column(name = "removed_at")
    private Instant removedAt;

    // Smaller steps under it, in order, each ticked on its own. Read and
    // written whole, so they're kept beside the to-do as JSON.
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false, columnDefinition = "jsonb")
    private List<TodoStep> steps = new ArrayList<>();

    // Its priority tag: "low", "mid", "high" or "now", in lowercase. Null
    // when it has none. The list puts Now first and the untagged last.
    @Column(length = 8)
    private String priority;

    // The label the person put on it, one of their own, or null. Sent whole
    // ({id, name, color}) wherever the to-do is.
    @ManyToOne
    @JoinColumn(name = "label_id")
    private Label label;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }
}
