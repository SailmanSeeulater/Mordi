package com.mordi.backend.service;

import com.mordi.backend.dto.LabelRequest;
import com.mordi.backend.exception.LabelNotFoundException;
import com.mordi.backend.model.Label;
import com.mordi.backend.model.User;
import com.mordi.backend.repository.LabelRepository;
import com.mordi.backend.repository.UserRepository;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

/**
 * A person's labels: a name and a colour each, such as "Work" in blue, to
 * put on entries and to-dos. One label per item, or none.
 *
 * An item points at its label, so renaming or recolouring one shows on
 * everything that carries it. Deleting one takes it off those items, which
 * the database does (ON DELETE SET NULL); the items themselves stay.
 *
 * Labels are private. Whether a label is the caller's own is asked here and
 * nowhere else (see {@link #owned}), so a check missed in one service cannot
 * put someone else's label on an item.
 */
@Service
@RequiredArgsConstructor
public class LabelService {

    /** Enough to sort a life into; few enough to fit one picker. */
    public static final int MAX_LABELS = 30;

    /** Short enough to stay a tag beside a line of text on a phone. */
    public static final int MAX_NAME = 24;

    /**
     * The colours, as they're stored and sent. The apps hold the values
     * (the Mac app and the web app share one table), so a key here is a
     * name, not a hex.
     */
    public static final List<String> COLORS =
        List.of("red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "gray");

    private final LabelRepository labelRepository;
    private final UserRepository userRepository;

    public List<Label> getLabels(String email) {
        return labelRepository.findList(findUser(email));
    }

    public Label createLabel(String email, LabelRequest request) {
        User user = findUser(email);
        String name = requireName(request.getName());
        String color = requireColor(request.getColor());

        if (labelRepository.countByUser(user) >= MAX_LABELS) {
            throw new IllegalArgumentException("You can have up to " + MAX_LABELS + " labels. Delete one to add another.");
        }
        if (labelRepository.existsByUserAndNameIgnoreCase(user, name)) {
            throw nameTaken(name);
        }

        Label label = new Label();
        label.setUser(user);
        label.setName(name);
        label.setColor(color);
        return save(label);
    }

    /** Renames it, recolours it, or both. A missing field is left alone. */
    public Label updateLabel(String email, Long labelId, LabelRequest request) {
        User user = findUser(email);
        Label label = owned(user, labelId);

        if (request.getName() != null) {
            String name = requireName(request.getName());
            // Leaving itself out, so "work" can become "Work".
            if (labelRepository.existsByUserAndNameIgnoreCaseAndIdNot(user, name, label.getId())) {
                throw nameTaken(name);
            }
            label.setName(name);
        }
        if (request.getColor() != null) {
            label.setColor(requireColor(request.getColor()));
        }
        return save(label);
    }

    /** Gone, and off every entry and to-do that carried it; they keep their text. */
    public void deleteLabel(String email, Long labelId) {
        labelRepository.deleteLabelById(owned(findUser(email), labelId).getId());
    }

    /**
     * One of the person's own labels. A label belonging to someone else is
     * reported exactly like one that does not exist, so ids from other
     * accounts cannot be probed, the same as a to-do that isn't theirs.
     */
    public Label owned(User user, Long labelId) {
        return labelRepository.findByIdAndUser(labelId, user).orElseThrow(LabelNotFoundException::new);
    }

    /**
     * Two requests for the same new name at once both pass the check above;
     * the unique index stops the second. It gets the answer the check would
     * have given, not the database's "conflicts with existing data".
     */
    private Label save(Label label) {
        try {
            return labelRepository.saveAndFlush(label);
        } catch (DataIntegrityViolationException e) {
            throw nameTaken(label.getName());
        }
    }

    /**
     * Trimmed, and 1 to MAX_NAME characters. Counted as the database counts
     * them (code points), so what passes here always fits the column.
     */
    private String requireName(String name) {
        String trimmed = name == null ? "" : name.trim();
        if (trimmed.isEmpty()) {
            throw new IllegalArgumentException("A label needs a name");
        }
        if (trimmed.codePointCount(0, trimmed.length()) > MAX_NAME) {
            throw new IllegalArgumentException("Keep the name to " + MAX_NAME + " characters");
        }
        return trimmed;
    }

    /** One of the nine, in lowercase, whatever case and spacing it arrived in. */
    private String requireColor(String color) {
        String key = color == null ? "" : color.trim().toLowerCase(Locale.ROOT);
        if (!COLORS.contains(key)) {
            throw new IllegalArgumentException("A label's colour is " + String.join(", ", COLORS.subList(0, COLORS.size() - 1))
                + " or " + COLORS.get(COLORS.size() - 1));
        }
        return key;
    }

    private static IllegalArgumentException nameTaken(String name) {
        return new IllegalArgumentException("You already have a label called " + name);
    }

    private User findUser(String email) {
        return userRepository
            .findByEmail(email)
            .orElseThrow(() -> new RuntimeException("User not found"));
    }
}
