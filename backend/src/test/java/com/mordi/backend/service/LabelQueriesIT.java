package com.mordi.backend.service;

import com.mordi.backend.dto.BehaviorRequest;
import com.mordi.backend.dto.LabelChoice;
import com.mordi.backend.dto.LabelRequest;
import com.mordi.backend.dto.TodoRequest;
import com.mordi.backend.exception.BehaviorNotFoundException;
import com.mordi.backend.exception.LabelNotFoundException;
import com.mordi.backend.model.Behavior;
import com.mordi.backend.model.Goal;
import com.mordi.backend.model.Label;
import com.mordi.backend.model.Todo;
import com.mordi.backend.model.User;
import com.mordi.backend.repository.BehaviorRepository;
import com.mordi.backend.repository.GoalMemberRepository;
import com.mordi.backend.repository.GoalRepository;
import com.mordi.backend.repository.LabelRepository;
import com.mordi.backend.repository.LocationRepository;
import com.mordi.backend.repository.TodoRepository;
import com.mordi.backend.repository.UserRepository;
import jakarta.persistence.EntityManager;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.dao.DataIntegrityViolationException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Labels against a real PostgreSQL migrated by Flyway: V27's table, its
 * one-name-per-person index, the list's order, label_id on entries and to-dos
 * going back to null when a label is deleted, and that nothing of one
 * person's reaches another. The unit tests mock all of these. Each test's
 * rows are rolled back.
 *
 *   MORDI_IT_DB=1 SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/mordi \
 *   SPRING_DATASOURCE_PASSWORD=... ./mvnw test -Dtest=LabelQueriesIT
 */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@EnabledIfEnvironmentVariable(named = "MORDI_IT_DB", matches = "1")
class LabelQueriesIT {

    private static final LocalDate DAY = LocalDate.of(2026, 12, 8);

    @Autowired private UserRepository users;
    @Autowired private LabelRepository labels;
    @Autowired private BehaviorRepository behaviors;
    @Autowired private TodoRepository todos;
    @Autowired private GoalRepository goals;
    @Autowired private GoalMemberRepository members;
    @Autowired private LocationRepository locations;
    @Autowired private EntityManager em;

    private LabelService labelService;
    private BehaviorService behaviorService;
    private TodoService todoService;
    private User sam;
    private User alex;

    @BeforeEach
    void setUp() {
        labelService = new LabelService(labels, users);
        behaviorService = new BehaviorService(behaviors, users, locations, new GoalAccess(goals, members), labelService);
        todoService = new TodoService(todos, users, labelService);
        sam = person("Sam");
        alex = person("Alex");
    }

    private User person(String name) {
        User user = new User();
        user.setName(name);
        user.setEmail(name.toLowerCase() + "-" + UUID.randomUUID() + "@it.mordi");
        user.setPassword("x");
        return users.save(user);
    }

    private Label make(User owner, String name, String color) {
        LabelRequest request = new LabelRequest();
        request.setName(name);
        request.setColor(color);
        return labelService.createLabel(owner.getEmail(), request);
    }

    private Behavior log(User author, String note, Long goalId, Long labelId) {
        BehaviorRequest request = new BehaviorRequest();
        request.setNote(note);
        request.setCompleted(true);
        request.setLogDate(DAY);
        request.setGoalId(goalId);
        request.setLabelId(labelId);
        return behaviorService.logBehavior(author.getEmail(), request);
    }

    private Todo todo(User owner, String text) {
        TodoRequest request = new TodoRequest();
        request.setText(text);
        return todoService.createTodo(owner.getEmail(), request);
    }

    private long count(String sql, Object id) {
        return ((Number) em.createNativeQuery(sql).setParameter(1, id).getSingleResult()).longValue();
    }

    @Test
    void theListIsByNameWhateverItsCaseThenOldestFirstAndOnlyTheCallers() {
        make(sam, "work", "blue");
        make(sam, "Errands", "red");
        make(sam, "admin", "gray");
        make(alex, "Band", "pink");
        em.flush();
        em.clear();

        assertThat(labelService.getLabels(sam.getEmail())).extracting(Label::getName)
            .containsExactly("admin", "Errands", "work");
        assertThat(labelService.getLabels(alex.getEmail())).extracting(Label::getName).containsExactly("Band");
    }

    @Test
    void aNameIsOnePerPersonWhateverItsCaseAndFreeForSomeoneElse() {
        make(sam, "Work", "blue");

        assertThatThrownBy(() -> make(sam, "WORK", "red"))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessage("You already have a label called WORK");
        assertThat(make(alex, "work", "green").getId()).isNotNull();

        // The index itself, under the check: a second row is refused by the
        // database whatever the service thinks.
        Label twin = new Label();
        twin.setUser(sam);
        twin.setName("wORK");
        twin.setColor("red");
        assertThatThrownBy(() -> labels.saveAndFlush(twin)).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void renamingAndRecolouringShowsOnWhatCarriesIt() {
        Label work = make(sam, "Work", "blue");
        Behavior entry = log(sam, "Shipped the report", null, work.getId());
        em.flush();
        em.clear();

        LabelRequest change = new LabelRequest();
        change.setName("Job");
        change.setColor("teal");
        labelService.updateLabel(sam.getEmail(), work.getId(), change);
        em.flush();
        em.clear();

        Label shown = behaviors.findById(entry.getId()).orElseThrow().getLabel();
        assertThat(shown.getName()).isEqualTo("Job");
        assertThat(shown.getColor()).isEqualTo("teal");
    }

    @Test
    void deletingALabelTakesItOffItsEntriesAndToDosAndLeavesThemOtherwiseAsTheyWere() {
        Label work = make(sam, "Work", "blue");
        Label home = make(sam, "Home", "green");
        Behavior labelled = log(sam, "Shipped the report", null, work.getId());
        Behavior other = log(sam, "Mowed the lawn", null, home.getId());
        Todo invoice = todo(sam, "Send the invoice");
        todoService.setLabel(sam.getEmail(), invoice.getId(), new LabelChoice(work.getId()));
        em.flush();
        em.clear();

        assertThat(behaviors.findById(labelled.getId()).orElseThrow().getLabel().getName()).isEqualTo("Work");
        assertThat(todos.findById(invoice.getId()).orElseThrow().getLabel().getName()).isEqualTo("Work");
        // Every way a to-do is read carries it.
        assertThat(todoService.getTodos(sam.getEmail())).singleElement()
            .satisfies(t -> assertThat(t.getLabel().getColor()).isEqualTo("blue"));

        labelService.deleteLabel(sam.getEmail(), work.getId());
        em.flush();
        em.clear();

        assertThat(labels.findById(work.getId())).isEmpty();
        Behavior kept = behaviors.findById(labelled.getId()).orElseThrow();
        assertThat(kept.getLabel()).isNull();
        assertThat(kept.getNote()).isEqualTo("Shipped the report");
        Todo keptTodo = todos.findById(invoice.getId()).orElseThrow();
        assertThat(keptTodo.getLabel()).isNull();
        assertThat(keptTodo.getText()).isEqualTo("Send the invoice");
        assertThat(behaviors.findById(other.getId()).orElseThrow().getLabel().getName()).isEqualTo("Home");
    }

    @Test
    void someoneElsesLabelCannotBePutOnAnythingOrChangedOrDeleted() {
        Label alexs = make(alex, "Band", "pink");
        Behavior mine = log(sam, "Practised", null, null);
        Todo myTodo = todo(sam, "Restring the guitar");
        em.flush();

        assertThatThrownBy(() -> log(sam, "Gig", null, alexs.getId())).isInstanceOf(LabelNotFoundException.class);
        assertThatThrownBy(() -> behaviorService.setLabel(sam.getEmail(), mine.getId(), new LabelChoice(alexs.getId())))
            .isInstanceOf(LabelNotFoundException.class);
        assertThatThrownBy(() -> todoService.setLabel(sam.getEmail(), myTodo.getId(), new LabelChoice(alexs.getId())))
            .isInstanceOf(LabelNotFoundException.class);
        assertThatThrownBy(() -> labelService.updateLabel(sam.getEmail(), alexs.getId(), new LabelRequest()))
            .isInstanceOf(LabelNotFoundException.class);
        assertThatThrownBy(() -> labelService.deleteLabel(sam.getEmail(), alexs.getId()))
            .isInstanceOf(LabelNotFoundException.class);
        em.flush();
        em.clear();

        assertThat(labels.findById(alexs.getId())).isPresent();
        assertThat(behaviors.findById(mine.getId()).orElseThrow().getLabel()).isNull();
        assertThat(count("select count(*) from behaviors where label_id = ?1", alexs.getId())).isZero();
    }

    @Test
    void onASharedGoalOnlyTheAuthorLabelsAnEntryAndTheOthersSeeOnlyTheDay() {
        Goal run = new Goal();
        run.setUser(sam);
        run.setTitle("Morning run");
        run.setTargetPerWeek(3);
        goals.save(run);
        com.mordi.backend.model.GoalMember joined = new com.mordi.backend.model.GoalMember();
        joined.setGoal(run);
        joined.setUser(alex);
        members.save(joined);

        Label alexs = make(alex, "Training", "orange");
        Label sams = make(sam, "Health", "green");
        Behavior alexRun = log(alex, "5k", run.getId(), alexs.getId());
        em.flush();
        em.clear();

        // Sam owns the goal, but the entry is Alex's: not Sam's to label.
        assertThatThrownBy(() -> behaviorService.setLabel(sam.getEmail(), alexRun.getId(), new LabelChoice(sams.getId())))
            .isInstanceOf(BehaviorNotFoundException.class);

        // What Sam's own reads return never holds Alex's entry, label or not.
        assertThat(behaviorService.getBehaviorsByDateRange(sam.getEmail(), DAY, DAY)).isEmpty();
        // And the one query that crosses between members hands over a
        // person and a date, nothing else.
        List<Object[]> shared = behaviors.completedDaysForGoal(run.getId(), DAY, DAY);
        assertThat(shared).hasSize(1);
        assertThat(shared.get(0)).containsExactly(alex.getId(), DAY);
        assertThat(behaviors.findById(alexRun.getId()).orElseThrow().getLabel().getName()).isEqualTo("Training");
    }

    @Test
    void labelsCountTowardWhatAGuestHolds() {
        long before = users.countItems(sam.getId());
        make(sam, "Work", "blue");
        make(sam, "Home", "green");
        make(alex, "Band", "pink");
        em.flush();

        assertThat(users.countItems(sam.getId())).isEqualTo(before + 2);
    }
}
