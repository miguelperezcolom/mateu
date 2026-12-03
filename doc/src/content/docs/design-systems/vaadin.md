---
title: "Vaadin"
description: "Mateu's default renderer, built on Vaadin Lumo web components."
---

The Vaadin renderer is Mateu's default frontend. It uses Vaadin Lumo web components and works with Spring Boot, Quarkus, Micronaut, and Helidon.

![A form rendered by the Vaadin renderer](/images/docs/design-systems/basic-form-vaadin.png)

**Demo:** https://museums.ec1.mateu.io/ — and every component in the [Mateu Explorer](https://explorer.mateu.io)

## Add to your project

```xml
<dependency>
    <groupId>io.mateu</groupId>
    <artifactId>mateu-vaadin</artifactId>
    <version>MATEU_VERSION</version>
</dependency>
```

This is the renderer used in all Mateu quickstart guides and examples.

Prefer Vaadin's newer **Aura** theme? The same renderer ships themed with Aura as
`mateu-vaadin-aura` — see [Vaadin with Aura](/design-systems/vaadin-aura/).

## Characteristics

- Clean, professional look suited for business applications
- Full component coverage: forms, grids, dialogs, notifications, charts
- Light and dark mode support
- Accessibility-first

## Related

- [Design systems overview](/design-systems/)
- [Bring your own design system](/design-systems/bring-your-own-design-system/)
- [Quickstart](/java-user-manual/start-here/quickstart/)
