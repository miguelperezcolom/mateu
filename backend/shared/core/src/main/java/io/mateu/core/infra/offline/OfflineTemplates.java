package io.mateu.core.infra.offline;

import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.InstanceFactory;
import java.util.Map;

/**
 * The record an offline pack's view/edit templates are rendered against: every field empty, the key
 * {@link #TEMPLATE_ID}. The pack's sub-requests carry {@link #ATTRIBUTE}; a crud asked for the
 * record {@link #TEMPLATE_ID} under it answers this instead of reading its store, so no value of a
 * real record ever reaches a template.
 */
public final class OfflineTemplates {

  /** The key of the template record. */
  public static final String TEMPLATE_ID = "__mateu_offline_record__";

  /** The request attribute marking a pack's template sub-request. */
  public static final String ATTRIBUTE = "mateu.offline.template";

  private OfflineTemplates() {}

  /** Whether {@code id} is the template record of a pack's sub-request. */
  public static boolean isTemplate(String id, HttpRequest httpRequest) {
    if (!TEMPLATE_ID.equals(id) || httpRequest == null) {
      return false;
    }
    try {
      return Boolean.TRUE.equals(httpRequest.getAttribute(ATTRIBUTE));
    } catch (RuntimeException noAttributes) {
      return false;
    }
  }

  /** An empty {@code type} whose {@code idField} is {@link #TEMPLATE_ID}. */
  @SuppressWarnings("unchecked")
  public static <T> T templateOf(Class<T> type, String idField, HttpRequest httpRequest) {
    Map<String, Object> data = idField == null ? Map.of() : Map.of(idField, TEMPLATE_ID);
    return io.mateu.core.domain.FieldAccess.asServer(
        () ->
            (T)
                MateuBeanProvider.getSingletonBean(InstanceFactory.class)
                    .newInstance(type, data, httpRequest));
  }
}
