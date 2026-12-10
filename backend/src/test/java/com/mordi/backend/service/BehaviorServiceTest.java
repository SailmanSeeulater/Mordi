package com.mordi.backend.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mordi.backend.dto.BehaviorRequest;
import com.mordi.backend.dto.LabelChoice;
import com.mordi.backend.exception.BehaviorNotFoundException;
import com.mordi.backend.exception.GoalNotFoundException;
import com.mordi.backend.exception.LabelNotFoundException;
import com.mordi.backend.model.Behavior;
import com.mordi.backend.model.Goal;
import com.mordi.backend.model.Label;
import com.mordi.backend.model.Location;
import com.mordi.backend.model.User;
import com.mordi.backend.repository.BehaviorRepository;
import com.mordi.backend.repository.GoalMemberRepository;
import com.mordi.backend.repository.GoalRepository;
import com.mordi.backend.repository.LabelRepository;
import com.mordi.backend.repository.LocationRepository;
import com.mordi.backend.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class BehaviorServiceTest {

    private static final String ME = "me@mordi.com";

    @Mock
    private BehaviorRepository behaviorRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private GoalRepository goalRepository;

    @Mock
    private LocationRepository locationRepository;

    @Mock
    private GoalMemberRepository goalMemberRepository;

    @Mock
    private LabelRepository labelRepository;

    private BehaviorService behaviorService;
    private User me;
    private User someoneElse;

    @BeforeEach
    void setUp() {
        behaviorService =
            new BehaviorService(behaviorRepository, userRepository, locationRepository,
                new GoalAccess(goalRepository, goalMemberRepository),
                new LabelService(labelRepository, userRepository));
        me = user(1L, ME, "Me");
        someoneElse = user(2L, "other@mordi.com", "Someone Else");
    }

    private static User user(Long id, String email, String name) {
        User user = new User();
        user.setId(id);
        user.setEmail(email);
        user.setName(name);
        return user;
    }

    private static Goal goal(Long id, User owner) {
        Goal goal = new Goal();
        goal.setId(id);
        goal.setUser(owner);
        goal.setTitle("Run");
        return goal;
    }

    private static Label label(Long id, User owner, String name, String color) {
        Label label = new Label();
        label.setId(id);
        label.setUser(owner);
        label.setName(name);
        label.setColor(color);
        return label;
    }

    private static Behavior entry(Long id, User author) {
        Behavior behavior = new Behavior();
        behavior.setId(id);
        behavior.setUser(author);
        behavior.setNote("Ran 3 miles");
        behavior.setCompleted(true);
        behavior.setLogDate(LocalDate.of(2026, 9, 14));
        return behavior;
    }

    private static BehaviorRequest request(Long goalId) {
        BehaviorRequest request = new BehaviorRequest();
        request.setGoalId(goalId);
        request.setNote("Ran 3 miles");
        request.setCompleted(true);
        request.setMood("good");
        request.setLogDate(LocalDate.of(2026, 9, 14));
        return request;
    }

    @Test
    void logBehavior_withOneOfMyLabels_savesItOnTheEntry() {
        Label work = label(12L, me, "Work", "blue");
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(labelRepository.findByIdAndUser(12L, me)).thenReturn(Optional.of(work));
        when(behaviorRepository.save(any(Behavior.class))).thenAnswer(inv -> inv.getArgument(0));
        BehaviorRequest request = request(null);
        request.setLabelId(12L);

        Behavior saved = behaviorService.logBehavior(ME, request);

        assertThat(saved.getLabel()).isSameAs(work);
    }

    @Test
    void logBehavior_withoutALabel_savesNone() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(behaviorRepository.save(any(Behavior.class))).thenAnswer(inv -> inv.getArgument(0));

        assertThat(behaviorService.logBehavior(ME, request(null)).getLabel()).isNull();
        verifyNoInteractions(labelRepository);
    }

    @Test
    void logBehavior_withALabelThatIsNotMine_isNotFoundAndNothingIsSaved() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        // Someone else's label, or none at all: the lookup by id and owner is empty.
        when(labelRepository.findByIdAndUser(77L, me)).thenReturn(Optional.empty());
        BehaviorRequest request = request(null);
        request.setLabelId(77L);
        request.setLatitude(52.5);
        request.setLongitude(13.4);

        assertThatThrownBy(() -> behaviorService.logBehavior(ME, request))
            .isInstanceOf(LabelNotFoundException.class)
            .hasMessage("Label not found");
        verify(behaviorRepository, never()).save(any());
        verify(locationRepository, never()).save(any());
    }

    @Test
    void setLabel_putsOneOfMyLabelsOnMyEntry_andANullIdTakesItOff() {
        Label work = label(12L, me, "Work", "blue");
        Behavior mine = entry(5L, me);
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(behaviorRepository.findByIdAndUser(5L, me)).thenReturn(Optional.of(mine));
        when(labelRepository.findByIdAndUser(12L, me)).thenReturn(Optional.of(work));
        when(behaviorRepository.save(any(Behavior.class))).thenAnswer(inv -> inv.getArgument(0));

        assertThat(behaviorService.setLabel(ME, 5L, new LabelChoice(12L)).getLabel()).isSameAs(work);
        assertThat(behaviorService.setLabel(ME, 5L, new LabelChoice(null)).getLabel()).isNull();
    }

    @Test
    void setLabel_withALabelThatIsNotMine_isNotFoundAndTheEntryKeepsItsOwn() {
        Label work = label(12L, me, "Work", "blue");
        Behavior mine = entry(5L, me);
        mine.setLabel(work);
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(behaviorRepository.findByIdAndUser(5L, me)).thenReturn(Optional.of(mine));
        when(labelRepository.findByIdAndUser(77L, me)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> behaviorService.setLabel(ME, 5L, new LabelChoice(77L)))
            .isInstanceOf(LabelNotFoundException.class);
        assertThat(mine.getLabel()).isSameAs(work);
        verify(behaviorRepository, never()).save(any());
    }

    @Test
    void setLabel_onAnEntrySomeoneElseWrote_isNotFound_evenOnAGoalWeShare() {
        // Their entry against a goal I own or have joined is still theirs:
        // the lookup is by id and author, so mine comes back empty.
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(behaviorRepository.findByIdAndUser(6L, me)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> behaviorService.setLabel(ME, 6L, new LabelChoice(12L)))
            .isInstanceOf(BehaviorNotFoundException.class);
        verify(behaviorRepository, never()).save(any());
        verifyNoInteractions(labelRepository);
    }

    @Test
    void anEntryIsSentWithItsLabelAsIdNameAndColour_orNull() throws Exception {
        Behavior mine = entry(5L, me);
        ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();

        assertThat(mapper.readTree(mapper.writeValueAsString(mine)).get("label").isNull()).isTrue();

        mine.setLabel(label(12L, me, "Work", "blue"));
        assertThat(mapper.readTree(mapper.writeValueAsString(mine)).get("label"))
            .isEqualTo(mapper.readTree("{\"id\":12,\"name\":\"Work\",\"color\":\"blue\"}"));
    }

    @Test
    void logBehavior_withNoNote_savesAnEmptyOne() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(behaviorRepository.save(any(Behavior.class))).thenAnswer(inv -> inv.getArgument(0));
        BehaviorRequest request = request(null);
        request.setNote(null);

        Behavior saved = behaviorService.logBehavior(ME, request);

        assertThat(saved.getNote()).isEmpty();
    }

    @Test
    void logBehavior_withANoteTooLongForTheColumn_isRefusedWithAReason() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        BehaviorRequest request = request(null);
        request.setNote("x".repeat(256));

        assertThatThrownBy(() -> behaviorService.logBehavior(ME, request))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessage("A note can be at most 255 characters");
        verify(behaviorRepository, never()).save(any());
    }

    @Test
    void logBehavior_againstOwnGoal_savesWithGoal() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(goalRepository.findById(10L)).thenReturn(Optional.of(goal(10L, me)));
        when(behaviorRepository.save(any(Behavior.class))).thenAnswer(inv -> inv.getArgument(0));

        Behavior saved = behaviorService.logBehavior(ME, request(10L));

        assertThat(saved.getGoal().getId()).isEqualTo(10L);
        assertThat(saved.getUser()).isSameAs(me);
    }

    @Test
    void logBehavior_againstAnotherUsersGoal_throwsNotFoundAndNeverSaves() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(goalRepository.findById(20L)).thenReturn(Optional.of(goal(20L, someoneElse)));

        assertThatThrownBy(() -> behaviorService.logBehavior(ME, request(20L)))
            .isInstanceOf(GoalNotFoundException.class)
            .hasMessage("Goal not found");

        verify(behaviorRepository, never()).save(any());
    }

    @Test
    void logBehavior_againstASharedGoalIHaveJoined_isLoggedAsMyOwnEntry() {
        Goal shared = goal(20L, someoneElse);
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(goalRepository.findById(20L)).thenReturn(Optional.of(shared));
        when(goalMemberRepository.existsByGoalAndUser(shared, me)).thenReturn(true);
        when(behaviorRepository.save(any(Behavior.class))).thenAnswer(inv -> inv.getArgument(0));

        Behavior saved = behaviorService.logBehavior(ME, request(20L));

        assertThat(saved.getGoal()).isSameAs(shared);
        assertThat(saved.getUser()).isSameAs(me);
    }

    @Test
    void logBehavior_againstMissingGoal_throwsTheSameErrorAsAnotherUsersGoal() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(goalRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> behaviorService.logBehavior(ME, request(99L)))
            .isInstanceOf(GoalNotFoundException.class)
            .hasMessage("Goal not found");

        verify(behaviorRepository, never()).save(any());
    }

    @Test
    void logBehavior_againstOwnInactiveGoal_throwsAndNeverSaves() {
        Goal archived = goal(30L, me);
        archived.setActive(false);
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(goalRepository.findById(30L)).thenReturn(Optional.of(archived));

        assertThatThrownBy(() -> behaviorService.logBehavior(ME, request(30L)))
            .isInstanceOf(GoalNotFoundException.class);

        verify(behaviorRepository, never()).save(any());
    }

    @Test
    void logBehavior_withoutGoal_savesUnlinked() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(behaviorRepository.save(any(Behavior.class))).thenAnswer(inv -> inv.getArgument(0));

        Behavior saved = behaviorService.logBehavior(ME, request(null));

        assertThat(saved.getGoal()).isNull();
        verify(goalRepository, never()).findById(any());
    }

    @Test
    void logBehavior_withAFix_storesItAndAddsItToTheLocationHistory() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(behaviorRepository.save(any(Behavior.class))).thenAnswer(inv -> inv.getArgument(0));

        BehaviorRequest request = request(null);
        request.setLatitude(32.7157);
        request.setLongitude(-117.1611);
        request.setPlaceName("  Balboa Park  ");

        Behavior saved = behaviorService.logBehavior(ME, request);

        assertThat(saved.getLatitude()).isEqualTo(32.7157);
        assertThat(saved.getLongitude()).isEqualTo(-117.1611);
        assertThat(saved.getPlaceName()).isEqualTo("Balboa Park");

        ArgumentCaptor<Location> location = ArgumentCaptor.forClass(Location.class);
        verify(locationRepository).save(location.capture());
        assertThat(location.getValue().getUser()).isSameAs(me);
        assertThat(location.getValue().getLatitude()).isEqualTo(32.7157);
        assertThat(location.getValue().getPlaceName()).isEqualTo("Balboa Park");
    }

    @Test
    void logBehavior_withAPlaceNameButNoFix_doesNotTouchTheLocationHistory() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(behaviorRepository.save(any(Behavior.class))).thenAnswer(inv -> inv.getArgument(0));

        BehaviorRequest request = request(null);
        request.setPlaceName("The gym on Fifth");

        Behavior saved = behaviorService.logBehavior(ME, request);

        assertThat(saved.getPlaceName()).isEqualTo("The gym on Fifth");
        assertThat(saved.getLatitude()).isNull();
        verify(locationRepository, never()).save(any());
    }

    @Test
    void logBehavior_withNoPlace_leavesEveryLocationFieldNull() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(behaviorRepository.save(any(Behavior.class))).thenAnswer(inv -> inv.getArgument(0));

        Behavior saved = behaviorService.logBehavior(ME, request(null));

        assertThat(saved.getPlaceName()).isNull();
        assertThat(saved.getLatitude()).isNull();
        assertThat(saved.getLongitude()).isNull();
        verify(locationRepository, never()).save(any());
    }

    @Test
    void logBehavior_withADuration_storesIt() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(behaviorRepository.save(any(Behavior.class))).thenAnswer(inv -> inv.getArgument(0));

        BehaviorRequest request = request(null);
        request.setDurationSeconds(5025);

        assertThat(behaviorService.logBehavior(ME, request).getDurationSeconds()).isEqualTo(5025);
    }

    @Test
    void logBehavior_withoutADuration_leavesItNull() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(behaviorRepository.save(any(Behavior.class))).thenAnswer(inv -> inv.getArgument(0));

        assertThat(behaviorService.logBehavior(ME, request(null)).getDurationSeconds()).isNull();
    }

    @Test
    void logBehavior_acceptsAZeroAndAFullWeekButNothingOutsideThat() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(behaviorRepository.save(any(Behavior.class))).thenAnswer(inv -> inv.getArgument(0));

        BehaviorRequest zero = request(null);
        zero.setDurationSeconds(0);
        assertThat(behaviorService.logBehavior(ME, zero).getDurationSeconds()).isZero();

        BehaviorRequest week = request(null);
        week.setDurationSeconds(BehaviorService.MAX_DURATION_SECONDS);
        assertThat(behaviorService.logBehavior(ME, week).getDurationSeconds())
            .isEqualTo(BehaviorService.MAX_DURATION_SECONDS);
    }

    @Test
    void logBehavior_refusesANegativeOrRunawayDurationAndSavesNothing() {
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));

        BehaviorRequest negative = request(null);
        negative.setDurationSeconds(-1);
        assertThatThrownBy(() -> behaviorService.logBehavior(ME, negative))
            .isInstanceOf(IllegalArgumentException.class);

        BehaviorRequest runaway = request(null);
        runaway.setDurationSeconds(BehaviorService.MAX_DURATION_SECONDS + 1);
        assertThatThrownBy(() -> behaviorService.logBehavior(ME, runaway))
            .isInstanceOf(IllegalArgumentException.class);

        verify(behaviorRepository, never()).save(any());
    }

    @Test
    void serializedBehavior_neverIncludesOwnerDetails() throws Exception {
        Behavior behavior = new Behavior();
        behavior.setUser(me);
        behavior.setGoal(goal(10L, me));
        behavior.setNote("Ran 3 miles");
        behavior.setLogDate(LocalDate.of(2026, 9, 14));

        String json = new ObjectMapper().findAndRegisterModules().writeValueAsString(behavior);

        assertThat(json)
            .contains("\"title\":\"Run\"")
            .doesNotContain(ME)
            .doesNotContain("\"user\"");
    }
}
