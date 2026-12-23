/* Documentación de la API: qué ofrece el servidor de Kinora (orq/web/app.py), con ejemplos y las consultas ejecutables.
   Al añadir o cambiar una ruta en app.py, actualizarla aquí. */
"use strict";

const API_BASE = "http://127.0.0.1:8765";
const P_ESTILO = ["estilo", "texto", "Variante de estilo. Si falta, la principal."];
const P_FORZAR = ["forzar", "true | false", "Vuelve a preguntar a la máquina en vez de usar lo guardado."];
const C_TOMAS = [["clave", "texto *", "Elemento, p. ej. kf/E01_P02"], ["tomas", "lista *", 'Números de versión, como texto: ["1", "3"]'], ["motivo", "texto", "Por qué se descarta"], P_ESTILO];

/* [método, ruta, qué hace, { q: parámetros, c: cuerpo, ej: cuerpo de ejemplo, nota, archivo }] · «*» = obligatorio */
const API_GRUPOS = [
  { id: "proyectos", nombre: "Proyectos", icono: "proyectos", desc: "Listar, crear y borrar historias y sus variantes de estilo.", rutas: [
    ["GET", "/api/proyectos", "Todos los proyectos, con el progreso de cada estilo"],
    ["GET", "/api/proyectos/{slug}", "Un proyecto entero: guion, imágenes, clips, audio, montajes y siguiente paso", { q: [P_ESTILO] }],
    ["POST", "/api/proyectos", "Crea un proyecto a partir de un relato", { c: [["slug", "texto *", "Nombre de la carpeta: minúsculas, números y guiones"], ["relato", "texto *", "La historia"], ["titulo", "texto", "Si falta, lo propone el guionista"], ["indicaciones", "texto", "Qué quieres que tenga en cuenta el guionista"]],
      ej: { slug: "mi-corto", titulo: "Mi corto", relato: "Cada otoño, Lía subía a la colina…", indicaciones: "Que dure unos 30 segundos" } }],
    ["POST", "/api/proyectos/{slug}/variantes", "Añade otro estilo a la misma historia", { c: [["estilo", "texto *", "Uno de los que da /api/config"]], ej: { estilo: "anime" } }],
    ["GET", "/api/proyectos/{slug}/ocupa", "Cuánto ocupa en el disco, entero y por estilo"],
    ["DELETE", "/api/proyectos/{slug}/variantes/{estilo}", "Borra un estilo (el principal no se puede)", { q: [["confirmar", "texto *", "El id del estilo, repetido"]], nota: "No se puede deshacer." }],
    ["DELETE", "/api/proyectos/{slug}", "Borra el proyecto entero del disco", { q: [["confirmar", "texto *", "El slug del proyecto, repetido"]], nota: "No se puede deshacer: no hay papelera." }],
  ] },
  { id: "guion", nombre: "Guion", icono: "guion", desc: "El encargo al guionista y el guion de planos (shots.json).", rutas: [
    ["GET", "/api/proyectos/{slug}/guion", "El guion tal como está guardado"],
    ["PUT", "/api/proyectos/{slug}/guion", "Comprueba el guion y, si es válido, lo guarda", { q: [["solo_validar", "true | false", "Comprueba sin guardar"]], c: [["texto", "texto *", "El shots.json completo"]], ej: { texto: "{ … }" }, nota: "Si hay errores responde 200 con ok: false y la lista. Al guardar deja una copia en shots.json.bak." }],
    ["PUT", "/api/proyectos/{slug}/encargo", "Confirma la propuesta del guionista", { c: [["duracion_s", "número *", "Entre 10 y 1800"], ["estilo", "texto *", "Estilo principal"], ["titulo", "texto", ""], ["escenas", "número", "Entre 1 y 60"], ["con_voz", "true | false", "Por defecto, true"], ["con_dialogos", "true | false", ""], ["indicacion", "texto", "Se suma a las anteriores"]],
      ej: { titulo: "Mi corto", duracion_s: 30, escenas: 1, estilo: "animacion2d", con_voz: true } }],
    ["POST", "/api/proyectos/{slug}/indicacion", "Añade una indicación para el guionista", { c: [["texto", "texto *", ""]], ej: { texto: "Que el final sea más alegre" } }],
    ["GET", "/api/guionista/motores", "Con qué se puede escribir el guion: Claude, Groq u Ollama", { q: [P_FORZAR] }],
    ["POST", "/api/guionista/prompt", "Enseña el texto exacto que recibiría el guionista, sin enviarlo", { c: [["paso", "propuesta | guion", "Por defecto, propuesta"], ["slug", "texto", "Un proyecto que ya existe"], ["titulo", "texto", ""], ["relato", "texto", "Si aún no hay proyecto"], ["indicaciones", "texto", ""], ["encargo", "objeto", "Lo que se va a confirmar (paso guion)"]], ej: { paso: "propuesta", relato: "Cada otoño…" } }],
  ] },
  { id: "versiones", nombre: "Versiones", icono: "fotogramas", desc: "Elegir y descartar lo generado: imágenes, clips, voces y música.", rutas: [
    ["POST", "/api/proyectos/{slug}/elegir", "Marca la versión buena de un elemento", { c: [["clave", "texto *", "Elemento, p. ej. kf/E01_P02"], ["toma", "texto *", "Número de versión, como texto"], ["motivo", "texto", ""], P_ESTILO], ej: { clave: "kf/E01_P02", toma: "2" } }],
    ["POST", "/api/proyectos/{slug}/descartar", "Descarta versiones sin borrar sus archivos", { c: C_TOMAS, ej: { clave: "kf/E01_P02", tomas: ["1"], motivo: "le falta la cometa" } }],
    ["POST", "/api/proyectos/{slug}/borrar", "Descarta versiones y borra sus archivos", { c: C_TOMAS, ej: { clave: "kf/E01_P02", tomas: ["1"] }, nota: "El archivo no se recupera; quedan apuntados su semilla y su prompt." }],
  ] },
  { id: "trabajos", nombre: "Trabajos", icono: "trabajos", desc: "Todo lo que tarda (generar, montar, encender una máquina) se lanza aquí y se sigue por su id.", rutas: [
    ["GET", "/api/trabajos", "Los trabajos desde que se abrió la web, del más nuevo al más antiguo"],
    ["POST", "/api/trabajos", "Lanza una orden de Kinora", { c: [["argv", "lista *", "La orden, palabra a palabra"]], ej: { argv: ["run", "--proyecto", "cometa", "--etapa", "keyframes", "--planos", "E01_P02"] }, nota: "Responde al momento con el id. Si ya hay un trabajo en ese proyecto o máquina, da error 409." }],
    ["GET", "/api/trabajos/{id}", "Estado y registro de un trabajo", { q: [["desde", "número", "Posición del registro: pasa el «siguiente» de la respuesta anterior para recibir solo lo nuevo"]] }],
    ["POST", "/api/trabajos/{id}/cancelar", "Lo detiene"],
  ] },
  { id: "montaje", nombre: "Montaje y archivos", icono: "montaje", desc: "Qué entraría en el corto y cómo descargar cada archivo.", rutas: [
    ["GET", "/api/proyectos/{slug}/corto", "Qué haría el corto automático, paso a paso, sin lanzarlo", { q: [P_ESTILO, ["formato", "borrador | estandar | final", "Calidad de salida"], ["tomas_imagen", "número", "Versiones de cada imagen"], ["tomas_video", "número", "Versiones de cada clip"], ["modelo", "wan22 | ltx25", "Modelo de vídeo"], ["escalador", "esrgan | seedvr2", ""]] }],
    ["GET", "/api/proyectos/{slug}/montaje_previsto", "Qué clip entraría en cada plano", { q: [P_ESTILO, ["formato", "borrador | estandar | final", ""], ["escalador", "esrgan | seedvr2", ""]] }],
    ["GET", "/archivo/{slug}/{ruta}", "Descarga un archivo del proyecto", { archivo: true, nota: "La ruta es la que viene en el proyecto, p. ej. estilos/animacion2d/final/cometa-animacion2d.mp4" }],
    ["GET", "/miniatura/{slug}/{ruta}", "Imagen reducida de una foto o un vídeo", { archivo: true, q: [["w", "número", "Ancho, entre 64 y 1280 (por defecto, 400)"]] }],
    ["DELETE", "/api/proyectos/{slug}/salida", "Borra un montaje o una hoja de contacto", { q: [["ruta", "texto *", "estilos/<estilo>/final/… o estilos/<estilo>/revision/…"]], nota: "No se puede deshacer." }],
  ] },
  { id: "servidores", nombre: "Servidores", icono: "servidores", desc: "Las máquinas con GPU. Se encienden y apagan con un trabajo.", rutas: [
    ["GET", "/api/infra", "Estado de todas las máquinas", { q: [P_FORZAR] }],
    ["GET", "/api/infra/{maquina}/disco", "Espacio total y libre", { q: [P_FORZAR] }],
    ["GET", "/api/infra/{maquina}/modelos", "Modelos instalados", { nota: "La máquina tiene que estar encendida." }],
    ["GET", "/api/infra/{maquina}/ollama", "Versión y modelos de Ollama", { q: [P_FORZAR] }],
    ["PUT", "/api/infra/{maquina}/ollama/defecto", "Modelo de Ollama que usará el guionista", { c: [["modelo", "texto", "Vacío: ninguno fijado"]], ej: { modelo: "qwen3:8b" } }],
    ["POST", "/api/infra/{maquina}/ollama/borrar", "Borra un modelo de Ollama de la máquina", { c: [["modelo", "texto *", ""]], ej: { modelo: "qwen3:8b" }, nota: "Para recuperarlo hay que descargarlo otra vez." }],
  ] },
  { id: "nube", nombre: "Nube", icono: "nube", desc: "La copia en Dropbox. Subir y bajar proyectos se hace con un trabajo (nube subir, nube bajar).", rutas: [
    ["GET", "/api/nube", "Cuenta, espacio y situación de cada proyecto"],
    ["GET", "/api/nube/fuera", "Proyectos que solo están en la nube"],
    ["GET", "/api/nube/portada/{slug}", "Portada de un proyecto de la nube", { archivo: true }],
    ["POST", "/api/nube/enlace", "Empieza la conexión: devuelve la dirección de Dropbox que hay que abrir"],
    ["POST", "/api/nube/conectar", "Termina la conexión con el código de Dropbox", { c: [["codigo", "texto *", "El que enseña Dropbox"]], ej: { codigo: "…" } }],
    ["DELETE", "/api/nube", "Desconecta Dropbox de este equipo"],
  ] },
  { id: "chat", nombre: "Chat", icono: "chat", desc: "La conversación con Claude Code del panel lateral.", rutas: [
    ["GET", "/api/chat", "Estado y mensajes", { q: [["desde", "número", "El «siguiente» de la respuesta anterior"]] }],
    ["POST", "/api/chat/mensaje", "Envía un mensaje", { c: [["texto", "texto *", ""], ["contexto", "texto", "Qué estás mirando"]], ej: { texto: "¿Cómo va este proyecto?", contexto: "proyecto cometa" } }],
    ["POST", "/api/chat/permiso", "Responde a un permiso que pide Claude", { c: [["id", "texto *", "El del permiso pendiente"], ["decision", "permitir | siempre | denegar *", ""], ["motivo", "texto", ""]], ej: { id: "…", decision: "permitir" } }],
    ["POST", "/api/chat/parar", "Interrumpe la respuesta"],
    ["POST", "/api/chat/nueva", "Empieza una conversación de cero"],
    ["POST", "/api/chat/modelo", "Cambia el modelo de Claude", { c: [["modelo", "texto *", ""]], ej: { modelo: "opus" } }],
  ] },
  { id: "general", nombre: "General", icono: "resumen", desc: "Lo que la web necesita para empezar.", rutas: [
    ["GET", "/api/config", "Máquinas, estilos y formatos disponibles"],
    ["GET", "/api/version", "Si el servidor está al día con el código instalado"],
  ] },
];

/* órdenes más útiles para POST /api/trabajos */
const API_ORDENES = [
  ["corto --proyecto cometa", "El corto entero en borrador: genera solo lo que falta y lo monta"],
  ["guion --proyecto cometa --paso propuesta", "El guionista propone la adaptación (después, --paso guion)"],
  ["run --proyecto cometa --etapa referencias", "Una etapa: referencias, vistas, keyframes, musica, voz_diseno, voz, video o acabado"],
  ["run --proyecto cometa --etapa keyframes --planos E01_P02 --tomas 3", "Solo un plano, hasta tener 3 versiones"],
  ["animatic --proyecto cometa", "Montaje de prueba con lo que haya"],
  ["assemble --proyecto cometa --formato final", "Montaje final"],
  ["infra up --perfil {maquina}", "Enciende una máquina (infra down la apaga)"],
  ["nube subir --proyecto cometa", "Sube el proyecto a la nube"],
];

const API_LENG = { valor: localStorage.getItem("orq.api.lenguaje") === "curl" ? "curl" : "python" };
const maquinaEj = () => CFG?.perfiles?.[0] || "mi-maquina";
const ejemploRuta = (r) => r.replace("{slug}", "cometa").replace("{maquina}", maquinaEj()).replace("{estilo}", "anime").replace("{id}", "ID").replace("{ruta}", "RUTA");

/* la misma petición en curl o en Python */
function codigoAPI(metodo, camino, cuerpo) {
  const url = API_BASE + camino;
  if (API_LENG.valor === "python") {
    const py = (v) => JSON.stringify(v).replace(/("(?:[^"\\]|\\.)*")|\btrue\b|\bfalse\b|\bnull\b/g, (m, s) => s || { true: "True", false: "False", null: "None" }[m]);
    return `import requests\n\nr = requests.${metodo.toLowerCase()}("${url}"${cuerpo ? `,\n    json=${py(cuerpo)}` : ""})\nprint(${/^\/(archivo|miniatura)/.test(camino) ? "len(r.content)" : "r.json()"})`;
  }
  const x = metodo === "GET" ? "" : ` -X ${metodo}`;
  return `curl${x} "${url}"${cuerpo ? ` \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(cuerpo)}'` : ""}`;
}
const bloqueCodigo = (txt) => `<div class="ap-cod"><pre>${esc(txt)}</pre><button type="button" class="mini" data-ap-copiar>Copiar</button></div>`;
const codigoVivo = (m, r, c) => `<div data-ap-codigo="${esc(JSON.stringify([m, r, c || null]))}">${bloqueCodigo(codigoAPI(m, r, c))}</div>`;
const tablaAPI = (titulo, filas) => `<h5>${titulo}</h5><dl class="ap-campos">${filas.map(([n, t, d]) => `<div><dt><code>${esc(n)}</code>${t.endsWith("*") ? "<b>obligatorio</b>" : ""}</dt>
  <dd><span class="ap-tipo">${esc(t.replace(/ ?\*$/, ""))}</span>${d ? ` · ${esc(d)}` : ""}</dd></div>`).join("")}</dl>`;

function rutaHTML([metodo, camino, que, o = {}]) {
  const partes = [...camino.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  const oblig = (o.q || []).filter((q) => q[1].endsWith("*")).map((q) => `${q[0]}=${q[0] === "confirmar" ? (partes.includes("estilo") ? "anime" : "cometa") : "RUTA"}`);
  const ej = ejemploRuta(camino) + (oblig.length ? "?" + oblig.join("&") : "");
  const probar = metodo === "GET" && !o.archivo;
  const campos = [...partes.map((n) => [n, true]), ...(o.q || []).map((q) => [q[0], false])];
  const inicial = (n) => ({ slug: "cometa", maquina: maquinaEj() }[n] || "");
  return `<details class="ap-ruta" data-buscar="${esc(`${metodo} ${camino} ${que}`.toLowerCase())}">
    <summary><span class="ap-met ${metodo.toLowerCase()}">${metodo}</span><code>${esc(camino).replace(/\{\w+\}/g, "<i>$&</i>").replace(/(?<!<)\//g, "/<wbr>")}</code><span class="ap-que">${esc(que)}</span></summary>
    <div class="ap-det">
      ${o.nota ? `<p>${esc(o.nota)}</p>` : ""}
      ${o.q ? tablaAPI("Parámetros de la dirección", o.q) : ""}${o.c ? tablaAPI("Cuerpo (JSON)", o.c) : ""}
      <h5>Ejemplo</h5>${codigoVivo(metodo, ej, o.ej)}
      ${probar ? `<form class="ap-probar" data-ap-probar="${esc(camino)}">${campos.map(([n, req]) => `<label>${esc(n)}<input name="${esc(n)}" value="${esc(inicial(n))}" ${req ? "required" : 'placeholder="opcional"'} autocomplete="off"></label>`).join("")}
        <button class="pral">Probar</button><output></output></form>` : ""}
    </div></details>`;
}

function vistaAPI(seccion) {
  const irA = () => {
    const b = $("#ap-buscar");
    if (b.value && document.getElementById("ap-" + seccion)?.hidden) { b.value = ""; b.dispatchEvent(new Event("input", { bubbles: true })); }  // la búsqueda la ocultaba
    if (seccion) document.getElementById("ap-" + seccion)?.scrollIntoView(); else scrollTo(0, 0);
    marcarAPI();
  };
  if (vista.tipo === "api" && $(".ap")) return irA();
  vista = { tipo: "api" };
  const enlace = (id, nombre) => `<a href="#/api/${id}" data-ap-ir="${id}">${nombre}</a>`;
  $("#app").innerHTML = `
    <div class="titulo-vista ap-cab"><h1>API</h1><p>Todo lo que hace esta web se puede hacer también desde un programa.</p></div>
    <div class="ap">
      <nav class="ap-indice" aria-label="Secciones de la documentación">
        <input type="search" id="ap-buscar" placeholder="Buscar…" aria-label="Buscar en la API">
        ${enlace("empezar", "Primeros pasos")}${enlace("ejemplo", "Un corto, de principio a fin")}${enlace("ordenes", "Órdenes")}
        <hr>${API_GRUPOS.map((g) => enlace(g.id, g.nombre)).join("")}
      </nav>
      <div class="ap-cont">
        <section id="ap-empezar" class="ap-guia"><h2>Primeros pasos</h2>
          <dl class="ap-datos">
            <div><dt>Dirección</dt><dd><code>${API_BASE}</code></dd></div>
            <div><dt>Clave</dt><dd>No hace falta: solo responde en este equipo. No la abras a internet.</dd></div>
            <div><dt>Formato</dt><dd>Se envía y se recibe JSON.</dd></div>
            <div><dt>Errores</dt><dd><code>400</code> dato incorrecto · <code>404</code> no existe · <code>409</code> ahora no se puede (p. ej. hay un trabajo en marcha) · <code>422</code> falta un campo. El motivo viene en <code>detail</code>.</dd></div>
          </dl>
          <div class="ap-leng" role="group" aria-label="Lenguaje de los ejemplos"><span>Ejemplos en</span>${["python", "curl"].map((l) => `<button type="button" data-ap-leng="${l}">${l === "curl" ? "curl" : "Python"}</button>`).join("")}</div>
          ${codigoVivo("GET", "/api/proyectos")}
          <h3>Cómo se nombra cada cosa</h3>
          <dl class="ap-datos">
            <div><dt>slug</dt><dd>El nombre corto del proyecto, el de su carpeta: <code>cometa</code></dd></div>
            <div><dt>estilo</dt><dd>La variante: <code>animacion2d</code>, <code>croche</code>, <code>realista</code>, <code>anime</code></dd></div>
            <div><dt>clave</dt><dd>Un elemento: <code>kf/E01_P02</code> es el fotograma del plano 2 de la escena 1, y <code>vid/E01_P02</code>, su clip. Vienen todas en el proyecto.</dd></div>
            <div><dt>toma</dt><dd>El número de versión de ese elemento: <code>"2"</code></dd></div>
          </dl></section>
        <section id="ap-ejemplo" class="ap-guia"><h2>Un corto, de principio a fin</h2>
          <ol class="ap-pasos">${[
            ["Crea el proyecto con tu relato", "POST", "/api/proyectos", { slug: "mi-corto", relato: "Cada otoño, Lía subía a la colina…" }],
            ["Pide la propuesta al guionista", "POST", "/api/trabajos", { argv: ["guion", "--proyecto", "mi-corto", "--paso", "propuesta"] }],
            ["Espera a que acabe: repite hasta que «estado» deje de ser en_curso", "GET", "/api/trabajos/ID"],
            ["Confirma lo propuesto, o cámbialo", "PUT", "/api/proyectos/mi-corto/encargo", { duracion_s: 30, escenas: 1, estilo: "animacion2d" }],
            ["Pide el guion y espera igual que antes", "POST", "/api/trabajos", { argv: ["guion", "--proyecto", "mi-corto", "--paso", "guion"] }],
            ["Genera el corto en borrador", "POST", "/api/trabajos", { argv: ["corto", "--proyecto", "mi-corto"] }],
            ["Descarga el vídeo", "GET", "/archivo/mi-corto/estilos/animacion2d/final/mi-corto-animacion2d_borrador_wan22.mp4"],
          ].map(([t, m, r, c]) => `<li><h4>${t}</h4>${codigoVivo(m, r, c)}</li>`).join("")}</ol></section>
        <section id="ap-ordenes" class="ap-guia"><h2>Órdenes</h2>
          <p>Lo que se lanza con <code>POST /api/trabajos</code> son las mismas órdenes que se escriben en la terminal detrás de <code>orq</code>, separadas en palabras.</p>
          <dl class="ap-ordenes">${API_ORDENES.map(([o, d]) => `<div><dt><code>${esc(o.replace("{maquina}", maquinaEj()))}</code></dt><dd>${esc(d)}</dd></div>`).join("")}</dl></section>
        ${API_GRUPOS.map((g) => `<section id="ap-${g.id}" class="ap-grupo"><h2>${icono(g.icono)}${g.nombre}</h2><p>${esc(g.desc)}</p>${g.rutas.map(rutaHTML).join("")}</section>`).join("")}
        <p id="ap-nada" class="vacio" hidden>Nada coincide con la búsqueda.</p>
      </div>
    </div>`;
  pintarLenguaje();
  irA();
}

function pintarLenguaje() {
  document.querySelectorAll("[data-ap-leng]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.apLeng === API_LENG.valor)));
  document.querySelectorAll("[data-ap-codigo]").forEach((d) => (d.innerHTML = bloqueCodigo(codigoAPI(...JSON.parse(d.dataset.apCodigo)))));
}

/* en el índice, la sección que se está leyendo */
function marcarAPI() {
  if (vista.tipo !== "api") return;
  const secs = [...document.querySelectorAll(".ap-cont section:not([hidden])")];
  const fin = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  const act = fin ? secs[secs.length - 1] : secs.filter((s) => s.getBoundingClientRect().top < 160).pop() || secs[0];
  document.querySelectorAll("[data-ap-ir]").forEach((a) => a.classList.toggle("activa", "ap-" + a.dataset.apIr === act?.id));
}
addEventListener("scroll", marcarAPI, { passive: true });

document.addEventListener("click", async (ev) => {
  const l = ev.target.closest("[data-ap-leng]"), c = ev.target.closest("[data-ap-copiar]"), i = ev.target.closest("[data-ap-ir]");
  if (l) { API_LENG.valor = l.dataset.apLeng; localStorage.setItem("orq.api.lenguaje", API_LENG.valor); pintarLenguaje(); }
  if (i && i.getAttribute("href") === location.hash) vistaAPI(i.dataset.apIr);  // misma dirección: no hay hashchange
  if (c) {
    try { await navigator.clipboard.writeText(c.previousElementSibling.textContent); c.textContent = "Copiado"; } catch { c.textContent = "No se pudo"; }
    setTimeout(() => (c.textContent = "Copiar"), 1500);
  }
});
document.addEventListener("input", (ev) => {
  if (ev.target.id !== "ap-buscar") return;
  const q = ev.target.value.trim().toLowerCase();
  let hay = false;
  document.querySelectorAll(".ap-guia").forEach((s) => (s.hidden = !!q));
  document.querySelectorAll(".ap-grupo").forEach((s) => {
    let n = 0;
    s.querySelectorAll(".ap-ruta").forEach((r) => { r.hidden = !!q && !q.split(/\s+/).every((p) => r.dataset.buscar.includes(p)); n += !r.hidden; });
    s.hidden = !n;
    hay ||= n > 0;
  });
  $("#ap-nada").hidden = hay;
  marcarAPI();
});
document.addEventListener("submit", async (ev) => {
  const f = ev.target.closest("[data-ap-probar]");
  if (!f) return;
  ev.preventDefault();
  const v = Object.fromEntries(new FormData(f)), usados = new Set();
  let url = f.dataset.apProbar.replace(/\{(\w+)\}/g, (_, n) => { usados.add(n); return encodeURIComponent(v[n]); });
  const q = new URLSearchParams(Object.entries(v).filter(([n, x]) => !usados.has(n) && x !== ""));
  if ([...q].length) url += "?" + q;
  const out = f.querySelector("output"), b = f.querySelector("button");
  b.disabled = true;
  out.innerHTML = '<p class="suave">Esperando respuesta…</p>';
  try {
    const r = await fetch(url), txt = JSON.stringify(await r.json(), null, 2), max = 12000;
    out.innerHTML = `<p class="ap-resp"><b class="${r.ok ? "estado-verde" : "estado-rojo"}">${r.status}</b> <code>${esc(url)}</code></p>${bloqueCodigo(txt.slice(0, max))}${txt.length > max ? `<p class="suave pequeño">Se enseña el principio: la respuesta completa tiene ${Math.round(txt.length / 1024)} KB.</p>` : ""}`;
  } catch (e) { out.innerHTML = `<p class="estado-rojo">No se pudo consultar: ${esc(e.message)}</p>`; }
  b.disabled = false;
});
