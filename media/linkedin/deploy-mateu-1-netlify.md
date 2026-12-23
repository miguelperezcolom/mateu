# Deploy Mateu · 1/4 · Netlify — LinkedIn draft (DO NOT POST without the owner's OK)

## English

Not every business UI needs a server.

A Mateu UI exported as a static bundle is a folder of plain files: the page, the screens in a manifest, the renderer. Netlify serves it as it is:
• the SPA fallback ships inside the bundle — deep links just work
• deploy by hand with two netlify-cli commands, or from GitHub Actions with two secrets
• no secrets in the bundle, ever: the browser calls your APIs directly (CORS), or through a Netlify proxy

Need a backend after all? Keep the page on the CDN and proxy /mateu/* to your server. One limit worth knowing: Netlify cuts proxied requests at ~26 s, so long streamed tasks go direct.

First of four short videos on deploying Mateu — next: one VM with docker compose and Caddy.

Video and guide in the first comment.

#Java #Netlify #StaticSites #OpenSource #Mateu

First comment:
Video: <video link>
Guide: https://mateu.io/deploy/netlify/

## Español

No todas las interfaces de negocio necesitan un servidor.

Una UI de Mateu exportada como bundle estático es una carpeta de ficheros planos: la página, las pantallas en un manifiesto y el renderer. Netlify la sirve tal cual:
• el fallback de SPA viene dentro del bundle, así que los enlaces profundos funcionan
• despliegue a mano con dos comandos de netlify-cli, o desde GitHub Actions con dos secretos
• nunca secretos en el bundle: el navegador llama a tus APIs directamente (CORS) o a través de un proxy de Netlify

¿Al final necesitas backend? Deja la página en la CDN y haz proxy de /mateu/* a tu servidor. Un límite a tener en cuenta: Netlify corta las peticiones proxificadas a los ~26 s, así que las tareas largas con streaming van directas.

Primero de cuatro vídeos cortos sobre cómo desplegar Mateu. El siguiente: una VM con docker compose y Caddy.

Vídeo y guía en el primer comentario.

#Java #Netlify #StaticSites #OpenSource #Mateu

Primer comentario:
Vídeo: <enlace al vídeo>
Guía: https://mateu.io/deploy/netlify/
