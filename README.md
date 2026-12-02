# Panel de tareas SEO · colombia.com

Lista única de pendientes acordados en las reuniones de seguimiento SEO.

- **Panel:** https://digitalwhitehat.github.io/panel-tareas-colombiacom/
- **Fuente de verdad:** `tareas.json`. Cada check o cambio de estado queda como un commit con
  quién lo hizo y cuándo ([historial](https://github.com/DigitalWhiteHat/panel-tareas-colombiacom/commits/main/tareas.json)).
- **Guardado:** el panel envía cada cambio a `api/` (Cloudflare Pages Functions), que valida la clave
  del equipo y escribe el commit. La clave y el token viven solo como secretos en Cloudflare.

Estados: Pendiente · En curso · Esperando · Propuesta · Por definir · Hecho.
