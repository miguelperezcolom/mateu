# Deploy Mateu · 4/4 · Native image — LinkedIn draft (DO NOT POST without the owner's OK)

## English

Same Spring Boot app, same small container, one CPU:
• JVM: started in 3–4 s, ~180 MiB in use
• GraalVM native image: started in ~0.1 s, under 50 MiB in use

That's the Mateu starter on Mateu 3.3.0, measured after loading its screens. A Mateu app builds native the way its framework builds any app — Spring Boot, Micronaut or Quarkus — with no reflection configuration to write.

On a small VM it means 128 MB per app, and updates with almost no downtime.

The trade-offs, honestly: the build needs ~6 GB of memory (do it in CI, not on the VM), and peak throughput under sustained load is usually below a warmed-up JVM. For most back-office apps, irrelevant.

Last of four short videos on deploying Mateu. Video and guide in the first comment.

#GraalVM #Java #SpringBoot #NativeImage #OpenSource

First comment:
Video: <video link>
Guide: https://mateu.io/deploy/native-image/
Dockerfile: https://github.com/miguelperezcolom/mateu/blob/master/deploy/single-vm/Dockerfile.native

## Español

La misma app Spring Boot, el mismo contenedor pequeño, una CPU:
• JVM: arranca en 3–4 s, ~180 MiB en uso
• imagen nativa de GraalVM: arranca en ~0,1 s, menos de 50 MiB en uso

Es el starter de Mateu con Mateu 3.3.0, medido tras cargar sus pantallas. Una app de Mateu se compila en nativo igual que su framework compila cualquier app (Spring Boot, Micronaut o Quarkus), sin escribir configuración de reflexión.

En una VM pequeña significa 128 MB por app y actualizaciones casi sin corte.

Los inconvenientes, con honestidad: la compilación necesita ~6 GB de memoria (hazla en CI, no en la VM) y el rendimiento máximo bajo carga sostenida suele quedar por debajo de una JVM ya caliente. Para la mayoría de apps de back office, da igual.

Último de cuatro vídeos cortos sobre cómo desplegar Mateu. Vídeo y guía en el primer comentario.

#GraalVM #Java #SpringBoot #NativeImage #OpenSource

Primer comentario:
Vídeo: <enlace al vídeo>
Guía: https://mateu.io/deploy/native-image/
Dockerfile: https://github.com/miguelperezcolom/mateu/blob/master/deploy/single-vm/Dockerfile.native
