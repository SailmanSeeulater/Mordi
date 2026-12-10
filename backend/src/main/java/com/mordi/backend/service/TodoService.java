package com.mordi.backend.service;

import com.mordi.backend.dto.LabelChoice;
import com.mordi.backend.dto.TodoHistoryPage;
import com.mordi.backend.dto.TodoRequest;
import com.mordi.backend.exception.TodoNotFoundException;
import com.mordi.backend.model.Todo;
import com.mordi.backend.model.TodoStep;
import com.mordi.backend.model.User;
import com.mordi.backend.repository.TodoRepository;
import com.mordi.backend.repository.UserRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Slice;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * One-line to-dos. No description, no due date, no target: done or not.
 *
 * Finishing one is part of the record, like logging an entry: it shows in
 * Lately on the day it was done and counts in that week's report. Clearing
 * finished items tidies the list without erasing that. Removing one takes it
 * off the list, out of Lately and out of the reports, but keeps it for
 * History; deleting it from History erases it.
 */
@Service
public class TodoService {

    /** Long enough for a sentence, short enough to stay one line on a phone. */
    static final int MAX_TEXT = 200;

    /** A year of history in one request is plenty for any screen that asks. */
    static final long MAX_RANGE_DAYS = 366;

    /** A few steps, not a project plan. */
    static final int MAX_STEPS = 20;

    /** The priority tags, as they're stored and sent. */
    static final List<String> PRIORITIES = List.of("low", "mid", "high", "now");

    /** What an app sends to take the tag off. */
    static final String NO_PRIORITY = "none";

    /** History's to-dos come a page at a time. */
    static final int HISTORY_PAGE = 50;

    private final TodoRepository todoRepository;
    private final UserRepository userRepository;
    private final LabelService labelService;
    private final Clock clock;

    @Autowired
    public TodoService(TodoRepository todoRepository, UserRepository userRepository, LabelService labelService) {
        this(todoRepository, userRepository, labelService, Clock.systemDefaultZone());
    }

    TodoService(TodoRepository todoRepository, UserRepository userRepository, LabelService labelService, Clock clock) {
        this.todoRepository = todoRepository;
        this.userRepository = userRepository;
        this.labelService = labelService;
        this.clock = clock;
    }

    public List<Todo> getTodos(String email) {
        return todoRepository.findList(findUser(email));
    }

    /** Done or removed, by when it left the list, newest first: History's to-dos. */
    public TodoHistoryPage getHistory(String email, int page) {
        if (page < 0) {
            throw new IllegalArgumentException("page can't be negative");
        }
        Slice<Todo> slice = todoRepository.findHistory(findUser(email), PageRequest.of(page, HISTORY_PAGE));
        return new TodoHistoryPage(slice.getContent(), slice.hasNext());
    }

    /** Finished on the days from start to end inclusive, cleared from the list or not. */
    public List<Todo> getFinished(String email, LocalDate start, LocalDate end) {
        if (start == null || end == null || end.isBefore(start)) {
            throw new IllegalArgumentException("start must be on or before end");
        }
        if (ChronoUnit.DAYS.between(start, end) > MAX_RANGE_DAYS) {
            throw new IllegalArgumentException("Ask for at most a year at a time");
        }
        return todoRepository.findFinishedBetween(findUser(email), start, end);
    }

    public Todo createTodo(String email, TodoRequest request) {
        Todo todo = new Todo();
        todo.setUser(findUser(email));
        todo.setText(requireText(request.getText()));
        todo.setCreatedAt(LocalDateTime.now(clock));
        return todoRepository.save(todo);
    }

    public Todo updateTodo(String email, Long id, TodoRequest request) {
        Todo todo = findOwnedTodo(email, id);
        if (request.getText() != null) {
            todo.setText(requireText(request.getText()));
        }
        if (request.getSteps() != null) {
            todo.setSteps(requireSteps(request.getSteps()));
        }
        if (request.getPriority() != null) {
            todo.setPriority(requirePriority(request.getPriority()));
        }
        // Whether the to-do is done stays the app's call, as it sends it: the
        // apps tick it when its last step is ticked, and reopen it when one is
        // unticked, in the same request.
        if (request.getDone() != null && request.getDone() != todo.isDone()) {
            todo.setDone(request.getDone());
            // When it was finished, not when it was last touched: reopening a
            // to-do clears it, finishing it again sets it afresh. The day is
            // the person's own, as the browser sends it; the server's date
            // stands in only when it does not.
            if (request.getDone()) {
                todo.setCompletedAt(Instant.now(clock));
                todo.setCompletedOn(request.getCompletedOn() != null
                    ? request.getCompletedOn()
                    : LocalDate.now(clock));
            } else {
                todo.setCompletedAt(null);
                todo.setCompletedOn(null);
            }
        }
        return todoRepository.save(todo);
    }

    /**
     * Puts one of the person's own labels on the to-do, or takes the label
     * off (no id). Its own request rather than a field of the update above,
     * where an absent field means "leave it alone" and could not say "none".
     */
    public Todo setLabel(String email, Long id, LabelChoice choice) {
        Todo todo = findOwnedTodo(email, id);
        Long labelId = choice == null ? null : choice.labelId();
        todo.setLabel(labelId == null ? null : labelService.owned(todo.getUser(), labelId));
        return todoRepository.save(todo);
    }

    /**
     * Off the list, out of Lately and out of the reports, but kept for
     * History. Removing it again changes nothing.
     */
    public void deleteTodo(String email, Long id) {
        Todo todo = findOwnedTodo(email, id);
        if (todo.getRemovedAt() == null) {
            todo.setRemovedAt(Instant.now(clock));
            todoRepository.save(todo);
        }
    }

    /** Gone for good, History included: deleting it from History. */
    public void eraseTodo(String email, Long id) {
        todoRepository.delete(findOwnedTodo(email, id));
    }

    /**
     * Takes everything ticked off off the list, in one go, keeping it in
     * Lately and the reports. Returns how many were cleared.
     */
    @Transactional
    public int clearDone(String email) {
        return todoRepository.clearDoneByUser(findUser(email), Instant.now(clock));
    }

    /**
     * To-dos belonging to someone else are reported exactly like ones that do
     * not exist, so ids from other accounts cannot be probed.
     */
    private Todo findOwnedTodo(String email, Long id) {
        return todoRepository
            .findById(id)
            .filter(todo -> todo.getUser().getEmail().equals(email))
            .orElseThrow(TodoNotFoundException::new);
    }

    private String requireText(String text) {
        String trimmed = text == null ? "" : text.trim();
        if (trimmed.isEmpty()) {
            throw new IllegalArgumentException("A to-do needs some text");
        }
        return trimmed.length() <= MAX_TEXT ? trimmed : trimmed.substring(0, MAX_TEXT);
    }

    /** Each step trimmed, with text and an id; at most MAX_STEPS of them. */
    private List<TodoStep> requireSteps(List<TodoStep> steps) {
        if (steps.size() > MAX_STEPS) {
            throw new IllegalArgumentException("A to-do can have up to " + MAX_STEPS + " steps");
        }
        List<TodoStep> checked = new ArrayList<>();
        for (TodoStep step : steps) {
            if (step == null) {
                throw new IllegalArgumentException("A step needs some text");
            }
            String text = step.getText() == null ? "" : step.getText().trim();
            if (text.isEmpty()) {
                throw new IllegalArgumentException("A step needs some text");
            }
            String id = step.getId() == null || step.getId().isBlank() ? UUID.randomUUID().toString() : step.getId();
            checked.add(new TodoStep(id.length() <= 64 ? id : id.substring(0, 64),
                text.length() <= MAX_TEXT ? text : text.substring(0, MAX_TEXT), step.isDone()));
        }
        return checked;
    }

    /** One of the four tags, in lowercase; null for "none", which takes the tag off. */
    private String requirePriority(String priority) {
        String tag = priority.trim().toLowerCase(Locale.ROOT);
        if (tag.equals(NO_PRIORITY)) {
            return null;
        }
        if (!PRIORITIES.contains(tag)) {
            throw new IllegalArgumentException("A priority is low, mid, high, now or none");
        }
        return tag;
    }

    private User findUser(String email) {
        return userRepository
            .findByEmail(email)
            .orElseThrow(() -> new RuntimeException("User not found"));
    }
}
