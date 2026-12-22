package io.mateu.dtos;

/**
 * Setting an authenticator app up, in a {@link StepUpChallengeDto}: shown once, to the signed-in
 * user, before anything is stored as theirs (3.4).
 *
 * @param uri the {@code otpauth://} URI — a link to it opens the authenticator on a phone
 * @param secret the same secret in Base32, for typing it by hand
 * @param qr the QR code of {@code uri} as an SVG {@code data:} URL — draw it in an {@code <img>}
 */
public record StepUpEnrolmentDto(String uri, String secret, String qr) {

  @Override
  public String toString() {
    return "StepUpEnrolmentDto[…]";
  }
}
