package com.mordi.backend.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mordi.backend.dto.LabelChoice;
import com.mordi.backend.dto.TodoHistoryPage;
import com.mordi.backend.dto.TodoRequest;
import com.mordi.backend.exception.LabelNotFoundException;
import com.mordi.backend.exception.TodoNotFoundException;
import com.mordi.backend.model.Label;
import com.mordi.backend.model.Todo;
import com.mordi.backend.model.TodoStep;
import com.mordi.backend.model.User;
import com.mordi.backend.repository.LabelRepository;
import com.mordi.backend.repository.TodoRepository;
import com.mordi.backend.repository.UserRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.SliceImpl;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TodoServiceTest {

    private static final String ME = "me@mordi.com";
    private static final Instant NOW = Instant.parse("2026-09-17T09:00:00Z");
    private static final ZoneId UTC = ZoneId.of("UTC");

    @Mock private TodoRepository todoRepository;
    @Mock private UserRepository userRepository;
    @Mock private LabelRepository labelRepository;

    private TodoService todoService;
    private User me;
    private User them;

    @BeforeEach
    void setUp() {
        todoService = new TodoService(todoRepository, userRepository,
            new LabelService(labelRepository, userRepository), Clock.fixed(NOW, UTC));
        me = user(1L, ME);
        them = user(2L, "them@mordi.com");
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(todoRepository.save(any(Todo.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private static User user(Long id, String email) {
        User user = new User();
        user.setId(id);
        user.setEmail(email);
        user.setName("Someone");
        return user;
    }

    private static TodoRequest request(String text, Boolean done) {
        TodoRequest request = new TodoRequest();
        request.setText(text);
        request.setDone(done);
        return request;
    }

    private Todo existing(Long id, User owner, boolean done) {
        Todo todo = new Todo();
        todo.setId(id);
        todo.setUser(owner);
        todo.setText("Buy milk");
        todo.setDone(done);
        todo.setCreatedAt(LocalDateTime.ofInstant(NOW, UTC).minusDays(1));
        if (done) {
            todo.setCompletedAt(NOW.minusSeconds(2 * 3600));
            todo.setCompletedOn(LocalDate.of(2026, 9, 17));
        }
        return todo;
    }

    @Nested
    class Creating {

        @Test
        void trimsTheTextAndStartsOpen() {
            Todo todo = todoService.createTodo(ME, request("  Call the landlord  ", null));

            assertThat(todo.getText()).isEqualTo("Call the landlord");
            assertThat(todo.isDone()).isFalse();
            assertThat(todo.getUser()).isSameAs(me);
            assertThat(todo.getCreatedAt()).isEqualTo(LocalDateTime.ofInstant(NOW, UTC));
        }

        @Test
        void ignoresADoneFlagOnCreation() {
            // A to-do is added to be done later. Arriving already done would
            // skip the one thing the list is for.
            assertThat(todoService.createTodo(ME, request("Anything", true)).isDone()).isFalse();
        }

        @Test
        void refusesAnEmptyOrBlankItem() {
            assertThatThrownBy(() -> todoService.createTodo(ME, request("   ", null)))
                .isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> todoService.createTodo(ME, request(null, null)))
                .isInstanceOf(IllegalArgumentException.class);
            verify(todoRepository, never()).save(any());
        }

        @Test
        void clampsOverlongTextRatherThanFailing() {
            Todo todo = todoService.createTodo(ME, request("x".repeat(500), null));
            assertThat(todo.getText()).hasSize(TodoService.MAX_TEXT);
        }
    }

    @Nested
    class TickingOff {

        @Test
        void finishingRecordsTheMomentAndThePersonsOwnDay() {
            when(todoRepository.findById(5L)).thenReturn(Optional.of(existing(5L, me, false)));
            TodoRequest tick = request(null, true);
            // Late on the 16th where they are, already the 17th on the server.
            tick.setCompletedOn(LocalDate.of(2026, 9, 16));

            Todo todo = todoService.updateTodo(ME, 5L, tick);

            assertThat(todo.isDone()).isTrue();
            assertThat(todo.getCompletedAt()).isEqualTo(NOW);
            assertThat(todo.getCompletedOn()).isEqualTo(LocalDate.of(2026, 9, 16));
        }

        @Test
        void withoutADayFromTheBrowserTheServersDateStandsIn() {
            when(todoRepository.findById(5L)).thenReturn(Optional.of(existing(5L, me, false)));

            Todo todo = todoService.updateTodo(ME, 5L, request(null, true));

            assertThat(todo.getCompletedOn()).isEqualTo(LocalDate.ofInstant(NOW, UTC));
        }

        @Test
        void reopeningClearsTheCompletionTimeAndDay() {
            when(todoRepository.findById(5L)).thenReturn(Optional.of(existing(5L, me, true)));

            Todo todo = todoService.updateTodo(ME, 5L, request(null, false));

            assertThat(todo.isDone()).isFalse();
            assertThat(todo.getCompletedAt()).isNull();
            assertThat(todo.getCompletedOn()).isNull();
        }

        @Test
        void sendingTheSameStateAgainDoesNotMoveTheCompletionTime() {
            Todo done = existing(5L, me, true);
            Instant original = done.getCompletedAt();
            when(todoRepository.findById(5L)).thenReturn(Optional.of(done));

            Todo todo = todoService.updateTodo(ME, 5L, request(null, true));

            assertThat(todo.getCompletedAt()).isEqualTo(original);
        }

        @Test
        void renamingLeavesTheStateAlone() {
            when(todoRepository.findById(5L)).thenReturn(Optional.of(existing(5L, me, true)));

            Todo todo = todoService.updateTodo(ME, 5L, request("Buy oat milk", null));

            assertThat(todo.getText()).isEqualTo("Buy oat milk");
            assertThat(todo.isDone()).isTrue();
        }
    }

    @Nested
    class Steps {

        private TodoRequest steps(List<TodoStep> list) {
            TodoRequest request = new TodoRequest();
            request.setSteps(list);
            return request;
        }

        @Test
        void areTrimmedKeptInOrderAndGivenAnIdWhenTheyHaveNone() {
            Todo todo = existing(5L, me, false);
            when(todoRepository.findById(5L)).thenReturn(Optional.of(todo));

            Todo saved = todoService.updateTodo(ME, 5L, steps(List.of(
                new TodoStep("a", "  Book flights ", true), new TodoStep(null, "Find a hotel", false))));

            assertThat(saved.getSteps()).extracting(TodoStep::getText).containsExactly("Book flights", "Find a hotel");
            assertThat(saved.getSteps().get(0).getId()).isEqualTo("a");
            assertThat(saved.getSteps().get(0).isDone()).isTrue();
            assertThat(saved.getSteps().get(1).getId()).isNotBlank();
        }

        @Test
        void aRequestWithoutStepsLeavesThemAndAnEmptyListClearsThem() {
            Todo todo = existing(5L, me, false);
            todo.setSteps(List.of(new TodoStep("a", "Book flights", false)));
            when(todoRepository.findById(5L)).thenReturn(Optional.of(todo));

            assertThat(todoService.updateTodo(ME, 5L, request("Plan the trip", null)).getSteps()).hasSize(1);
            assertThat(todoService.updateTodo(ME, 5L, steps(List.of())).getSteps()).isEmpty();
        }

        @Test
        void stepsAndTheTickArriveTogether() {
            Todo todo = existing(5L, me, false);
            todo.setSteps(List.of(new TodoStep("a", "Book flights", true), new TodoStep("b", "Find a hotel", false)));
            when(todoRepository.findById(5L)).thenReturn(Optional.of(todo));
            TodoRequest last = steps(List.of(new TodoStep("a", "Book flights", true), new TodoStep("b", "Find a hotel", true)));
            last.setDone(true);
            last.setCompletedOn(LocalDate.of(2026, 9, 16));

            Todo saved = todoService.updateTodo(ME, 5L, last);

            assertThat(saved.isDone()).isTrue();
            assertThat(saved.getCompletedOn()).isEqualTo(LocalDate.of(2026, 9, 16));
            assertThat(saved.getSteps()).allMatch(TodoStep::isDone);
        }

        @Test
        void refusesABlankStepOrTooMany() {
            when(todoRepository.findById(5L)).thenReturn(Optional.of(existing(5L, me, false)));

            assertThatThrownBy(() -> todoService.updateTodo(ME, 5L, steps(List.of(new TodoStep("a", "   ", false)))))
                .isInstanceOf(IllegalArgumentException.class).hasMessage("A step needs some text");
            List<TodoStep> many = new java.util.ArrayList<>();
            for (int n = 0; n <= TodoService.MAX_STEPS; n++) {
                many.add(new TodoStep("s" + n, "Step " + n, false));
            }
            assertThatThrownBy(() -> todoService.updateTodo(ME, 5L, steps(many)))
                .isInstanceOf(IllegalArgumentException.class).hasMessage("A to-do can have up to 20 steps");
            verify(todoRepository, never()).save(any());
        }
    }

    @Nested
    class Priority {

        private TodoRequest priority(String tag) {
            TodoRequest request = new TodoRequest();
            request.setPriority(tag);
            return request;
        }

        @Test
        void aNewToDoHasNone() {
            assertThat(todoService.createTodo(ME, request("Call the landlord", null)).getPriority()).isNull();
        }

        @Test
        void isSetFromAnyOfTheFourTrimmedAndInLowercase() {
            when(todoRepository.findById(5L)).thenReturn(Optional.of(existing(5L, me, false)));

            for (String tag : TodoService.PRIORITIES) {
                assertThat(todoService.updateTodo(ME, 5L, priority(tag)).getPriority()).isEqualTo(tag);
            }
            assertThat(todoService.updateTodo(ME, 5L, priority("  High ")).getPriority()).isEqualTo("high");
            assertThat(todoService.updateTodo(ME, 5L, priority("NOW")).getPriority()).isEqualTo("now");
        }

        @Test
        void aRequestWithoutOneLeavesItAndNoneTakesItOff() {
            Todo todo = existing(5L, me, false);
            todo.setPriority("high");
            when(todoRepository.findById(5L)).thenReturn(Optional.of(todo));

            assertThat(todoService.updateTodo(ME, 5L, request("Buy oat milk", null)).getPriority()).isEqualTo("high");
            assertThat(todoService.updateTodo(ME, 5L, request(null, true)).getPriority()).isEqualTo("high");
            assertThat(todoService.updateTodo(ME, 5L, priority(" None ")).getPriority()).isNull();
        }

        @Test
        void refusesAnythingElseAndKeepsWhatWasThere() {
            Todo todo = existing(5L, me, false);
            todo.setPriority("mid");
            when(todoRepository.findById(5L)).thenReturn(Optional.of(todo));

            for (String bad : List.of("urgent", "", "   ", "highest", "1")) {
                assertThatThrownBy(() -> todoService.updateTodo(ME, 5L, priority(bad)))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessage("A priority is low, mid, high, now or none");
            }
            assertThat(todo.getPriority()).isEqualTo("mid");
            verify(todoRepository, never()).save(any());
        }
    }

    @Nested
    class Labels {

        private Label work;

        @BeforeEach
        void aLabelOfMine() {
            work = new Label();
            work.setId(12L);
            work.setUser(me);
            work.setName("Work");
            work.setColor("blue");
            when(labelRepository.findByIdAndUser(12L, me)).thenReturn(Optional.of(work));
        }

        @Test
        void aNewToDoHasNone() {
            assertThat(todoService.createTodo(ME, request("Buy milk", null)).getLabel()).isNull();
        }

        @Test
        void oneOfMyLabelsIsPutOnAndANullIdTakesItOff() {
            Todo mine = existing(5L, me, false);
            when(todoRepository.findById(5L)).thenReturn(Optional.of(mine));

            assertThat(todoService.setLabel(ME, 5L, new LabelChoice(12L)).getLabel()).isSameAs(work);
            assertThat(todoService.setLabel(ME, 5L, new LabelChoice(null)).getLabel()).isNull();
        }

        @Test
        void changingTheToDoLeavesItsLabelAlone() {
            Todo mine = existing(5L, me, false);
            mine.setLabel(work);
            when(todoRepository.findById(5L)).thenReturn(Optional.of(mine));

            Todo updated = todoService.updateTodo(ME, 5L, request("Buy oat milk", true));

            assertThat(updated.getLabel()).isSameAs(work);
        }

        @Test
        void aLabelThatIsNotMineIsNotFoundAndTheToDoKeepsItsOwn() {
            Todo mine = existing(5L, me, false);
            mine.setLabel(work);
            when(todoRepository.findById(5L)).thenReturn(Optional.of(mine));
            // Someone else's, or none at all: the lookup by id and owner is empty.
            when(labelRepository.findByIdAndUser(77L, me)).thenReturn(Optional.empty());

            assertThatThrownBy(() -> todoService.setLabel(ME, 5L, new LabelChoice(77L)))
                .isInstanceOf(LabelNotFoundException.class)
                .hasMessage("Label not found");
            assertThat(mine.getLabel()).isSameAs(work);
            verify(todoRepository, never()).save(any());
        }

        @Test
        void labellingAnotherUsersToDoIsReportedAsNotFound() {
            when(todoRepository.findById(9L)).thenReturn(Optional.of(existing(9L, them, false)));

            assertThatThrownBy(() -> todoService.setLabel(ME, 9L, new LabelChoice(12L)))
                .isInstanceOf(TodoNotFoundException.class);
            verify(todoRepository, never()).save(any());
        }

        @Test
        void aToDoIsSentWithItsLabelAsIdNameAndColourOrNull() throws Exception {
            Todo mine = existing(5L, me, false);
            ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();

            assertThat(mapper.readTree(mapper.writeValueAsString(mine)).get("label").isNull()).isTrue();

            mine.setLabel(work);
            assertThat(mapper.readTree(mapper.writeValueAsString(mine)).get("label"))
                .isEqualTo(mapper.readTree("{\"id\":12,\"name\":\"Work\",\"color\":\"blue\"}"));
        }
    }

    @Nested
    class Ownership {

        @Test
        void updatingAnotherUsersItemIsReportedAsNotFound() {
            when(todoRepository.findById(9L)).thenReturn(Optional.of(existing(9L, them, false)));

            assertThatThrownBy(() -> todoService.updateTodo(ME, 9L, request(null, true)))
                .isInstanceOf(TodoNotFoundException.class)
                .hasMessage("To-do not found");
            verify(todoRepository, never()).save(any());
        }

        @Test
        void deletingAnotherUsersItemIsReportedAsNotFound() {
            when(todoRepository.findById(9L)).thenReturn(Optional.of(existing(9L, them, false)));

            assertThatThrownBy(() -> todoService.deleteTodo(ME, 9L))
                .isInstanceOf(TodoNotFoundException.class);
            verify(todoRepository, never()).delete(any());
        }

        @Test
        void aMissingItemFailsTheSameWay() {
            when(todoRepository.findById(404L)).thenReturn(Optional.empty());

            assertThatThrownBy(() -> todoService.deleteTodo(ME, 404L))
                .isInstanceOf(TodoNotFoundException.class)
                .hasMessage("To-do not found");
        }

        @Test
        void removingOwnItemKeepsItForHistory() {
            Todo mine = existing(5L, me, false);
            when(todoRepository.findById(5L)).thenReturn(Optional.of(mine));

            todoService.deleteTodo(ME, 5L);

            assertThat(mine.getRemovedAt()).isEqualTo(NOW);
            verify(todoRepository).save(mine);
            verify(todoRepository, never()).delete(any());
        }

        @Test
        void removingItAgainKeepsTheFirstTime() {
            Todo mine = existing(5L, me, true);
            Instant earlier = NOW.minusSeconds(600);
            mine.setRemovedAt(earlier);
            when(todoRepository.findById(5L)).thenReturn(Optional.of(mine));

            todoService.deleteTodo(ME, 5L);

            assertThat(mine.getRemovedAt()).isEqualTo(earlier);
            verify(todoRepository, never()).save(any());
        }

        @Test
        void erasingOwnItemDeletesItForGood() {
            Todo mine = existing(5L, me, true);
            when(todoRepository.findById(5L)).thenReturn(Optional.of(mine));

            todoService.eraseTodo(ME, 5L);

            verify(todoRepository).delete(mine);
        }

        @Test
        void erasingAnotherUsersItemIsReportedAsNotFound() {
            when(todoRepository.findById(9L)).thenReturn(Optional.of(existing(9L, them, true)));

            assertThatThrownBy(() -> todoService.eraseTodo(ME, 9L))
                .isInstanceOf(TodoNotFoundException.class);
            verify(todoRepository, never()).delete(any());
        }
    }

    @Nested
    class Listing {

        @Test
        void asksForTheListInTheOrderTheRepositoryKeeps() {
            // Open first, then by priority, then oldest first: TodoQueriesIT
            // checks the order itself against a real database.
            List<Todo> mine = List.of(existing(1L, me, false));
            when(todoRepository.findList(me)).thenReturn(mine);

            assertThat(todoService.getTodos(ME)).isSameAs(mine);
        }

        @Test
        void clearingDoneHidesTheCallersItemsWithoutDeletingThem() {
            when(todoRepository.clearDoneByUser(me, NOW)).thenReturn(3);

            assertThat(todoService.clearDone(ME)).isEqualTo(3);
            verify(todoRepository).clearDoneByUser(me, NOW);
            verify(todoRepository, never()).delete(any());
        }

        @Test
        void finishedItemsComeBackForTheDaysAskedFor() {
            LocalDate monday = LocalDate.of(2026, 9, 14);
            LocalDate sunday = LocalDate.of(2026, 9, 20);
            List<Todo> week = List.of(existing(1L, me, true));
            when(todoRepository.findFinishedBetween(me, monday, sunday)).thenReturn(week);

            assertThat(todoService.getFinished(ME, monday, sunday)).isSameAs(week);
        }

        @Test
        void historyComesAPageAtATimeAndSaysWhetherMoreFollows() {
            List<Todo> page = List.of(existing(1L, me, true));
            when(todoRepository.findHistory(me, PageRequest.of(2, TodoService.HISTORY_PAGE)))
                .thenReturn(new SliceImpl<>(page, PageRequest.of(2, TodoService.HISTORY_PAGE), true));

            TodoHistoryPage history = todoService.getHistory(ME, 2);

            assertThat(history.items()).isEqualTo(page);
            assertThat(history.hasMore()).isTrue();
        }

        @Test
        void aNegativeHistoryPageIsRefused() {
            assertThatThrownBy(() -> todoService.getHistory(ME, -1))
                .isInstanceOf(IllegalArgumentException.class);
        }

        @Test
        void aBackwardsOrOverlongRangeIsRefused() {
            LocalDate day = LocalDate.of(2026, 9, 14);
            assertThatThrownBy(() -> todoService.getFinished(ME, day, day.minusDays(1)))
                .isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> todoService.getFinished(ME, day, day.plusDays(400)))
                .isInstanceOf(IllegalArgumentException.class);
        }
    }
}
