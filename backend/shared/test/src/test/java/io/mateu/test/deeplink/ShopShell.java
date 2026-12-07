package io.mateu.test.deeplink;

import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;

/** A root app shell whose menu holds a navigable listing that is not a {@code @UI} of its own. */
@UI("")
@Title("Shop")
public class ShopShell {

  @Menu ShopOrders orders;

  /** The orders listing, reached through the shell's menu. */
  @Title("Orders")
  public static class ShopOrders extends OrdersUi {}
}
