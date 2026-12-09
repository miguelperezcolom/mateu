package com.example.bank;

import io.mateu.uidl.annotations.PlainText;
import io.mateu.uidl.annotations.Title;

/**
 * Where to get the codes: add the demo's secret to any authenticator app (Google Authenticator,
 * 1Password, Authy…) — or open the otpauth link on a phone that has one.
 */
@Title("Authenticator")
@PlainText
public class Authenticator {

  String howTo =
      "Add this key to your authenticator app; it then shows a new 6-digit code every 30 seconds."
          + " Type the current one when the bank asks you to confirm it's you.";

  String key = DemoTotpSecrets.SECRET;

  String link = "otpauth://totp/Mateu%20Bank:ana?secret=" + DemoTotpSecrets.SECRET + "&issuer=Mateu%20Bank";
}
