package com.mordi.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import java.time.LocalDateTime;
import lombok.Data;

/**
 * A label the person made: a name and a colour, such as "Work" in blue. An
 * entry or a to-do carries at most one. Sent as {id, name, color} and
 * nothing else, on its own and inside the item that carries it.
 */
@Data
@Entity
@Table(name = "labels")
public class Label {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, length = 24)
    private String name;

    /** One of LabelService.COLORS, in lowercase. The apps hold the hex values. */
    @Column(nullable = false, length = 8)
    private String color;

    @JsonIgnore
    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }
}
