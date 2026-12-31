---
title: "Mateu vs traditional stack"
---

The difference between Mateu and a traditional stack is not a matter of tooling — it is a matter of where the UI definition lives and how many times you have to say the same thing.

## A concrete scenario

Imagine adding a `discount` field to an order management screen.

**Traditional stack:**

1. Add `discount` to the domain model
2. Add `discount` to the API response DTO
3. Add `discount` to the OpenAPI spec
4. Add `discount` to the TypeScript interface
5. Add the field to the React form component
6. Add validation to the frontend form
7. Handle the updated API response in the frontend state

Seven steps. Multiple files across two codebases.

**Mateu:**

1. Add `discount` to `OrderEditor` with `@DecimalMin("0")`

One step. One file.

## Side-by-side comparison

| Concern | Traditional stack | Mateu |
|---|---|---|
| UI definition | frontend components (JSX / templates) | Java ViewModel class — or the same model [authored as YAML](/define/yaml/pages/) |
| Validation | frontend library (Zod, Yup, etc.) + backend | Bean Validation, once |
| Routing | frontend router (React Router, etc.) | `@UI` (mounts) + `routes.yaml` (inner routes) |
| Navigation | frontend nav config | `@Menu` annotations |
| Relationships | frontend API call + state | `@Lookup` + backend supplier |
| Browser feedback | frontend toast / notification library | return `Message` from action |
| Model | backend model + API DTO + frontend type | one Java class |
| Integration point | the browser (one API call + token per data source) | the server (client speaks one protocol with one endpoint) |
| Deployment | backend + frontend build + CDN | one Java application |
| Scaling | stateful sessions or session replication (in some cases) | stateless, no affinity |
| Design system | bundled into frontend | pluggable renderer |

## A JavaScript framework, module federation and AI

A common alternative today: let AI write the frontends, and join them with
module federation. It is a good answer to some questions, and it leaves others where they were.

| | JS framework + module federation + AI | Mateu |
|---|---|---|
| The API that feeds the screen | still needed; AI writes it faster | not needed: the screen calls your use cases |
| What you review and maintain | a frontend per application | the description of each screen |
| What teams share at run time | JavaScript bundles and the versions of their libraries | a description of the screen, drawn by one renderer |
| Making applications look alike | a design system, and someone to see that it is followed | the renderer does it |
| A screen outside the usual patterns | no limit | a [custom component](/java-user-manual/advanced/custom-web-components/), or another tool for that screen |
| People and examples available | plenty, and AI knows it very well | few, and AI needs [the reference files](/ai-assistant-reference/) |

**Module federation** solves one problem: several teams deploying parts of the same web page
separately. If you have few teams, a single well-organised JavaScript application is simpler than
either option.

**AI** helps in both columns. It makes code cheap to write, not cheap to own: with thirty internal
applications, the question is who looks after thirty frontends two years from now.
[Mateu and AI](/mateu-about/mateu-and-ai/) goes further into this.

**What you should ask about Mateu** is who keeps it going. It is a small project, and
[Governance and continuity](/mateu-about/governance-and-continuity/) answers that openly. The best
test is a real one: build one application with it, including its hardest screen, and measure how long
it takes to reach production and what it costs to change afterwards.

## What the traditional stack is still better at

Consumer-facing products with complex animations, highly custom interactions, and brand-specific visual design benefit from a dedicated frontend application. Frontend frameworks give experienced teams precise control over the user experience.

Mateu does not try to compete with this. The target is the class of applications where the frontend split is cost without commensurate benefit.

## The other comparison

Screens can also be authored as data and edited visually, which puts Mateu next to a different set
of tools — Oracle Visual Builder, OutSystems, Retool and friends. That comparison turns on where the
model lives and what happens when you outgrow the tool: see
[Mateu vs visual builders](/mateu-about/comparison-low-code/).

## When to choose Mateu

Choose Mateu when:

- the audience is internal (employees, operators, admins)
- the UI is primarily data-driven (lists, forms, filters, actions)
- the team is backend-heavy and frontend expertise is limited or expensive
- maintaining a separate frontend application is a burden rather than an asset
- you need to ship fast and keep maintenance cost low

## When not to choose Mateu

Do not choose Mateu when:

- the product is consumer-facing and visual differentiation is important
- the UI requires complex client-side state that goes beyond forms and lists
- you need fine-grained control over animations, gestures, or real-time interactions
- the team has strong frontend expertise and wants to use it

## The core tradeoff

Mateu gives you speed and simplicity at the cost of frontend flexibility. For the right applications, that is an excellent trade.

## Related

- [Why Mateu](/mateu-about/why-mateu) — the problem and what you gain
- [Use cases](/use-cases) — types of applications where Mateu fits
