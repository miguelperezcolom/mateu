// F167 (security 3) — run for real against the published v3.3.0 release, each command in a fresh temporary directory.
// Needs gh (signed in), jq, curl, network. gh attestation prints its readable report only to a terminal, so --format json + jq
// prints the same verified facts.
const V = '3.3.0';
const TMP = 'cd "$(mktemp -d)" && ';
const WF = 'miguelperezcolom/mateu/.github/workflows/buid-and-publish.yml';

export async function run(c) {
  c.term('sums', `${TMP}gh release download v${V} --repo miguelperezcolom/mateu --pattern SHA256SUMS --pattern mateu-intellij-plugin-${V}.zip && shasum -a 256 --check --ignore-missing SHA256SUMS`,
    { cwd: '.', show: `gh release download v${V} --pattern SHA256SUMS --pattern mateu-intellij-plugin-${V}.zip && shasum -a 256 --check --ignore-missing SHA256SUMS` });
  c.term('provenance', `${TMP}gh release download v${V} --repo miguelperezcolom/mateu --pattern mateu-intellij-plugin-${V}.zip && gh attestation verify mateu-intellij-plugin-${V}.zip --repo miguelperezcolom/mateu --signer-workflow ${WF} --format json | jq -r '.[0].verificationResult | "verified:  \\(.signature.certificate.sourceRepositoryURI)", "tag:       \\(.signature.certificate.sourceRepositoryRef)", "workflow:  \\(.signature.certificate.buildSignerURI)", "predicate: \\(.statement.predicateType)"'`,
    { cwd: '.', show: `gh attestation verify mateu-intellij-plugin-${V}.zip --repo miguelperezcolom/mateu --signer-workflow ${WF} --format json | jq …` });
  c.term('central', `B=https://repo1.maven.org/maven2/io/mateu/mateu-core/${V}; curl -s -o /dev/null -w "mateu-core-${V}.jar      %{http_code}\\n" $B/mateu-core-${V}.jar; curl -s -o /dev/null -w "mateu-core-${V}.jar.asc  %{http_code}\\n" $B/mateu-core-${V}.jar.asc; curl -s $B/mateu-core-${V}.jar.asc | head -1`,
    { cwd: '.' });
  c.term('sbom', `${TMP}gh release download v${V} --repo miguelperezcolom/mateu --pattern 'mateu-${V}-*.cdx.json' && for f in mateu-${V}-*.cdx.json; do echo "$f  $(jq '.components|length' $f) components"; done`,
    { cwd: '.', show: `gh release download v${V} --pattern 'mateu-${V}-*.cdx.json' && for f in *.cdx.json; do echo "$f  $(jq '.components|length' $f) components"; done` });
}
