package com.mordi.backend.controller;

import com.mordi.backend.dto.LabelRequest;
import com.mordi.backend.model.Label;
import com.mordi.backend.service.LabelService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/**
 * The person's labels. Putting one on an entry or a to-do is that item's own
 * request: PUT /api/behaviors/{id}/label and PUT /api/todos/{id}/label.
 */
@RestController
@RequestMapping("/api/labels")
@RequiredArgsConstructor
public class LabelController {

    private final LabelService labelService;

    @GetMapping
    public ResponseEntity<List<Label>> getLabels(@AuthenticationPrincipal String email) {
        return ResponseEntity.ok(labelService.getLabels(email));
    }

    @PostMapping
    public ResponseEntity<Label> createLabel(
            @AuthenticationPrincipal String email,
            @RequestBody LabelRequest request) {
        return ResponseEntity.ok(labelService.createLabel(email, request));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Label> updateLabel(
            @AuthenticationPrincipal String email,
            @PathVariable Long id,
            @RequestBody LabelRequest request) {
        return ResponseEntity.ok(labelService.updateLabel(email, id, request));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteLabel(
            @AuthenticationPrincipal String email,
            @PathVariable Long id) {
        labelService.deleteLabel(email, id);
        return ResponseEntity.noContent().build();
    }
}
