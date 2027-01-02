package io.mateu.uidl;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class HumanizerTest {

  @Test
  void aVersionOrACodeStaysInOnePiece() {
    assertThat(Humanizer.toUpperCaseFirst("tasksV2")).isEqualTo("Tasks V2");
    assertThat(Humanizer.toUpperCaseFirst("s3Bucket")).isEqualTo("S3 bucket");
    assertThat(Humanizer.toUpperCaseFirst("h2Console")).isEqualTo("H2 console");
    assertThat(Humanizer.toUpperCaseFirst("W1Hotel")).isEqualTo("W1 hotel");
  }

  @Test
  void aNumberAfterAWordIsAWordOfItsOwn() {
    assertThat(Humanizer.toUpperCaseFirst("line1")).isEqualTo("Line 1");
    assertThat(Humanizer.toUpperCaseFirst("ROOM1")).isEqualTo("Room 1");
    assertThat(Humanizer.toUpperCaseFirst("Order2Page")).isEqualTo("Order 2 page");
  }

  @Test
  void idsAreNotTouched() {
    assertThat(Humanizer.toCamelCase("Tasks v2")).isEqualTo("tasksV2");
  }

  @org.junit.jupiter.api.Test
  void anApostropheDoesNotSplitAWord() {
    org.junit.jupiter.api.Assertions.assertEquals(
        "Vehicle's driver", Humanizer.toUpperCaseFirst("Vehicle's driver"));
    org.junit.jupiter.api.Assertions.assertEquals(
        "Driver’s", Humanizer.toUpperCaseFirst("DRIVER’S"));
  }
}
