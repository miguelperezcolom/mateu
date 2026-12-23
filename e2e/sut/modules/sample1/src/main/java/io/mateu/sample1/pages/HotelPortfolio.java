package io.mateu.sample1.pages;

import io.mateu.core.infra.declarative.orchestrators.collectiondetail.CollectionDetail;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/**
 * The {@link CollectionDetail} archetype over a HIERARCHICAL dataset: regions › countries › hotels,
 * drawn by the listing's tree layout. Regions and countries are groups (they expand and collapse);
 * a hotel opens its detail on the right.
 */
@UI("/arch/collection-detail-tree")
@Title("Hotel portfolio")
public class HotelPortfolio extends CollectionDetail<HotelPortfolio.Node> {

  public record Node(String id, String name, String info, List<Node> children) {
    static Node hotel(String id, String name, String info) {
      return new Node(id, name, info, List.of());
    }

    static Node group(String id, String name, Node... children) {
      return new Node(id, name, null, List.of(children));
    }
  }

  private static final List<Node> PORTFOLIO =
      List.of(
          Node.group(
              "europe",
              "Europe",
              Node.group(
                  "spain",
                  "Spain",
                  Node.hotel("palma", "Mirador Palace Palmeras", "Palma · 350 rooms"),
                  Node.hotel("madrid", "Mirador Plaza España", "Madrid · 585 rooms")),
              Node.group(
                  "germany", "Germany", Node.hotel("berlin", "Mirador Plaza Berlin", "Berlin · 357 rooms"))),
          Node.group(
              "americas",
              "Americas",
              Node.group(
                  "mexico", "Mexico", Node.hotel("cancun", "Mirador Cancún", "Cancún · 569 rooms"))));

  @Override
  protected List<Node> rows(String searchText, HttpRequest httpRequest) {
    return PORTFOLIO;
  }

  @Override
  protected List<Node> childrenOf(Node node) {
    return node.children();
  }

  @Override
  protected boolean selectable(Node node) {
    return node.children().isEmpty();
  }

  @Override
  protected String idOf(Node node) {
    return node.id();
  }

  @Override
  protected String titleOf(Node node) {
    return node.name();
  }

  @Override
  protected String captionOf(Node node) {
    return node.info();
  }

  @Override
  protected Component detail(Node node, HttpRequest httpRequest) {
    return Card.builder()
        .title(Text.builder().text(node.name()).build())
        .content(
            VerticalLayout.builder()
                .content(List.of(Text.builder().text("Hotel: " + node.info()).build()))
                .build())
        .style("flex: 1;")
        .build();
  }
}
