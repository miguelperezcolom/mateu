# Mateu starter — TypeScript / Node

The smallest complete Mateu app on Node: an app shell with a menu, a home page and a CRUD over
`Product`. See [`AGENTS.md`](AGENTS.md) for the layout, how to run it and the rules.

```bash
npm install && npm start     # http://localhost:8080 (MATEU_UI=<mateu-vaadin jar> for the web page)
```

Inside the Mateu repository `@mateu-io/server` resolves to `backend/typescript` (a `file:` dependency):
build it first (`cd ../../backend/typescript && npm ci && npm run build`). Outside
the repository it comes from npm: `npm install @mateu-io/server`, since 3.4.
