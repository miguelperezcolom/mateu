package io.mateu.core.infra.reflection.write;

import static io.mateu.core.domain.act.DefaultActionRunnerProvider.asFlux;
import static io.mateu.core.infra.reflection.read.FieldByNameProvider.getFieldByName;
import static io.mateu.core.infra.reflection.read.MethodProvider.getMethod;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValue;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValueOrNewInstance;
import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.core.application.runaction.RunActionCommand;
import io.mateu.core.application.runaction.SameRecord;
import io.mateu.core.application.runaction.StaleLoads;
import io.mateu.core.application.security.ActionMethods;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.application.security.WireTypes;
import io.mateu.core.domain.ComponentState;
import io.mateu.core.domain.act.ActionRunner;
import io.mateu.core.domain.out.componentmapper.FieldActionsReader;
import io.mateu.core.domain.out.componentmapper.PageFormBuilder;
import io.mateu.core.domain.out.componentmapper.ViewTypeClassifier;
import io.mateu.core.domain.out.fragmentmapper.mappers.ServerConstraintCheck;
import io.mateu.core.domain.ports.InstanceFactoryProvider;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.dtos.UIFragmentActionDto;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.uidl.data.FieldActionEvent;
import io.mateu.uidl.interfaces.HttpRequest;
import jakarta.inject.Inject;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import java.lang.reflect.*;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import lombok.RequiredArgsConstructor;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Named
@Singleton
@RequiredArgsConstructor(onConstructor_ = @Inject)
public class RunMethodActionRunner implements ActionRunner {

  private final InstanceFactoryProvider instanceFactoryProvider;

  @Override
  public boolean supports(Object instance, String actionId, HttpRequest httpRequest) {
    return actionId.startsWith("nested-form-action-")
        || actionId.startsWith(FieldActionsReader.PREFIX)
        || (getMethod(instance.getClass(), actionId) != null
            || getFieldByName(instance.getClass(), actionId) != null);
  }

  @Override
  public Flux<?> run(Object instance, RunActionCommand command) {
    var methodName = command.actionId();
    var view = instance;
    if (command.actionId().startsWith("nested-form-action-")) {
      var fieldAndMethod = command.actionId().substring("nested-form-action-".length());
      if (fieldAndMethod.indexOf('-') <= 0 || fieldAndMethod.endsWith("-")) {
        // no `<field>-<method>` to read: a crafted id, refused like one naming no field (it used to
        // fail with an index error — a 500 and an ERROR log per request)
        throw new MateuForbiddenException("not a nested form action: " + command.actionId());
      }
      // `<field>(-<field>)*-<method>`: the path of nested forms down to the one whose method runs
      // (a sub-tab's action bar: nested-form-action-conditions-prices-applyRate). Each segment is
      // a field while the next one is still to come; what is left is the method (which may itself
      // hold dashes: fieldaction-<field>-<method>).
      var segments =
          java.util.Arrays.stream(fieldAndMethod.split("-")).filter(s -> !s.isEmpty()).toList();
      int consumed = 0;
      do {
        var fieldId = segments.get(consumed);
        var field = getFieldByName(instance.getClass(), fieldId);
        if (field == null) {
          if (consumed == 0) {
            // a prefixed id naming no field of the view is a crafted request: it used to fall back
            // to the VIEW's method of that name, skipping the server-side constraint check below
            throw new MateuForbiddenException("nested form field not found: " + fieldId);
          }
          break;
        }
        // The nested form is part of the view (a sub-object it renders), never a dependency the
        // container injected: an @Autowired service reached this way would expose its methods.
        if (!isNestedFormField(field)) {
          throw new MateuForbiddenException("nested form field not allowed: " + fieldId);
        }
        if (!field.canAccess(instance)) field.setAccessible(true);
        Object nestedForm = getValue(field, instance);
        if (nestedForm == null) {
          nestedForm = getValueOrNewInstance(field, instance, command.httpRequest());
        }
        instance = nestedForm;
        consumed++;
      } while (consumed < segments.size() - 1
          && getFieldByName(instance.getClass(), segments.get(consumed)) != null
          && getMethod(
                  instance.getClass(),
                  String.join("-", segments.subList(consumed, segments.size())))
              == null);
      methodName = String.join("-", segments.subList(consumed, segments.size()));
      if (command.httpRequest() != null) {
        command
            .httpRequest()
            .setAttribute(
                HttpRequest.NESTED_FORM_PATH,
                String.join("-", segments.subList(0, consumed)) + "-");
      }
    }
    var fieldAction = methodName.startsWith(FieldActionsReader.PREFIX);
    if (fieldAction) {
      methodName = fieldActionMethod(instance, methodName, command.httpRequest());
    }
    // a crud's edit page: its buttons are enabled by the record as the store has it now
    io.mateu.core.infra.security.StoredForm.of(view, command);
    // strict mode: an unmarked method runs only for an id its view advertised — a nested form's
    // under the prefixed id the HOLDING view advertises, or its own id on the nested form
    var target = instance;
    var name = methodName;
    Method m =
        ActionMethods.resolve(
            instance,
            methodName,
            command.httpRequest(),
            () ->
                fieldAction // declared on its field, which is what advertises it
                    || io.mateu.core.domain.out.fragmentmapper.mappers.AdvertisedActions.advertises(
                        view, command.httpRequest(), command.actionId())
                    || (target != view
                        && io.mateu.core.domain.out.fragmentmapper.mappers.AdvertisedActions
                            .advertises(target, command.httpRequest(), name)));
    if (m != null) {
      if (!m.canAccess(instance)) m.setAccessible(true);
      // the browser validates the whole PAGE before a validationRequired action, nested section
      // buttons included: the server re-checks the same thing — the holding view, whose state
      // carries the nested form's fields too
      checkConstraints(view, m, command);
      if (requiresValidation(m)) {
        // the islands taking part in the host's save (@Inline(participatesInHostSave)) save first,
        // each with the state it posted; a refusal stops the host's save here (design A2)
        io.mateu.core.infra.declarative.orchestrators.HostSaveIslands.saveIslands(
            view, command.httpRequest());
      }
      var identity = instance == view ? SameRecord.identityOf(view) : null;
      var before =
          instance == view
              ? StaleLoads.before(view, command.actionId(), command.httpRequest())
              : null;
      Object result = invoke(m, instance, command);
      if (instance == view) {
        SameRecord.ran(view, identity, result, command.httpRequest());
        if (result == null || result == view) {
          StaleLoads.after(view, command.actionId(), before, command.httpRequest());
        }
      }
      if (result == null) {
        var state = ComponentState.getState(instance, command.httpRequest());
        return Flux.just(
            new UIFragmentDto(
                command.initiatorComponentId(),
                null,
                state,
                null,
                UIFragmentActionDto.Replace,
                null));
      }
      return asFlux(result, instance);
    }
    Field f = getFieldByName(instance.getClass(), methodName);
    if (f != null) {
      if (!ActionMethods.isInvocable(f)) {
        throw new MateuForbiddenException("field action not allowed: " + methodName);
      }
      ActionMethods.checkAccess(f, instance.getClass(), command.httpRequest());
      if (!f.canAccess(instance)) f.setAccessible(true);
      Object result = getValue(f, instance);
      if (result == null) {
        result =
            instanceFactoryProvider
                .get(f.getType().getName())
                .createInstance(f.getType().getName(), Map.of(), command.httpRequest());
      }
      if (result instanceof Callable<?> callable) {
        try {
          result = callable.call();
        } catch (Exception e) {
          throw e instanceof RuntimeException re ? re : new RuntimeException(e);
        }
      }
      if (result instanceof Runnable runnable) {
        runnable.run();
        result = null;
      }
      if (result instanceof Mono mono) {
        return mono.flux();
      }
      if (result instanceof Flux<?> flux) {
        return flux;
      }
      return asFlux(result, instance);
    }
    return Flux.empty();
  }

  /**
   * The method a {@code fieldaction-<field>-<method>} id names: one the field declares, on a field
   * the caller sees. Anything else is a crafted id.
   */
  private static String fieldActionMethod(
      Object instance, String actionId, HttpRequest httpRequest) {
    for (var field :
        io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields(instance.getClass())) {
      for (var action : FieldActionsReader.of(field)) {
        if (FieldActionsReader.idOf(field, action).equals(actionId)) {
          ActionMethods.checkFieldVisible(field, instance.getClass(), httpRequest);
          return action.method();
        }
      }
    }
    throw ActionMethods.noSuchAction(instance.getClass(), actionId);
  }

  private static FieldActionEvent fieldActionEvent(HttpRequest httpRequest) {
    var parameters = httpRequest.runActionRq().parameters();
    var sent = parameters != null ? parameters : Map.<String, Object>of();
    return new FieldActionEvent(
        sent.get("_fieldId") instanceof String id ? id : null,
        sent.get("_value"),
        sent.get("_language") instanceof String language ? language : null,
        httpRequest.actionOrigin());
  }

  /**
   * The server's own check of the form's constraints before an action the client is told to
   * validate: the browser checks the same rules first, but it is not to be trusted, nor the only
   * client. Refused with the text the client shows for its own check.
   */
  private static void checkConstraints(Object instance, Method m, RunActionCommand command) {
    if (!requiresValidation(m)) {
      return;
    }
    if (!(ViewTypeClassifier.isPage(instance, command.route())
        || PageFormBuilder.isForm(instance)
        || instance.getClass().isRecord())) {
      return;
    }
    ServerConstraintCheck.enforce(instance, command.httpRequest(), false);
  }

  /** The same rule {@code FieldActionCollector} advertises to the client as validationRequired. */
  static boolean requiresValidation(Method m) {
    var action = MetaAnnotations.find(m, io.mateu.uidl.annotations.Action.class);
    if (action != null) {
      return action.validationRequired();
    }
    var button = MetaAnnotations.find(m, io.mateu.uidl.annotations.Button.class);
    if (button != null && !button.forGrid().isBlank()) {
      // a grid's bulk bar acts on its selected rows: no submit of the form
      return MetaAnnotations.isPresent(m, io.mateu.uidl.annotations.Toolbar.class);
    }
    return button != null || MetaAnnotations.isPresent(m, io.mateu.uidl.annotations.Toolbar.class);
  }

  /**
   * A field a {@code nested-form-action-} may descend into: a non-static field that is not a
   * container-injected dependency and whose type is not a library type.
   */
  private static boolean isNestedFormField(Field field) {
    return !Modifier.isStatic(field.getModifiers())
        && !WireTypes.isInjected(field)
        && !field.getType().isInterface()
        && !WireTypes.isDeniedPackage(field.getType().getName());
  }

  public static Object invoke(Method m, Object instance, RunActionCommand command) {
    try {
      if (m.getParameterCount() > 0) {
        return m.invoke(instance, createParameters(m, command));
      } else {
        return m.invoke(instance);
      }
    } catch (InvocationTargetException e) {
      // Surface the real exception the user method threw, not the reflective wrapper (and not the
      // NoClassDefFoundError: lombok/Lombok that @SneakyThrows produced when lombok is off
      // runtime).
      var cause = e.getCause() != null ? e.getCause() : e;
      if (cause instanceof RuntimeException re) {
        throw re;
      }
      if (cause instanceof Error err) {
        throw err;
      }
      throw new RuntimeException(cause);
    } catch (IllegalAccessException e) {
      throw new RuntimeException("Cannot invoke " + m, e);
    }
  }

  /**
   * A bulk action (a {@code List<Row>} parameter filled from the listing selection): the selected
   * rows' ids are what the audit trail records it acted on — read off the raw selection by the
   * row's id field, never its values.
   */
  @SuppressWarnings("unchecked")
  private static void recordSelectedIds(RunActionCommand command, Class<?> rowType) {
    var httpRequest = command.httpRequest();
    if (io.mateu.core.infra.observability.RequestObservation.of(httpRequest) == null
        || rowType == null) {
      return;
    }
    try {
      var rq = httpRequest.runActionRq();
      Object selection =
          rq.componentState() != null ? rq.componentState().get("crud_selected_items") : null;
      if (selection == null
          && rq.parameters() != null
          && rq.parameters().get("initiatorState") instanceof Map<?, ?> initiator) {
        selection = initiator.get("crud_selected_items");
      }
      if (!(selection instanceof List<?> rows) || rows.isEmpty()) {
        return;
      }
      var idField =
          io.mateu.core.infra.declarative.orchestrators.crud.CrudAdapterHelper.getIdField(rowType);
      if (idField == null) {
        return;
      }
      io.mateu.core.infra.observability.RequestObservation.recordIds(
          httpRequest,
          rows.stream()
              .filter(row -> row instanceof Map<?, ?>)
              .map(row -> ((Map<String, Object>) row).get(idField))
              .toList());
    } catch (RuntimeException ignored) {
      // the ids are a nice-to-have of the audit trail, never a reason to fail the action
    }
  }

  /** The grid a {@code @Button(forGrid)} method acts on; null for any other method. */
  private static String bulkBarGrid(Method m) {
    var button = MetaAnnotations.find(m, io.mateu.uidl.annotations.Button.class);
    return button == null || button.forGrid().isBlank() ? null : button.forGrid().trim();
  }

  public static Object[] createParameters(Method m, RunActionCommand command) {
    List<Object> params = new ArrayList<>();
    for (Parameter p : m.getParameters()) {
      if (List.class.isAssignableFrom(p.getType())) {
        var type = getGenericClass(p.getParameterizedType());
        var grid = bulkBarGrid(m);
        if (grid != null) {
          // a bulk-bar action (@Button(forGrid)): the rows selected in ITS grid
          params.add(command.httpRequest().getSelectedRows(grid, type));
        } else {
          params.add(command.httpRequest().getSelectedRows(type));
          recordSelectedIds(command, type);
        }
      } else if (HttpRequest.class.equals(p.getType())) {
        params.add(command.httpRequest());
      } else if (FieldActionEvent.class.equals(p.getType())) {
        params.add(fieldActionEvent(command.httpRequest()));
      } else {
        try {
          params.add(command.httpRequest().getClickedRow(p.getType()));
        } catch (io.mateu.core.infra.declarative.orchestrators.crud.NumbersDoNotFit refused) {
          throw refused; // the row the user is told about, not no row
        } catch (Exception ignored) {
          params.add(null); // tipo no reconocido → null para no desalinear el array
        }
      }
    }
    return params.toArray();
  }
}
