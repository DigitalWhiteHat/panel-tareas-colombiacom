// Puente entre el panel (GitHub Pages) y el repositorio: guarda cada check como un commit.
// Secretos del proyecto de Cloudflare Pages (nunca en el código):
//   CLAVE_EQUIPO  la clave que comparte el equipo para marcar
//   GITHUB_TOKEN  token fine-grained con permiso Contents: write SOLO sobre este repositorio
// Falla cerrado: sin los dos secretos responde 503 y no toca nada.

const REPO = "DigitalWhiteHat/panel-tareas-colombiacom";
const RAMA = "main";
const ARCHIVO = "tareas.json";
const ESTADOS = ["Pendiente", "En curso", "Esperando", "Propuesta", "Por definir", "Hecho"];
const ORIGENES = ["https://digitalwhitehat.github.io"];

function cors(req) {
  const o = req.headers.get("Origin") || "";
  const ok = ORIGENES.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  return {
    "Access-Control-Allow-Origin": ok ? o : ORIGENES[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "X-Robots-Tag": "noindex, nofollow"
  };
}

const json = (req, cuerpo, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...cors(req) } });

async function hmacHex(secreto, texto) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const f = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(texto));
  return [...new Uint8Array(f)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function iguales(a, b) {
  a = String(a || ""); b = String(b || "");
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

const tokenEsperado = (env) => hmacHex(env.CLAVE_EQUIPO, "panel-tareas-colombiacom-v1");

function hoyBogota() {
  const f = new Date(Date.now() - 5 * 3600e3);
  return f.toISOString().slice(0, 10);
}

const b64aTexto = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
function textoAB64(txt) {
  const bytes = new TextEncoder().encode(txt);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function gh(env, ruta, opt = {}) {
  return fetch(`https://api.github.com/repos/${REPO}/${ruta}`, {
    ...opt,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "panel-tareas-colombiacom",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(opt.headers || {})
    }
  });
}

async function marcar(req, env, cuerpo) {
  const { id, estado } = cuerpo;
  const quien = String(cuerpo.quien || "").replace(/[^\p{L} .-]/gu, "").trim().slice(0, 30);
  if (!/^[A-Z]\d{2}$/.test(String(id))) return json(req, { error: "Tarea no válida." }, 400);
  if (!ESTADOS.includes(estado)) return json(req, { error: "Estado no válido." }, 400);
  if (!quien) return json(req, { error: "Falta quién marca." }, 400);

  for (let intento = 0; intento < 3; intento++) {
    const r = await gh(env, `contents/${ARCHIVO}?ref=${RAMA}`);
    if (!r.ok) return json(req, { error: `GitHub no respondió (${r.status}).` }, 502);
    const actual = await r.json();
    const datos = JSON.parse(b64aTexto(actual.content));
    const t = datos.tareas.find((x) => x.id === id);
    if (!t) return json(req, { error: "Esa tarea no existe." }, 404);

    const previo = t.estado;
    if (previo === estado) return json(req, { datos });
    if (estado === "Hecho") t.estado_previo = previo;
    t.estado = estado;
    t.fecha_estado = hoyBogota();
    t.marcado_por = quien;
    datos.actualizado = hoyBogota();

    const put = await gh(env, `contents/${ARCHIVO}`, {
      method: "PUT",
      body: JSON.stringify({
        message: `${quien}: ${id} ${previo} → ${estado}\n\n${t.tarea}`,
        content: textoAB64(JSON.stringify(datos, null, 2) + "\n"),
        sha: actual.sha,
        branch: RAMA
      })
    });
    if (put.ok) return json(req, { datos });
    if (put.status !== 409 && put.status !== 422) return json(req, { error: `GitHub no guardó (${put.status}).` }, 502);
    // Otro cambio entró al mismo tiempo: se relee y se vuelve a aplicar.
  }
  return json(req, { error: "Hubo cambios al mismo tiempo. Intenta otra vez." }, 409);
}

async function comentar(req, env, cuerpo) {
  const { id } = cuerpo;
  const quien = String(cuerpo.quien || "").replace(/[^\p{L} .-]/gu, "").trim().slice(0, 30);
  const texto = String(cuerpo.texto || "").replace(/\s+/g, " ").trim().slice(0, 500);
  if (!/^[A-Z]\d{2}$/.test(String(id))) return json(req, { error: "Tarea no válida." }, 400);
  if (!quien) return json(req, { error: "Falta quién comenta." }, 400);
  if (!texto) return json(req, { error: "El comentario está vacío." }, 400);

  for (let intento = 0; intento < 3; intento++) {
    const r = await gh(env, `contents/${ARCHIVO}?ref=${RAMA}`);
    if (!r.ok) return json(req, { error: `GitHub no respondió (${r.status}).` }, 502);
    const actual = await r.json();
    const datos = JSON.parse(b64aTexto(actual.content));
    const t = datos.tareas.find((x) => x.id === id);
    if (!t) return json(req, { error: "Esa tarea no existe." }, 404);

    if (!Array.isArray(t.comentarios)) t.comentarios = [];
    t.comentarios.push({ quien, texto, fecha: hoyBogota() });
    if (t.comentarios.length > 20) t.comentarios = t.comentarios.slice(-20);
    datos.actualizado = hoyBogota();

    const put = await gh(env, `contents/${ARCHIVO}`, {
      method: "PUT",
      body: JSON.stringify({
        message: `${quien} comenta ${id}\n\n${texto}`,
        content: textoAB64(JSON.stringify(datos, null, 2) + "\n"),
        sha: actual.sha,
        branch: RAMA
      })
    });
    if (put.ok) return json(req, { datos });
    if (put.status !== 409 && put.status !== 422) return json(req, { error: `GitHub no guardó (${put.status}).` }, 502);
  }
  return json(req, { error: "Hubo cambios al mismo tiempo. Intenta otra vez." }, 409);
}

export async function onRequest({ request: req, env, params }) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (!env.CLAVE_EQUIPO || !env.GITHUB_TOKEN) return json(req, { error: "El guardado todavía no está activado." }, 503);
  if (req.method !== "POST") return json(req, { error: "Método no permitido." }, 405);

  const ruta = (params.ruta || []).join("/");
  let cuerpo;
  try { cuerpo = await req.json(); } catch { return json(req, { error: "Cuerpo no válido." }, 400); }

  if (ruta === "entrar") {
    if (!iguales(cuerpo.clave, env.CLAVE_EQUIPO)) return json(req, { error: "Clave incorrecta." }, 401);
    return json(req, { token: await tokenEsperado(env) });
  }
  if (ruta === "marcar") {
    if (!iguales(cuerpo.token, await tokenEsperado(env))) return json(req, { error: "Sesión no válida." }, 401);
    return marcar(req, env, cuerpo);
  }
  if (ruta === "comentar") {
    if (!iguales(cuerpo.token, await tokenEsperado(env))) return json(req, { error: "Sesión no válida." }, 401);
    return comentar(req, env, cuerpo);
  }
  return json(req, { error: "No existe." }, 404);
}
