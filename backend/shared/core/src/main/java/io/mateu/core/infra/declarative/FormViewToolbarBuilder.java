package io.mateu.core.infra.declarative;

import static io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor.getLabel;
import static io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonColor;
import io.mateu.uidl.data.ButtonSize;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.fluent.UserTrigger;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.VisibilitySupplier;
import java.util.ArrayList;
import java.util.List;

public final class FormViewToolbarBuilder {

  public static List<UserTrigger> createToolbar(Object instance, HttpRequest httpRequest) {
    return createToolbar("", instance, httpRequest);
  }

  public static List<UserTrigger> createToolbar(
      String prefix, Object instance, HttpRequest httpRequest) {
    var toolbar = new ArrayList<UserTrigger>();
    getAllMethods(instance.getClass()).stream()
        .filter(method -> MetaAnnotations.isPresent(method, Toolbar.class))
        .filter(
            method ->
                !MetaAnnotations.isPresent(method, Hidden.class)
                    || !MetaAnnotations.find(method, Hidden.class).value().isEmpty())
        .filter(
            method ->
                !(instance instanceof VisibilitySupplier vs)
                    || !vs.isHidden(method.getName(), httpRequest))
        .filter(method -> io.mateu.core.domain.Authorizer.isVisible(method, httpRequest))
        .forEach(
            method -> {
              var action = MetaAnnotations.find(method, Action.class);
              var shortcut =
                  action != null && !action.shortcut().isEmpty() ? action.shortcut() : null;
              var ann = MetaAnnotations.find(method, Toolbar.class);
              var buttonStyle = ann.buttonStyle() != ButtonStyle.none ? ann.buttonStyle() : null;
              var buttonColor = ann.buttonColor() != ButtonColor.none ? ann.buttonColor() : null;
              var buttonSize = ann.buttonSize() != ButtonSize.none ? ann.buttonSize() : null;
              toolbar.add(
                  Button.builder()
                      .label(getLabel(method))
                      .actionId(prefix + method.getName())
                      .shortcut(shortcut)
                      .buttonStyle(buttonStyle)
                      .color(buttonColor)
                      .size(buttonSize)
                      .build());
            });
    return toolbar;
  }

  public static List<UserTrigger> createButtons(Object instance, HttpRequest httpRequest) {
    return createButtons("", instance, httpRequest);
  }

  public static List<UserTrigger> createButtons(
      String prefix, Object instance, HttpRequest httpRequest) {
    var buttons = new ArrayList<UserTrigger>();
    getAllMethods(instance.getClass()).stream()
        .filter(method -> MetaAnnotations.isPresent(method, io.mateu.uidl.annotations.Button.class))
        // a bulk-bar button (@Button(forGrid)) is drawn above its grid, never in the button row
        .filter(
            method ->
                MetaAnnotations.find(method, io.mateu.uidl.annotations.Button.class)
                    .forGrid()
                    .isBlank())
        .filter(
            method ->
                !MetaAnnotations.isPresent(method, Hidden.class)
                    || !MetaAnnotations.find(method, Hidden.class).value().isEmpty())
        .filter(
            method ->
                !(instance instanceof VisibilitySupplier vs)
                    || !vs.isHidden(method.getName(), httpRequest))
        .filter(method -> io.mateu.core.domain.Authorizer.isVisible(method, httpRequest))
        .forEach(
            method -> {
              var action = MetaAnnotations.find(method, Action.class);
              var shortcut =
                  action != null && !action.shortcut().isEmpty() ? action.shortcut() : null;
              var ann = MetaAnnotations.find(method, io.mateu.uidl.annotations.Button.class);
              var buttonStyle = ann.buttonStyle() != ButtonStyle.none ? ann.buttonStyle() : null;
              var buttonColor = ann.buttonColor() != ButtonColor.none ? ann.buttonColor() : null;
              var buttonSize = ann.buttonSize() != ButtonSize.none ? ann.buttonSize() : null;
              buttons.add(
                  Button.builder()
                      .label(getLabel(method))
                      .actionId(prefix + method.getName())
                      .shortcut(shortcut)
                      .buttonStyle(buttonStyle)
                      .color(buttonColor)
                      .size(buttonSize)
                      .build());
            });
    return buttons;
  }

  private FormViewToolbarBuilder() {}
}
