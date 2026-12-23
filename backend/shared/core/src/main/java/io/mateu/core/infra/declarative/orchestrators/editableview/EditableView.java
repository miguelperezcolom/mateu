package io.mateu.core.infra.declarative.orchestrators.editableview;

import static io.mateu.core.domain.out.componentmapper.PageFormBuilder.getView;
import static io.mateu.core.domain.out.componentmapper.ReflectionPageMapper.getTitle;
import static io.mateu.core.infra.declarative.FormViewModel.createBadges;
import static io.mateu.core.infra.declarative.FormViewModel.createKpis;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.domain.out.componentmapper.DeclaredPageMetadata;
import io.mateu.core.infra.declarative.orchestrators.DetailContent;
import io.mateu.core.infra.declarative.orchestrators.MultiView;
import io.mateu.core.infra.declarative.orchestrators.OrchestrationResult;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.NotificationVariant;
import io.mateu.uidl.data.State;
import io.mateu.uidl.data.UICommand;
import io.mateu.uidl.fluent.Action;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.PageView;
import io.mateu.uidl.fluent.UserTrigger;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.List;

public abstract class EditableView<V, E> extends MultiView {

  @Override
  protected OrchestrationResult resolveInternalRoute(String route, HttpRequest httpRequest) {
    if (participatesInHostSave(httpRequest) && !readOnly()) {
      // an island taking part in its host's save (design A2): always its editor, without Save /
      // Cancel — the host's Save posts its state and saves it (HostSaveIslands)
      var editor =
          io.mateu.core.infra.security.PageScope.fromServer(editor(httpRequest), httpRequest);
      httpRequest.setAttribute("edit", true);
      return new OrchestrationResult(
          "edit", editor, buildEditorComponent(editor, httpRequest, false));
    }
    if (route.endsWith("/edit")) {
      checkEditable();
      var editor =
          io.mateu.core.infra.security.PageScope.fromServer(editor(httpRequest), httpRequest);
      httpRequest.setAttribute("edit", true);
      return new OrchestrationResult("edit", editor, buildEditorComponent(editor, httpRequest));
    }
    var view = io.mateu.core.infra.security.PageScope.fromServer(view(httpRequest), httpRequest);
    httpRequest.setAttribute("view", true);
    return new OrchestrationResult("view", view, buildViewComponent(view, httpRequest));
  }

  @Override
  public Object handleAction(String actionId, HttpRequest httpRequest) {
    return switch (actionId) {
      case "edit" -> {
        checkEditable();
        yield navigate("/edit", httpRequest, null);
      }
      case "save" -> {
        checkEditable();
        // editable: a repeated Idempotency-Key may now answer from memory
        io.mateu.core.infra.security.stepup.StepUpGate.checkClass(getClass(), httpRequest);
        io.mateu.core.infra.idempotency.IdempotencyKeys.checkpoint(httpRequest);
        save(httpRequest);
        yield navigate(
            "/view",
            httpRequest,
            Message.builder()
                .variant(NotificationVariant.success)
                .text("Saved successfully")
                .build());
      }
      case "cancel-edit" -> navigate("/view", httpRequest, null);
      default -> throw new UnsupportedOperationException(actionId + " not supported");
    };
  }

  private List<Object> navigate(String route, HttpRequest httpRequest, Message message) {
    setRouteTo(route);
    var result = new ArrayList<>();
    result.add(new State(this));
    if (message != null) result.add(message);
    // Leaving edit mode (save / cancel-edit lands on "/view") must reset the dirty guard so the
    // host page does not keep prompting "unsaved changes" — the tracked edit form is gone, and
    // its mateu-component (which would normally fire `clean` on reload) was unmounted instead of
    // reloaded, so no clean event ever bubbles up unless we send one explicitly.
    if ("/view".equals(route)) {
      result.add(UICommand.markAsClean());
    }
    // When embedded as a mediator inside a host page, the view ↔ edit toggle happens in place
    // (the embedded <mateu-ux> re-renders from the new state route); pushing to the browser history
    // would leak the navigation to the host app and reload the whole page.
    if (!isEmbedded(httpRequest)) {
      result.add(UICommand.pushStateToHistory(getComponentRoute() + route));
    }
    return result;
  }

  /**
   * Whether this island takes part in its host's save ({@code @Inline(participatesInHostSave)}).
   */
  private static boolean participatesInHostSave(HttpRequest httpRequest) {
    return io.mateu.core.domain.out.componentmapper.EmbeddedOrchestratorFieldBuilder
        .isHostSaveRequest(httpRequest);
  }

  private static boolean isEmbedded(HttpRequest httpRequest) {
    return hasMarker(httpRequest, "_embeddedMediator");
  }

  /**
   * Whether the host field of an embedded mediator was annotated {@code @Inline}, meaning the
   * embedded view should drop its own page chrome (title/subtitle/kpis/badges) and the outlined
   * Card around a single-section form so it blends into the host tab/section.
   */
  private static boolean isInline(HttpRequest httpRequest) {
    return hasMarker(httpRequest, "_inline");
  }

  private static boolean hasMarker(HttpRequest httpRequest, String marker) {
    var rq = httpRequest.runActionRq();
    if (rq == null) {
      return false;
    }
    if (rq.componentState() != null
        && "true".equals(String.valueOf(rq.componentState().get(marker)))) {
      return true;
    }
    return (rq.route() != null && rq.route().contains(marker))
        || (rq.serverSideComponentRoute() != null
            && rq.serverSideComponentRoute().contains(marker));
  }

  /**
   * A read-only view ({@link #readOnly()}) does not only hide its Edit button: the edit route and
   * the {@code edit}/{@code save} actions are refused (403 + one WARN) when a request names them,
   * like a CRUD's write gates ({@code CrudWriteGate}).
   */
  private void checkEditable() {
    if (readOnly()) {
      throw new MateuForbiddenException("edit: " + getClass().getName() + " is read-only");
    }
  }

  @Override
  public List<Action> actions(HttpRequest httpRequest) {
    if (readOnly()) {
      return List.of(Action.builder().id("cancel-edit").build());
    }
    return List.of(
        Action.builder().id("edit").build(),
        Action.builder().id("save").validationRequired(true).build(),
        Action.builder().id("cancel-edit").build());
  }

  @Override
  public List<String> supportedActions() {
    return List.of();
  }

  public boolean readOnly() {
    return MetaAnnotations.isPresent(getClass(), ReadOnly.class);
  }

  public abstract V view(HttpRequest httpRequest);

  public abstract E editor(HttpRequest httpRequest);

  public abstract void save(HttpRequest httpRequest);

  private Component buildViewComponent(V view, HttpRequest httpRequest) {
    List<UserTrigger> toolbar = new ArrayList<>();
    if (!readOnly()) {
      toolbar.add(new Button("Edit", "edit"));
    }
    var inline = isInline(httpRequest);
    String title = getTitle(view, httpRequest);
    httpRequest.setAttribute("windowTitle", title);
    return PageView.builder()
        .title(title)
        // Demote heading to h3 so the embedded view nests visually under the host @Section/@Tab.
        .level(inline ? 1 : 0)
        // the view's own @Toc / @PageWidth, else this orchestrator's (DeclaredPageMetadata)
        .toc(DeclaredPageMetadata.toc(view, this))
        .pageWidth(DeclaredPageMetadata.pageWidth(view, this))
        .badges(inline ? List.of() : createBadges(view, httpRequest))
        .kpis(inline ? List.of() : createKpis(view))
        // the view's own content (DetailContentSupplier), else its read-only form
        .content(
            DetailContent.of(
                view,
                httpRequest,
                () ->
                    getView(
                            view,
                            "base_url",
                            httpRequest.runActionRq().route(),
                            httpRequest.runActionRq().consumedRoute(),
                            httpRequest.runActionRq().initiatorComponentId(),
                            httpRequest,
                            true,
                            false)
                        .stream()
                        .map(Component.class::cast)
                        .toList()))
        .toolbar(toolbar)
        .build();
  }

  private Component buildEditorComponent(E editor, HttpRequest httpRequest) {
    return buildEditorComponent(editor, httpRequest, true);
  }

  private Component buildEditorComponent(E editor, HttpRequest httpRequest, boolean ownSave) {
    var inline = isInline(httpRequest);
    String title = getTitle(editor, httpRequest);
    httpRequest.setAttribute("windowTitle", title);
    return PageView.builder()
        .title(title)
        .level(inline ? 1 : 0)
        .toc(DeclaredPageMetadata.toc(editor, this))
        .pageWidth(DeclaredPageMetadata.pageWidth(editor, this))
        .badges(inline ? List.of() : createBadges(editor, httpRequest))
        .content(
            getView(
                    editor,
                    "base_url",
                    httpRequest.runActionRq().route(),
                    httpRequest.runActionRq().consumedRoute(),
                    httpRequest.runActionRq().initiatorComponentId(),
                    httpRequest,
                    false,
                    false)
                .stream()
                .toList())
        .toolbar(
            ownSave
                ? List.of(new Button("Cancel", "cancel-edit"), new Button("Save", "save"))
                : List.of())
        // The editor bubbles save (carrying its own state as initiatorState) up to the mediator,
        // which handles it; see AutoEditableView.save reading getInitiatorState.
        .actions(List.of(Action.builder().id("save").validationRequired(true).bubble(true).build()))
        .build();
  }
}
