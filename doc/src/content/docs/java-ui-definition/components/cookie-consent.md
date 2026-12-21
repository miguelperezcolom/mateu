---
title: "CookieConsent"
---

A notice about cookies that floats over the page until the visitor closes it: a message, a link to read more and one button. It is a notice, with no way to decline or to choose categories.

## Basic usage

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
CookieConsent.builder()
    .message("We use cookies to remember your language and to count visits.")
    .learnMore("Cookie policy")
    .learnMoreLink("https://example.com/cookies")
    .dismiss("Got it")
    .position(CookieConsentPosition.BottomRight)
    .build()
```

`CookieConsent.builder().build()` works too, with texts of its own.

## Properties

| Property | Type | Default | Description |
|---|---|---|---|
| `message` | String | a short text in the UI's language | What the notice says |
| `learnMore` | String | `Learn more` | The link's text |
| `learnMoreLink` | String | — | The link's address. Without one, Vaadin links to a general page about cookies |
| `dismiss` | String | a short text in the UI's language | The button's text |
| `position` | `CookieConsentPosition` | — | `Top` or `Bottom` across the page, or a corner: `TopLeft`, `TopRight`, `BottomLeft`, `BottomRight`. Without one, Vaadin puts the notice at the top and the other renderers at the bottom |
| `cookieName` | String | `mateu-cookieconsent` | The cookie that remembers that the visitor closed it |
| `style` | String | — | Inline CSS |
| `cssClasses` | String | — | CSS class names |

## Usage

Add `CookieConsent` to your app's root `Form` content or footer so it appears on every page:

```java
Form.builder()
    .content(List.of(
        mainContent,
        CookieConsent.builder().build()
    ))
    .build()
```

The notice shows only while it has not been closed. Closing it writes the cookie `cookieName` with the value `dismiss`, for one year; to show it again to everybody, for instance after changing the policy, give it another name.

**See it live in the Explorer:** [FAQ, features, testimonials & cookies](https://explorer.mateu.io/components/display/landing-blocks)
