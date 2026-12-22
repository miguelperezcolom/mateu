package io.mateu.apptemplates.adminpanel.organization;

import java.time.LocalDateTime;

/** The organization the panel administers (contract resource {@code organizations}, key current). */
public record Organization(
    String id,
    String name,
    Plan plan,
    Region region,
    String owner,
    String billingEmail,
    int members,
    LocalDateTime createdAt) {

  public enum Plan {
    FREE,
    TEAM,
    ENTERPRISE
  }

  public enum Region {
    EU,
    US,
    APAC
  }
}
