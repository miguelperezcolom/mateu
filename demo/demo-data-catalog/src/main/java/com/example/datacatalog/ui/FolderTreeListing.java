package com.example.datacatalog.ui;

import com.example.datacatalog.Catalog;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.fluent.GridLayout;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import java.net.URI;
import java.util.List;
import java.util.Map;

/**
 * A folder tree, drawn by each renderer with its design system's own tree (SLDS {@code slds-tree},
 * Vaadin's tree grid, Redwood's oj tree, a native tree on mobile and in the IDE): a {@link
 * Listing} in {@link GridLayout#tree} whose rows carry their {@code children}. A click on a folder
 * opens it — {@link #view} answers the page of that folder, so every folder has its own URL.
 *
 * <p>One class serves the three trees: the route says which ({@code folder-trees/:tree}).
 */
@Title("Folders")
public class FolderTreeListing implements Listing<FolderTreeListing.Node>, Navigable<Object, String> {

  /** A folder and the folders inside it. */
  public record Node(@Hidden String id, String name, List<Node> children) {}

  /** The tree id → its root folder and the page a folder opens. */
  static final Map<String, String[]> TREES =
      Map.of(
          "data-extensions", new String[] {"root", "/data-extensions/in/"},
          "automations", new String[] {"auto-root", "/automations/in/"},
          "activities", new String[] {"act-root", "/activities/in/"});

  @Hidden String tree;

  String tree(HttpRequest httpRequest) {
    if (tree == null && httpRequest != null && httpRequest.runActionRq() != null) {
      var route = httpRequest.runActionRq().route();
      var marker = "folder-trees/";
      if (route != null && route.contains(marker)) {
        tree = route.substring(route.indexOf(marker) + marker.length()).split("[/?]")[0];
      }
    }
    return TREES.containsKey(tree) ? tree : "data-extensions";
  }

  @Override
  public GridLayout gridLayout() {
    return GridLayout.tree;
  }

  @Override
  public ListingData<Node> search(SearchRequest request, HttpRequest httpRequest) {
    return ListingData.from(List.of(node(TREES.get(tree(httpRequest))[0])));
  }

  private static Node node(String folderId) {
    var f = Catalog.folder(folderId).orElseThrow();
    return new Node(f.id(), f.name(), Catalog.children(folderId).stream().map(c -> node(c.id())).toList());
  }

  /** A folder opens its page. */
  @Override
  public Object view(String id, HttpRequest httpRequest) {
    return URI.create(TREES.get(tree(httpRequest))[1] + id);
  }
}
