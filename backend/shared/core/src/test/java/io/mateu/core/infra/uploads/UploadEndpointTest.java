package io.mateu.core.infra.uploads;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.testutil.FakeHttpRequest;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.data.IncomingFile;
import io.mateu.uidl.data.StoredFile;
import io.mateu.uidl.data.UploadRequest;
import io.mateu.uidl.data.UploadTarget;
import io.mateu.uidl.interfaces.FileStorage;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class UploadEndpointTest {

  private static final HttpRequest ANONYMOUS =
      new FakeHttpRequest(RunActionRqDto.builder().build());

  @Test
  void sizesPrintLikeTheContractSays() {
    assertThat(UploadEndpoint.Sizes.format(512)).isEqualTo("512 bytes");
    assertThat(UploadEndpoint.Sizes.format(1024)).isEqualTo("1 KB");
    assertThat(UploadEndpoint.Sizes.format(1536)).isEqualTo("1.5 KB");
    assertThat(UploadEndpoint.Sizes.format(20L * 1024 * 1024)).isEqualTo("20 MB");
    assertThat(UploadEndpoint.Sizes.format(3L * 1024 * 1024 * 1024)).isEqualTo("3 GB");
  }

  @Test
  void acceptMatchesExtensionsWildcardsAndTypes() {
    assertThat(UploadEndpoint.Accept.allows("", "x.exe", "a/b")).isTrue();
    assertThat(UploadEndpoint.Accept.allows(".pdf", "X.PDF", "application/octet-stream")).isTrue();
    assertThat(UploadEndpoint.Accept.allows("image/*", "x", "image/png")).isTrue();
    assertThat(UploadEndpoint.Accept.allows("application/pdf", "x", "application/pdf; q=1"))
        .isTrue();
    assertThat(UploadEndpoint.Accept.allows(".pdf, image/*", "x.doc", "application/msword"))
        .isFalse();
  }

  @Test
  void aFileNameNeverCarriesAPath() {
    assertThat(UploadEndpoint.fileName("../../etc/passwd")).isEqualTo("passwd");
    assertThat(UploadEndpoint.fileName("C:\\Users\\me\\a.pdf")).isEqualTo("a.pdf");
    assertThat(UploadEndpoint.fileName("..")).isEqualTo("file");
    assertThat(UploadEndpoint.fileName(null)).isEqualTo("file");
  }

  @Test
  void aTicketExpires() {
    var ticket = UploadTickets.issue("", "f", 0, "", false, ANONYMOUS);
    assertThat(UploadTickets.verify(ticket, ANONYMOUS)).isNotNull();
    var original = UploadTickets.clock;
    try {
      UploadTickets.clock =
          Clock.fixed(
              Instant.now().plus(Duration.ofSeconds(UploadTickets.TTL_SECONDS + 60)),
              ZoneOffset.UTC);
      assertThat(UploadTickets.verify(ticket, ANONYMOUS)).isNull();
    } finally {
      UploadTickets.clock = original;
    }
  }

  @Test
  void aStoreIssuingTargetsAnswersThem() throws Exception {
    FileStorage direct =
        new FileStorage() {
          @Override
          public StoredFile store(IncomingFile file, HttpRequest httpRequest) {
            throw new UnsupportedOperationException();
          }

          @Override
          public boolean directUploads() {
            return true;
          }

          @Override
          public UploadTarget uploadTarget(UploadRequest upload, HttpRequest httpRequest) {
            return UploadTarget.builder()
                .url("https://bucket.example/put/1")
                .headers(Map.of("x-amz-acl", "private"))
                .file(StoredFile.builder().id("1").name(upload.name()).size(upload.size()).build())
                .build();
          }
        };
    var endpoint = new UploadEndpoint(() -> List.of(direct));
    var ticket = UploadTickets.issue("", "f", 0, "", false, ANONYMOUS);
    var answer = endpoint.target(ticket, "{\"name\":\"a b.pdf\",\"size\":7}", ANONYMOUS);
    assertThat(answer.status()).isEqualTo(200);
    var json = new ObjectMapper().readTree(answer.body());
    assertThat(json.get("url").asText()).isEqualTo("https://bucket.example/put/1");
    assertThat(json.get("method").asText()).isEqualTo("PUT");
    assertThat(json.get("headers").get("x-amz-acl").asText()).isEqualTo("private");
    assertThat(json.get("value").asText()).isEqualTo("mateu-file:1?name=a%20b.pdf&size=7");
    assertThat(endpoint.target(ticket, "{not json", ANONYMOUS).status()).isEqualTo(400);
    // the store vanished
    assertThat(new UploadEndpoint(List::of).target(ticket, "{}", ANONYMOUS).status())
        .isEqualTo(404);
  }

  /** GA review S11: a ticket sends its share of files, not an unlimited number for hours. */
  @Test
  void aTicketSendsItsShareOfFilesOnly() {
    UploadTickets.clearUses();
    var stored = new java.util.concurrent.atomic.AtomicInteger();
    FileStorage disk =
        (file, httpRequest) -> {
          stored.incrementAndGet();
          return StoredFile.builder().id("f" + stored.get()).name(file.name()).size(1).build();
        };
    var endpoint = new UploadEndpoint(() -> List.of(disk));
    var single = UploadTickets.issue("", "photo", 0, "", false, ANONYMOUS);
    for (int i = 0; i < UploadTickets.SINGLE_FILE_USES; i++) {
      assertThat(upload(endpoint, single).status()).isEqualTo(200);
    }
    assertThat(upload(endpoint, single).status()).isEqualTo(429);
    assertThat(stored.get()).isEqualTo(UploadTickets.SINGLE_FILE_USES);
    // a multiple field's ticket has a larger share, capped too
    System.setProperty(UploadTickets.MAX_FILES_PROPERTY, "15");
    try {
      var many = UploadTickets.issue("", "docs", 0, "", true, ANONYMOUS);
      for (int i = 0; i < 15; i++) {
        assertThat(upload(endpoint, many).status()).isEqualTo(200);
      }
      assertThat(upload(endpoint, many).status()).isEqualTo(429);
    } finally {
      System.clearProperty(UploadTickets.MAX_FILES_PROPERTY);
      UploadTickets.clearUses();
    }
  }

  /**
   * A field that accepts by EXTENSION accepts on the name alone, so the Content-Type the client
   * declares is unchecked there: it does not reach the store as the file's type.
   */
  @Test
  void aFileAcceptedByItsExtensionIsNotStoredUnderTheTypeTheClientDeclares() {
    UploadTickets.clearUses();
    var types = new java.util.ArrayList<String>();
    FileStorage disk =
        (file, httpRequest) -> {
          types.add(file.contentType());
          return StoredFile.builder()
              .id("f" + types.size())
              .name(file.name())
              .contentType(file.contentType())
              .size(1)
              .build();
        };
    var endpoint = new UploadEndpoint(() -> List.of(disk));
    try {
      var body = new java.io.ByteArrayInputStream("<script>1</script>".getBytes());
      var byExtension = UploadTickets.issue("", "photo", 0, ".png,.heic", true, ANONYMOUS);
      assertThat(endpoint.upload(byExtension, "a.png", "text/html", 18, body, ANONYMOUS).status())
          .isEqualTo(200);
      // an extension the server knows no type for: bytes, not what the client says they are
      assertThat(endpoint.upload(byExtension, "a.heic", "text/html", 18, body, ANONYMOUS).status())
          .isEqualTo(200);
      // accepted by its TYPE: the declared type is the one the field allowed, and it is kept
      var byType = UploadTickets.issue("", "doc", 0, ".png,application/pdf", true, ANONYMOUS);
      assertThat(endpoint.upload(byType, "a.bin", "application/pdf", 18, body, ANONYMOUS).status())
          .isEqualTo(200);
      // a field that accepts anything declares nothing to hold the client to
      var anything = UploadTickets.issue("", "any", 0, "", true, ANONYMOUS);
      assertThat(endpoint.upload(anything, "a.png", "text/x-own", 18, body, ANONYMOUS).status())
          .isEqualTo(200);
      assertThat(types)
          .containsExactly(
              "image/png", "application/octet-stream", "application/pdf", "text/x-own");
    } finally {
      UploadTickets.clearUses();
    }
  }

  /** The share is the TICKET's: another spelling of its signature is the same ticket. */
  @Test
  void aTicketsShareIsNotRenewedBySpellingItsSignatureAnotherWay() {
    UploadTickets.clearUses();
    var stored = new java.util.concurrent.atomic.AtomicInteger();
    FileStorage disk =
        (file, httpRequest) -> {
          stored.incrementAndGet();
          return StoredFile.builder().id("f" + stored.get()).name(file.name()).size(1).build();
        };
    var endpoint = new UploadEndpoint(() -> List.of(disk));
    try {
      var single = UploadTickets.issue("", "photo", 0, "", false, ANONYMOUS);
      for (int i = 0; i < UploadTickets.SINGLE_FILE_USES; i++) {
        assertThat(upload(endpoint, single).status()).isEqualTo(200);
      }
      assertThat(upload(endpoint, single).status()).isEqualTo(429);
      var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
      var head = single.substring(0, single.length() - 1);
      int last = alphabet.indexOf(single.charAt(single.length() - 1));
      for (int spare = 0; spare < 4; spare++) {
        var respelled = head + alphabet.charAt((last & ~3) | spare);
        if (!respelled.equals(single)) {
          assertThat(upload(endpoint, respelled).status()).as(respelled).isNotEqualTo(200);
        }
        assertThat(upload(endpoint, respelled + "=").status())
            .as(respelled + "=")
            .isNotEqualTo(200);
      }
      assertThat(stored.get()).isEqualTo(UploadTickets.SINGLE_FILE_USES);
    } finally {
      UploadTickets.clearUses();
    }
  }

  private static UploadEndpoint.Answer upload(UploadEndpoint endpoint, String ticket) {
    return endpoint.upload(
        ticket,
        "a.txt",
        "text/plain",
        1,
        new java.io.ByteArrayInputStream(new byte[] {1}),
        ANONYMOUS);
  }
}
