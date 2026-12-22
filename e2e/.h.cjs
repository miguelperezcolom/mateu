const { chromium } = require('playwright');
const SP = '*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}';
const FIX = process.argv[3] || '';
const probe = () => { const hs = [...document.querySelectorAll('.oj-table-column-header-text')]; const t = document.querySelector('oj-table');
  return { cut: hs.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map((e) => e.textContent.trim()), table: [t.scrollWidth, t.clientWidth], hscroll: document.documentElement.scrollWidth > innerWidth + 1 }; };
(async () => { const b = await chromium.launch(); for (const w of [1440, 1024, 720]) { const g = await b.newPage({ viewport: { width: w, height: 900 } });
 await g.goto(process.argv[2]); await g.waitForTimeout(6000); if (FIX) await g.addStyleTag({ content: FIX });
 const a = await g.evaluate(probe); await g.addStyleTag({ content: SP }); await g.waitForTimeout(800); const s = await g.evaluate(probe);
 console.log(w, 'plain', JSON.stringify(a), 'spaced', JSON.stringify(s)); await g.close(); } await b.close(); })();
