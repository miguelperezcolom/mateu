# Threat model — template (STRIDE)

Copy this section into any design note that adds or changes a trust boundary: a new endpoint, transport,
credential or stored secret; a renderer of user content; a generator template or an importer; a setting
that opens access. Keep it short — a table that is read beats an essay that is not. The rows that survive
review go into the product's public *Secure development lifecycle* page in the same pull request.

Canonical process: [`design/secure-development-lifecycle.md`](https://github.com/miguelperezcolom/mateu/blob/master/design/secure-development-lifecycle.md) §5.1.

> Public repository: describe threats and mitigations in general terms. A vulnerability found while
> writing this goes through the embargo procedure (§6.3), not into this table.

## Threat model

**Scope.** What is new or changed, in one sentence.

**Assets.** What an attacker would want: data, credentials, the ability to act as someone, availability.

**Callers and trust boundaries.** Who reaches the new code, through which door, and what each side trusts.

```text
 <caller> ──<channel>──▶ <component> ──▶ <store / downstream>
```

**Untrusted input.** Every value that crosses a boundary inward (body, header, definition, model, event,
LLM output, file name…) and where it is validated.

| | Threat | Mitigation (where, which test) | Open (who handles it) |
|---|---|---|---|
| S — Spoofing | Someone claims an identity or a channel they do not have | | |
| T — Tampering | Data, definitions, models or messages changed in transit or at rest; injection into an expression, query, template, path, URL or HTML | | |
| R — Repudiation | An action that cannot be attributed later | | |
| I — Information disclosure | Data, secrets, tokens or internals that reach someone who should not see them (responses, logs, errors, LLMs) | | |
| D — Denial of service | Unbounded size, depth, count, time or fan-out | | |
| E — Elevation of privilege | A caller reaches an operation, a type, a namespace or a tenant it may not | | |

**Defaults.** Is it closed by default? Which switch opens it, and is that switch listed in the
secure-defaults page?

**Parity.** Which backends, transports or renderers have the feature, and does each one enforce the same rule?

**Tests.** The test that fails without each mitigation (name it).

**Review.** Reviewer, date, and the answers to the product's security review checklist.
