package io.mateu.explorer.examples.components.orgchart;

import io.mateu.uidl.data.OrgChart;
import io.mateu.uidl.data.OrgNode;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** The director is the root and the curator reports to her. */
public class DeclaredMuseumStaff implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return OrgChart.builder()
        .root(OrgNode.builder().id("1").title("Ada").subtitle("Director")
            .children(List.of(OrgNode.builder().id("2").title("Sam").subtitle("Curator").build()))
            .build())
        .build();
  }
}
