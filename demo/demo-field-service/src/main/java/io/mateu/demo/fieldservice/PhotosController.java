package io.mateu.demo.fieldservice;

import java.nio.file.Files;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * Serves back the photos {@link PhotoStorage} keeps — the {@code url} of each stored reference. A
 * real application would check that the caller may read the file; this demo serves them all.
 */
@RestController
public class PhotosController {

  private final PhotoStorage storage;

  public PhotosController(PhotoStorage storage) {
    this.storage = storage;
  }

  @GetMapping("/field-photos/{id}")
  public ResponseEntity<Resource> photo(@PathVariable String id) throws Exception {
    var file = storage.file(id);
    var type = storage.contentType(id);
    if (file.isEmpty() || type.isEmpty()) {
      return ResponseEntity.notFound().build();
    }
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(type.get()))
        .contentLength(Files.size(file.get()))
        .body(new FileSystemResource(file.get()));
  }
}
