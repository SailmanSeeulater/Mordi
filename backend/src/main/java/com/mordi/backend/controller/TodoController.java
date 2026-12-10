package com.mordi.backend.controller;

import com.mordi.backend.dto.LabelChoice;
import com.mordi.backend.dto.TodoHistoryPage;
import com.mordi.backend.dto.TodoRequest;
import com.mordi.backend.model.Todo;
import com.mordi.backend.service.TodoService;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/todos")
@RequiredArgsConstructor
public class TodoController {

    private final TodoService todoService;

    @GetMapping
    public ResponseEntity<List<Todo>> getTodos(@AuthenticationPrincipal String email) {
        return ResponseEntity.ok(todoService.getTodos(email));
    }

    @PostMapping
    public ResponseEntity<Todo> createTodo(
            @AuthenticationPrincipal String email,
            @RequestBody TodoRequest request) {
        return ResponseEntity.ok(todoService.createTodo(email, request));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Todo> updateTodo(
            @AuthenticationPrincipal String email,
            @PathVariable Long id,
            @RequestBody TodoRequest request) {
        return ResponseEntity.ok(todoService.updateTodo(email, id, request));
    }

    /** Sets the to-do's label to one of the person's own, or takes it off with a null id. */
    @PutMapping("/{id}/label")
    public ResponseEntity<Todo> setLabel(
            @AuthenticationPrincipal String email,
            @PathVariable Long id,
            @RequestBody LabelChoice choice) {
        return ResponseEntity.ok(todoService.setLabel(email, id, choice));
    }

    /** What was finished on these days, cleared from the list or not: Lately and the week report. */
    @GetMapping("/done")
    public ResponseEntity<List<Todo>> getFinished(
            @AuthenticationPrincipal String email,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end) {
        return ResponseEntity.ok(todoService.getFinished(email, start, end));
    }

    /** History's to-dos: done or removed, newest first, a page at a time. */
    @GetMapping("/history")
    public ResponseEntity<TodoHistoryPage> getHistory(
            @AuthenticationPrincipal String email,
            @RequestParam(defaultValue = "0") int page) {
        return ResponseEntity.ok(todoService.getHistory(email, page));
    }

    // A literal path segment always outranks a template in Spring's matching,
    // so "done" is never read as an id.
    @DeleteMapping("/done")
    public ResponseEntity<Map<String, Integer>> clearDone(@AuthenticationPrincipal String email) {
        return ResponseEntity.ok(Map.of("cleared", todoService.clearDone(email)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteTodo(
            @AuthenticationPrincipal String email,
            @PathVariable Long id) {
        todoService.deleteTodo(email, id);
        return ResponseEntity.noContent().build();
    }

    /** Erased, History included. Removing it from the list only keeps it there. */
    @DeleteMapping("/{id}/history")
    public ResponseEntity<Void> eraseTodo(
            @AuthenticationPrincipal String email,
            @PathVariable Long id) {
        todoService.eraseTodo(email, id);
        return ResponseEntity.noContent().build();
    }
}
