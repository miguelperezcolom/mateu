# LinkedIn — Real User Monitoring and one trace per click (DRAFT)

> **DRAFT: not posted.** The owner reviews and posts. Attach the dashboard screenshot
> (`doc/public/images/docs/observability/rum-dashboard.png`) or the trace one (`rum-trace.png`), or the
> video when it is rendered. Post after the PR is merged and 3.5 is released, with the docs link live.

---

## English

Your server says 40 ms. Your user says the button takes two seconds.

Both are right. Server metrics stop when the response leaves. The user waits for the network, for the
browser to apply the answer, for the paint.

Mateu 3.5 adds opt-in Real User Monitoring, built into the framework:

🖱️ Each action is timed in the browser, from the click to the painted answer, split into network and
render, by route template and action name. Core Web Vitals, route loads and long tasks too.

📈 It is recorded through your own OpenTelemetry, as histograms next to the server's metrics. No
extra agent and no third-party script.

🔗 One click is one trace. Measured tabs send a W3C traceparent, so the trace runs from the user's wait
through Mateu, your HTTP calls and your queries, and back.

🧯 When the user sees an error, its log line lands inside the same trace. In Grafana you go from the
log line straight to the trace (Loki → Tempo), and from a slow bucket to its trace through exemplars.
In Datadog: the Agent's OTLP receiver, and APM shows the logs with the trace.

🔒 Off by default and sampled per tab. No PII, no field values, no URLs with ids. Every label is bounded.

It works on Java (every adapter), .NET, Python and TypeScript, which all pass the same conformance
corpus. In the browser: Vaadin, Aura and Redwood.

A runnable demo with grafana/otel-lgtm and a ready dashboard is in the repo.

📖 https://mateu.io/deploy/real-user-monitoring/

#OpenTelemetry #Observability #Java #DotNet #Python #Grafana #WebPerformance #Mateu

---

## Español

Tu servidor dice 40 ms. Tu usuario dice que el botón tarda dos segundos.

Los dos tienen razón. Las métricas del servidor acaban cuando sale la respuesta, pero el usuario espera
a la red, a que el navegador aplique la respuesta y a que se pinte.

Mateu 3.5 trae Real User Monitoring opcional, integrado en el framework:

🖱️ Cada acción se mide en el navegador, desde el clic hasta la respuesta pintada, separando red y
render, por plantilla de ruta y nombre de acción. También Core Web Vitals, cargas de ruta y tareas
largas.

📈 Se registra con tu propio OpenTelemetry, como histogramas junto a las métricas del servidor. Sin
agente extra y sin scripts de terceros.

🔗 Un clic es una traza. Las pestañas medidas envían un traceparent W3C, así que la traza va desde la
espera del usuario, pasa por Mateu, tus llamadas HTTP y tus consultas, y vuelve.

🧯 Si el usuario ve un error, su línea de log queda dentro de esa misma traza. En Grafana pasas de la
línea de log a la traza (Loki → Tempo), y de un bucket lento a su traza con exemplars. En Datadog: el
receptor OTLP del Agent, y APM muestra los logs junto a la traza.

🔒 Desactivado por defecto y muestreado por pestaña. Sin datos personales, sin valores de campos, sin
URLs con ids. Todas las etiquetas están acotadas.

Funciona en Java (todos los adaptadores), .NET, Python y TypeScript, que pasan el mismo corpus de
conformidad. En el navegador: Vaadin, Aura y Redwood.

En el repo hay una demo ejecutable con grafana/otel-lgtm y un dashboard listo.

📖 https://mateu.io/deploy/real-user-monitoring/

#OpenTelemetry #Observabilidad #Java #DotNet #Python #Grafana #Rendimiento #Mateu
