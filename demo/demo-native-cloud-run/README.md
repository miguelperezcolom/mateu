# Mateu native on Cloud Run (Quarkus + Firestore + Redwood)

The source of Mateu's public native demo: a small product catalogue built with Quarkus and
[`quarkus-mateu`](https://github.com/quarkiverse/quarkus-mateu). It is compiled to a GraalVM native
executable, runs on Google Cloud Run and keeps its data in Firestore. There is no frontend code:
the screens are the Java classes in `src/main/java/com/example/app`, and the same classes are drawn
by two renderers, Mateu's default one on Cloud Run and the Redwood one on Netlify.

You can try it in two ways:

| URL | What serves the page |
| --- | --- |
| https://mateu-native-demo-964968728444.europe-west1.run.app | The app out of the box: Quarkus serves the default renderer's assets and the UI calls (`/mateu/v3/…`) |
| https://mateu-native-demo.netlify.app | Netlify serves a static Redwood front end, and its UI calls go to the same Cloud Run backend |

The Netlify version shows two things. Static assets can come from somewhere else, such as a CDN,
with the backend answering only the API. And the renderer can be swapped without touching a single
class.

## What is in it

- `Shell`: the app shell (`@UI("")`), with a menu holding `Hello` and `Products`.
- `Products`: an `AutoCrud<Product>`. Listing, search, sort, create, edit and delete are all
  derived from the `Product` record.
- `ProductStore`: the `CrudStore` backed by Firestore (collection `products`). It seeds four sample
  products the first time it finds the collection empty.
- `ResetResource`: `POST /internal/reset` puts the four samples back. It only answers a request
  whose `X-Reset-Token` header matches `DEMO_RESET_TOKEN`; when that variable is unset, it refuses
  every call.

## Choosing the renderer

`pom.xml` takes the renderer from the property `mateu.renderer`. By default that is `mateu-vaadin`,
the renderer `quarkus-mateu` brings. The `redwood` profile switches to `mateu-redwood` and leaves
the default one out:

```bash
mvn package               # the default renderer (what Cloud Run serves)
mvn -Predwood package     # the same app drawn by the Redwood renderer
```

## Run it locally

```bash
mvn quarkus:dev        # Dev Services starts the Firestore emulator (needs Docker)
```

Open http://localhost:8080.

## Build native and deploy to Cloud Run

Cloud Run runs linux/amd64 and native images do not cross-compile, so the native executable is
built in a container. `Dockerfile` builds it with Mandrel and copies it onto
`ubi9-quarkus-micro-image`. `cloudbuild.yaml` runs that build on Cloud Build, using an 8-CPU machine
so `native-image` has enough memory:

```bash
gcloud builds submit --config cloudbuild.yaml       # → europe-west1-docker.pkg.dev/$PROJECT/mateu/native-demo

gcloud run deploy mateu-native-demo \
  --image europe-west1-docker.pkg.dev/$PROJECT/mateu/native-demo:latest \
  --region europe-west1 --execution-environment gen2 --memory 512Mi --cpu 1 \
  --min-instances 0 --max-instances 1 --cpu-boost --allow-unauthenticated \
  --service-account <a service account with roles/datastore.user> \
  --set-env-vars MATEU_CORS_ALLOWED_ORIGINS=https://<your-site>.netlify.app,DEMO_RESET_TOKEN=<a random token>
```

Set `quarkus.google.cloud.project-id` in `application.properties` to your own project. On Cloud Run
the Firestore credentials come from the service's identity, so no key file is needed.

`Dockerfile.jvm` and `cloudbuild-jvm.yaml` build the same app on the JVM, for comparing startup
time and memory with the native image.

## The static front end on Netlify

```bash
front/build-site.sh https://<your-service>.run.app
netlify deploy --prod --dir front/site
```

The site is the Redwood renderer's ready-made site, as it comes in its jar
([Deploy a renderer to a CDN](https://mateu.io/deploy/renderer-on-a-cdn/)). `build-site.sh` builds
nothing and patches no code:

1. It fetches `io.mateu:mateu-redwood` of the Mateu version in `pom.xml` (`<mateu.version>`, or the
   `MATEU_VERSION` environment variable), so the page and the backend speak the same wire version.
2. It copies the jar's `static/` folder (`index.html` and `_redwood/`) into `front/site`. That
   `index.html` is the deployable page: the Redwood app in hosted mode, with hash routes such as
   `#/products`.
3. It writes the backend URL in the page's one setting, `<meta name="mateu-backend">`, so the page
   calls Cloud Run directly. CORS allows that origin through `MATEU_CORS_ALLOWED_ORIGINS`.
4. It writes a `_redirects` file that proxies `/mateu/*` to the backend. Because of that, the
   site's own address also works in the Mateu phone and desktop apps (a QR code of the page or a
   pasted link): they call `<site>/mateu/v3/…`, and Netlify forwards the calls.

The page could use that proxy too (leave the meta tag empty), with no CORS at all. It calls the
backend directly instead because each call through Netlify's proxy takes about 150–300 ms longer,
and Netlify holds back streamed answers (SSE) until they end and cuts them at about 30 s.

## Nightly data reset

The demo is public and writable, so a Cloud Scheduler job puts the sample data back every night:

```bash
gcloud scheduler jobs create http mateu-demo-daily-reset \
  --location europe-west1 --schedule "0 4 * * *" --time-zone Europe/Madrid \
  --uri https://<your-service>.run.app/internal/reset --http-method POST \
  --headers X-Reset-Token=<the same token as DEMO_RESET_TOKEN>
```

Keep the token out of the repository. This folder's `.gitignore` lists `.reset-token`, for when you
keep it in a local file.

## Versions

The Mateu version is set by `<mateu.version>` in `pom.xml`, and `scripts/bump-example-version.sh`
moves it after each release. The deployed demo may run an earlier version than this file names.
