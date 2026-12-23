# mateu-vaadin

The Vaadin (Lumo) web renderer of [Mateu](https://mateu.io): the `<mateu-ui>` element that draws any
Mateu UI — a Java, C#, Python or YAML backend, or a static bundle — served on the `/mateu/v3` wire.

The bundle is a self-contained ES module (Lit, the Vaadin components and Mateu's client are inside
it), built at the same version as each Mateu release. **It is not published on npm.** The package
called `mateu-vaadin` there stops at `0.0.15`, from before 3.0, and does not work with 3.x (against a
3.3 app the menu does not navigate and pages lose values): do not use it, nor a CDN link to it. It
will be published as `@mateu-io/vaadin`.

Every Mateu app that depends on `io.mateu:mateu-vaadin` serves the file at `/assets/mateu-vaadin.js`,
at the version that app runs; load it from there:

```html
<script type="module" src="https://your-app.example.com/assets/mateu-vaadin.js"></script>

<mateu-ui baseUrl="https://your-app.example.com"></mateu-ui>
```

Guide: [Embedded UI](https://mateu.io/java-user-manual/use-cases/embedded-ui/).

Apache-2.0.
