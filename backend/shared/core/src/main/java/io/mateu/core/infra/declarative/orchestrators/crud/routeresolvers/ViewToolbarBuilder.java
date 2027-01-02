package io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers;

import io.mateu.core.domain.out.componentmapper.RecordToolbar;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.NotEditable;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.fluent.UserTrigger;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.ModelSupplier;
import io.mateu.uidl.interfaces.ToolbarSupplier;
import io.mateu.uidl.interfaces.VisibilitySupplier;
import java.util.ArrayList;
import java.util.List;

final class ViewToolbarBuilder {

  static List<UserTrigger> createViewToolbar(
      Object item, Crud orchestrator, HttpRequest httpRequest) {
    // One builder for a record's toolbar, opened from a listing or routed on its own: order,
    // groups, submenus and the enablement of hierarchical actions are the page's. Its buttons
    // bubble to the crud (action-on-view-…), which runs them on the record.
    // @ViewToolbarButton says WHICH toolbar; an @Toolbar on the same method says how it looks —
    // the same composition the listing toolbar uses (see ToolbarButtons).
    var toolbar =
        new ArrayList<UserTrigger>(
            RecordToolbar.of(
                List.of(
                    new RecordToolbar.Source(
                        orchestrator.behaviourSource(),
                        ViewToolbarButton.class,
                        method -> RecordToolbarActions.PREFIX + method.getName()),
                    new RecordToolbar.Source(
                        item instanceof ToolbarSupplier ? null : item,
                        Toolbar.class,
                        RecordToolbarActions::actionId)),
                httpRequest));
    if (item instanceof ToolbarSupplier) {
      toolbar.addAll(RecordToolbarActions.supplied(item, httpRequest));
    }
    if (!orchestrator.split()) {
      toolbar.add(
          new Button(
              io.mateu.core.infra.declarative.BuiltInTexts.translate(
                  orchestrator.backToListLabel(), httpRequest),
              "cancel-view"));
    }
    // No "Add another" here: the view of an EXISTING record is not the place to start another one
    // (the listing's New is). It belongs to the create flow — the toast a successful create answers
    // with offers it (PersistActionHandler). Only what the crud can do: a listing that is only
    // Navigable has no editor, and offering it led to a route nothing serves.
    if (!viewReadOnly(item, orchestrator)
        && orchestrator.canEdit()
        && !hiddenByEntity(item, "edit", httpRequest)) {
      toolbar.add(
          new Button(
              io.mateu.core.infra.declarative.BuiltInTexts.translate(
                  orchestrator.editLabel(), httpRequest),
              "edit"));
    }
    return toolbar;
  }

  /**
   * Lets the viewed entity hide a built-in view action ({@code "new"} / {@code "edit"}) per
   * instance state by implementing {@link VisibilitySupplier} — same mechanism already used for its
   * {@link Toolbar} buttons.
   */
  private static boolean hiddenByEntity(Object entity, String action, HttpRequest httpRequest) {
    return entity instanceof VisibilitySupplier vs && vs.isHidden(action, httpRequest);
  }

  private static boolean viewReadOnly(Object item, Crud orchestrator) {
    if (orchestrator.readOnly()) return true;
    if (MetaAnnotations.isPresent(orchestrator.getClass(), NotEditable.class)) return true;
    if (MetaAnnotations.isPresent(
        orchestrator.viewClass(), io.mateu.uidl.annotations.ReadOnly.class)) return true;
    if (item != null
        && MetaAnnotations.isPresent(item.getClass(), io.mateu.uidl.annotations.ReadOnly.class))
      return true;
    if (item instanceof ModelSupplier modelSupplier) {
      return MetaAnnotations.isPresent(
          modelSupplier.model().getClass(), io.mateu.uidl.annotations.ReadOnly.class);
    }
    return false;
  }

  private ViewToolbarBuilder() {}
}
