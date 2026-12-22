# Deploy Mateu · 2/4 · One VM with docker compose and Caddy — LinkedIn draft (DO NOT POST without the owner's OK)

## English

The smallest production setup for a Java business app is still a good one: one VM.

docker compose + Caddy in front:
• HTTPS by itself — Caddy gets and renews the Let's Encrypt certificate
• only Caddy publishes ports; the app is reachable only on an internal network (Docker's published ports bypass ufw — worth knowing)
• every container capped in memory and CPU, read-only filesystem, no Linux capabilities
• keys-only SSH, ufw, fail2ban, unattended security upgrades

The Mateu-specific bit: long-running actions stream server-sent events, so the proxy must not buffer or compress them — the Caddyfile in the guide handles it.

Our own public demos moved onto exactly this: a dozen containers on one VM, about 2 GB in use.

Video, guide and ready-to-copy files in the first comment.

#Java #Docker #Caddy #Hetzner #DevOps #OpenSource

First comment:
Video: <video link>
Guide: https://mateu.io/deploy/single-vm-docker-compose/
Files: https://github.com/miguelperezcolom/mateu/tree/master/deploy/single-vm

## Español

La configuración de producción más pequeña para una aplicación de negocio en Java sigue siendo buena: una VM.

docker compose con Caddy delante:
• HTTPS solo: Caddy obtiene y renueva el certificado de Let's Encrypt
• solo Caddy publica puertos; la app solo es accesible en una red interna (ojo: los puertos publicados por Docker se saltan ufw)
• cada contenedor con límite de memoria y CPU, sistema de ficheros de solo lectura y sin capacidades de Linux
• SSH solo con claves, ufw, fail2ban y actualizaciones de seguridad automáticas

Lo específico de Mateu: las acciones largas envían server-sent events, así que el proxy no debe ni almacenarlos ni comprimirlos. El Caddyfile de la guía ya lo resuelve.

Nuestras demos públicas se han mudado justo a esto: una docena de contenedores en una VM, unos 2 GB en uso.

Vídeo, guía y ficheros listos para copiar en el primer comentario.

#Java #Docker #Caddy #Hetzner #DevOps #OpenSource

Primer comentario:
Vídeo: <enlace al vídeo>
Guía: https://mateu.io/deploy/single-vm-docker-compose/
Ficheros: https://github.com/miguelperezcolom/mateu/tree/master/deploy/single-vm
