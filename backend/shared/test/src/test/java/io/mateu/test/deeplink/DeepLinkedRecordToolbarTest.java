package io.mateu.test.deeplink;

import static org.junit.jupiter.api.Assertions.assertEquals;

import io.mateu.test.MateuTest;
import io.mateu.test.Screen;
import org.junit.jupiter.api.Test;

/**
 * A record page of a navigable listing runs its own toolbar actions whether it was opened from a
 * row of the listing or by its URL (a reload, a link, a URI another action answered) — the button
 * reaches the listing's crud in both cases, never the record class on its own.
 */
class DeepLinkedRecordToolbarTest {

  private static void addsTheNote(Screen screen) {
    assertEquals("Order", screen.title());
    screen.button("Add note").press();
    assertEquals("Note added to order 1001", screen.lastMessage().text());
    assertEquals("Order", screen.title());
    assertEquals("1001", String.valueOf(screen.field("id").value()));
  }

  @Test
  void aListingMountedOnItsOwnFromARow() {
    try (var mateu = MateuTest.of(OrdersUi.class)) {
      addsTheNote(mateu.open("/orders").listing().row("Acme").open());
    }
  }

  @Test
  void aListingMountedOnItsOwnByItsUrl() {
    try (var mateu = MateuTest.of(OrdersUi.class)) {
      addsTheNote(mateu.open("/orders/1001"));
    }
  }

  @Test
  void aListingInAShellsMenuFromARow() {
    try (var mateu = MateuTest.of(ShopShell.class)) {
      addsTheNote(mateu.open("/orders").listing().row("Acme").open());
    }
  }

  @Test
  void aListingInAShellsMenuByItsUrl() {
    try (var mateu = MateuTest.of(ShopShell.class)) {
      addsTheNote(mateu.open("/orders/1001"));
    }
  }
}
