package com.example.uis.basic;

import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;

/** A page that embeds the orders of owner 7, and only those. */
@UI("/embeddingowner")
@Title("Owner")
public class EmbeddingOwner {

  public String name = "Seven";

  public EmbeddedOrders orders = EmbeddedOrders.of("7");
}
