package io.mateu.explorer.examples.components.recordmerge;

import io.mateu.uidl.data.MergeField;
import io.mateu.uidl.data.MergeRecord;
import io.mateu.uidl.data.RecordMerge;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** Compare the spelling of a name in two records. */
public class DeclaredArtistNames implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return RecordMerge.builder()
        .title("Check artist names")
        .records(List.of(new MergeRecord("a", "Catalogue"), new MergeRecord("b", "Archive")))
        .fields(List.of(MergeField.of("name", "Name", "Vincent van Gogh", "Vincent Van Gogh")))
        .build();
  }
}
