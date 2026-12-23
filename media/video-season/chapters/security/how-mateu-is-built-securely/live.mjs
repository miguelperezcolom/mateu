// F165 (security 1) — no app: two terminal scenes on the recorded commit. `threats` prints the STRIDE letter, area and threat
// of every row of the threat model on the real SDL page; `ci` prints the names of the security workflows.
const SDL = 'doc/src/content/docs/reference/secure-development-lifecycle.mdx';

export async function run(c) {
  c.term('threats', `grep -E '^\\| [STRIDE/]+ \\|' ${SDL} | cut -d'|' -f2,3,4 | sed 's/  */ /g' | column -t -s'|' | fold -s -w 110`, { cwd: '.' });
  c.term('ci', `grep -H -m1 '^name:' .github/workflows/{codeql,dependency-review,scorecard,zap-baseline,buid-and-publish}.yml`, { cwd: '.' });
}
