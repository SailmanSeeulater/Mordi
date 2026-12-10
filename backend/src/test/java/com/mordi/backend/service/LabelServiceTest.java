package com.mordi.backend.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mordi.backend.dto.LabelRequest;
import com.mordi.backend.exception.LabelNotFoundException;
import com.mordi.backend.model.Label;
import com.mordi.backend.model.User;
import com.mordi.backend.repository.LabelRepository;
import com.mordi.backend.repository.UserRepository;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.dao.DataIntegrityViolationException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class LabelServiceTest {

    private static final String ME = "me@mordi.com";

    @Mock private LabelRepository labelRepository;
    @Mock private UserRepository userRepository;

    private LabelService labelService;
    private User me;

    @BeforeEach
    void setUp() {
        labelService = new LabelService(labelRepository, userRepository);
        me = new User();
        me.setId(1L);
        me.setEmail(ME);
        when(userRepository.findByEmail(ME)).thenReturn(Optional.of(me));
        when(labelRepository.saveAndFlush(any(Label.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private static LabelRequest request(String name, String color) {
        LabelRequest request = new LabelRequest();
        request.setName(name);
        request.setColor(color);
        return request;
    }

    private Label existing(Long id, String name, String color) {
        Label label = new Label();
        label.setId(id);
        label.setUser(me);
        label.setName(name);
        label.setColor(color);
        label.setCreatedAt(LocalDateTime.of(2026, 12, 1, 9, 0));
        when(labelRepository.findByIdAndUser(id, me)).thenReturn(Optional.of(label));
        return label;
    }

    @Nested
    class Creating {

        @Test
        void trimsTheNameAndLowercasesTheColour() {
            Label made = labelService.createLabel(ME, request("  Work ", " Blue "));

            assertThat(made.getName()).isEqualTo("Work");
            assertThat(made.getColor()).isEqualTo("blue");
            assertThat(made.getUser()).isSameAs(me);
        }

        @Test
        void takesEveryOneOfTheNineColours() {
            assertThat(LabelService.COLORS)
                .containsExactly("red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "gray");
            for (String color : LabelService.COLORS) {
                assertThat(labelService.createLabel(ME, request("Work", color)).getColor()).isEqualTo(color);
            }
        }

        @Test
        void refusesAMissingOrBlankName() {
            for (String name : new String[] {null, "", "   "}) {
                assertThatThrownBy(() -> labelService.createLabel(ME, request(name, "blue")))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessage("A label needs a name");
            }
            verify(labelRepository, never()).saveAndFlush(any());
        }

        @Test
        void takesTwentyFourCharactersAndRefusesTwentyFive() {
            assertThat(labelService.createLabel(ME, request("x".repeat(24), "blue")).getName()).hasSize(24);
            // Spaces around it are not part of the name.
            assertThat(labelService.createLabel(ME, request(" " + "x".repeat(24) + " ", "blue")).getName()).hasSize(24);

            assertThatThrownBy(() -> labelService.createLabel(ME, request("x".repeat(25), "blue")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Keep the name to 24 characters");
        }

        @Test
        void countsACharacterOutsideTheBasicPlaneOnceAsTheColumnDoes() {
            // Each of these is two UTF-16 units and one character.
            String faces = "😀".repeat(24);

            assertThat(labelService.createLabel(ME, request(faces, "blue")).getName()).isEqualTo(faces);
            assertThatThrownBy(() -> labelService.createLabel(ME, request(faces + "😀", "blue")))
                .isInstanceOf(IllegalArgumentException.class);
        }

        @Test
        void refusesAColourThatIsNotOneOfTheNine() {
            for (String color : new String[] {null, "", "grey", "#4A7FD6", "accent"}) {
                assertThatThrownBy(() -> labelService.createLabel(ME, request("Work", color)))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessage("A label's colour is red, orange, yellow, green, teal, blue, purple, pink or gray");
            }
            verify(labelRepository, never()).saveAndFlush(any());
        }

        @Test
        void refusesANameThePersonAlreadyHasWhateverItsCase() {
            when(labelRepository.existsByUserAndNameIgnoreCase(me, "WORK")).thenReturn(true);

            assertThatThrownBy(() -> labelService.createLabel(ME, request("WORK", "red")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("You already have a label called WORK");
            verify(labelRepository, never()).saveAndFlush(any());
        }

        @Test
        void aNameTakenBetweenTheCheckAndTheSaveGetsTheSameAnswer() {
            when(labelRepository.saveAndFlush(any(Label.class)))
                .thenThrow(new DataIntegrityViolationException("uq_labels_user_name"));

            assertThatThrownBy(() -> labelService.createLabel(ME, request("Work", "red")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("You already have a label called Work");
        }

        @Test
        void stopsAtThirty() {
            when(labelRepository.countByUser(me)).thenReturn(29L);
            assertThat(labelService.createLabel(ME, request("Thirtieth", "red"))).isNotNull();

            when(labelRepository.countByUser(me)).thenReturn(30L);
            assertThatThrownBy(() -> labelService.createLabel(ME, request("One more", "red")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("You can have up to 30 labels. Delete one to add another.");
        }
    }

    @Nested
    class Changing {

        @Test
        void aMissingFieldIsLeftAlone() {
            Label work = existing(12L, "Work", "blue");

            labelService.updateLabel(ME, 12L, request("Job", null));
            assertThat(work.getName()).isEqualTo("Job");
            assertThat(work.getColor()).isEqualTo("blue");

            labelService.updateLabel(ME, 12L, request(null, "TEAL"));
            assertThat(work.getName()).isEqualTo("Job");
            assertThat(work.getColor()).isEqualTo("teal");
        }

        @Test
        void aLabelCanChangeTheCaseOfItsOwnName() {
            Label work = existing(12L, "work", "blue");
            when(labelRepository.existsByUserAndNameIgnoreCase(me, "Work")).thenReturn(true);
            when(labelRepository.existsByUserAndNameIgnoreCaseAndIdNot(me, "Work", 12L)).thenReturn(false);

            labelService.updateLabel(ME, 12L, request("Work", null));

            assertThat(work.getName()).isEqualTo("Work");
        }

        @Test
        void refusesAnotherLabelsNameABadNameOrABadColourAndKeepsWhatWasThere() {
            Label work = existing(12L, "Work", "blue");
            when(labelRepository.existsByUserAndNameIgnoreCaseAndIdNot(me, "home", 12L)).thenReturn(true);

            assertThatThrownBy(() -> labelService.updateLabel(ME, 12L, request("home", null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("You already have a label called home");
            assertThatThrownBy(() -> labelService.updateLabel(ME, 12L, request("  ", null)))
                .isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> labelService.updateLabel(ME, 12L, request(null, "mauve")))
                .isInstanceOf(IllegalArgumentException.class);

            assertThat(work.getName()).isEqualTo("Work");
            assertThat(work.getColor()).isEqualTo("blue");
            verify(labelRepository, never()).saveAndFlush(any());
        }
    }

    @Nested
    class Ownership {

        @Test
        void someoneElsesLabelAndAMissingOneAreBothNotFound() {
            // The lookup is by id and owner together, so another person's
            // label comes back empty exactly as a missing one does.
            when(labelRepository.findByIdAndUser(99L, me)).thenReturn(Optional.empty());

            assertThatThrownBy(() -> labelService.updateLabel(ME, 99L, request("Mine now", null)))
                .isInstanceOf(LabelNotFoundException.class)
                .hasMessage("Label not found");
            assertThatThrownBy(() -> labelService.deleteLabel(ME, 99L))
                .isInstanceOf(LabelNotFoundException.class);
            assertThatThrownBy(() -> labelService.owned(me, 99L))
                .isInstanceOf(LabelNotFoundException.class);
            verify(labelRepository, never()).deleteLabelById(any());
        }

        @Test
        void deletingOwnLabelDeletesIt() {
            Label work = existing(12L, "Work", "blue");

            labelService.deleteLabel(ME, 12L);

            verify(labelRepository).deleteLabelById(work.getId());
        }

        @Test
        void theListIsTheRepositorysOrder() {
            List<Label> stored = List.of(existing(2L, "errands", "red"), existing(1L, "Work", "blue"));
            when(labelRepository.findList(me)).thenReturn(stored);

            assertThat(labelService.getLabels(ME)).isSameAs(stored);
        }
    }

    @Test
    void aLabelIsSentAsItsIdNameAndColourAndNothingElse() throws Exception {
        Label work = existing(12L, "Work", "blue");

        assertThat(new ObjectMapper().readTree(new ObjectMapper().findAndRegisterModules().writeValueAsString(work)))
            .isEqualTo(new ObjectMapper().readTree("{\"id\":12,\"name\":\"Work\",\"color\":\"blue\"}"));
    }
}
