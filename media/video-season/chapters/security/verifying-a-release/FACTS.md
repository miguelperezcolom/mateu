# F167 — Verifying what you download

Written and run 2026-12-22 against v3.3.0. Results by hand: `SHA256SUMS` → `mateu-intellij-plugin-3.3.0.zip: OK`; gh attestation
verify → 2 attestations, `buid-and-publish.yml@refs/tags/v3.3.0`; Central has `mateu-core-3.3.0.jar.asc` (200,
`-----BEGIN PGP SIGNATURE-----`); SBOMs: maven 422, web-renderer 387, python 12, dotnet 7 components.

| Claim | Source |
|---|---|
| SHA256SUMS (the files it names), provenance for every file except SHA256SUMS, signatures per store, SBOMs | `doc/…/reference/verify-downloads.mdx` (table + sections); `.github/workflows/buid-and-publish.yml` (provenance job, SHA256SUMS, cyclonedx) |
| `--signer-workflow` requires the release workflow | verify-downloads.mdx |
| Central refuses unsigned uploads | verify-downloads.mdx "Maven Central (jars)" |
| A checksum proves the file; the attestation proves who built it | verify-downloads.mdx "SHA-256 checksums" |

Not shown, and why (report to the owner):
- **gpg --verify** of the jar: on 2026-12-22 the release key (RSA `5574EB5AE234110FD4C5CD2769C0F358947F0912`) was not on
  keyserver.ubuntu.com and keys.openpgp.org served it without a user ID, so `gpg` could not import it and the command in the
  guide ends in "Can't check signature: No public key". Owner action: publish the key with a verified user ID and print its
  fingerprint in the guide; then add a gpg scene.
- **A Trivy scan of the Maven SBOM**: for 3.3.0 it reports 1 CRITICAL (tomcat-embed-core 11.0.27) and 5 HIGH (jackson-core /
  jackson-databind 2.21.5), all with fixed versions. Reported to the SDL work; to be fixed by a dependency bump, not filmed.

Corrected 2026-12-22 (review), re-recorded on master at 52965afa:
- Every terminal runs in its own empty `mkdtemp` directory and shows exactly the command that ran (`gh release download`
  carries `--repo miguelperezcolom/mateu`; the SBOM loop shows the real glob).
- SHA256SUMS: the video says only that it covers the files named inside it (the set differs per release). The v3.3.0 asset was corrected on 2026-12-22 at 22:42 UTC after a release bug (15 lines, now including the 4 SBOMs; the 5 `.nupkg` are still not in it); the `sums` scene was re-recorded from the corrected asset.
- Provenance on every file except SHA256SUMS itself: checked by hand on a `.nupkg`, an SBOM and `mateu-desktop-update.json` (all `slsa.dev/provenance/v1`).
- The `sums` and `central` scenes were under 10 s (a YouTube chapter needs ≥ 10 s): narration lengthened.
