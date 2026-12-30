package io.mateu.explorer;

import io.mateu.explorer.catalog.ConformanceCases;
import io.mateu.uidl.data.Anchor;
import io.mateu.uidl.data.FormLayout;
import io.mateu.uidl.data.Markdown;
import io.mateu.uidl.data.Tab;
import io.mateu.uidl.data.TabLayout;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.Form;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

/**
 * One conformance case ({@code /conformance/<case>}): two of its sources side by side, and the
 * request and the answer under them. Nothing here is sent to a server.
 */
public class ConformancePage implements ComponentTreeSupplier {

  static final String ROUTE = "/conformance";

  /** From the path. */
  String id;

  @Override
  public String style() {
    return "max-width: 1400px; margin: auto;";
  }

  @Override
  public Component component(HttpRequest httpRequest) {
    var found = ConformanceCases.find(id).orElse(null);
    if (found == null) {
      return Form.builder()
          .title("No such case")
          .contentItem(new Text("There is no conformance case called '" + EntryPage.literal(id) + "'."))
          .build();
    }
    var keys = new ArrayList<>(ConformanceCases.LANGUAGES.keySet());
    keys.retainAll(found.sources());
    if (keys.isEmpty()) {
      keys.addAll(found.sources());
    }
    var content = new ArrayList<Component>();
    content.add(new Anchor("All the cases", ROUTE));
    content.add(new Markdown(found.description(), null, null));
    content.add(
        keys.size() == 1
            ? sources("first", keys, keys.get(0))
            : FormLayout.builder()
                .maxColumns(2)
                .content(
                    List.of(
                        sources("first", keys, keys.get(0)),
                        sources("second", keys, keys.contains("ts") ? "ts" : keys.get(1))))
                .style("width: 100%;")
                .build());
    content.add(sources("answer", Stream.of("expected", "request").toList(), "expected"));
    return Form.builder()
        .title(EntryPage.literal(found.id()))
        .overline("Conformance")
        .subtitle(
            found.sharedYaml()
                ? "The same YAML in every server"
                : "Excerpts of each server's tests: they may use helpers of the same file")
        .content(content)
        .build();
  }

  private Component sources(String strip, List<String> keys, String open) {
    var tabs = new ArrayList<Tab>();
    for (var key : keys) {
      ConformanceCases.source(id, key)
          .ifPresent(
              source ->
                  tabs.add(
                      Tab.builder()
                          .label(EntryPage.literal(source.label()))
                          .content(CodeView.of(strip, id, key, source))
                          .active(key.equals(open))
                          .build()));
    }
    return TabLayout.builder().id(strip).tabs(tabs).style("width: 100%; min-width: 0;").build();
  }
}
