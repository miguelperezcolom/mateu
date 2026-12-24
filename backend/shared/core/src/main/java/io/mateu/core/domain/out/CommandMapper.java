package io.mateu.core.domain.out;

import static io.mateu.core.domain.out.componentmapper.ReflectionPageMapper.getTitle;
import static io.mateu.core.domain.out.componentmapper.ViewTypeClassifier.isPage;

import io.mateu.core.infra.documents.DocumentCommands;
import io.mateu.dtos.UICommandDto;
import io.mateu.dtos.UICommandTypeDto;
import io.mateu.uidl.data.Document;
import io.mateu.uidl.data.UICommand;
import io.mateu.uidl.data.UICommandType;
import io.mateu.uidl.fluent.Step;
import io.mateu.uidl.interfaces.CommandSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.net.URI;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

public class CommandMapper {

  public static List<UICommandDto> mapToCommandDtos(
      Object instance, String baseUrl, HttpRequest httpRequest) {
    String targetComponentId = httpRequest.runActionRq().initiatorComponentId();

    List<UICommandDto> result = new ArrayList<>();

    if (httpRequest.getAttribute("updateUrl") != null
        && !"_no_update".equals(httpRequest.getAttribute("updateUrl"))) {
      result.add(
          new UICommandDto(
              targetComponentId,
              UICommandTypeDto.PushStateToHistory,
              httpRequest.getAttribute("updateUrl")));
    }

    // an embedded mediator island is not the window — its (often suppressed/empty) title must
    // not clobber the host page's tab title
    if (!isEmbeddedMediatorRequest(httpRequest)) {
      if (httpRequest.getAttribute("windowTitle") != null) {
        result.add(
            new UICommandDto(
                targetComponentId,
                UICommandTypeDto.SetWindowTitle,
                httpRequest.getAttribute("windowTitle")));
      }

      // a returned command (or list of commands) is behaviour, not a page: its toString() is no
      // window title (the @Searchable pick answered «[UICommand[type=DispatchEvent…» as one)
      if (!isCommandResult(instance) && isPage(instance, httpRequest.runActionRq().route())) {
        if (httpRequest.getAttribute("windowTitle") == null) {
          result.add(
              new UICommandDto(
                  targetComponentId,
                  UICommandTypeDto.SetWindowTitle,
                  getTitle(instance, httpRequest)));
        } else {
          result.add(
              new UICommandDto(
                  targetComponentId,
                  UICommandTypeDto.SetWindowTitle,
                  httpRequest.getAttribute("windowTitle")));
        }
      } else if (httpRequest.getAttribute("windowTitle") == null
          && instance instanceof io.mateu.uidl.interfaces.ComponentTreeSupplier
          && declaresTitle(titleSource(instance))) {
        // A composed page (Dashboard, Welcome, HeroSearch, SmartSearchPage, Foldout,
        // ItemOverview, GanttPage, DataManagement…) is not reflected as a page, so its @Title
        // never reached the window: the tab kept the previous page's title, and the route-change
        // announcement screen readers rely on (SetWindowTitle) never came.
        result.add(
            new UICommandDto(
                targetComponentId,
                UICommandTypeDto.SetWindowTitle,
                getTitle(titleSource(instance), httpRequest)));
      }
    }

    if (instance instanceof CommandSupplier commandSupplier) {
      result.addAll(
          commandSupplier.commands(httpRequest).stream()
              .map(command -> mapCommand(httpRequest, targetComponentId, (UICommand) command))
              .toList());
    }
    if (instance instanceof URI uri) {
      result.add(mapCommand(httpRequest, targetComponentId, UICommand.navigateTo(uri.toString())));
    }
    if (instance instanceof URL url) {
      result.add(
          mapCommand(
              httpRequest,
              targetComponentId,
              new UICommand(UICommandType.NavigateTo, url.toString())));
    }
    if (instance instanceof UICommand command) {
      result.add(mapCommand(httpRequest, targetComponentId, command));
    }
    // a Document is shown or downloaded: lowered to a DownloadFile command, the bytes inline or
    // behind a single-use URL (DocumentCommands decides)
    if (instance instanceof Document document) {
      result.add(mapDocument(targetComponentId, document, baseUrl));
    }
    // A flow Step is behavior returned from a method: lower it to its wire command (coherence-plan
    // #3). v0 verbs are 1:1 with a UICommand, so a returned Step (or a list of them) becomes
    // commands on the increment — the flow model made live, additively.
    if (instance instanceof Step step) {
      result.add(mapCommand(httpRequest, targetComponentId, returnedStep(step).toCommand()));
    }
    if (instance instanceof Collection<?> collection) {
      result.addAll(
          collection.stream()
              // a URI/URL in the list navigates, exactly as returned alone (issue #1167: an action
              // answering List.of(message, URI) showed the message and never navigated)
              .filter(
                  o ->
                      o instanceof UICommand
                          || o instanceof Step
                          || o instanceof Document
                          || o instanceof URI
                          || o instanceof URL)
              .map(
                  o ->
                      switch (o) {
                        case Document document -> mapDocument(targetComponentId, document, baseUrl);
                        case URI uri ->
                            mapCommand(
                                httpRequest,
                                targetComponentId,
                                UICommand.navigateTo(uri.toString()));
                        case URL url ->
                            mapCommand(
                                httpRequest,
                                targetComponentId,
                                new UICommand(UICommandType.NavigateTo, url.toString()));
                        case Step s ->
                            mapCommand(httpRequest, targetComponentId, returnedStep(s).toCommand());
                        default -> mapCommand(httpRequest, targetComponentId, (UICommand) o);
                      })
              .toList());
    }
    return result;
  }

  /**
   * A step returned from a method runs as the one command it lowers to. A step that waits (its
   * onSuccess / onError) or has a condition is refused here rather than lowered without them: such
   * a flow is declared on an action (Action.steps), whose button runs it in the browser.
   */
  static Step returnedStep(Step step) {
    if (step.waits()) {
      throw new IllegalStateException(
          "A step with onSuccess, onError or when can not be returned from a method: declare the"
              + " flow on an action (Action.steps) and return a RunAction of that action instead.");
    }
    return step;
  }

  /**
   * What names the window for a composed page: the plain class an {@code @AutoPage} bridge or a
   * component adapter renders carries the {@code @Title}, not the bridge.
   */
  private static Object titleSource(Object instance) {
    return io.mateu.core.infra.ModelBridge.ownerOf(instance);
  }

  /** Whether the view names its own title — never a humanized class name or a toString. */
  private static boolean declaresTitle(Object instance) {
    return instance instanceof io.mateu.uidl.interfaces.TitleSupplier
        || io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
            instance.getClass(), io.mateu.uidl.annotations.Title.class);
  }

  private static boolean isCommandResult(Object instance) {
    if (instance instanceof UICommand || instance instanceof Step || instance instanceof Document) {
      return true;
    }
    // a wire DTO handed back as is — a LongTask progress step is a UIFragmentDto aimed at the
    // progress dialog — is no page either: its toString() used to become the window title
    // ("UIFragmentDto[targetComponentId=…"), announced by screen readers on every step
    if (instance instanceof io.mateu.dtos.UIFragmentDto
        || instance instanceof io.mateu.dtos.UIIncrementDto) {
      return true;
    }
    // a collection is several results at once — a crud action answers [State, Message, commands…],
    // a handler may answer [this, a command] — and its toString() is a dump, never a title: after
    // every crud delete the tab read "[State[state=…CapabilityCrud@…, UICommand[…]]"
    return instance instanceof Collection<?> collection && !collection.isEmpty();
  }

  // same marker check as EditableView.isEmbedded / EmbeddedOrchestratorFieldBuilder
  private static boolean isEmbeddedMediatorRequest(HttpRequest httpRequest) {
    var rq = httpRequest.runActionRq();
    if (rq == null) {
      return false;
    }
    return (rq.route() != null && rq.route().contains("_embeddedMediator"))
        || (rq.serverSideComponentRoute() != null
            && rq.serverSideComponentRoute().contains("_embeddedMediator"));
  }

  private static UICommandDto mapDocument(
      String targetComponentId, Document document, String baseUrl) {
    return new UICommandDto(
        targetComponentId,
        UICommandTypeDto.DownloadFile,
        DocumentCommands.toFileDownload(document, baseUrl));
  }

  private static UICommandDto mapCommand(
      HttpRequest httpRequest, String targetComponentId, UICommand command) {
    return new UICommandDto(
        targetComponentId,
        UICommandTypeDto.valueOf(command.type().name()),
        io.mateu.core.domain.out.fragmentmapper.mappers.DataMapper.readableData(
            command, httpRequest));
  }
}
