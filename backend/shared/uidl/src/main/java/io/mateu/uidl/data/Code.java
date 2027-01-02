package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.fluent.Component;
import java.util.List;
import lombok.Builder;

/**
 * A piece of code as it is written: monospaced, with its spaces, in colour, with a Copy button. A
 * {@code ${…}} in it is code, never a template.
 *
 * <p>With {@code before} it shows what changed from that text to {@code code}: lines added and
 * removed, and the long runs that stay the same folded.
 *
 * <p>With {@code notes} it holds components under its lines: a discussion, a form to write a
 * comment.
 *
 * @param code the text
 * @param language what it is written in ({@code java}, {@code json}, {@code yaml}, {@code bash}…);
 *     none: what the extension of {@code fileName} says, or no colours
 * @param fileName shown over the code
 * @param before the text {@code code} replaces; null: the code alone
 * @param lineNumbers whether each line says its number
 * @param firstLine the number of the first line (0 reads as 1): a fragment keeps its place in the
 *     file
 * @param wrapLines long lines go on below instead of scrolling
 * @param lineActionId when set, each line's number is a button that runs this action with {@code
 *     parameters._line} and {@code _endLine}, the same line; with Shift, the range from the last
 *     line picked. In a difference {@code _side} too: {@code before} or {@code after}
 * @param sideBySide the two texts of a difference in two columns, when the component is wide enough
 *     for them; otherwise together
 * @param notes what is drawn under some lines
 */
@Builder
@Experimental("code viewer (since 3.13)")
public record Code(
    String id,
    String code,
    String language,
    String fileName,
    String before,
    boolean lineNumbers,
    int firstLine,
    boolean wrapLines,
    String lineActionId,
    boolean sideBySide,
    List<CodeNote> notes,
    String style,
    String cssClasses)
    implements Component {}
