// F167 (security 3) — run for real against the published v3.3.0 release. Needs gh (signed in), jq, curl, network.
// Rule: the command on screen is exactly the command that ran. Each terminal runs in its own fresh, empty directory
// (mkdtemp), so every download is part of the command shown. gh attestation prints its readable report only to a
// terminal, so --format json + jq prints the verified facts.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const V = '3.3.0';
const REPO = 'miguelperezcolom/mateu';
const WF = `${REPO}/.github/workflows/buid-and-publish.yml`;
const empty = () => mkdtempSync(join(tmpdir(), 'mateu-verify-'));

export async function run(c) {
  c.term('sums', `gh release download v${V} --repo ${REPO} --pattern SHA256SUMS --pattern mateu-intellij-plugin-${V}.zip && shasum -a 256 --check --ignore-missing SHA256SUMS`,
    { cwd: empty() });
  c.term('provenance', `gh release download v${V} --repo ${REPO} --pattern mateu-intellij-plugin-${V}.zip && gh attestation verify mateu-intellij-plugin-${V}.zip --repo ${REPO} --signer-workflow ${WF} --format json | jq -r '.[0].verificationResult | .signature.certificate.sourceRepositoryRef, .signature.certificate.buildSignerURI, .statement.predicateType'`,
    { cwd: empty() });
  c.term('central', `B=https://repo1.maven.org/maven2/io/mateu/mateu-core/${V}; curl -s -o /dev/null -w "mateu-core-${V}.jar      %{http_code}\\n" $B/mateu-core-${V}.jar; curl -s -o /dev/null -w "mateu-core-${V}.jar.asc  %{http_code}\\n" $B/mateu-core-${V}.jar.asc; curl -s $B/mateu-core-${V}.jar.asc | head -1`,
    { cwd: empty() });
  c.term('sbom', `gh release download v${V} --repo ${REPO} --pattern 'mateu-${V}-*.cdx.json' && for f in mateu-${V}-*.cdx.json; do echo "$f  $(jq '.components|length' $f) components"; done`,
    { cwd: empty() });
}
