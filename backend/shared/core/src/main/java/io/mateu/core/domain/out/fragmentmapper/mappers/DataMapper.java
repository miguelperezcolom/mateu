package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.BasicTypeChecker.isBasic;
import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValue;

import com.fasterxml.jackson.annotation.JsonIgnore;
import io.mateu.core.domain.FieldAccess;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.uidl.annotations.MappedValue;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.data.Data;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.*;

public class DataMapper {

  public static UIFragmentDto mapDataToDto(
      Data data, String targetComponentId, Object componentSupplier) {
    return mapDataToDto(data, targetComponentId, componentSupplier, null);
  }

  /**
   * The data fragment an action answered, rows included — without the values the caller may not
   * read: an {@code @EyesOnly} field of a row (or of anything nested in it) is left out, exactly as
   * its column is (GA review S2: the column was drawn and the value sent).
   */
  public static UIFragmentDto mapDataToDto(
      Data data, String targetComponentId, Object componentSupplier, HttpRequest httpRequest) {
    return new UIFragmentDto(
        targetComponentId,
        null,
        mapItem(data.newState(), 0, httpRequest),
        transformData(data.data(), componentSupplier, httpRequest),
        null,
        null);
  }

  private static Object transformData(
      Object data, Object componentSupplier, HttpRequest httpRequest) {
    if (data == null) {
      return null;
    }
    if (data instanceof Map map) {
      var crud = map.get("crud");
      if (crud instanceof ListingData listingData) {
        var page = listingData.page();
        var newData = new HashMap<>(map);
        var newContent = new ArrayList();
        for (int i = 0; i < page.content().size(); i++) {
          var item = page.content().get(i);
          newContent.add(
              withLookupLabels(
                  mapItem(item, (page.pageNumber() * page.pageSize()) + i, httpRequest),
                  item,
                  componentSupplier,
                  httpRequest));
        }
        var newPage = page.withContent(newContent);
        newData.put(
            "crud",
            withoutHiddenSummaries(
                listingData.withPage(newPage),
                rowClassOf(componentSupplier, page.content()),
                httpRequest));
        return newData;
      }
    }
    return data;
  }

  /** The row class of the listing that answered, else of the first row of the page. */
  private static Class<?> rowClassOf(Object componentSupplier, List<?> content) {
    try {
      if (componentSupplier instanceof io.mateu.uidl.interfaces.Listing<?> listing) {
        return listing.rowClass();
      }
      if (componentSupplier instanceof io.mateu.uidl.interfaces.ReactiveListing<?> listing) {
        return listing.rowClass();
      }
    } catch (RuntimeException e) {
      // a listing whose row type cannot be read: the rows say it
    }
    if (content != null) {
      for (var row : content) {
        if (row != null && !(row instanceof Map)) {
          return row.getClass();
        }
      }
    }
    return null;
  }

  /**
   * {@code listing} without what it says ABOUT a column the caller may not read: that column's
   * {@code @Aggregate} total (overall and per group), the groups keyed by its values, and the
   * summary band when it is keyed by it or totals it. The rows leave the column out (mapPojo); its
   * total, with the search narrowed to one row, was that row's value. This is the one place every
   * listing's answer goes through — a crud's computed summaries, the groups a hand-written listing
   * gets synthesized from its page, the totals it computed itself.
   */
  @SuppressWarnings({"unchecked", "rawtypes"})
  private static ListingData withoutHiddenSummaries(
      ListingData listing, Class<?> rowClass, HttpRequest httpRequest) {
    if (rowClass == null
        || (isEmpty(listing.aggregates())
            && isEmpty(listing.groups())
            && listing.summary() == null)) {
      return listing;
    }
    var hidden = FieldAccess.unreadable(rowClass, httpRequest);
    if (hidden.isEmpty()) {
      return listing;
    }
    String groupBy = null;
    var aggregatesAHiddenColumn = false;
    for (Field field : getAllFields(rowClass)) {
      if (groupBy == null
          && MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.GroupBy.class)) {
        groupBy = field.getName();
      }
      aggregatesAHiddenColumn |=
          hidden.contains(field.getName())
              && MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Aggregate.class);
    }
    var out = listing;
    if (!isEmpty(listing.aggregates())) {
      out = out.withAggregates(without((Map<String, Object>) listing.aggregates(), hidden));
    }
    if (!isEmpty(listing.groups())) {
      if (groupBy != null && hidden.contains(groupBy)) {
        out = out.withGroups(List.of());
      } else {
        var groups = new ArrayList<io.mateu.uidl.data.GroupSummary>();
        for (var group : (List<io.mateu.uidl.data.GroupSummary>) listing.groups()) {
          groups.add(
              group == null || isEmpty(group.aggregates())
                  ? group
                  : new io.mateu.uidl.data.GroupSummary(
                      group.value(),
                      group.count(),
                      without(group.aggregates(), hidden),
                      group.hiddenActions()));
        }
        out = out.withGroups(groups);
      }
    }
    if (listing.summary() != null) {
      var band = io.mateu.uidl.data.SummaryBands.declaredOn(rowClass);
      if (aggregatesAHiddenColumn || (band != null && hidden.contains(band.by()))) {
        out = out.withSummary(null);
      }
    }
    return out;
  }

  private static boolean isEmpty(Object value) {
    return value == null
        || (value instanceof Map<?, ?> map && map.isEmpty())
        || (value instanceof Collection<?> collection && collection.isEmpty());
  }

  private static Map<String, Object> without(Map<String, Object> values, List<String> hidden) {
    var kept = new java.util.LinkedHashMap<>(values);
    kept.keySet().removeAll(hidden);
    return kept;
  }

  public static Object mapItem(Object item) {
    return mapItem(item, 0, null);
  }

  public static Object mapItem(Object item, int position) {
    return mapItem(item, position, null);
  }

  public static Object mapItem(Object item, int position, HttpRequest httpRequest) {
    if (item == null) {
      return null;
    }
    if (item instanceof Map) {
      return item;
    }
    if (item instanceof Collection) {
      return item;
    }
    if (isBasic(item)) {
      return item;
    }
    var map = mapPojo(item, httpRequest);
    map.put("_rowNumber", position);
    return map;
  }

  /**
   * A row of a listing with its {@code @Lookup} fields' LABELS beside their ids ({@code
   * <field>-label}): the column reads it (GridColumn.labelPath), so "t-3" is drawn "Platform", and
   * the id stays the row's value (selection, actions, editing). The label is the field's
   * LookupLabelSupplier's — {@code @Lookup(label=…)}, else the listing when it is one — as on a
   * form; with none, nothing is added and the cell shows the id as before.
   */
  /** The request attribute holding the listing a search ran on (SearchActionHandler). */
  public static final String SEARCHED_LISTING = "_mateuSearchedListing";

  @SuppressWarnings("unchecked")
  static Object withLookupLabels(
      Object row, Object item, Object componentSupplier, HttpRequest httpRequest) {
    System.err.println(
        "DBG-LOOKUP "
            + (componentSupplier == null ? null : componentSupplier.getClass().getName())
            + " item="
            + (item == null ? null : item.getClass().getName()));
    if (!(row instanceof Map<?, ?> map) || item == null || isBasic(item) || item instanceof Map) {
      return row;
    }
    // a search answers Data with no supplier: the listing that ran it is on the request
    var host =
        componentSupplier != null
            ? componentSupplier
            : httpRequest == null ? null : httpRequest.getAttribute(SEARCHED_LISTING);
    Map<String, Object> out = null;
    for (Field field : getAllFields(item.getClass())) {
      if (!MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Lookup.class)) {
        continue;
      }
      var supplier =
          io.mateu.core.infra.declarative.orchestrators.crud.DataLayer.getLookupLabelSupplier(
              host, field);
      var id = getValue(field, item);
      if (supplier == null || id == null) {
        continue;
      }
      String label;
      if (id instanceof java.util.Collection<?> ids) {
        label =
            ids.stream()
                .map(each -> supplier.label(field.getName(), each, httpRequest))
                .filter(java.util.Objects::nonNull)
                .collect(java.util.stream.Collectors.joining(", "));
      } else {
        label = supplier.label(field.getName(), id, httpRequest);
      }
      if (label == null) {
        continue;
      }
      if (out == null) {
        out = new HashMap<>((Map<String, Object>) map);
      }
      out.put(field.getName() + "-label", label);
    }
    return out != null ? out : row;
  }

  public static Map<String, Object> mapPojo(Object item) {
    return mapPojo(item, null);
  }

  public static Map<String, Object> mapPojo(Object item, HttpRequest httpRequest) {
    Map<String, Object> map = new HashMap<>();
    for (Field field : getAllFields(item.getClass())) {
      if (!item.getClass().isRecord() && Modifier.isFinal(field.getModifiers())) {
        continue;
      }
      if (!FieldAccess.mayRead(field, httpRequest)) {
        continue; // the caller may not see it: not drawn as a column, not sent as a value
      }
      if (MetaAnnotations.isPresent(field, JsonIgnore.class)) {
        continue;
      }
      if (MetaAnnotations.isPresent(field, Status.class)) {
        map.put(field.getName(), StatusFieldMapper.mapStatusValue(field, item));
      } else if (httpRequest != null
          && MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Multilingual.class)
          && getValue(field, item) instanceof Map<?, ?> texts) {
        // a listing cell has room for one text: the UI's language, else the first one written
        map.put(
            field.getName(),
            io.mateu.core.infra.multilingual.MultilingualText.preferred(
                texts, io.mateu.core.infra.multilingual.MultilingualText.uiLanguage(httpRequest)));
      } else if (MetaAnnotations.isPresent(field, MappedValue.class)) {
        map.put(field.getName(), MappedValueFieldMapper.mapMappedValue(field, item));
      } else {
        var value = getValue(field, item);
        if (!(value instanceof Component)) {
          if (value != null && List.class.isAssignableFrom(value.getClass())) {
            map.put(
                field.getName(),
                ((List<?>) value).stream().map(child -> mapItem(child, 0, httpRequest)).toList());
          } else if (value != null && FieldAccess.restrictsReading(value.getClass())) {
            // a nested object carrying fields the caller may not be allowed to read: serialised by
            // Jackson (its references, renames, exclusions and computed properties, exactly as an
            // unrestricted one is), then narrowed by the read rule. A reflective copy of it
            // overflowed the stack on a managed/back reference pair and sent what Jackson excluded
            // (GA round 2, N1).
            map.put(field.getName(), readableNested(value, httpRequest));
          } else {
            map.put(field.getName(), value);
          }
        }
      }
    }
    return map;
  }

  private static final com.fasterxml.jackson.databind.ObjectMapper FALLBACK_MAPPER =
      new com.fasterxml.jackson.databind.ObjectMapper()
          .findAndRegisterModules()
          .disable(com.fasterxml.jackson.databind.SerializationFeature.FAIL_ON_EMPTY_BEANS)
          .disable(com.fasterxml.jackson.databind.SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);

  /**
   * {@code value} as the wire's ObjectMapper writes it, without what the caller may not read: the
   * shape of the map is the one the value would have had sent as it is.
   */
  @SuppressWarnings("unchecked")
  private static Object readableNested(Object value, HttpRequest httpRequest) {
    com.fasterxml.jackson.databind.ObjectMapper mapper = null;
    try {
      if (io.mateu.uidl.di.MateuBeanProvider.isInitialized()) {
        mapper =
            io.mateu.uidl.di.MateuBeanProvider.getSingletonBean(
                com.fasterxml.jackson.databind.ObjectMapper.class);
      }
    } catch (RuntimeException noBean) {
      // no ObjectMapper in the container: Mateu's own
    }
    var serialised =
        (mapper != null ? mapper : FALLBACK_MAPPER).convertValue(value, java.util.Map.class);
    return FieldAccess.readable(value, (Map<String, Object>) serialised, httpRequest);
  }
}
