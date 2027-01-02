package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.out.fragmentmapper.ComponentToFragmentDtoMapper.mapComponentToDto;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.CodeDto;
import io.mateu.dtos.CodeNoteDto;
import io.mateu.uidl.data.Code;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

public class CodeMapper {

  public static ClientSideComponentDto mapCodeToDto(
      Code code,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    return new ClientSideComponentDto(
        CodeDto.builder()
            .code(code.code() != null ? code.code() : "")
            .language(code.language())
            .fileName(code.fileName())
            .before(code.before())
            .lineNumbers(code.lineNumbers())
            .firstLine(code.firstLine() > 1 ? code.firstLine() : null)
            .wrapLines(code.wrapLines())
            .lineActionId(code.lineActionId())
            .sideBySide(code.sideBySide())
            .notes(
                code.notes() == null || code.notes().isEmpty()
                    ? null
                    : code.notes().stream()
                        .map(
                            note ->
                                CodeNoteDto.builder()
                                    .line(note.line())
                                    .endLine(
                                        note.endLine() > 0 && note.endLine() != note.line()
                                            ? note.endLine()
                                            : null)
                                    .side(note.side())
                                    .content(
                                        note.content() == null
                                            ? null
                                            : mapComponentToDto(
                                                null,
                                                note.content(),
                                                baseUrl,
                                                route,
                                                consumedRoute,
                                                initiatorComponentId,
                                                httpRequest))
                                    .build())
                        .toList())
            .build(),
        WireIds.idOf(code, code.id()),
        List.of(),
        code.style(),
        code.cssClasses(),
        null);
  }
}
