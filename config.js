// Configuración del panel. No lleva secretos: la clave del equipo y el token de GitHub
// viven solo como secretos del proyecto de Cloudflare Pages.
window.PANEL = {
  repo: "DigitalWhiteHat/panel-tareas-colombiacom",
  rama: "main",
  archivo: "tareas.json",
  api: "https://panel-tareas-colombiacom.pages.dev/api",
  // Los comentarios necesitan que la función de Cloudflare esté publicada.
  // Poner en true DESPUÉS de correr, desde api/:
  //   npx wrangler pages deploy . --project-name=panel-tareas-colombiacom --branch=main
  comentarios: false
};
