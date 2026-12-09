---
title: "SAP UI5 (retired)"
description: "The old SAP UI5 renderer was retired; the SAP Fiori renderer (mateu-ui5, 3.0.8) replaces it."
---

:::caution[Replaced]
The old SAP UI5 renderer (`sapui5-lit`) was **retired**. Since 3.0.8 SAP's design system has a new
renderer, built on UI5 Web Components and the Fiori floorplans: see
[SAP Fiori](/design-systems/sap-fiori/) (`mateu-ui5`).
:::

## If you used it

Depend on `mateu-ui5` instead — your `@UI` classes, YAML definitions and backend code do not
change, because every renderer consumes the same wire model:

```xml
<dependency>
    <groupId>io.mateu</groupId>
    <artifactId>mateu-ui5</artifactId>
    <version>MATEU_VERSION</version>
</dependency>
```

## Related

- [Design systems overview](/design-systems/)
