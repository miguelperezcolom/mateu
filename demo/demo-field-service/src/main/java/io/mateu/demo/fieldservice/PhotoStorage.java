package io.mateu.demo.fieldservice;

import io.mateu.uidl.data.IncomingFile;
import io.mateu.uidl.data.StoredFile;
import io.mateu.uidl.interfaces.FileStorage;
import io.mateu.uidl.interfaces.HttpRequest;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * A DEMO implementation of Mateu's {@link FileStorage} port: keeps each uploaded photo in a folder
 * of the temp directory ({@code field-service.uploads} overrides it), named by a random id, and
 * links it from {@link PhotosController}. Registering it is what lets an inspection's photo, taken
 * offline, be uploaded at the next sync (design/offline/protocol.md §6): the device asks a ticket
 * with {@code _offline-upload-ticket}, uploads the file to {@code /mateu/v3/upload} and pushes the
 * {@code mateu-file:} value it got back. A real application stores the files in its own store (a
 * disk, S3, a database…).
 */
@Component
public class PhotoStorage implements FileStorage {

  private static final Pattern ID = Pattern.compile("[0-9a-f-]{36}");

  private final Path root =
      Path.of(
              System.getProperty(
                  "field-service.uploads",
                  Path.of(System.getProperty("java.io.tmpdir"), "mateu-field-service-uploads")
                      .toString()))
          .toAbsolutePath()
          .normalize();

  @Override
  public StoredFile store(IncomingFile file, HttpRequest httpRequest) throws Exception {
    var id = UUID.randomUUID().toString();
    Files.createDirectories(root);
    var target = root.resolve(id);
    long size;
    try {
      size = Files.copy(file.content(), target);
    } catch (Exception tooLargeOrBroken) {
      Files.deleteIfExists(target);
      throw tooLargeOrBroken;
    }
    Files.writeString(root.resolve(id + ".meta"), file.contentType() + "\n" + file.name());
    return StoredFile.builder()
        .id(id)
        .name(file.name())
        .contentType(file.contentType())
        .size(size)
        .url("/field-photos/" + id)
        .build();
  }

  /** The stored file of {@code id}, when there is one (the id is checked: no path tricks). */
  Optional<Path> file(String id) {
    return inRoot(id, "").filter(Files::isRegularFile);
  }

  /** The content type of {@code id}, if it was stored here. */
  Optional<String> contentType(String id) throws java.io.IOException {
    var meta = inRoot(id, ".meta").filter(Files::isRegularFile);
    if (meta.isEmpty()) {
      return Optional.empty();
    }
    return Optional.of(Files.readString(meta.get()).split("\n", 2)[0]);
  }

  private Optional<Path> inRoot(String id, String suffix) {
    if (id == null || !ID.matcher(id).matches()) {
      return Optional.empty();
    }
    var path = root.resolve(id + suffix).normalize();
    return path.startsWith(root) ? Optional.of(path) : Optional.empty();
  }
}
