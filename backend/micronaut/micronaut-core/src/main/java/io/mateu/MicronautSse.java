package io.mateu;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.StreamHandover;
import io.mateu.dtos.UIIncrementDto;
import io.micronaut.http.HttpResponse;
import io.micronaut.http.HttpStatus;
import io.micronaut.http.MediaType;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * The streamed leg ({@code /v3/sse/}) of the generated controllers and the YAML mounts. A refusal
 * is answered 403 (401 when its user has to sign in) before the stream is committed: Micronaut does
 * not route an error of a {@code text/event-stream} route to {@link
 * MateuForbiddenExceptionHandler}, so a refused streamed action answered 500. The stream is
 * answered once its FIRST signal is known — a request is guarded lazily, as part of the stream —
 * and the client gets that same stream ({@link StreamHandover}), so leaving cancels the work.
 */
public final class MicronautSse {

  /** The request, run: what it streams. */
  @FunctionalInterface
  public interface Run {
    Flux<UIIncrementDto> get() throws Throwable;
  }

  private MicronautSse() {}

  public static Mono<HttpResponse<?>> stream(Run run) throws Throwable {
    Flux<UIIncrementDto> events;
    try {
      events = run.get();
    } catch (MateuForbiddenException e) {
      return Mono.just(refused(e));
    }
    return StreamHandover.afterFirstSignal(events)
        .<HttpResponse<?>>map(MicronautSse::sse)
        .onErrorResume(
            e -> MateuForbiddenException.find(e) != null,
            e -> Mono.just(refused(MateuForbiddenException.find(e))));
  }

  private static HttpResponse<?> sse(Flux<UIIncrementDto> events) {
    return HttpResponse.ok(events).contentType(MediaType.TEXT_EVENT_STREAM_TYPE);
  }

  private static HttpResponse<?> refused(MateuForbiddenException refusal) {
    return HttpResponse.<String>status(HttpStatus.valueOf(refusal.status()))
        .contentType(MediaType.TEXT_PLAIN_TYPE)
        .body(MateuForbiddenException.publicMessage());
  }
}
