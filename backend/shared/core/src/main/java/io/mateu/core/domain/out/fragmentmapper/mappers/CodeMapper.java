package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.CodeDto;
import io.mateu.uidl.data.Code;
import java.util.List;

public class CodeMapper {

  public static ClientSideComponentDto mapCodeToDto(Code code) {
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
            .build(),
        WireIds.idOf(code, code.id()),
        List.of(),
        code.style(),
        code.cssClasses(),
        null);
  }
}
