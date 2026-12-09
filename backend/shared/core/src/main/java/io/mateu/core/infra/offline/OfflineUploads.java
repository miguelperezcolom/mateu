package io.mateu.core.infra.offline;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.uploads.FileStorages;
import io.mateu.core.infra.uploads.UploadEndpoint;
import io.mateu.core.infra.uploads.UploadTickets;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.annotations.FileUpload;
import io.mateu.uidl.data.StoredFile;
import io.mateu.uidl.interfaces.FileStorage;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Files in UP/BOTH datasets (design/offline/protocol.md §6): the upload ticket a device asks for at
 * sync time ({@value OfflineActions#UPLOAD_TICKET}) and the push-side check that a file field holds
 * a stored file, never the device's local reference.
 */
final class OfflineUploads {

  /** The error text when no store takes the field's files. */
  static final String NOT_AVAILABLE = "Files cannot be uploaded here.";

  /** The field error of a file field whose value is not a stored file. */
  static final String NOT_UPLOADED = "This file has not been uploaded.";

  private OfflineUploads() {}

  /** The ticket for {@code field} of {@code dataset}, bound to the caller. */
  static Map<String, Object> ticket(
      OfflineDatasets.Dataset dataset, String field, int count, HttpRequest httpRequest) {
    return ticket(dataset, field, count, httpRequest, FileStorages.registered());
  }

  static Map<String, Object> ticket(
      OfflineDatasets.Dataset dataset,
      String field,
      int count,
      HttpRequest httpRequest,
      Collection<FileStorage> stores) {
    var upload = uploadOf(dataset.type(), field);
    var storageName = upload == null ? "" : upload.storage();
    if (FileUpload.INLINE.equals(storageName)) {
      throw new UserFacingException(NOT_AVAILABLE);
    }
    var store = FileStorages.find(storageName, stores);
    if (store.isEmpty()) {
      throw new UserFacingException(NOT_AVAILABLE);
    }
    var accept = upload == null ? "" : upload.accept();
    long declared = upload == null ? 0 : upload.maxBytes();
    boolean multiple = count > 1;
    var answer = new LinkedHashMap<String, Object>();
    answer.put("uploadUrl", UploadEndpoint.PATH);
    answer.put(
        "ticket", UploadTickets.issue(storageName, field, declared, accept, multiple, httpRequest));
    answer.put("maxBytes", UploadEndpoint.effectiveMax(declared));
    answer.put("accept", accept == null ? "" : accept);
    answer.put("direct", store.get().directUploads());
    return answer;
  }

  private static FileUpload uploadOf(Class<?> type, String field) {
    if (type == null || Map.class.isAssignableFrom(type)) {
      return null;
    }
    for (Field candidate : getAllFields(type)) {
      if (candidate.getName().equals(field)) {
        return MetaAnnotations.find(candidate, FileUpload.class);
      }
    }
    return null;
  }

  /**
   * The field errors of the file fields of {@code posted} and {@code changed} whose value is not a
   * stored file ({@code mateu-file:}), null or blank; empty when every one is.
   */
  static Map<String, String> notUploaded(
      List<String> fileFields, Map<String, Object> posted, Map<String, Object> changed) {
    var errors = new TreeMap<String, String>();
    for (var field : fileFields) {
      if (!holdsStoredFiles(posted == null ? null : posted.get(field))
          || !holdsStoredFiles(changed == null ? null : changed.get(field))) {
        errors.put(field, NOT_UPLOADED);
      }
    }
    return errors;
  }

  private static boolean holdsStoredFiles(Object value) {
    if (value == null) {
      return true;
    }
    if (value instanceof Collection<?> values) {
      for (var each : values) {
        if (!holdsStoredFiles(each)) {
          return false;
        }
      }
      return true;
    }
    var text = value.toString();
    return text.isBlank() || text.startsWith(StoredFile.SCHEME);
  }
}
