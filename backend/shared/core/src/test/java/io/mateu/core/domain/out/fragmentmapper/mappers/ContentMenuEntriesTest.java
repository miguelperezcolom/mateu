package io.mateu.core.domain.out.fragmentmapper.mappers;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.dtos.DirectoryDto;
import io.mateu.dtos.MenuOptionDto;
import io.mateu.uidl.data.Directory;
import io.mateu.uidl.data.RouteLink;
import io.mateu.uidl.interfaces.Actionable;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * The entries of a menu a page carries in its content (Directory, MenuBar, ContextMenu): a {@code
 * hidden} RouteLink was sent as {@code visible: true}, and its {@code description} and {@code icon}
 * were dropped.
 */
class ContentMenuEntriesTest {

  private static List<MenuOptionDto> directoryMenu(Actionable... entries) {
    var directory = Directory.builder().menu(List.of(entries)).build();
    return ((DirectoryDto)
            DirectoryMapper.mapDirectoryToDto(directory, null, null, null, null, null).metadata())
        .menu();
  }

  @Test
  void aHiddenEntryIsLeftOut() {
    var menu =
        directoryMenu(
            RouteLink.builder().route("/orders").label("Orders").build(),
            RouteLink.builder().route("/secret").label("Secret").hidden(true).build());

    assertThat(menu).extracting(MenuOptionDto::label).containsExactly("Orders");
    assertThat(menu.get(0).visible()).isTrue();
  }

  @Test
  void descriptionAndIconTravel() {
    var menu =
        directoryMenu(
            RouteLink.builder()
                .route("/orders")
                .label("Orders")
                .description("Every order, newest first")
                .icon("vaadin:cart")
                .build());

    assertThat(menu.get(0).description()).isEqualTo("Every order, newest first");
    assertThat(menu.get(0).icon()).isEqualTo("vaadin:cart");
  }

  @Test
  void blankDescriptionAndIconAreAbsent() {
    var menu = directoryMenu(new RouteLink("/orders", "Orders"));

    assertThat(menu.get(0).description()).isNull();
    assertThat(menu.get(0).icon()).isNull();
  }
}
