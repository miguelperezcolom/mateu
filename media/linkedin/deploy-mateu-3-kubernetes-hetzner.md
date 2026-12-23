# Deploy Mateu · 3/4 · Kubernetes on Hetzner — LinkedIn draft (DO NOT POST without the owner's OK)

## English

We tore our Kubernetes cluster down. On purpose.

It ran our public demos on Hetzner nodes with a managed control plane. It worked well. But for a handful of small apps, the bill didn't make sense:
• small cluster (control plane + load balancer + two small nodes): roughly €35–60/month
• one VM running the same containers: roughly €9–17/month
(approximate, excl. VAT, public price lists, December 2026 — check before deciding)

Kubernetes earns its cost when you need what it adds: zero-downtime rollouts, recovery from a lost node, many teams deploying independently, autoscaling. For a few internal tools, one VM is enough.

The guide covers both, and one more thing worth checking if you run a cluster: ingress-nginx was retired in March 2026.

Mateu doesn't mind either way: stateless view models, same image on both.

Video and guide in the first comment.

#Kubernetes #Hetzner #CloudCosts #Java #DevOps #OpenSource

First comment:
Video: <video link>
Guide: https://mateu.io/deploy/kubernetes-hetzner-cloudfleet/
One VM instead: https://mateu.io/deploy/single-vm-docker-compose/

## Español

Hemos desmontado nuestro clúster de Kubernetes. A propósito.

Ejecutaba nuestras demos públicas en nodos de Hetzner con un plano de control gestionado. Funcionaba bien. Pero para un puñado de apps pequeñas, la factura no tenía sentido:
• clúster pequeño (plano de control + balanceador + dos nodos pequeños): unos 35–60 €/mes
• una VM con los mismos contenedores: unos 9–17 €/mes
(aproximado, sin IVA, tarifas públicas de diciembre de 2026; compruébalas antes de decidir)

Kubernetes compensa cuando necesitas lo que aporta: despliegues sin cortes, recuperación si cae un nodo, muchos equipos desplegando por su cuenta, autoescalado. Para unas pocas herramientas internas, basta con una VM.

La guía cubre ambos casos, y algo más que conviene revisar si tienes un clúster: ingress-nginx se retiró en marzo de 2026.

A Mateu le da igual: view models sin estado, la misma imagen en los dos.

Vídeo y guía en el primer comentario.

#Kubernetes #Hetzner #CloudCosts #Java #DevOps #OpenSource

Primer comentario:
Vídeo: <enlace al vídeo>
Guía: https://mateu.io/deploy/kubernetes-hetzner-cloudfleet/
Una VM en su lugar: https://mateu.io/deploy/single-vm-docker-compose/
