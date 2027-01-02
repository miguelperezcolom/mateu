package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/**
 * Something about some lines of a {@link Code}, drawn under the last one of them: a {@link
 * CommentThread}, a form with its buttons, any component. The lines are marked.
 *
 * @param line the line, as the code numbers it (from {@code firstLine}). One that is not there: the
 *     note goes at the end of the code
 * @param endLine the last line, for a note about several; 0: {@code line}
 * @param side in a difference, which text the lines are of: {@code before} or {@code after}. None:
 *     {@code after}, and side by side the note takes the two columns
 * @param content what is drawn; null: the lines are only marked
 */
@Builder
@Experimental("code viewer (since 3.13)")
public record CodeNote(int line, int endLine, String side, Component content) {}
