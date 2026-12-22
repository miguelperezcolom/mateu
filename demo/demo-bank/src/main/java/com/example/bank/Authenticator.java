package com.example.bank;

import io.mateu.uidl.annotations.PlainText;
import io.mateu.uidl.annotations.Title;

/** How the codes work: the authenticator is set up the first time the bank asks. */
@Title("Authenticator")
@PlainText
public class Authenticator {

  String howTo =
      "The first time the bank asks you to confirm it's you (a transfer, a new payee), it shows a QR"
          + " code: scan it with any authenticator app (Google or Microsoft Authenticator, 1Password,"
          + " Authy…) — or, on a phone, tap the link that opens it — and type the 6-digit code it"
          + " shows. From then on, type the current code whenever you are asked. (Demo: the bank"
          + " forgets your authenticator when it restarts.)";
}
