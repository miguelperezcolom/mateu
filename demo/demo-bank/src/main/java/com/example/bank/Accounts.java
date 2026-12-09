package com.example.bank;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** The demo's one account and its movements, in memory (the view models are created per request). */
public final class Accounts {

  private static BigDecimal balance = new BigDecimal("2500.00");
  private static final List<String> MOVEMENTS = Collections.synchronizedList(new ArrayList<>());

  private Accounts() {}

  public static synchronized BigDecimal balance() {
    return balance;
  }

  public static synchronized void transfer(String payee, BigDecimal amount) {
    if (amount.compareTo(balance) > 0) {
      throw new io.mateu.uidl.UserFacingException("Not enough money", "The balance is " + balance + " €.");
    }
    balance = balance.subtract(amount);
    MOVEMENTS.add(0, "Sent " + amount + " € to " + payee);
  }

  public static List<String> movements() {
    return List.copyOf(MOVEMENTS);
  }
}
