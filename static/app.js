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
const etiquetaDuracion = (f) => (f.duracion_s != null ? `<span class="dur" title="Duración">${reloj(f.duracion_s)}</span>` : "");
const chip = (txt, cls = "", titulo = "") => `<span class="chip ${esc(cls)}" ${titulo ? `title="${esc(titulo)}"` : ""}>${esc(txt)}</span>`;
const ESTADO_TRABAJO = { en_curso: "En curso", ok: "Terminado", error: "Falló", cancelado: "Cancelado" };
/* desplegable de máquinas: un punto delante del nombre dice si está encendida, a medias o apagada */
const puntoMaq = (nombre) => ({ encendida: "🟢", parcial: "🟡" }[INFRA.find((x) => x.nombre === nombre)?.estado] || "⚪");
const maqSel = (def) => `<select name="perfil" aria-label="Máquina" title="🟢 encendida · 🟡 a medias · ⚪ apagada">${CFG.perfiles.map((x) => `<option value="${esc(x)}" ${x === def ? "selected" : ""}>${puntoMaq(x)} ${esc(x)}</option>`).join("")}</select>`;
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

/* recuento de las tomas de una etapa, en palabras: elegidas, alternativas (hechas sin elegir), descartadas, errores y en cola */
function recuento(res, esperado) {
  if (!res) return "sin empezar";
  const el = res.elegidas || 0, otras = Math.max(0, (res.hecha || 0) - el), enc = (res.encolada || 0) + (res.pendiente || 0);
  const n = (x, uno, varios, k) => (x ? `<span title="${esc(ESTADOS[k][2])}">${x} ${x === 1 ? uno : varios}</span>` : "");
  return [`<span title="${esc(ESTADOS.elegida[2])}">${el}${esperado ? ` de ${esperado}` : ""} ${(esperado || el) === 1 ? "elegida" : "elegidas"}</span>`,
    n(otras, "alternativa", "alternativas", "hecha"), n(res.descartada, "descartada", "descartadas", "descartada"),
    res.error ? `<span class="estado-rojo" title="${esc(ESTADOS.error[2])}">${res.error} con error</span>` : "",
    n(enc, "en cola", "en cola", "encolada")].filter(Boolean).join(" · ");
}

/* en qué punto está el proyecto, en una frase */
function fraseEstado(prog) {
  const nombre = (e) => esc(PASOS.find((x) => x.etapa === e)?.nombre || e);
  if (prog.en_curso) return `Trabajando en ${nombre(prog.en_curso)}`;
  return prog.siguiente ? `Siguiente: <strong>${nombre(prog.siguiente)}</strong>` : "Corto terminado";
}

/* barra de estado: un tramo por paso del proceso; el detalle de cada paso, al pasar el ratón */
function barraEstado(prog) {
  if (!prog) return "";
  return `<span class="tramos">${prog.pasos.filter((p) => p.aplica).map((p) => {
    const pct = p.total ? Math.round((100 * p.listos) / p.total) : 0;
    const cls = [p.opcional ? "opcional" : "", p.etapa === prog.siguiente ? "actual" : "", p.etapa === prog.en_curso ? "curso" : ""].join(" ");
    const titulo = `${PASOS.find((x) => x.etapa === p.etapa)?.nombre || p.etapa}: ${p.listos} de ${p.total}${p.opcional ? " (opcional)" : ""}`
      + (p.etapa === prog.en_curso ? " · en curso" : p.etapa === prog.siguiente ? " · siguiente paso" : "");
    return `<span class="tramo ${cls}" title="${esc(titulo)}"><i style="width:${pct}%"></i></span>`;
  }).join("")}</span>`;
}

// ---------------------------------------------------------------------- router
async function router() {
  generacion++;
  const partes = (location.hash.slice(1) || "/").split("/").filter(Boolean).map(decodeURIComponent);
  const menu = partes[0] === "trabajos" || partes[0] === "t" ? "trabajos" : ["servidores", "infra"].includes(partes[0]) ? "servidores" : partes[0] === "api" ? "api" : "proyectos";
  document.querySelectorAll("[data-menu]").forEach((a) => {
    a.classList.toggle("activo", a.dataset.menu === menu);
    if (a.dataset.menu === menu) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  $("#nube-boton").hidden = partes.length > 0;  // la nube se abre desde la lista de proyectos
  // si la vista tarda (primera lectura del disco, consulta a las máquinas), un indicador en vez de la página anterior quieta
  const app = $("#app"), antes = app.firstElementChild, gen = generacion;
  const texto = menu === "trabajos" ? "Cargando trabajos…" : menu === "servidores" ? "Consultando los servidores…" : partes[0] === "nube" ? "Consultando Dropbox…"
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
    if (partes[0] === "api") return vistaAPI(partes[1]);
    return await vistaInicio();
  } catch (e) {
    $("#app").innerHTML = `<div class="banda error">${esc(e.message)}</div>`;
  } finally {
    clearTimeout(espera);
  }
}
window.addEventListener("hashchange", router);

/* modo claro u oscuro (se recuerda en este navegador) */
function ponerTema(t) {
  const claro = t === "claro", b = $("#tema-boton");
  document.documentElement.dataset.tema = claro ? "claro" : "oscuro";
  b.innerHTML = icono(claro ? "luna" : "sol");
  b.title = claro ? "Pasar a modo oscuro" : "Pasar a modo claro";
  b.setAttribute("aria-label", b.title);
}
ponerTema(document.documentElement.dataset.tema);
$("#tema-boton").addEventListener("click", () => {
  const t = document.documentElement.dataset.tema === "claro" ? "oscuro" : "claro";
  localStorage.setItem("orq.tema", t);
  ponerTema(t);
});

/* menú lateral: abierto o encogido (se recuerda en este navegador) */
function menuLateral(abierto) {
  document.body.classList.toggle("lat-cerrada", !abierto);
  $("#lat-boton").setAttribute("aria-expanded", String(abierto));
}
menuLateral(localStorage.getItem("orq.menu") !== "cerrado");
$("#lat-boton").addEventListener("click", () => {
  const abrir = document.body.classList.contains("lat-cerrada");
  localStorage.setItem("orq.menu", abrir ? "abierto" : "cerrado");
  menuLateral(abrir);
});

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
/* la cartelera: cómo se ordenan las películas y si se enseña debajo su avance (se recuerda en este navegador) */
const ORDENES = {
  recientes: ["Más recientes", (a, b) => b.dataset.fecha - a.dataset.fecha],
  antiguas: ["Más antiguas", (a, b) => a.dataset.fecha - b.dataset.fecha],
  titulo: ["Título, de la A a la Z", (a, b) => a.dataset.titulo.localeCompare(b.dataset.titulo, "es")],
  avance: ["Más terminadas", (a, b) => b.dataset.avance - a.dataset.avance || b.dataset.fecha - a.dataset.fecha],
  duracion: ["Más largas", (a, b) => b.dataset.duracion - a.dataset.duracion || b.dataset.fecha - a.dataset.fecha],
};
const ordenElegido = () => { const o = localStorage.getItem("orq.orden"); return ORDENES[o] ? o : "recientes"; };
const verAvances = () => localStorage.getItem("orq.avances") === "si";
const datosOrden = (titulo, fecha, avance, duracion) => `data-titulo="${esc(titulo)}" data-fecha="${+fecha || 0}" data-avance="${avance}" data-duracion="${+duracion || 0}"`;
function ordenarCartelera() {
  const caja = $("#app .fichas");
  if (caja) caja.append(...[...caja.querySelectorAll(":scope > .ficha")].sort(ORDENES[ordenElegido()][1]));
}
document.addEventListener("change", (ev) => {
  if (!ev.target.matches("[data-orden]")) return;
  localStorage.setItem("orq.orden", ev.target.value);
  ordenarCartelera();
});
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-avances]");
  if (!b) return;
  const ver = !verAvances();
  localStorage.setItem("orq.avances", ver ? "si" : "no");
  b.setAttribute("aria-checked", String(ver));
  $("#app .fichas").classList.toggle("solo-carteles", !ver);
});

async function vistaInicio() {
  vista = { tipo: "inicio" };
  const lista = await api("GET", "/api/proyectos");
  const tarjetas = lista.map((p) => {
    const vs = p.variantes || [], nvid = vs.reduce((n, v) => n + v.videos, 0);
    const trab = (v) => p.trabajo && p.trabajo.estilo === v.id;
    const meta = [p.planos && `${p.escenas} escena${p.escenas === 1 ? "" : "s"}`, p.planos && `${p.planos} planos`,
      nvid && `${nvid} vídeo${nvid > 1 ? "s" : ""}`].filter(Boolean).join(" · ");
    const filas = vs.map((v) => `<div class="fi-var ${trab(v) ? "trabajando" : ""}" data-ir-estilo="${esc(p.slug)}|${esc(v.id)}"
        title="Abrir en ${esc(v.nombre)}${v.principal ? " (estilo principal)" : ""}">
        <span class="fi-nom">${esc(v.nombre)}</span><b>${v.progreso.porcentaje} %</b>${barraEstado(v.progreso)}${v.progreso.siguiente || v.progreso.en_curso ? `<span class="fi-est">${fraseEstado(v.progreso)}</span>` : ""}</div>`).join("");
    const pendiente = p.tiene_guion ? "" : p.encargo?.fase === "propuesta" ? "Propuesta del guionista por confirmar" : "Falta escribir el guion";
    return `<a class="ficha" href="#/p/${encodeURIComponent(p.slug)}" ${datosOrden(p.titulo || p.slug, p.creado, Math.max(0, ...vs.map((v) => v.progreso.porcentaje)), p.duracion_objetivo_s)}>
      <div class="portada ${p.tiene_guion ? "" : "toca"} ${nvid ? "" : "sin-estrenar"}">${p.portada ? `<img loading="lazy" src="${urlMini(p.slug, p.portada, 640)}" alt="">` : icono(p.tiene_guion ? "fotogramas" : "guion", "po-falta")}
        ${p.trabajo ? '<span class="sello curso">Trabajando</span>' : p.error ? `<span class="sello">${icono("aviso")}El guion tiene errores</span>` : nvid ? "" : `<span class="sello prox" title="Aún no tiene ningún vídeo montado">${icono("entrada")}Próximamente</span>`}<div class="po-rot"><small>Kinora presenta</small><h3>${esc(p.titulo || p.slug)}</h3>${meta || vs.length ? `<p class="po-cred"><span>${esc(meta)}</span><span>${esc(vs.map((v) => v.nombre.replace(/\s*\(.*\)/, "").replace(" / ", "/")).join(" · "))}</span></p>` : ""}</div></div>
      <div class="ficha-cuerpo">
        <p class="fi-meta" title="${esc(p.slug)} · creado el ${esc(hora(p.creado))}"><span>Creado ${esc(hace(p.creado))}</span>${p.duracion_objetivo_s ? `<span title="Duración">${icono("trabajos")}${p.duracion_objetivo_s} s</span>` : ""}</p>
        ${p.error ? '<p class="fi-pend estado-rojo">El guion tiene errores</p>' : ""}
        ${pendiente ? `<p class="fi-pend">${pendiente}</p>` : `<div class="fi-vars">${filas}</div>`}
      </div></a>`;
  }).join("");
  const enPantalla = lista.find((p) => p.portada);
  $("#app").innerHTML = `
    <div class="titulo-vista proyector">
      <div class="py-haz" aria-hidden="true">${enPantalla ? `<img src="${urlArchivo(enPantalla.slug, enPantalla.portada)}" alt="">` : ""}</div>
      <svg class="bobina" viewBox="-82 -82 164 164" aria-hidden="true"><circle class="b-plato" r="78"/><circle class="b-eje" r="9"/><circle cy="-42" r="17"/><circle cy="42" r="17"/><circle cx="-42" r="17"/><circle cx="42" r="17"/></svg>
      <i class="destello" aria-hidden="true"></i>
      <div><h1>Proyectos</h1><p>De un relato a un cortometraje animado</p><a class="boton" href="#/nuevo">＋ Nuevo proyecto</a></div></div>
    ${lista.length ? `<div class="cartelera">
      <label class="ca-orden">${icono("orden")}<span>Ordenar</span><select data-orden>${Object.entries(ORDENES).map(([id, [n]]) => `<option value="${id}" ${id === ordenElegido() ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      <button type="button" class="conmutador" role="switch" aria-checked="${verAvances()}" data-avances title="Enseña debajo de cada cartel cómo va la película">Ver avances<i aria-hidden="true"></i></button></div>` : ""}
    <div class="fichas ${verAvances() ? "" : "solo-carteles"}">${tarjetas || '<p class="vacio">No hay proyectos todavía.</p>'}</div>`;
  ordenarCartelera();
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
  el.title = "Ir a Servidores\n" + INFRA.map((m) => `${m.nombre}: ${ESTADO_MAQ[m.estado][1]} — ${m.detalle}`).join("\n");
  // los selectores de máquina de los formularios muestran el estado: un piloto delante del nombre
  document.querySelectorAll("select[name=perfil]").forEach((sel) => {
    if (!sel.closest("form.gen, form.lanzar")) return;
    for (const o of sel.options) o.textContent = `${puntoMaq(o.value)} ${o.value}`;
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function sondearInfra() {
  try { INFRA = await api("GET", "/api/infra"); pintarDisponible(); } catch { /* reintentar */ }
  setTimeout(sondearInfra, 30000);
}

const DIAG = {}; // nombre de máquina → { tid, abierto, modelos }: el diagnóstico sobrevive a los repintados

/* un medidor de la máquina: icono, dato grande, qué es y, si toca, una barra con lo ocupado */
const medidor = (ic, dato, que, pct = null, nivel = "", titulo = "") => `<div class="medidor ${nivel}" ${titulo ? `title="${esc(titulo)}"` : ""}>${icono(ic)}<div><b>${dato}</b><small>${que}</small></div>
  ${pct == null ? "" : `<span class="me-barra"><i style="width:${pct}%"></i></span>`}</div>`;
const nivelDe = (pct) => (pct >= 90 ? "rojo" : pct >= 75 ? "ambar" : "verde");

/* «H100 (94 GB)»: el tipo de GPU que se pide a Slurm con la memoria de su tarjeta */
function gpuConMemoria(tipo, info) {
  const ts = info?.tarjetas || [], t = ts.find((x) => x.gpu.toLowerCase().includes(tipo.toLowerCase())) || (ts.length === 1 ? ts[0] : null);
  return esc(tipo.toUpperCase()) + (t ? ` (${t.vram_gb} GB)` : "");
}

/* tarjetas gráficas: las que tiene y cuánto queda libre (memoria si está encendida; tarjetas sin usar si son de Slurm) */
function medidorGPU(m, info) {
  const t = (info.tarjetas || [])[0], s = m.slurm, todas = (info.tarjetas || []).map((x) => `${x.n > 1 ? `${x.n} × ` : ""}${x.gpu} (${x.vram_gb} GB de memoria)`).join(" · ");
  const r = [];
  if (m.vram_total_gb) r.push(medidor("gpu", `${m.vram_libre_gb} GB libres`, `de ${m.vram_total_gb} GB de memoria gráfica`, Math.round(100 - (100 * m.vram_libre_gb) / m.vram_total_gb), "verde", `${m.gpu || ""}\n${todas}`));
  else if (t) r.push(medidor("gpu", (info.tarjetas || []).map((x) => `${x.n > 1 ? `${x.n} × ` : ""}${x.vram_gb} GB`).join(" · "), "de memoria gráfica", null, "", todas));
  if (s && !s.vpn) r.push(medidor("varios", "Sin VPN", "no se ven las GPU libres", null, "nulo"));
  else if (s && !s.gpus) r.push(medidor("varios", "Sin respuesta", esc(s.error || "Slurm no contesta"), null, "nulo"));
  else if (s) for (const [n, [l, tot]] of Object.entries(s.gpus)) r.push(medidor("varios", `${l} de ${tot} libres`, `GPU ${gpuConMemoria(n, info)} ahora mismo`, Math.round((100 * (tot - l)) / tot), l ? "verde" : "rojo"));
  return r.join("");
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
    const tip = `Disco de ${d.montaje} (${d.sistema}): ${bytesTxt(d.usado_b)} usados de ${bytesTxt(d.total_b)} (${pct} %), ` +
      `${bytesTxt(d.libre_b)} libres${d.modelos_b != null ? ` · modelos de ComfyUI: ${bytesTxt(d.modelos_b)}` : ""}` +
      `${CFG.perfiles_info[nombre]?.tipo === "slurm" ? " · disco compartido con el resto de usuarios" : ""}`;
    html = medidor("disco", `${bytesTxt(d.libre_b)} libres`, `de ${bytesTxt(d.total_b)}${d.modelos_b != null ? ` · ${bytesTxt(d.modelos_b)} en modelos` : ""}`, pct, nivelDe(pct), tip);
  } catch (e) {
    html = medidor("disco", "Disco", /VPN/.test(e.message) ? "sin VPN" : /parado/.test(e.message) ? "se ve al encenderla" : "no disponible", null, "nulo", e.message);
  }
  DISCO[nombre] = html;
  if (caja()) caja().innerHTML = html;
}

async function lanzarDiagnostico(nombre) {
  try {
    const t = await api("POST", "/api/trabajos", { argv: ["doctor", "--perfil", nombre] });
    DIAG[nombre] = { tid: t.id };
    enCursoAntes.add(t.id);
    sondearTrabajos();
    pintarDiagnostico(nombre);
  } catch (e) { avisar(e.message, true); }
}

/* lo que escribe «orq doctor», como lista de comprobaciones: ✓ bien, ✗ mal, · aviso */
function comprobacionesHTML(texto) {
  return texto.split("\n").map((l) => /^\s*([✓✗·–])\s+(.*)$/.exec(l)).filter(Boolean).map(([, s, t]) => {
    const [, nombre, det] = /^([^:]+)(?::\s*(.*))?$/.exec(t) || [0, t, ""], cls = { "✓": "ok", "✗": "mal" }[s] || "nota";
    return `<li class="${cls}"><span class="co-ic" role="img" aria-label="${{ ok: "bien", mal: "falla", nota: "aviso" }[cls]}">${{ ok: "✓", mal: "✕", nota: "!" }[cls]}</span><span><b>${esc(nombre)}</b>${det ? `<small>${esc(det)}</small>` : ""}</span></li>`;
  }).join("");
}
function pintarDiagnostico(nombre) {
  const caja = document.querySelector(`[data-diag="${nombre}"]`), d = DIAG[nombre];
  if (!caja || !d?.tid) return;
  caja.innerHTML = `<div class="pm-cab"><p class="di-res">Comprobando…</p><button type="button" class="mini sec" data-diagnostico="${esc(nombre)}" hidden>Repetir</button></div>
    <ul class="comprob"></ul><details class="di-log"><summary>Ver el registro completo</summary><pre class="log diag"></pre></details>`;
  const pre = caja.querySelector("pre"), res = caja.querySelector(".di-res");
  seguirLog(d.tid, pre, 0, (r) => {
    caja.querySelector(".comprob").innerHTML = comprobacionesHTML(pre.textContent);
    if (r.estado === "en_curso") return;
    const mal = caja.querySelectorAll(".comprob .mal").length, notas = caja.querySelectorAll(".comprob .nota").length;
    res.innerHTML = mal ? `<b class="estado-rojo">${mal === 1 ? "Hay 1 problema" : `Hay ${mal} problemas`}</b>` : r.estado === "ok" ? `<b class="estado-verde">Todo en orden</b>${notas ? ` · ${notas} aviso${notas > 1 ? "s" : ""}` : ""}` : '<b class="estado-rojo">No se pudo terminar</b>';
    caja.querySelector("[data-diagnostico]").hidden = false;
  });
}

/* los grupos de modelos de models.lock.yaml que hay en la máquina: una fila por modelo; archivos y licencia, al abrirla */
const ICONO_GRUPO = { imagen: "fotogramas", musica: "audio", voz: "voz", voz_qwen: "voz", asr: "voz", video_ltx: "video", video_wan: "video", acabado: "acabado" };
async function cargarModelosInstalados(nombre) {
  const caja = () => document.querySelector(`[data-modelos="${nombre}"]`);
  if (!caja()) return;
  if (!MODINST[nombre]) caja().innerHTML = '<p class="pm-espera">Mirando qué hay instalado…</p>';
  try {
    const gs = (await api("GET", `/api/infra/${encodeURIComponent(nombre)}/modelos`)).grupos;
    const EST = { completo: ["ok", "Instalado"], incompleto: ["nota", "Incompleto"], falta: ["no", "No instalado"], sin_comprobar: ["no", "Sin comprobar"] };
    const hay = gs.filter((g) => g.estado === "completo"), max = Math.max(...gs.map((g) => g.gb)), total = Math.round(hay.reduce((s, g) => s + g.gb, 0));
    MODINST[nombre] = `<div class="pm-cab"><p><b>${hay.length === gs.length ? "Todo instalado" : `${hay.length} de ${gs.length} instalados`}</b> · ${total} GB en total</p></div>
      <div class="mis">${gs.map((g) => {
        const info = GRUPOS_MODELOS[g.grupo] || { n: g.grupo, uso: "" }, [cls, txt] = EST[g.estado] || ["no", g.estado];
        return `<details class="mi ${cls}"><summary>${icono(ICONO_GRUPO[g.grupo] || "disco")}<span class="mi-n"><b>${esc(info.n)}</b><small>${esc(info.uso)}</small></span>
          <span class="mi-gb" title="Lo que ocupa"><i style="width:${Math.max(3, Math.round((100 * g.gb) / max))}%"></i><span>${String(g.gb).replace(".", ",")} GB</span></span><span class="mi-est" title="${txt}">${cls === "ok" ? "✓" : txt}</span></summary>
          <div class="mi-mas"><ul>${g.archivos.map((x) => `<li class="${x.instalado === false ? "falta" : ""}">${esc(x.ruta)}${x.instalado === false ? " · falta" : ""}</li>`).join("")}</ul><p>Licencia: ${esc(g.licencia)}</p></div></details>`;
      }).join("")}</div>`;
  } catch (e) {
    delete MODINST[nombre];
    if (caja()) caja().innerHTML = `<p class="pm-vacio">${icono("disco")}${/no responde|encend/i.test(e.message) ? "Enciende la máquina para ver qué modelos tiene." : esc(e.message)}</p>`;
    return;
  }
  if (caja()) caja().innerHTML = MODINST[nombre];
}
const MODINST = {}; // nombre → html de sus modelos (sobrevive a los repintados)

/* ------------------------------------------------------------ Ollama de cada máquina */
const OLL = {}; // nombre → { html }

function fechaCorta(seg) {
  return seg ? new Date(seg * 1000).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }) : "";
}

async function cargarOllama(nombre, forzar = false) {
  const caja = () => document.querySelector(`[data-ollama="${nombre}"]`);
  if (!caja()) return;
  if (!OLL[nombre]?.html) caja().innerHTML = '<p class="pm-espera">Consultando Ollama…</p>';
  let html;
  try {
    const o = await api("GET", `/api/infra/${encodeURIComponent(nombre)}/ollama${forzar ? "?forzar=true" : ""}`);
    const trab = INFRA.find((x) => x.nombre === nombre)?.trabajo, ocupada = !!trab, alDia = o.version && o.ultima && o.version === o.ultima;
    const arranque = CFG.perfiles_info[nombre]?.tipo === "jupyter" ? "Lo arranca el guionista al usarlo, con el servidor encendido" : "Arranca al encender la máquina, en la misma GPU";
    const CABE = { si: ["ok", "Cabe en la GPU"], justo: ["nota", "Cabe justo"], no: ["mal", "No cabe: irá lento"] };
    const fichas = o.modelos.map((m) => {
      const def = m.nombre === o.defecto, [cc, ct] = CABE[m.cabe] || ["", ""];
      const [familia, etq] = m.nombre.split(":");
      return `<div class="ol ${def ? "defecto" : ""}"><div class="ol-cab"><b>${esc(familia)}${etq ? `<small>${esc(etq)}</small>` : ""}</b>
          <button type="button" class="mini borrar" data-oll-borrar="${esc(nombre)}|${esc(m.nombre)}|${m.gb}" title="Borrar este modelo de la máquina" aria-label="Borrar ${esc(m.nombre)}">${icono("borrar")}</button></div>
        <dl><div><dt>Ocupa</dt><dd>${String(m.gb).replace(".", ",")} GB</dd></div>${m.parametros ? `<div><dt>Parámetros</dt><dd>${esc(m.parametros)}</dd></div>` : ""}${m.cuantizacion ? `<div><dt>Compresión</dt><dd>${esc(m.cuantizacion)}</dd></div>` : ""}</dl>
        <p class="ol-cabe ${cc}" title="GPU de ${o.vram_gb} GB. Cuenta el modelo y un contexto largo${m.modificado ? ` · descargado el ${fechaCorta(m.modificado)}` : ""}">${ct}${o.en_memoria.includes(m.nombre) ? " · cargado ahora" : ""}</p>
        <button type="button" class="ol-def ${def ? "on" : ""}" aria-pressed="${def}" data-oll-defecto="${esc(nombre)}|${esc(def ? "" : m.nombre)}" title="${def ? "Pulsa para quitarlo" : "El guionista lo propondrá primero en esta máquina"}">${def ? "★ Por defecto" : "☆ Usar por defecto"}</button></div>`;
    }).join("");
    html = `<div class="pm-cab"><p><span class="led ${o.sirviendo ? "verde" : "gris"}"></span> <b>${o.exe ? `Ollama ${esc(o.version || "")}` : "Ollama no está instalado"}</b>${o.exe ? ` · ${o.sirviendo ? "en marcha" : "parado"}${alDia ? " · al día" : ""}` : ""}${ay(`${arranque}. ${o.exe ? `Programa: ${o.exe}. ` : ""}Modelos en ${o.carpeta} (${o.total_gb} GB).`)}</p>
        <span class="fila">${alDia ? "" : `<button type="button" class="mini pral" data-oll-actualizar="${esc(nombre)}" ${ocupada ? "disabled" : ""}>${icono("actualizar")}${o.exe ? "Actualizar" : "Instalar"}${o.ultima ? ` a la ${esc(o.ultima)}` : ""}</button>`}
          <button type="button" class="mini sec" data-oll-refrescar="${esc(nombre)}">${icono("recargar")}Consultar otra vez</button>${alDia ? `<button type="button" class="mini sec" data-oll-actualizar="${esc(nombre)}" ${ocupada ? "disabled" : ""} title="Ya tienes la última versión (${esc(o.version)}); si algo va mal, esto la vuelve a instalar">${icono("actualizar")}Actualizar Ollama</button>` : ""}</span></div>
      ${trab?.cmd === "ollama" ? `<div class="maq-log"><pre class="log corto" data-log-ollama="${trab.id}|${esc(nombre)}"></pre></div>` : ""}
      <div class="ols">${fichas}
        <form class="ol ol-nuevo" data-oll-descargar="${esc(nombre)}"><b>Añadir un modelo</b>
          <input name="modelo" required aria-label="Nombre del modelo" placeholder="qwen3:8b" pattern="[A-Za-z0-9_.\-]+(/[A-Za-z0-9_.\-]+)*(:[A-Za-z0-9_.\-]+)?" ${ocupada ? "disabled" : ""}>
          <small>Elige uno en <a href="https://ollama.com/library" target="_blank" rel="noopener">ollama.com/library</a> que quepa en ${o.vram_gb} GB.</small>
          <button ${ocupada ? "disabled title='hay otro trabajo en esta máquina'" : ""}>Descargar</button></form></div>`;
  } catch (e) {
    delete OLL[nombre];
    if (caja()) caja().innerHTML = `<p class="pm-vacio">${icono("guion")}No se pudo consultar: ${esc(e.message)}</p>`;
    return;
  }
  OLL[nombre] = { html };
  if (caja()) caja().innerHTML = html;
  seguirTareasOllama();
}

/* cada máquina enseña una sola sección a la vez: modelos, Ollama o diagnóstico */
const PANEL = {}; // nombre → "modelos" | "ollama" | "diag"
const SECCIONES_MAQ = [["modelos", "disco", "Modelos", "Los que generan imagen, vídeo y sonido"], ["ollama", "guion", "Ollama", "Ollama: modelos de texto para escribir el guion"], ["diag", "diag", "Diagnóstico", "Comprueba conexión, GPU, programas y modelos"]];
function panelMaq(nombre) {
  const id = PANEL[nombre], maq = document.querySelector(`[data-maq="${nombre}"]`), caja = maq?.querySelector(".maq-panel");
  if (!caja) return;
  maq.querySelectorAll("[data-panel]").forEach((b) => b.setAttribute("aria-expanded", b.dataset.panel.endsWith("|" + id)));
  caja.hidden = !id;
  if (!id) { caja.innerHTML = ""; return; }
  caja.innerHTML = `<div data-${id}="${esc(nombre)}">${{ modelos: MODINST[nombre], ollama: OLL[nombre]?.html }[id] || ""}</div>`;
  if (id === "modelos") cargarModelosInstalados(nombre);
  else if (id === "ollama") cargarOllama(nombre);
  else if (DIAG[nombre]?.tid) pintarDiagnostico(nombre);
  else lanzarDiagnostico(nombre);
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
        delete OLL[nombre];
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
  delete OLL[nombre];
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
    delete OLL[nombre];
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
    return `<section class="maquina ${m.estado}" data-maq="${esc(m.nombre)}">
      <div class="maq-fila"><span class="led grande ${color}"></span>
        <div class="maq-nombre"><h2>${esc(m.nombre)}</h2><p>${esc(m.descripcion)}${["encendida", "apagada"].includes(m.estado) ? "" : ` · <b class="estado-${color}">${txt}</b>`}${m.detalle && m.detalle !== txt ? ` · ${esc(m.detalle)}` : ""}</p></div>
        <button class="interruptor ${on ? "on" : ""} ${ocupado ? "ocupado" : ""}" data-interruptor="${esc(m.nombre)}" ${t ? "disabled" : ""}
          title="${on ? "Apagar" : "Encender"} ${esc(m.nombre)}"><span class="perilla">${icono("encender")}</span><span class="txt">${ocupado ? (t.accion === "up" ? "Encendiendo" : "Apagando") : on ? "Encendida" : "Apagada"}</span></button></div>
      <div class="medidores">${medidorGPU(m, info)}<div class="disco" data-disco="${esc(m.nombre)}">${DISCO[m.nombre] || medidor("disco", "Disco", "consultando…", null, "nulo")}</div></div>
      ${info.tipo === "slurm" && !on ? `<div class="maq-pedir"><span>Al encenderla pide</span>
        <label><input name="n" type="number" min="1" max="4" value="1" aria-label="Número de GPU"> GPU</label>
        <label><select name="gpu" aria-label="Tipo de GPU">${info.gpus.map((g) => `<option value="${g}">${gpuConMemoria(g, info)}</option>`).join("")}</select></label>
        <label>durante <input name="horas" type="number" min="0.5" max="12" step="0.5" value="2" aria-label="Horas"> h</label>
        <small>Es compartida: pide lo justo y apágala al terminar.</small></div>` : ""}
      ${t && t.cmd === "infra" ? `<div class="maq-log"><pre class="log corto" data-log="${t.id}"></pre></div>` : ""}
      <div class="maq-secs">${SECCIONES_MAQ.map(([id, ic, n, desc]) => `<button type="button" data-panel="${esc(m.nombre)}|${id}" aria-expanded="false" title="${desc}">${icono(ic)}${n}</button>`).join("")}</div>
      <div class="maq-panel" hidden></div>
    </section>`;
  }).join("");
  $("#app").innerHTML = `
    <div class="fila entre titulo-vista"><h1>Servidores</h1>
      <span class="fila"><span class="suave pequeño" title="El estado se consulta solo cada 30 s">consultado a las ${new Date().toLocaleTimeString("es-ES")}</span>
      <button class="sec" id="refrescar" title="Vuelve a preguntar ahora a las tres máquinas (estado, ComfyUI, VRAM y GPUs libres), sin esperar al sondeo automático">${icono("recargar")}Consultar ahora</button></span></div>
    <p class="suave">Los ordenadores con tarjeta gráfica que generan tus cortos. Basta con tener una encendida.</p>
    <div class="maquinas">${filas}</div>`;
  $("#refrescar").addEventListener("click", () => vistaInfra(true));
  INFRA.forEach((m) => cargarDisco(m.nombre, forzar));
  INFRA.forEach((m) => PANEL[m.nombre] && panelMaq(m.nombre));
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
        texto = `Se piden ${n} GPU ${gpuConMemoria(gpu, info)} durante ${horas} h en ${nombre} (máquina compartida) y se lanza ComfyUI. Ojo: aún no tiene modelos descargados.`;
      }
    }
    if ((await preguntar({ titulo: `${on ? "Apagar" : "Encender"} ${nombre}`, texto, ok: on ? "Apagar" : "Encender", tono: on ? "mal" : "bien" })) === null) return;
    lanzar(argv);
    return;
  }
  const dg = ev.target.closest("[data-diagnostico]");
  if (dg) lanzarDiagnostico(dg.dataset.diagnostico);
});

document.addEventListener("click", (ev) => {
  const r = ev.target.closest("[data-oll-refrescar]"), s = ev.target.closest("[data-panel]");
  if (r) cargarOllama(r.dataset.ollRefrescar, true);
  if (!s) return;
  const [nombre, id] = s.dataset.panel.split("|");
  PANEL[nombre] = PANEL[nombre] === id ? null : id;
  panelMaq(nombre);
});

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

/* qué hace un trabajo, dicho en claro: [icono, nombre] */
function nombreTrabajo(t) {
  const v = (k) => new RegExp(` ${k} (\\S+)`).exec(t.orden)?.[1], accion = t.orden.split(" ")[2];
  if (t.cmd === "run") { const p = PASOS.find((x) => x.etapa === v("--etapa")); return [p?.pestaña || "generar", p?.nombre || v("--etapa")]; }
  if (t.cmd === "guion") return ["guion", v("--paso") === "propuesta" ? "Propuesta del guionista" : "Guion"];
  if (t.cmd === "infra") return ["encender", { up: "Encender", down: "Apagar", models: "Descargar modelos" }[accion] || "Servidor"];
  if (t.cmd === "nube") return ["nube", { subir: "Subir a la nube", bajar: "Bajar de la nube", liberar: "Dejar solo en la nube" }[accion] || "Nube"];
  if (t.cmd === "ollama") return ["actualizar", accion === "descargar" ? `Descargar ${v("--modelo") || "un modelo"}` : "Actualizar Ollama"];
  return { corto: ["corto", "Corto automático"], animatic: ["montaje", "Animatic"], assemble: ["montaje", "Montaje final"], contact: ["resumen", "Hoja de contacto"], doctor: ["diag", "Diagnóstico"] }[t.cmd] || ["trabajos", t.cmd];
}

async function vistaTrabajos() {
  vista = { tipo: "trabajos" };
  const lista = await api("GET", "/api/trabajos");
  const filas = lista.map((t) => {
    const ir = destinoTrabajo(t), abierto = TRAB_ABIERTOS.has(t.id);
    const [ic, nombre] = nombreTrabajo(t), de = [t.proyecto || t.perfil, t.estilo && nombreEstilo(t.estilo)].filter(Boolean).map(esc).join(" · ");
    return `<div class="trab ${t.estado} ${abierto ? "abierto" : ""}" data-trab="${esc(t.id)}">
      <button class="trab-cab" data-trab-abrir="${esc(t.id)}" aria-expanded="${abierto}">
        ${icono(ic, "trab-ic")}<span class="trab-que"><b>${esc(nombre)}</b><small>${de}</small></span>
        <span class="suave pequeño">${hora(t.inicio)}</span><span class="suave pequeño trab-dur">${minutosTxt(t.segundos)}</span>
        <span class="trab-est">${chip(ESTADO_TRABAJO[t.estado], t.estado)}</span>${icono("menos", "trab-flecha")}</button>
      <div class="trab-cuerpo" ${abierto ? "" : "hidden"}>
        <div class="fila entre trab-acc"><code class="trab-orden" title="El registro completo queda en run/web/">${esc(t.orden)}</code>
          <span class="fila">${ir ? `<a class="boton sec" href="${ir.href}">${esc(ir.txt)} →</a>` : ""}
          ${t.estado === "en_curso" ? `<button class="peligro" data-cancelar="${esc(t.id)}">${icono("parar")}Cancelar</button>` : ""}</span></div>
        <pre class="log" data-trab-log="${esc(t.id)}"></pre></div></div>`;
  }).join("");
  $("#app").innerHTML = `<div class="titulo-vista"><h1>Trabajos</h1></div>
    <p class="suave">Todo lo que has lanzado desde que se abrió la web. Pulsa uno para ver el detalle.</p>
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
      if (vista.tipo === "infra" && t.cmd === "infra") await vistaInfra(true);
      else if (t.cmd === "infra") { INFRA = await api("GET", "/api/infra?forzar=true"); pintarDisponible(); }
      if (t.cmd === "ollama") MOTORES = null;  // cambian los modelos del guionista
    }
    if (vista.tipo === "trabajos" && lista.length !== (vista.n ?? lista.length)) await vistaTrabajos();  // uno nuevo
    if (vista.tipo === "trabajos") vista.n = lista.length;
    enCursoAntes = curso;
  } catch { /* servidor caído: reintentar */ }
  sondeoT = setTimeout(sondearTrabajos, 3000);
}

/* «volver arriba»: aparece al haber bajado más o menos una pantalla */
const verSubir = () => { $("#subir-boton").hidden = scrollY < innerHeight * 0.8; };
addEventListener("scroll", verSubir, { passive: true });
$("#subir-boton").addEventListener("click", () => scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
