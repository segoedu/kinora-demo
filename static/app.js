"use strict";
/* Núcleo de la web de orq: utilidades, router, portada de proyectos, creación, servidores y trabajos. */

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ruta = (r) => r.split("/").map(encodeURIComponent).join("/");

let CFG = null;
let INFRA = [];             // último estado de las máquinas
let datos = null;           // detalle del proyecto abierto
let vista = { tipo: null }; // {tipo, slug, pestaña}
let generacion = 0;         // invalida los sondeos de una vista anterior
let enCursoAntes = new Set();

// ------------------------------------------------------------------ utilidades
async function api(metodo, url, cuerpo) {
  const r = await fetch(url, {
    method: metodo,
    headers: cuerpo ? { "Content-Type": "application/json" } : {},
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  let j = null;
  try { j = await r.json(); } catch { /* sin cuerpo */ }
  if (!r.ok) {
    const d = j && j.detail;
    throw new Error(typeof d === "string" ? d : Array.isArray(d) ? d.map((x) => x.msg).join("; ") : `${r.status} ${r.statusText}`);
  }
  return j;
}

let avisoT = null;
function avisar(msg, error = false) {
  const el = $("#aviso");
  el.textContent = msg;
  el.className = error ? "error" : "";
  el.hidden = false;
  clearTimeout(avisoT);
  avisoT = setTimeout(() => (el.hidden = true), error ? 7000 : 3500);
}

/* tono del botón de aceptar: "bien" (verde: encender), "mal" (rojo: apagar, borrar, cancelar) o nada (negro) */
function preguntar({ titulo, texto = "", campo = false, ok = "Aceptar", valor = "", tono = "" }) {
  const d = $("#pregunta");
  $("#pregunta-titulo").textContent = titulo;
  $("#pregunta-texto").textContent = texto;
  const c = $("#pregunta-campo");
  c.hidden = !campo;
  c.value = valor;
  $("#pregunta-ok").textContent = ok;
  $("#pregunta-ok").className = tono;
  d.returnValue = "";
  d.showModal();
  if (campo) c.focus();
  return new Promise((res) => d.addEventListener("close", () => res(d.returnValue === "si" ? c.value : null), { once: true }));
}

const urlArchivo = (slug, a) => `media/${ruta(a.ruta)}`;
const urlMini = (slug, a, w = 400) => `mini/${ruta(a.ruta)}.jpg`;
const hora = (t) => (t ? new Date(t * 1000).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" }) : "");
const megas = (b) => `${(b / 1048576).toFixed(1)} MB`;
/* duración con dos puntos (0:30, 1:24, 1:02:05) en una etiqueta */
function reloj(s) {
  if (s == null) return "";
  s = Math.round(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`;
}
const etiquetaDuracion = (f) => (f.duracion_s != null ? `<span class="dur" title="Duración">⏱ ${reloj(f.duracion_s)}</span>` : "");
const chip = (txt, cls = "", titulo = "") => `<span class="chip ${esc(cls)}" ${titulo ? `title="${esc(titulo)}"` : ""}>${esc(txt)}</span>`;
const ESTADO_TRABAJO = { en_curso: "⏳ en curso", ok: "✔ terminado", error: "✖ falló", cancelado: "⏹ cancelado" };
const icono = (id, cls = "") => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const nombreEstilo = (id) => CFG?.estilos.find((e) => e.id === id)?.nombre || id;

function hace(t) {
  if (!t) return "";
  const s = Math.max(0, Date.now() / 1000 - t);
  const f = (n, u, p) => `hace ${n} ${n === 1 ? u : p}`;
  if (s < 60) return "hace un momento";
  if (s < 3600) return f(Math.round(s / 60), "minuto", "minutos");
  if (s < 86400) return f(Math.round(s / 3600), "hora", "horas");
  if (s < 86400 * 30) return f(Math.round(s / 86400), "día", "días");
  return f(Math.round(s / (86400 * 30)), "mes", "meses");
}

/* contadores con iconos: ⭐ elegidas · ✔ hechas sin elegir · ✖ descartadas · ⚠ errores */
function contadores(res, esperado) {
  if (!res) return '<span class="suave pequeño">sin empezar</span>';
  const el = res.elegidas || 0, hechas = res.hecha || 0, sinElegir = Math.max(0, hechas - el);
  const partes = [];
  partes.push(`<span class="cnt el" title="${ESTADOS.elegida[2]}">⭐ ${el}${esperado ? `<span class="tot">/${esperado}</span>` : ""}</span>`);
  if (sinElegir) partes.push(`<span class="cnt he" title="${ESTADOS.hecha[2]}">✔ ${sinElegir}</span>`);
  if (res.descartada) partes.push(`<span class="cnt de" title="${ESTADOS.descartada[2]}">✖ ${res.descartada}</span>`);
  if (res.error) partes.push(`<span class="cnt er" title="${ESTADOS.error[2]}">⚠ ${res.error}</span>`);
  const enc = (res.encolada || 0) + (res.pendiente || 0);
  if (enc) partes.push(`<span class="cnt cu" title="${ESTADOS.encolada[2]}">⏳ ${enc}</span>`);
  return partes.join("");
}

function barra(el, total) {
  if (!total) return "";
  const pct = Math.min(100, Math.round((100 * el) / total));
  return `<div class="progreso ${pct === 100 ? "lleno" : ""}" title="${el} de ${total} elegidos"><span style="width:${pct}%"></span></div>`;
}

/* barra de estado del proyecto: un tramo por paso del proceso (compacta en las fichas de la portada) */
function barraEstado(prog, slug, compacta = false) {
  if (!prog) return "";
  const tramos = prog.pasos.map((p) => {
    const paso = PASOS.find((x) => x.etapa === p.etapa) || { nombre: p.etapa, icono: "•", grupo: "video", pestaña: "resumen" };
    const color = GRUPOS.find((g) => g.id === paso.grupo)?.color || "var(--acento)";
    const pct = p.total ? Math.round((100 * p.listos) / p.total) : 0;
    const st = !p.aplica ? "na" : p.opcional && pct < 100 ? "opcional" : pct >= 100 ? "completo" : pct > 0 ? "parcial" : "pendiente";
    const cls = [`s-${st}`, p.etapa === prog.siguiente ? "actual" : "", p.etapa === prog.en_curso ? "curso" : ""].join(" ");
    const cnt = !p.aplica ? (p.nota || "no aplica") : p.opcional ? `opcional · ${p.listos}/${p.total}`
      : `${p.listos}/${p.total}${p.nota && p.etapa === "montaje" ? ` · ${p.nota}` : ""}`;
    const titulo = `${paso.icono} ${paso.nombre}: ${p.aplica ? `${p.listos} de ${p.total} listos` : p.nota || "no aplica"}${p.opcional ? ` (${p.nota}; no cuenta para el porcentaje)` : ""}`
      + (p.etapa === prog.en_curso ? " · ⏳ en curso" : p.etapa === prog.siguiente ? " · 📍 siguiente paso" : "");
    const barra = `<div class="tr-barra"><span style="width:${st === "na" ? 0 : Math.max(pct, 0)}%"></span></div>`;
    if (compacta) return `<span class="tramo ${cls}" style="--c:${color}" title="${esc(titulo)}">${barra}</span>`;
    return `<a class="tramo ${cls}" style="--c:${color}" href="#/p/${encodeURIComponent(slug)}/${paso.pestaña}${paso.sub ? "." + paso.sub : ""}" title="${esc(titulo)}">
      ${barra}<div class="tr-ic">${st === "completo" ? "✔" : paso.icono}</div>
      <div class="tr-nom">${esc(paso.nombre)}</div><div class="tr-cnt">${esc(cnt)}</div>
      ${p.etapa === prog.en_curso ? '<div class="tr-marca curso">⏳ en curso</div>' : p.etapa === prog.siguiente ? '<div class="tr-marca">📍 estás aquí</div>' : ""}</a>`;
  }).join("");
  const sig = prog.pasos.find((p) => p.etapa === prog.siguiente), psig = PASOS.find((x) => x.etapa === prog.siguiente);
  const frase = prog.en_curso
    ? `⏳ Trabajando en <b>${esc(PASOS.find((x) => x.etapa === prog.en_curso)?.nombre || prog.en_curso)}</b>`
    : sig ? `📍 Siguiente: <b>${psig.icono} ${esc(psig.nombre)}</b> · ${sig.listos} de ${sig.total} listos`
    : "🎉 Corto terminado";
  if (compacta) return `<div class="estado-mini"><div class="em-cab"><b>${prog.porcentaje} %</b><span>${frase}</span></div><div class="tramos">${tramos}</div></div>`;
  return `<div class="estado-proy"><div class="ep-cab">
      <div class="ep-pct" style="--p:${prog.porcentaje}"><span>${prog.porcentaje}<small>%</small></span></div>
      <div class="ep-texto"><div class="ep-frase">${frase}</div>
        <div class="suave pequeño">Cada tramo es un paso del proceso: se llena según los elementos que pide el guion y ya tienen una versión
          hecha (elegida o la que se usaría). Pulsa un tramo para ir a su pestaña.</div></div>
      ${sig && !prog.en_curso ? `<a class="boton" href="#/p/${encodeURIComponent(slug)}/${psig.pestaña}${psig.sub ? "." + psig.sub : ""}">Ir a ${esc(psig.nombre)} →</a>` : ""}</div>
    <div class="tramos">${tramos}</div></div>`;
}

const LEYENDA = `<div class="leyenda">${["elegida", "hecha", "descartada", "error"].map((k) =>
  `<span title="${esc(ESTADOS[k][2])}">${ESTADOS[k][0]} ${ESTADOS[k][1]}</span>`).join("")}</div>`;

// ---------------------------------------------------------------------- router
async function router() {
  generacion++;
  const partes = (location.hash.slice(1) || "/").split("/").filter(Boolean).map(decodeURIComponent);
  const menu = partes[0] === "trabajos" || partes[0] === "t" ? "trabajos" : ["servidores", "infra"].includes(partes[0]) ? "servidores" : partes[0] === "nube" ? "nube" : "proyectos";
  document.querySelectorAll("[data-menu]").forEach((a) => a.classList.toggle("activo", a.dataset.menu === menu));
  // si la vista tarda (primera lectura del disco, consulta a las máquinas), un indicador en vez de la página anterior quieta
  const app = $("#app"), antes = app.firstElementChild, gen = generacion;
  const texto = menu === "trabajos" ? "Cargando trabajos…" : menu === "servidores" ? "Consultando los servidores…" : menu === "nube" ? "Consultando Dropbox…"
    : partes[0] === "p" ? "Abriendo el proyecto…" : "Cargando proyectos…";
  const espera = setTimeout(() => {
    if (gen === generacion && app.firstElementChild === antes) app.innerHTML = `<div class="cargando" role="status">${esc(texto)}</div>`;
  }, 150);
  try {
    if (!CFG) CFG = await api("GET", "/api/config");
    if (partes[0] === "p" && partes[1]) {
      if (partes[3]) {  // #/p/<slug>/<pestaña>/<estilo>: abre esa variante de estilo
        localStorage.setItem("orq.estilo." + partes[1], partes[3]);
        if (vista.slug === partes[1]) datos = null;
      }
      return await vistaProyecto(partes[1], partes[2] || "resumen");
    }
    if (partes[0] === "nuevo") return vistaNuevo();
    if (partes[0] === "trabajos") return await vistaTrabajos();
    if (partes[0] === "t" && partes[1]) { TRAB_ABIERTOS.add(partes[1]); return await vistaTrabajos(); }  // enlaces antiguos
    if (partes[0] === "servidores" || partes[0] === "infra") return await vistaInfra();
    if (partes[0] === "nube") return await vistaNube();
    return await vistaInicio();
  } catch (e) {
    $("#app").innerHTML = `<div class="banda error">${esc(e.message)}</div>`;
  } finally {
    clearTimeout(espera);
  }
}
window.addEventListener("hashchange", router);

/* static/ se lee siempre del disco, pero el Python solo al arrancar: avisar si el servidor se ha quedado atrás */
async function comprobarVersion() {
  try {
    const r = await fetch("/api/version");
    $("#version-vieja").hidden = r.ok ? (await r.json()).al_dia : r.status !== 404;  // 404: servidor anterior a este aviso
  } catch { /* servidor cerrado */ }
}
comprobarVersion();
setInterval(comprobarVersion, 30000);
document.addEventListener("click", (ev) => {  // fichas: abrir el proyecto en la variante pulsada
  const v = ev.target.closest("[data-ir-estilo]");
  if (v) { const [slug, e] = v.dataset.irEstilo.split("|"); localStorage.setItem("orq.estilo." + slug, e); }
}, true);

// ------------------------------------------------------------- vista: inicio
async function vistaInicio() {
  vista = { tipo: "inicio" };
  const lista = await api("GET", "/api/proyectos");
  const tarjetas = lista.map((p) => {
    const filas = PASOS.filter((s) => p.resumen && p.resumen[s.etapa]).map((s) =>
      `<div class="fila-etapa"><span>${s.icono} ${esc(s.nombre)}</span><span>${contadores(p.resumen[s.etapa])}</span></div>`).join("");
    const nvid = (p.variantes || []).reduce((n, v) => n + v.videos, 0);
    const vs = p.variantes || [], varias = vs.length > 1;  // las filas por variante, solo si se añadió alguna
    const trab = (v) => p.trabajo && p.trabajo.estilo === v.id;
    const variantes = !varias ? "" : vs.map((v) => `<div class="var-fila ${trab(v) ? "trabajando" : ""}" data-ir-estilo="${esc(p.slug)}|${esc(v.id)}" title="Abrir la variante ${esc(v.nombre)}${trab(v) ? " · ⏳ trabajando ahora" : ""}">
        <div class="var-fila-cab">🎨 ${esc(v.nombre)}${v.principal ? ' <span class="suave">★</span>' : ""}</div>${barraEstado(v.progreso, p.slug, true)}</div>`).join("");
    return `<a class="ficha" href="#/p/${encodeURIComponent(p.slug)}">
      <div class="portada">${p.portada ? `<img loading="lazy" src="${urlMini(p.slug, p.portada, 480)}" alt="">` : `<span>${p.tiene_guion ? "🖼️ sin imágenes aún" : "📝 sin guion aún"}</span>`}
        ${p.trabajo ? '<span class="sello curso">⏳ trabajando</span>' : ""}${nvid ? `<span class="sello">🎬 ${nvid} vídeo${nvid > 1 ? "s" : ""}</span>` : ""}</div>
      <div class="ficha-cuerpo">
        <div class="titulo-fila"><h3>${esc(p.titulo || p.slug)}</h3><i class="creado" title="${esc(hora(p.creado))}">creado ${esc(hace(p.creado))}</i></div>
        <div class="suave pequeño">${esc(p.slug)}</div>
        <div class="fila chips">
          ${varias ? chip(`🎨 ${vs.length} variantes de estilo`) : vs[0] ? chip("🎨 " + vs[0].nombre, trab(vs[0]) ? "trabajando" : "") : ""}
          ${p.planos ? chip(`🎬 ${p.escenas} esc. · ${p.planos} planos`) : ""}
          ${p.duracion_objetivo_s ? chip(`⏱ ${p.duracion_objetivo_s} s`) : ""}
          ${p.tiene_guion ? "" : p.encargo?.fase === "propuesta" ? chip("🧭 propuesta por confirmar", "pendiente") : chip("sin guion", "pendiente")}${p.error ? chip("guion con errores", "error") : ""}
        </div>
        ${varias ? `<div class="var-filas">${variantes}</div>` : barraEstado(p.progreso, p.slug, true)}
        ${filas && !varias ? `<div class="etapas">${filas}</div>` : ""}
      </div></a>`;
  }).join("");
  $("#app").innerHTML = `
    <div class="fila entre titulo-vista"><h1>Proyectos</h1><a class="boton" href="#/nuevo">＋ Nuevo proyecto</a></div>
    <div class="fichas">${tarjetas || '<p class="vacio">No hay proyectos todavía.</p>'}</div>
    ${LEYENDA}`;
  pintarFuera();  // los que solo están en la nube llegan después (nube.js)
}

// vista: nuevo → guionista.js (vistaNuevo)

async function lanzar(argv, { irAlLog = true } = {}) {
  try {
    const t = await api("POST", "/api/trabajos", { argv });
    avisar(`Lanzado: ${t.orden}`);
    enCursoAntes.add(t.id);
    if (vista.tipo === "proyecto") await recargarProyecto();
    else if (vista.tipo === "infra") await vistaInfra(true);
    else if (irAlLog) { TRAB_ABIERTOS.add(t.id); location.hash = "#/trabajos"; }
    sondearTrabajos();
    return t;
  } catch (e) { avisar(e.message, true); return null; }
}

// --------------------------------------------------------------- servidores
const ESTADO_MAQ = {
  encendida: ["verde", "Encendida"], parcial: ["ambar", "A medias"], apagada: ["gris", "Apagada"], error: ["rojo", "Sin respuesta"],
};

function pintarDisponible() {
  const el = $("#disponible");
  const on = INFRA.filter((m) => m.estado === "encendida");
  const medio = INFRA.filter((m) => m.estado === "parcial");
  const [color, txt] = on.length ? ["verde", `GPU lista: ${on.map((m) => m.nombre).join(", ")}`]
    : medio.length ? ["ambar", `${medio.map((m) => m.nombre).join(", ")} a medias`] : ["gris", "sin GPU"];
  el.innerHTML = `<span class="led ${color}"></span><span>${esc(txt)}</span>`;
  el.title = INFRA.map((m) => `${m.nombre}: ${ESTADO_MAQ[m.estado][1]} — ${m.detalle}`).join("\n");
  // los selectores de máquina de los formularios muestran el estado
  document.querySelectorAll("select[name=perfil]").forEach((sel) => {
    for (const o of sel.options) {
      const m = INFRA.find((x) => x.nombre === o.value);
      if (m) o.textContent = `${o.value} · ${m.estado === "encendida" ? "🟢 encendida" : m.estado === "parcial" ? "🟡 a medias" : "⚪ apagada"}`;
    }
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function sondearInfra() {
  try { INFRA = await api("GET", "/api/infra"); pintarDisponible(); } catch { /* reintentar */ }
  setTimeout(sondearInfra, 30000);
}

const DIAG = {}; // nombre de máquina → { tid, abierto, modelos }: el diagnóstico sobrevive a los repintados

function gpusHTML(m) {
  const s = m.slurm;
  if (!s) return "";
  if (!s.vpn) return `<div class="gpus"><b class="gpu nula">🔒 Sin VPN: no se pueden consultar las GPUs libres</b></div>`;
  if (!s.gpus) return `<div class="gpus"><b class="gpu nula">⚠ Slurm no respondió: ${esc(s.error || "")}</b></div>`;
  return `<div class="gpus">${Object.entries(s.gpus).map(([t, [l, n]]) =>
    `<b class="gpu ${l > 0 ? "libre" : "ocupada"}" title="${l} de ${n} GPU ${t.toUpperCase()} libres ahora en Slurm">🎮 ${t.toUpperCase()}: ${l}/${n} libres</b>`).join("")}</div>`;
}

/* tarjetas gráficas de la máquina (config.yaml → tarjetas), a simple vista */
function tarjetasHTML(info) {
  return (info.tarjetas || []).map((t) => `<span class="gpu-ficha" title="${t.n > 1 ? `${t.n} tarjetas ` : ""}${esc(t.gpu)} con ${t.vram_gb} GB de VRAM cada una">
    <span class="gf-gpu">${t.n > 1 ? `<i>${t.n}×</i> ` : ""}${esc(t.gpu)}</span><span class="gf-vram">${t.vram_gb} GB VRAM</span></span>`).join("");
}

/* espacio en disco de la máquina (donde están ComfyUI y sus modelos): se pide aparte para no frenar el estado */
const DISCO = {}; // nombre → html ya pintado (sobrevive a los repintados)
function bytesTxt(b) {
  const u = ["B", "KB", "MB", "GB", "TB", "PB"];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return `${b < 10 && i ? b.toFixed(1).replace(".", ",") : Math.round(b)} ${u[i]}`;
}
async function cargarDisco(nombre, forzar = false) {
  const caja = () => document.querySelector(`[data-disco="${nombre}"]`);
  let html;
  try {
    const d = await api("GET", `/api/infra/${encodeURIComponent(nombre)}/disco${forzar ? "?forzar=true" : ""}`);
    const pct = Math.round((100 * d.usado_b) / d.total_b);
    const nivel = pct >= 90 ? "rojo" : pct >= 75 ? "ambar" : "verde";
    const tip = `Disco de ${d.montaje} (${d.sistema}): ${bytesTxt(d.usado_b)} usados de ${bytesTxt(d.total_b)} (${pct} %), ` +
      `${bytesTxt(d.libre_b)} libres${d.modelos_b != null ? ` · modelos de ComfyUI: ${bytesTxt(d.modelos_b)}` : ""}` +
      `${CFG.perfiles_info[nombre]?.tipo === "slurm" ? " · disco compartido con el resto de usuarios" : ""}`;
    html = `<span class="disco-ficha ${nivel}" title="${esc(tip)}"><span class="df-ic">💾 Disco</span>
      <span class="df-dato"><b>${bytesTxt(d.libre_b)}</b> libres de ${bytesTxt(d.total_b)}
        <span class="df-barra"><i style="width:${pct}%"></i></span><span class="df-pct">${pct} %</span></span></span>
      ${d.modelos_b != null ? `<span class="disco-modelos suave pequeño" title="Lo que ocupan los modelos en ${esc(d.montaje)}/…/ComfyUI/models">modelos: ${bytesTxt(d.modelos_b)}</span>` : ""}`;
  } catch (e) {
    html = `<span class="disco-ficha nulo" title="${esc(e.message)}"><span class="df-ic">💾 Disco</span><span class="df-dato suave">${esc(
      /VPN/.test(e.message) ? "sin VPN" : /parado/.test(e.message) ? "servidor parado" : "no disponible")}</span></span>`;
  }
  DISCO[nombre] = html;
  if (caja()) caja().innerHTML = html;
}

async function lanzarDiagnostico(nombre) {
  try {
    const t = await api("POST", "/api/trabajos", { argv: ["doctor", "--perfil", nombre] });
    DIAG[nombre] = { tid: t.id, abierto: true, modelos: null };
    enCursoAntes.add(t.id);
    sondearTrabajos();
    pintarDiagnostico(nombre);
  } catch (e) { avisar(e.message, true); }
}

function pintarDiagnostico(nombre) {
  const det = document.querySelector(`[data-diag="${nombre}"]`), d = DIAG[nombre];
  if (!det || !d?.tid) return;
  const pre = det.querySelector("pre"), rep = det.querySelector("[data-diagnostico]");
  pre.hidden = false;
  rep.hidden = true;
  if (d.modelos) det.querySelector(".modelos-inst").innerHTML = d.modelos;
  seguirLog(d.tid, pre, 0, (r) => {
    if (r.estado === "en_curso") return;
    rep.hidden = false;
    if (!d.modelos) cargarModelosInstalados(nombre);
  });
}

/* tras el diagnóstico: los grupos de modelos de models.lock.yaml que hay en la máquina, en cajitas */
async function cargarModelosInstalados(nombre) {
  const caja = () => document.querySelector(`[data-diag="${nombre}"] .modelos-inst`);
  if (caja()) caja().innerHTML = '<p class="suave pequeño">Buscando los modelos instalados…</p>';
  let html;
  try {
    const r = await api("GET", `/api/infra/${encodeURIComponent(nombre)}/modelos`);
    const EST = { completo: ["ok", "✔ instalado"], incompleto: ["pendiente", "◐ incompleto"], falta: ["descartada", "— no instalado"],
      sin_comprobar: ["descartada", "? sin comprobar"] };
    const n = r.grupos.filter((g) => g.estado === "completo").length;
    html = `<div class="mi-cab"><span class="etq-sec">Modelos instalados</span><span class="suave pequeño">${n} de ${r.grupos.length} grupos completos
        · según <code>models.lock.yaml</code></span></div>
      <div class="mi-rejilla">${r.grupos.map((g) => {
        const info = GRUPOS_MODELOS[g.grupo] || { n: g.grupo, uso: "", icono: "📦", grupo: "video" };
        const color = GRUPOS.find((x) => x.id === info.grupo)?.color || "#777";
        const [cls, txt] = EST[g.estado] || ["", g.estado];
        const faltan = g.archivos.filter((a) => a.instalado === false);
        return `<div class="mi-caja ${g.estado}" style="--c:${color}">
          <div class="mi-tit"><span class="mi-ic">${info.icono}</span><b>${esc(info.n)}</b></div>
          <div class="suave pequeño">${esc(info.uso)}</div>
          <div class="fila chips">${chip(txt, cls)}${chip(`💾 ${g.gb} GB`)}${chip(`${g.archivos.length} archivo${g.archivos.length > 1 ? "s" : ""}`)}</div>
          ${faltan.length ? `<div class="pequeño mi-faltan">Faltan: ${faltan.map((a) => esc(a.ruta.split("/").pop())).join(", ")}</div>` : ""}
          <div class="mi-lic" title="Licencia">${esc(g.licencia)}</div></div>`;
      }).join("")}</div>`;
  } catch (e) {
    html = `<p class="suave pequeño">📦 No se pudieron listar los modelos: ${esc(e.message)}</p>`;
  }
  DIAG[nombre] = { ...(DIAG[nombre] || {}), modelos: html };
  if (caja()) caja().innerHTML = html;
}

/* ------------------------------------------------------------ Ollama de cada máquina (desplegable) */
const OLL = {}; // nombre → { abierto, html }

function fechaCorta(seg) {
  return seg ? new Date(seg * 1000).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }) : "";
}

async function cargarOllama(nombre, forzar = false) {
  const caja = () => document.querySelector(`[data-ollama="${nombre}"] .oll-cuerpo`);
  const resumen = () => document.querySelector(`[data-ollama="${nombre}"] .oll-resumen`);
  if (caja()) caja().innerHTML = '<p class="suave pequeño">Consultando Ollama…</p>';
  let html, res = "";
  try {
    const o = await api("GET", `/api/infra/${encodeURIComponent(nombre)}/ollama${forzar ? "?forzar=true" : ""}`);
    const tipo = CFG.perfiles_info[nombre]?.tipo;
    const servidor = o.sirviendo ? `<b class="estado-verde">🟢 sirviendo</b>${o.version_servidor ? ` · v${esc(o.version_servidor)}` : ""}`
      : tipo === "jupyter" ? "⚪ parado · el guionista lo arranca al usarlo (con el servidor Jupyter encendido)"
      : "⚪ parado · arranca con el job de ComfyUI al encender la máquina, en la misma GPU";
    res = o.exe ? `v${esc(o.version || "?")} · ${o.modelos.length} modelo${o.modelos.length === 1 ? "" : "s"} · ${o.total_gb} GB${o.sirviendo ? " · 🟢" : ""}` : "no instalado";
    const CABE = { si: ["ok", "cabe"], justo: ["pendiente", "justo"], no: ["error", "no cabe"] };
    const filas = o.modelos.map((m) => {
      const def = m.nombre === o.defecto, [cc, ct] = CABE[m.cabe];
      return `<tr class="${def ? "defecto" : ""}">
        <td><button class="estrella ${def ? "on" : ""}" data-oll-defecto="${esc(nombre)}|${esc(def ? "" : m.nombre)}"
          title="${def ? "Es el modelo por defecto del guionista en esta máquina (pulsa para quitarlo)" : "Usar por defecto para el guionista en esta máquina"}">${def ? "★" : "☆"}</button></td>
        <td><b>${esc(m.nombre)}</b>${o.en_memoria.includes(m.nombre) ? ' <span class="chip ok">en memoria</span>' : ""}</td>
        <td>${esc(m.familia || "")}</td><td>${esc(m.parametros || "")}</td><td>${esc(m.cuantizacion || "")}</td>
        <td class="num">${m.gb} GB</td><td><span class="chip ${cc}" title="GPU de ${o.vram_gb} GB">${ct}</span></td>
        <td class="suave">${fechaCorta(m.modificado)}</td>
        <td><button class="mini borrar" data-oll-borrar="${esc(nombre)}|${esc(m.nombre)}|${m.gb}" title="Borrar este modelo de la máquina (deshace la descarga)">🗑️</button></td></tr>`;
    }).join("");
    const trab = INFRA.find((x) => x.nombre === nombre)?.trabajo;
    const ocupada = !!trab, tareaOllama = trab?.cmd === "ollama";
    const alDia = o.version && o.ultima && o.version === o.ultima;
    const verTxt = !o.ultima ? "" : alDia ? '<i class="estado-verde">✓ al día</i>' : `<i class="oll-nueva">⬆ hay v${esc(o.ultima)}</i>`;
    html = `<div class="oll-acciones">
        <div class="oll-accion"><span class="etq-op">⬆ Programa</span>
          <button class="${alDia ? "sec" : ""}" data-oll-actualizar="${esc(nombre)}" ${ocupada ? "disabled" : ""}
            title="Descarga la última versión oficial y la instala en ~/.local de la máquina">${alDia ? "Reinstalar la última versión" : `Actualizar Ollama${o.ultima ? ` a v${esc(o.ultima)}` : ""}`}</button>
          <small>${o.version ? `Ahora: v${esc(o.version)}` : "No instalado"}${o.ultima ? ` · última publicada: v${esc(o.ultima)}` : ""}</small></div>
        <form class="oll-accion oll-descargar" data-oll-descargar="${esc(nombre)}"><span class="etq-op">⬇ Descargar un modelo</span>
          <span class="fila"><input name="modelo" required placeholder="p. ej. qwen3:8b, gemma3:12b, gpt-oss:20b" pattern="[A-Za-z0-9_.\-]+(/[A-Za-z0-9_.\-]+)*(:[A-Za-z0-9_.\-]+)?" ${ocupada ? "disabled" : ""}>
          <button ${ocupada ? "disabled" : ""}>Descargar</button></span>
          <small>Nombre como en <a href="https://ollama.com/library" target="_blank" rel="noopener">ollama.com/library</a> (modelo:etiqueta). Comprueba antes que cabe en la GPU (${o.vram_gb} GB).</small></form>
      </div>
      ${tareaOllama ? `<div class="maq-log"><div class="pequeño">⏳ <code>${esc(trab.orden)}</code> · <a href="#/t/${trab.id}">ver en Trabajos →</a></div><pre class="log corto" data-log-ollama="${trab.id}|${esc(nombre)}"></pre></div>`
        : ocupada ? `<p class="pequeño suave">⏳ Hay otro trabajo en esta máquina (<code>${esc(trab.orden)}</code>): espera a que acabe.</p>` : ""}
      <div class="oll-fichas">
        <div><span>Programa</span><b>${o.exe ? esc(o.exe) : "no instalado"}</b></div>
        <div><span>Versión</span><b>${esc(o.version || "—")} ${verTxt}</b></div>
        <div><span>Modelos en</span><b>${esc(o.carpeta)}</b></div>
        <div><span>Ocupan</span><b>${o.total_gb} GB</b></div>
        <div><span>Servidor</span><b>${servidor}</b></div>
      </div>
      ${o.modelos.length ? `<table class="oll-tabla"><thead><tr><th title="Por defecto">★</th><th>Modelo</th><th>Familia</th><th>Parámetros</th><th>Cuantización</th>
        <th class="num">Tamaño</th><th>GPU (${o.vram_gb} GB)</th><th>Descargado</th><th></th></tr></thead><tbody>${filas}</tbody></table>
        <p class="suave pequeño">★ = el que el guionista propone primero al elegir Ollama en esta máquina. «Cabe» = pesos + contexto largo en la VRAM;
          si no cabe, Ollama pasa parte a la CPU y va mucho más lento. 🗑 borra el modelo y las capas que no comparta con otro.</p>`
        : '<p class="suave">No hay modelos descargados.</p>'}`;
  } catch (e) {
    html = `<p class="suave pequeño">🦙 No se pudo consultar: ${esc(e.message)}</p>`;
    res = "sin datos";
  }
  OLL[nombre] = { ...(OLL[nombre] || {}), html, res };
  if (caja()) caja().innerHTML = html;
  if (resumen()) resumen().textContent = res;
  seguirTareasOllama();
}

/* registro de una tarea de Ollama (actualizar/descargar) dentro de su panel; al acabar, se vuelve a consultar */
function seguirTareasOllama() {
  document.querySelectorAll("pre[data-log-ollama]:not([data-siguiendo])").forEach((pre) => {
    pre.dataset.siguiendo = "1";
    const [tid, nombre] = pre.dataset.logOllama.split("|");
    seguirLog(tid, pre, 8, (r) => {
      if (r.estado === "en_curso") return;
      setTimeout(async () => {
        INFRA = await api("GET", "/api/infra?forzar=true");
        OLL[nombre] = { ...(OLL[nombre] || {}), html: null };
        if (vista.tipo === "infra") cargarOllama(nombre, true);
      }, 800);
    });
  });
}

document.addEventListener("submit", async (ev) => {
  const f = ev.target.closest("form[data-oll-descargar]");
  if (!f) return;
  ev.preventDefault();
  const nombre = f.dataset.ollDescargar, modelo = f.modelo.value.trim();
  const tipo = CFG.perfiles_info[nombre]?.tipo;
  const ok = await preguntar({ titulo: `Descargar ${modelo} en ${nombre}`, ok: "Descargar",
    texto: `Se descarga ${modelo} desde el registro de Ollama a la carpeta de modelos de ${nombre}. Puede ocupar desde unos pocos GB hasta cientos ` +
      `y tardar bastante; el progreso sale aquí y en Trabajos. ${tipo === "slurm" ? "Si la máquina no está encendida, se usa un ollama serve temporal sin GPU solo para la descarga." : ""}` });
  if (ok === null) return;
  await lanzar(["ollama", "descargar", "--perfil", nombre, "--modelo", modelo], { irAlLog: false });
  OLL[nombre] = { ...(OLL[nombre] || {}), html: null };
  cargarOllama(nombre);
});

document.addEventListener("click", async (ev) => {
  const d = ev.target.closest("[data-oll-defecto]");
  if (d) {
    const [nombre, modelo] = d.dataset.ollDefecto.split("|");
    try {
      await api("PUT", `/api/infra/${encodeURIComponent(nombre)}/ollama/defecto`, { modelo: modelo || null });
      MOTORES = null;
      avisar(modelo ? `${modelo}: modelo por defecto en ${nombre}` : `${nombre}: sin modelo por defecto`);
      cargarOllama(nombre);
    } catch (e) { avisar(e.message, true); }
    return;
  }
  const u = ev.target.closest("[data-oll-actualizar]");
  if (u) {
    const nombre = u.dataset.ollActualizar;
    const ok = await preguntar({ titulo: `Actualizar Ollama en ${nombre}`, ok: "Actualizar",
      texto: "Se descarga la última versión oficial (≈1,8 GB) y se instala en ~/.local de la máquina; los modelos no se tocan. " +
        "Un ollama serve que ya esté en marcha (por ejemplo uno tuyo con srun) sigue con la versión anterior hasta que lo reinicies." });
    if (ok === null) return;
    await lanzar(["ollama", "actualizar", "--perfil", nombre], { irAlLog: false });
    OLL[nombre] = { ...(OLL[nombre] || {}), html: null };
    cargarOllama(nombre);
    return;
  }
  const b = ev.target.closest("[data-oll-borrar]");
  if (b) {
    const [nombre, modelo, gb] = b.dataset.ollBorrar.split("|");
    const ok = await preguntar({ titulo: `Borrar ${modelo} de ${nombre}`, ok: "Borrar", tono: "mal",
      texto: `Se borra el modelo de la carpeta de Ollama de ${nombre} (${gb} GB; las capas que comparta con otros modelos se conservan). ` +
        "No se puede deshacer: para volver a tenerlo hay que descargarlo otra vez (ollama pull). Ojo si lo usas en otros proyectos." });
    if (ok === null) return;
    try {
      const r = await api("POST", `/api/infra/${encodeURIComponent(nombre)}/ollama/borrar`, { modelo });
      MOTORES = null;
      avisar(`${modelo} borrado de ${nombre}: ${(r.liberado_bytes / 1e9).toFixed(1).replace(".", ",")} GB liberados`);
      cargarOllama(nombre);
    } catch (e) { avisar(e.message, true); }
  }
});

async function vistaInfra(forzar = false) {
  vista = { tipo: "infra" };
  if (!document.querySelector(".maquinas")) $("#app").innerHTML = '<h1 class="titulo-vista">Servidores</h1><p class="cargando">Consultando las máquinas…</p>';
  INFRA = await api("GET", `/api/infra${forzar ? "?forzar=true" : ""}`);
  pintarDisponible();
  const filas = INFRA.map((m) => {
    const [color, txt] = ESTADO_MAQ[m.estado];
    const info = CFG.perfiles_info[m.nombre];
    const on = m.estado === "encendida" || m.estado === "parcial";
    const t = m.trabajo;
    const ocupado = t && (t.cmd === "infra" && (t.accion === "up" || t.accion === "down"));
    return `<div class="maquina ${m.estado}" data-maq="${esc(m.nombre)}">
      <div class="maq-fila">
        <span class="led grande ${color}"></span>
        <div class="maq-nombre"><b>${esc(m.nombre)}</b><span class="suave pequeño">${esc(m.tipo === "jupyter" ? "JupyterHub" : "Slurm")}</span></div>
        <div class="maq-info"><div class="gpu-fichas">${tarjetasHTML(info)}<span class="disco" data-disco="${esc(m.nombre)}">${DISCO[m.nombre]
          || '<span class="disco-ficha nulo"><span class="df-ic">💾 Disco</span><span class="df-dato suave">consultando…</span></span>'}</span></div><div>${esc(m.descripcion)}</div>${gpusHTML(m)}
          <div class="pequeño"><b class="estado-${color}">${txt}</b> · ${esc(m.detalle)}${m.gpu ? ` · ${esc(m.gpu)} · VRAM libre ${m.vram_libre_gb}/${m.vram_total_gb} GB` : ""}</div></div>
        <button class="interruptor ${on ? "on" : ""} ${ocupado ? "ocupado" : ""}" data-interruptor="${esc(m.nombre)}" ${t ? "disabled" : ""}
          title="${on ? "Apagar" : "Encender"} ${esc(m.nombre)}"><span class="perilla">${ocupado ? "⏳" : "⏻"}</span><span class="txt">${ocupado ? (t.accion === "up" ? "encendiendo" : "apagando") : on ? "ON" : "OFF"}</span></button>
      </div>
      ${info.tipo === "slurm" && !on ? `<div class="maq-pedir pequeño">Al encender se piden GPUs a Slurm:
        <label>GPU<select name="gpu">${info.gpus.map((g) => { const x = m.slurm?.gpus?.[g]; return `<option value="${g}">${g}${x ? ` (${x[0]} libres)` : ""}</option>`; }).join("")}</select></label>
        <label>N.º<input name="n" type="number" min="1" max="4" value="1" style="width:4rem"></label>
        <label>Horas<input name="horas" type="number" min="0.5" max="12" step="0.5" value="2" style="width:5rem"></label>
        <i class="nota-compartida">🤝 Máquina compartida: pide solo lo necesario y apágala al terminar.</i></div>` : ""}
      ${t && t.cmd === "infra" ? `<div class="maq-log"><div class="pequeño">⏳ <code>${esc(t.orden)}</code> · <a href="#/t/${t.id}">ver en Trabajos →</a></div><pre class="log corto" data-log="${t.id}"></pre></div>` : ""}
      <details class="diagnostico" data-diag="${esc(m.nombre)}" ${DIAG[m.nombre]?.abierto ? "open" : ""}><summary>🩺 Diagnóstico y modelos instalados <span class="suave pequeño">(se ejecuta al desplegar)</span></summary>
        <p class="pequeño suave diag-texto">Comprueba ffmpeg, credenciales, conexión, la GPU, que ComfyUI no tenga nodos de pago activos y qué grupos de modelos están completos;
        al terminar, si ComfyUI está encendido, muestra los modelos instalados. ${info.tipo === "slurm" ? "Necesita la VPN conectada." : ""}
        <button class="mini sec" data-diagnostico="${esc(m.nombre)}" hidden>↻ Repetir diagnóstico</button></p>
        <pre class="log diag" hidden></pre><div class="modelos-inst"></div></details>
      <details class="diagnostico ollama" data-ollama="${esc(m.nombre)}" ${OLL[m.nombre]?.abierto ? "open" : ""}><summary>🦙 Ollama
        <span class="suave pequeño oll-resumen">${esc(OLL[m.nombre]?.res || "(versión y modelos descargados; se consulta al desplegar)")}</span></summary>
        <div class="fila entre oll-cab"><span class="pequeño suave">LLM locales para el guionista${info.tipo === "slurm" ? ". Necesita la VPN conectada" : ""}.</span>
          <button class="mini sec" data-oll-refrescar="${esc(m.nombre)}" title="Volver a consultar el programa y los modelos">↻ Consultar de nuevo</button></div>
        <div class="oll-cuerpo">${OLL[m.nombre]?.html || ""}</div></details>
    </div>`;
  }).join("");
  $("#app").innerHTML = `
    <div class="fila entre titulo-vista"><h1>Servidores</h1>
      <span class="fila"><span class="suave pequeño" title="El estado se consulta solo cada 30 s">consultado a las ${new Date().toLocaleTimeString("es-ES")}</span>
      <button class="sec" id="refrescar" title="Vuelve a preguntar ahora a las tres máquinas (estado, ComfyUI, VRAM y GPUs libres), sin esperar al sondeo automático">↻ Consultar ahora</button></span></div>
    <p class="suave">Máquinas con GPU donde corre ComfyUI. Solo hace falta una encendida; los trabajos van a la que elijas en
      cada etapa (por defecto <b>${esc(CFG.perfil_por_defecto)}</b>). Las de Slurm son compartidas.</p>
    <div class="maquinas">${filas}</div>
    <div class="leyenda"><span><span class="led verde"></span> encendida: ComfyUI responde</span><span><span class="led ambar"></span> a medias: servidor o job activos, ComfyUI aún no</span>
      <span><span class="led gris"></span> apagada</span><span><span class="led rojo"></span> no se pudo consultar</span></div>`;
  $("#refrescar").addEventListener("click", () => vistaInfra(true));
  INFRA.forEach((m) => cargarDisco(m.nombre, forzar));
  INFRA.forEach((m) => DIAG[m.nombre]?.tid && pintarDiagnostico(m.nombre));
  document.querySelectorAll("pre[data-log]").forEach((pre) => seguirLog(pre.dataset.log, pre, 10, (r) => { if (r.estado !== "en_curso") setTimeout(() => vista.tipo === "infra" && vistaInfra(true), 800); }));
}

document.addEventListener("click", async (ev) => {
  const sw = ev.target.closest("[data-interruptor]");
  if (sw && !sw.disabled) {
    const nombre = sw.dataset.interruptor, m = INFRA.find((x) => x.nombre === nombre), info = CFG.perfiles_info[nombre];
    const on = sw.classList.contains("on");
    let argv, texto;
    if (on) {
      argv = ["infra", "down", "--perfil", nombre];
      if (info.tipo === "jupyter") {
        argv.push("--servidor");
        texto = "Se para ComfyUI y el servidor Jupyter, y se libera la GPU. Se cerrará lo que tengas abierto en ese Jupyter.";
      } else texto = `Se cancela el job de Slurm (${m.detalle}) y se cierra el túnel.`;
    } else {
      argv = ["infra", "up", "--perfil", nombre];
      if (info.tipo === "jupyter") {
        texto = "Se arranca el servidor Jupyter con el perfil H100 y ComfyUI dentro. Tarda 1-3 minutos.";
        if (m.detalle.includes("otro perfil")) { argv.push("--reiniciar"); texto += " Como ahora tiene otro perfil, se reiniciará (se cierra lo abierto allí)."; }
      } else {
        const fila = sw.closest(".maquina");
        const gpu = fila.querySelector("[name=gpu]").value, n = fila.querySelector("[name=n]").value, horas = fila.querySelector("[name=horas]").value;
        argv.push("--gpu", gpu, "--n", n, "--horas", horas);
        texto = `Se piden ${n} GPU ${gpu} durante ${horas} h en ${nombre} (máquina compartida) y se lanza ComfyUI. Ojo: aún no tiene modelos descargados.`;
      }
    }
    if ((await preguntar({ titulo: `${on ? "Apagar" : "Encender"} ${nombre}`, texto, ok: on ? "Apagar" : "Encender", tono: on ? "mal" : "bien" })) === null) return;
    lanzar(argv);
    return;
  }
  const dg = ev.target.closest("[data-diagnostico]");
  if (dg) lanzarDiagnostico(dg.dataset.diagnostico);
});

// al desplegar «Diagnóstico» se ejecuta (una vez; luego, «Repetir»); «Ollama» se consulta al desplegar
document.addEventListener("click", (ev) => {
  const r = ev.target.closest("[data-oll-refrescar]");
  if (r) cargarOllama(r.dataset.ollRefrescar, true);
});
document.addEventListener("toggle", (ev) => {
  const det = ev.target;
  if (det.matches?.("details[data-ollama]")) {
    const n = det.dataset.ollama;
    OLL[n] = { ...(OLL[n] || {}), abierto: det.open };
    if (det.open && !OLL[n].html) cargarOllama(n);
    return;
  }
  if (!det.matches?.("details[data-diag]")) return;
  const n = det.dataset.diag;
  DIAG[n] = { ...(DIAG[n] || {}), abierto: det.open };
  if (det.open && !DIAG[n].tid) lanzarDiagnostico(n);
}, true);

// ----------------------------------------------------------- vista: trabajos
/* cada trabajo es una fila que se despliega debajo con su registro y sus acciones (cancelar, ir al proyecto) */
const TRAB_ABIERTOS = new Set();

function destinoTrabajo(t) {
  if (t.cmd === "nube") return { href: "#/nube", txt: "Ir a Nube" };
  if (!t.proyecto) return t.perfil || t.cmd === "doctor" ? { href: "#/servidores", txt: "Ir a Servidores" } : null;
  const pest = t.pestaña || "resumen";
  return { href: `#/p/${encodeURIComponent(t.proyecto)}/${pest}${t.estilo ? `/${encodeURIComponent(t.estilo)}` : ""}`,
    txt: `Ir al proyecto${t.estilo ? ` · ${nombreEstilo(t.estilo)}` : ""}` };
}

async function vistaTrabajos() {
  vista = { tipo: "trabajos" };
  const lista = await api("GET", "/api/trabajos");
  const filas = lista.map((t) => {
    const ir = destinoTrabajo(t), abierto = TRAB_ABIERTOS.has(t.id);
    const que = t.proyecto ? `<b>${esc(t.proyecto)}</b>${t.estilo ? `<span class="suave"> · ${esc(nombreEstilo(t.estilo))}</span>` : ""}`
      : `<b>${esc(t.perfil || t.cmd)}</b>`;
    return `<div class="trab ${t.estado} ${abierto ? "abierto" : ""}" data-trab="${esc(t.id)}">
      <button class="trab-cab" data-trab-abrir="${esc(t.id)}" aria-expanded="${abierto}">
        <span>${chip(ESTADO_TRABAJO[t.estado], t.estado)}</span><span class="trab-que">${que}</span>
        <code class="trab-orden">${esc(t.orden)}</code><span class="suave pequeño">${hora(t.inicio)}</span>
        <span class="suave pequeño trab-dur">${minutosTxt(t.segundos)}</span>${icono("menos", "trab-flecha")}</button>
      <div class="trab-cuerpo" ${abierto ? "" : "hidden"}>
        <div class="fila entre trab-acc"><span class="suave pequeño">Registro completo en <code>run/web/</code></span>
          <span class="fila">${ir ? `<a class="boton sec" href="${ir.href}">${esc(ir.txt)} →</a>` : ""}
          ${t.estado === "en_curso" ? `<button class="peligro" data-cancelar="${esc(t.id)}">⏹ Cancelar</button>` : ""}</span></div>
        <pre class="log" data-trab-log="${esc(t.id)}"></pre></div></div>`;
  }).join("");
  $("#app").innerHTML = `<div class="titulo-vista"><h1>Trabajos</h1></div>
    <p class="suave">Órdenes lanzadas desde esta web desde que arrancó. Pulsa una para ver su registro debajo.</p>
    ${lista.length ? `<div class="trabajos">${filas}</div>` : '<p class="vacio">Aún no se ha lanzado nada.</p>'}`;
  document.querySelectorAll(".trab.abierto").forEach((el) => seguirTrabajo(el.dataset.trab));
}

const minutosTxt = (s) => (s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);

function seguirTrabajo(tid) {
  const pre = document.querySelector(`[data-trab-log="${CSS.escape(tid)}"]`);
  if (!pre || pre.dataset.siguiendo) return;
  pre.dataset.siguiendo = "1";
  seguirLog(tid, pre, 0, (r) => {
    const fila = pre.closest(".trab");
    if (!fila) return;
    fila.querySelector(".trab-dur").textContent = minutosTxt(r.segundos);
    if (r.estado !== "en_curso") fila.querySelector("[data-cancelar]")?.remove();
  });
}

document.addEventListener("click", async (ev) => {
  const ab = ev.target.closest("[data-trab-abrir]");
  if (ab) {
    const tid = ab.dataset.trabAbrir, fila = ab.closest(".trab"), abrir = !TRAB_ABIERTOS.has(tid);
    abrir ? TRAB_ABIERTOS.add(tid) : TRAB_ABIERTOS.delete(tid);
    fila.classList.toggle("abierto", abrir);
    ab.setAttribute("aria-expanded", abrir);
    fila.querySelector(".trab-cuerpo").hidden = !abrir;
    if (abrir) seguirTrabajo(tid);
    return;
  }
  const ca = ev.target.closest("[data-cancelar]");
  if (ca) {
    if ((await preguntar({ titulo: "Cancelar el trabajo", tono: "mal", texto: "Se detiene el proceso local. Lo que ya esté en la cola de ComfyUI puede terminar allí; las tomas a medias quedarán como encoladas y se repetirán en la próxima ejecución.", ok: "Cancelar el trabajo" })) === null) return;
    try { await api("POST", `/api/trabajos/${encodeURIComponent(ca.dataset.cancelar)}/cancelar`); } catch (e) { avisar(e.message, true); }
  }
});

async function seguirLog(tid, pre, ultimas = 0, alCambiar = null) {
  const gen = generacion;
  let desde = 0, texto = "";
  while (gen === generacion && document.body.contains(pre)) {
    let r;
    try { r = await api("GET", `/api/trabajos/${encodeURIComponent(tid)}?desde=${desde}`); } catch { break; }
    if (r.log) {
      texto += r.log;
      desde = r.siguiente;
      const abajo = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 30;
      pre.textContent = ultimas ? texto.split("\n").slice(-ultimas).join("\n") : texto;
      if (abajo || ultimas) pre.scrollTop = pre.scrollHeight;
    }
    if (alCambiar) alCambiar(r);
    if (r.estado !== "en_curso") break;
    await new Promise((res) => setTimeout(res, 1500));
  }
}

// ------------------------------------------------- sondeo global de trabajos
let sondeoT = null;
async function sondearTrabajos() {
  clearTimeout(sondeoT);
  try {
    const lista = await api("GET", "/api/trabajos");
    const curso = new Set(lista.filter((t) => t.estado === "en_curso").map((t) => t.id));
    const ins = $("#insignia");
    ins.hidden = !curso.size;
    ins.textContent = curso.size;
    for (const id of enCursoAntes) {
      if (curso.has(id)) continue;
      const t = lista.find((x) => x.id === id);
      if (!t) continue;
      avisar(`${ESTADO_TRABAJO[t.estado]}: ${t.orden}`, t.estado === "error");
      if (vista.tipo === "proyecto" && t.proyecto === vista.slug) await recargarProyecto();
      else if (vista.tipo === "trabajos") await vistaTrabajos();
      else if (vista.tipo === "nube") await vistaNube();
      else if (vista.tipo === "inicio" && t.cmd === "nube") await vistaInicio();
      if (vista.tipo === "infra" && (t.cmd === "infra" || t.cmd === "doctor")) await vistaInfra(t.cmd === "infra");
      else if (t.cmd === "infra") { INFRA = await api("GET", "/api/infra?forzar=true"); pintarDisponible(); }
      if (t.cmd === "ollama") MOTORES = null;  // cambian los modelos del guionista
    }
    if (vista.tipo === "trabajos" && lista.length !== (vista.n ?? lista.length)) await vistaTrabajos();  // uno nuevo
    if (vista.tipo === "trabajos") vista.n = lista.length;
    enCursoAntes = curso;
  } catch { /* servidor caído: reintentar */ }
  sondeoT = setTimeout(sondearTrabajos, 3000);
}
