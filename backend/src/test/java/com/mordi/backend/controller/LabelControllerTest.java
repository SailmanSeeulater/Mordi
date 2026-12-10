package com.mordi.backend.controller;

import com.mordi.backend.dto.LabelChoice;
import com.mordi.backend.dto.LabelRequest;
import com.mordi.backend.exception.GlobalExceptionHandler;
import com.mordi.backend.exception.LabelNotFoundException;
import com.mordi.backend.model.Behavior;
import com.mordi.backend.model.Label;
import com.mordi.backend.model.Todo;
import com.mordi.backend.service.BehaviorService;
import com.mordi.backend.service.LabelService;
import com.mordi.backend.service.TodoService;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * What the label requests answer with: the same codes the to-do ones do (200
 * with the row for a create or a change, 204 for a delete), and 404 for a
 * label that isn't the caller's.
 */
class LabelControllerTest {

    private static final String ME = "me@mordi.com";

    private final LabelService labels = mock(LabelService.class);
    private final LabelController controller = new LabelController(labels);

    private static Label work() {
        Label label = new Label();
        label.setId(12L);
        label.setName("Work");
        label.setColor("blue");
        return label;
    }

    @Test
    void listingCreatingAndChangingAnswer200WithTheLabel() {
        Label work = work();
        LabelRequest request = new LabelRequest();
        when(labels.getLabels(ME)).thenReturn(List.of(work));
        when(labels.createLabel(ME, request)).thenReturn(work);
        when(labels.updateLabel(ME, 12L, request)).thenReturn(work);

        assertThat(controller.getLabels(ME).getBody()).containsExactly(work);
        ResponseEntity<Label> created = controller.createLabel(ME, request);
        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(created.getBody()).isSameAs(work);
        assertThat(controller.updateLabel(ME, 12L, request).getBody()).isSameAs(work);
    }

    @Test
    void deletingAnswers204WithNoBody() {
        ResponseEntity<Void> response = controller.deleteLabel(ME, 12L);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(response.getBody()).isNull();
        verify(labels).deleteLabel(ME, 12L);
    }

    @Test
    void puttingALabelOnAnEntryOrAToDoAnswersWithTheItem() {
        BehaviorService behaviors = mock(BehaviorService.class);
        TodoService todos = mock(TodoService.class);
        LabelChoice choice = new LabelChoice(12L);
        Behavior entry = new Behavior();
        Todo todo = new Todo();
        when(behaviors.setLabel(ME, 5L, choice)).thenReturn(entry);
        when(todos.setLabel(ME, 7L, choice)).thenReturn(todo);

        ResponseEntity<Behavior> labelledEntry = new BehaviorController(behaviors).setLabel(ME, 5L, choice);
        ResponseEntity<Todo> labelledTodo = new TodoController(todos).setLabel(ME, 7L, choice);

        assertThat(labelledEntry.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(labelledEntry.getBody()).isSameAs(entry);
        assertThat(labelledTodo.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(labelledTodo.getBody()).isSameAs(todo);
    }

    @Test
    void aLabelThatIsNotTheCallersIs404AndABrokenRuleIs400WithItsMessage() {
        GlobalExceptionHandler handler = new GlobalExceptionHandler();

        ResponseEntity<Map<String, Object>> notFound = handler.handleLabelNotFound(new LabelNotFoundException());
        assertThat(notFound.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(notFound.getBody()).containsEntry("error", "Label not found");

        ResponseEntity<Map<String, Object>> refused =
            handler.handleIllegalArgument(new IllegalArgumentException("A label needs a name"));
        assertThat(refused.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(refused.getBody()).containsEntry("error", "A label needs a name");
    }
}
