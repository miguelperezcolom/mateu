package io.mateu.uidl.data;

import java.text.NumberFormat;
import java.util.Currency;
import java.util.Locale;
import lombok.Builder;

/**
 * An amount of money: a value in a currency.
 *
 * @param currency the ISO 4217 code ("EUR")
 * @param value the amount
 * @param locale the locale to write it in ("es-ES"), whatever the page's; null to follow the page's
 */
@Builder
public record Amount(String currency, double value, String locale) {

  /** An amount written the way the page's locale writes it. */
  public Amount(String currency, double value) {
    this(currency, value, null);
  }

  /** The amount as text, in its own locale, or in the JVM's when it has none. */
  @Override
  public String toString() {
    Currency currentCurrency = Currency.getInstance(currency);
    NumberFormat currencyFormatter =
        locale == null || locale.isBlank()
            ? NumberFormat.getCurrencyInstance()
            : NumberFormat.getCurrencyInstance(Locale.forLanguageTag(locale.replace('_', '-')));
    currencyFormatter.setCurrency(currentCurrency);
    return currencyFormatter.format(value);
  }
}
