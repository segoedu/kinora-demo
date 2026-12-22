"use strict";
/* Guionista: el nuevo proyecto en dos pasos (① relato → ② propuesta → ③ guion) y el selector de motor.
   El guion lo escribe `orq guion` (orq/guionista.py) con Claude Code local, Groq (nube) u Ollama en una máquina. */

let MOTORES = null;          // respuesta de /api/guionista/motores (se pide una vez; ↻ para refrescar)
let motoresPidiendo = null;

async function cargarMotores(forzar = false) {
  if (MOTORES && !forzar) return MOTORES;
  if (!motoresPidiendo || forzar) {
    motoresPidiendo = api("GET", `/api/guionista/motores${forzar ? "?forzar=true" : ""}`)
      .then((m) => (MOTORES = m)).finally(() => (motoresPidiendo = null));
  }
  return motoresPidiendo;
}

const ELECCION_GUIONISTA = "orq.guionista";
const leerEleccion = () => { try { return JSON.parse(localStorage.getItem(ELECCION_GUIONISTA)) || {}; } catch { return {}; } };

/* pasos del asistente: 1 relato, 2 propuesta, 3 guion; el paso en marcha parpadea mientras el guionista trabaja */
function pasosGuionHTML(actual, trabajando = false) {
  const pasos = [["1", "Relato e indicaciones", "Título, relato y lo que quieras decirle al guionista"],
    ["2", "Propuesta", "El guionista propone duración, escenas, estilo y voz; tú confirmas o cambias"],
    ["3", "Guion", "El guionista escribe shots.json; se valida contra el esquema"]];
  return `<ol class="pasos-guion">${pasos.map(([n, t, d]) => {
    const cls = +n < actual ? "hecho" : +n === actual ? `actual${trabajando ? " trabajando" : ""}` : "";
    return `<li class="${cls}" title="${esc(d)}"><i>${+n < actual ? "✓" : n}</i><span>${t}</span>${+n === actual && trabajando
      ? `<em class="paso-ahora">${n === "3" ? "escribiendo…" : "leyendo…"}</em>` : ""}</li>`;
  }).join("")}</ol>`;
}

/* nombre de un campo del formulario, con su icono delante */
const etqCampo = (ic, texto) => `<span class="etq-campo">${icono(ic)}${texto}</span>`;

/* ------------------------------------------------------------ selector de motor */
const MOTORES_INFO = [
  ["claude", "equipo", "Claude Code", "En este equipo, con tu sesión de Claude", "local · sin coste de API · el que mejor escribe"],
  ["groq", "nube", "Groq", "Modelos abiertos en la nube, por API", "nube · muy rápido · clave GROQ_API_KEY"],
  ["ollama", "servidores", "Ollama", "Un modelo descargado en una de tus máquinas", "tu GPU"],
];

function selectorGuionistaHTML(id) {
  return `<section class="sel-guionista" id="${id}">
    <div class="sg-cab"><h3>${icono("escribir")}Guionista</h3><span class="suave pequeño">Quién lee el relato y escribe la propuesta y el guion.</span>
      <button type="button" class="mini sec sg-refrescar" title="Volver a consultar qué guionistas hay y sus modelos (Claude, Groq y el Ollama de cada máquina)">${icono("recargar")}Consultar otra vez</button></div>
    <div class="motores">${MOTORES_INFO.map(([v, ic, n, d, meta]) => `<label class="motor"><input type="radio" name="${id}-motor" value="${v}">
      <span class="motor-ic">${icono(ic)}</span><span class="motor-txt"><b>${n}</b><span>${d}</span><small>${meta}</small></span><span class="motor-ok">✓</span></label>`).join("")}</div>
    <div class="sg-detalle"><span class="suave pequeño">consultando guionistas…</span></div>
  </section>`;
}

/* nombres: alias → nombre con versión («opus» → «Opus 5.6»); sin él se enseña el alias */
function opcionesModelo(lista, elegido, nombres = {}) {
  return lista.map((m) => `<option value="${esc(m)}" ${m === elegido ? "selected" : ""}>${esc(nombres[m] || m)}</option>`).join("");
}
const NOTAS_CLAUDE = { opus: "el mejor guion (2-5 min)", sonnet: "más rápido (≈1 min)", haiku: "borrador rápido" };

/* rellena el selector; devuelve una función que da los argumentos de `orq guion` (o lanza un error legible) */
function montarSelectorGuionista(id, preferido = null) {
  const caja = document.getElementById(id);
  const radios = caja.querySelectorAll(`input[name="${id}-motor"]`);
  const det = caja.querySelector(".sg-detalle");
  const prev = { ...leerEleccion(), ...(preferido || {}) };
  let M = null;

  const campo = (et, html, nota = "") => `<label class="sg-campo"><span>${et}</span>${html}</label>${nota ? `<span class="sg-nota suave pequeño">${nota}</span>` : ""}`;
  const pintar = () => {
    const motor = caja.querySelector(`input[name="${id}-motor"]:checked`)?.value;
    if (!M) return;
    if (motor === "claude") {
      det.innerHTML = M.claude.disponible
        ? campo("Modelo", `<select name="modelo">${opcionesModelo(M.claude.modelos, prev.motor === "claude" && prev.modelo || M.claude.modelo, M.claude.nombres)}</select>`,
          M.claude.modelos.filter((m) => NOTAS_CLAUDE[m]).map((m) => `${esc(M.claude.nombres?.[m] || m)}: ${NOTAS_CLAUDE[m]}`).join(" · "))
        : `<span class="banda error pequeño">No se encuentra <code>claude</code> en este equipo.</span>`;
    } else if (motor === "groq") {
      det.innerHTML = M.groq.disponible
        ? campo("Modelo", `<select name="modelo">${opcionesModelo(M.groq.modelos, prev.motor === "groq" && prev.modelo || M.groq.modelo)}</select>`,
          "Recomendados: openai/gpt-oss-120b o qwen/qwen3.8-27b. El plan gratuito limita los tokens por minuto: un guion largo puede tener que esperar.")
        : `<span class="banda aviso pequeño">${esc(M.groq.error || "Groq no disponible")}. Crea una clave en console.groq.com y añade
           <code>${esc(M.groq.clave_env)}=…</code> al archivo <code>.env</code>; luego pulsa ↻.</span>`;
    } else if (motor === "ollama") {
      const maqs = M.ollama;
      const pElegido = prev.motor === "ollama" && prev.perfil || (maqs.find((m) => m.sirviendo) || maqs.find((m) => m.modelos.length) || maqs[0])?.perfil;
      det.innerHTML = campo("Máquina", `<select name="perfil">${maqs.map((m) => {
          const st = INFRA.find((x) => x.nombre === m.perfil)?.estado;
          const marca = m.sirviendo ? "🟢 Ollama listo" : st === "encendida" ? "🟡 encendida" : "⚪ apagada";
          return `<option value="${esc(m.perfil)}" ${m.perfil === pElegido ? "selected" : ""}>${esc(m.perfil)} · ${marca}</option>`;
        }).join("")}</select>`) + campo("Modelo", `<select name="modelo"></select>`) + `<span class="sg-nota suave pequeño" data-nota></span>`;
      const selP = det.querySelector("[name=perfil]"), selM = det.querySelector("[name=modelo]"), nota = det.querySelector("[data-nota]");
      const porMaquina = () => {
        const m = maqs.find((x) => x.perfil === selP.value);
        const tiene = (n) => m.modelos.some((x) => x.nombre === n);
        const elegido = (prev.motor === "ollama" && (!prev.perfil || prev.perfil === m.perfil) && tiene(prev.modelo) ? prev.modelo : null) || m.defecto;
        const cabeTxt = { si: "", justo: " · justo de VRAM", no: " · no cabe en la GPU (lento)" };
        const orden = [...m.modelos].sort((a, b) => ({ si: 0, justo: 1, no: 2 }[a.cabe] - { si: 0, justo: 1, no: 2 }[b.cabe]) || b.gb - a.gb);
        selM.innerHTML = orden.map((x) => `<option value="${esc(x.nombre)}" ${x.nombre === elegido ? "selected" : ""}>${x.nombre === m.defecto ? "★ " : ""}${esc(x.nombre)} · ${x.gb} GB${cabeTxt[x.cabe]}</option>`).join("")
          || `<option value="">(sin modelos)</option>`;
        const st = INFRA.find((x) => x.nombre === m.perfil);
        nota.innerHTML = m.error ? `⚠ ${esc(m.error)}`
          : m.sirviendo ? `GPU de ${m.vram_gb} GB · Ollama responde.`
          : m.perfil === "aurora" ? `GPU de ${m.vram_gb} GB · Ollama se arranca solo al usarlo (con el servidor Jupyter encendido).`
          : st?.estado === "encendida" ? "El job actual se arrancó sin Ollama: apaga y enciende la máquina para tenerlo."
          : `GPU de ${m.vram_gb} GB · Enciende ${esc(m.perfil)} en Servidores: Ollama arranca con el job, en la misma GPU que ComfyUI.`;
      };
      selP.addEventListener("change", porMaquina);
      porMaquina();
    }
  };

  caja.querySelector(".sg-refrescar").addEventListener("click", async (ev) => {
    const b = ev.currentTarget;
    b.disabled = true;
    det.innerHTML = `<span class="suave pequeño">consultando guionistas…</span>`;
    try { M = await cargarMotores(true); } catch (e) { avisar(e.message, true); }
    b.disabled = false;
    pintar();
  });
  radios.forEach((r) => r.addEventListener("change", pintar));
  cargarMotores().then((m) => {
    M = m;
    const motor = prev.motor || m.por_defecto || "claude";
    (caja.querySelector(`input[value="${motor}"]`) || radios[0]).checked = true;
    pintar();
  }).catch((e) => (det.innerHTML = `<span class="banda error pequeño">${esc(e.message)}</span>`));

  return () => {
    const motor = caja.querySelector(`input[name="${id}-motor"]:checked`)?.value;
    if (!motor) throw new Error("Elige un guionista");
    const modelo = det.querySelector("[name=modelo]")?.value;
    if (!modelo) throw new Error("Elige un modelo para el guionista");
    const perfil = det.querySelector("[name=perfil]")?.value;
    localStorage.setItem(ELECCION_GUIONISTA, JSON.stringify({ motor, modelo, perfil }));
    return ["--motor", motor, "--modelo", modelo, ...(motor === "ollama" ? ["--perfil", perfil] : [])];
  };
}

/* ------------------------------------------------------------ «Ver prompt»: lo que se le manda al guionista */
/* coloreado sencillo del markdown del prompt: títulos, listas, etiquetas, negritas, `código` y bloques JSON */
function resaltarMd(texto) {
  let json = false, valla = false;
  const enLinea = (h) => h.replace(/\*\*([^*]+)\*\*/g, '<b class="md-b">**$1**</b>')
    .replace(/`([^`]+)`/g, '<span class="md-code">`$1`</span>')
    .replace(/&lt;\/?[a-z_]+&gt;/g, (t) => `<span class="md-tag">${t}</span>`);
  const deJson = (h) => h.replace(/(&quot;|")((?:[^"\\]|\\.)*?)\1(\s*:)?/g, (_, q, c, dos) =>
      dos ? `<span class="md-clave">"${c}"</span>${dos}` : `<span class="md-cadena">"${c}"</span>`)
    .replace(/\b(true|false|null|-?\d+(?:\.\d+)?)\b(?![^<]*<\/span>)/g, '<span class="md-num">$1</span>');
  return texto.split("\n").map((l) => {
    const h = esc(l).replace(/&quot;/g, '"');
    if (/^```/.test(l)) { valla = !valla; return `<span class="md-valla">${h}</span>`; }
    if (!json && /^[{[]\s*$/.test(l)) json = true;
    if (json || valla) { const r = deJson(h); if (json && /^[}\]]\s*$/.test(l)) json = false; return r; }
    if (/^#{1,6} /.test(l)) return `<span class="md-h">${enLinea(h)}</span>`;
    return enLinea(h.replace(/^(\s*)([-*]|\d+\.) /, '$1<span class="md-vineta">$2</span> '));
  }).join("\n");
}

/* variantes: [{paso, nombre, slug?, titulo?, relato?, indicaciones?, encargo?}]; si hay varias, se elige arriba */
async function verPrompt(variantes) {
  const d = $("#ver-prompt");
  const miles = (n) => n.toLocaleString("es-ES");
  const mostrar = async (i) => {
    const { nombre, ...cuerpo } = variantes[i];
    $("#vp-pasos").querySelectorAll("button").forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
    $("#vp-info").textContent = "Preparando…";
    let r;
    try { r = await api("POST", "/api/guionista/prompt", cuerpo); }
    catch (e) { $("#vp-info").textContent = ""; $("#vp-sistema").textContent = $("#vp-usuario").textContent = ""; return avisar(e.message, true); }
    $("#vp-titulo").textContent = `Prompt para el guionista · ${r.paso === "guion" ? "paso 2: guion" : "paso 1: propuesta"}`;
    $("#vp-info").textContent = `≈ ${miles(r.tokens)} tokens (${miles(r.caracteres)} caracteres). Es el mismo para Claude, Groq y Ollama. `
      + `Si la respuesta no valida, se añade un mensaje con los errores para que lo corrija (hasta ${r.reintentos} intentos).`;
    $("#vp-sistema").innerHTML = resaltarMd(r.sistema);
    $("#vp-usuario").innerHTML = resaltarMd(r.usuario);
    $("#vp-n-sis").textContent = `· ${miles(r.sistema.length)} car.`;
    $("#vp-n-usu").textContent = `· ${miles(r.usuario.length)} car.`;
    $("#vp-copiar").onclick = async () => {
      try { await navigator.clipboard.writeText(`# SISTEMA\n\n${r.sistema}\n\n# MENSAJE\n\n${r.usuario}`); avisar("Prompt copiado"); }
      catch { avisar("No se pudo copiar (el navegador no da permiso)", true); }
    };
  };
  const pasos = $("#vp-pasos");
  pasos.hidden = variantes.length < 2;
  pasos.innerHTML = variantes.map((v, i) => `<button type="button" class="sec mini" data-i="${i}">${esc(v.nombre)}</button>`).join("");
  pasos.onclick = (ev) => { const b = ev.target.closest("button[data-i]"); if (b) mostrar(+b.dataset.i); };
  $("#vp-sistema-d").open = false;
  $("#vp-sistema").textContent = $("#vp-usuario").textContent = "";
  d.showModal();
  await mostrar(0);
}

/* ------------------------------------------------------------ paso 1: nuevo proyecto */
function vistaNuevo() {
  vista = { tipo: "nuevo" };
  $("#app").innerHTML = `
    <div class="titulo-vista"><a class="volver" href="#/">← Proyectos</a><h1>Nuevo proyecto</h1></div>
    ${pasosGuionHTML(1)}
    <p class="nuevo-lema">Cuéntale tu relato al guionista. Te propondrá cómo adaptarlo, tú lo confirmas o lo cambias, y entonces escribe el guion.</p>
    <form id="form-nuevo" class="tarjeta asistente-form">
      <div class="campos-titulo">
        <label>${etqCampo("montaje", "Título")}<input name="titulo" placeholder="La cometa roja"><small>Opcional: si lo dejas vacío, lo propone el guionista.</small></label>
        <label>${etqCampo("etiqueta", "Identificador (slug)")}<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="la-cometa-roja">
          <small>Nombre de la carpeta: sale solo del título.</small></label>
      </div>
      <label class="campo-ancho"><span class="fila entre">${etqCampo("api", "Relato")}<span class="fila"><span class="suave pequeño" id="n-palabras"></span>
        <label class="boton mini sec cargar-relato" title="Cargar un .txt o .md">${icono("carpeta")}Cargar archivo<input type="file" accept=".txt,.md,text/plain,text/markdown" hidden></label></span></span>
        <textarea name="relato" rows="14" required placeholder="Pega aquí el relato…"></textarea></label>
      <label class="campo-ancho">${etqCampo("chat", "Indicaciones para el guionista")}<textarea name="indicaciones" rows="3"
        placeholder="Opcional. Ej.: que dure unos 2 minutos, tono más alegre, sin diálogos, que el abuelo no aparezca, acabar con un plano general del valle…"></textarea>
        <small>En lenguaje natural. Tendrás otra ocasión en el paso 2, al ver la propuesta.</small></label>
      ${selectorGuionistaHTML("sg-nuevo")}
      <div class="fila acciones-form"><button class="pral">${icono("escribir")}Crear y pedir la propuesta</button><a class="boton sec" href="#/">Cancelar</a><button type="button" class="sec mini ver-prompt" title="Ver exactamente lo que se le mandará al guionista con lo que llevas escrito (no envía nada)">${icono("buscar")}Ver prompt</button></div>
    </form>`;
  const f = $("#form-nuevo");
  const argsMotor = montarSelectorGuionista("sg-nuevo");
  f.titulo.addEventListener("input", () => {
    if (f.slug.dataset.tocado) return;
    f.slug.value = f.titulo.value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  });
  f.slug.addEventListener("input", () => (f.slug.dataset.tocado = "1"));
  const contar = () => { const n = f.relato.value.trim().split(/\s+/).filter(Boolean).length; $("#n-palabras").textContent = n ? `${n} palabras` : ""; };
  f.relato.addEventListener("input", contar);
  f.querySelector(".cargar-relato input").addEventListener("change", async (ev) => {
    const a = ev.target.files[0];
    if (!a) return;
    f.relato.value = await a.text();
    if (!f.titulo.value) {
      f.titulo.value = a.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
      f.titulo.dispatchEvent(new Event("input"));
    }
    contar();
  });
  f.querySelector(".ver-prompt").addEventListener("click", () =>
    verPrompt([{ paso: "propuesta", nombre: "Propuesta", titulo: f.titulo.value, relato: f.relato.value, indicaciones: f.indicaciones.value }]));
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    let motor;
    try { motor = argsMotor(); } catch (e) { return avisar(e.message, true); }
    if (!f.slug.value.trim()) return avisar("Falta el identificador (slug): escribe un título", true);
    const cuerpo = { slug: f.slug.value.trim(), titulo: f.titulo.value.trim(), relato: f.relato.value, indicaciones: f.indicaciones.value };
    try {
      await api("POST", "/api/proyectos", cuerpo);
    } catch (e) { return avisar(e.message, true); }
    await lanzar(["guion", "--proyecto", cuerpo.slug, "--paso", "propuesta", ...motor], { irAlLog: false });
    location.hash = `#/p/${encodeURIComponent(cuerpo.slug)}/guion.general`;
  });
}

/* ------------------------------------------------------------ pestaña Guion sin guion: el asistente */
const NOMBRE_MOTOR = { claude: "Claude Code", groq: "Groq", ollama: "Ollama" };

function motorDeArgv(argv) {
  const v = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
  return { motor: v("--motor"), modelo: v("--modelo"), perfil: v("--perfil") };
}

function trabajoGuionistaHTML(gj) {
  if (!gj) return "";
  const m = motorDeArgv(gj.argv);
  const quien = `${NOMBRE_MOTOR[m.motor] || m.motor || "guionista"}${m.modelo ? ` (${m.modelo}${m.perfil ? ` en ${m.perfil}` : ""})` : ""}`;
  if (gj.estado === "en_curso") {
    return `<div class="tarjeta guionista-trabajando"><div class="pluma">${icono("escribir")}</div><div>
      <h3>${gj.paso === "guion" ? "El guionista está escribiendo el guion…" : "El guionista está leyendo el relato…"}</h3>
      <p class="suave">${esc(quien)} · <b data-desde="${gj.inicio}">${Math.round(gj.segundos)} s</b>. ${gj.paso === "guion"
        ? "Un guion completo tarda de 1 a 6 minutos según el modelo y la duración; si no valida, se le devuelven los errores para que lo corrija."
        : "La propuesta suele tardar menos de un minuto."} Puedes seguir el registro arriba o en Trabajos.</p></div></div>`;
  }
  if (gj.estado === "error" || gj.estado === "cancelado") {
    return `<div class="banda error"><b>✗ ${gj.estado === "cancelado" ? "Cancelado" : "Falló"}: ${gj.paso === "guion" ? "el guion" : "la propuesta"}</b> con ${esc(quien)}.
      <pre class="log corto">${esc(gj.log)}</pre></div>`;
  }
  return "";
}

function listaHTML(items, f) {
  return items?.length ? `<ul class="prop-lista">${items.map(f).join("")}</ul>` : "";
}

function propuestaHTML(p) {
  const durEsc = (p.escenas || []).reduce((s, e) => s + (parseFloat(e.duracion_s) || 0), 0);
  const nombreEstilo = CFG.estilos.find((e) => e.id === p.estilo)?.nombre || p.estilo;
  const dato = (ic, et, v) => (v ? `<div class="prop-dato"><span>${icono(ic)}${et}</span><div>${esc(v)}</div></div>` : "");
  return `<div class="tarjeta propuesta">
    <div class="fila entre"><h3>Propuesta del guionista</h3>
      <span class="suave pequeño">${esc(NOMBRE_MOTOR[p.motor] || p.motor || "")} ${esc(p.modelo || "")}${p.segundos != null ? ` · ${p.segundos} s` : ""}${p.generada ? ` · ${esc(hace(Date.parse(p.generada) / 1000))}` : ""}</span></div>
    ${p.titulo ? `<h2 class="prop-titulo">${esc(p.titulo)}</h2>` : ""}
    <p class="cita">${esc(p.sinopsis || "")}</p>
    <div class="prop-datos">
      ${dato("trabajos", "Duración", p.duracion_objetivo_s ? `${p.duracion_objetivo_s} s${p.duracion_motivo ? ` — ${p.duracion_motivo}` : ""}` : "")}
      ${dato("estilo", "Estilo", nombreEstilo ? `${nombreEstilo}${p.estilo_motivo ? ` — ${p.estilo_motivo}` : ""}` : "")}
      ${dato("ambiente", "Tono", p.tono)}
      ${dato("voz", "Narrador", p.con_voz === false ? "sin narración (solo imagen y música)" : p.narrador)}
      ${dato("chat", "Diálogos", p.con_voz === false ? "" : p.con_dialogos ? "sí, los personajes hablan" : "no, solo narrador")}
      ${dato("audio", "Música", p.musica)}
    </div>
    ${p.dudas?.length ? `<div class="banda aviso dudas"><b>El guionista pregunta</b>${listaHTML(p.dudas, (d) => `<li>${esc(d)}</li>`)}
      <small>Contesta en «Indicaciones para el guionista», abajo.</small></div>` : ""}
    <h4>${icono("referencias")}Personajes <span class="suave">${p.personajes?.length || 0}</span></h4>${listaHTML(p.personajes, (x) =>
      `<li><b>${esc(x.nombre)}</b>${x.tipo === "objeto" ? ' <span class="suave">(objeto)</span>' : ""} — ${esc(x.descripcion || "")}</li>`)}
    <h4>${icono("lugar")}Localizaciones <span class="suave">${p.localizaciones?.length || 0}</span></h4>${listaHTML(p.localizaciones, (x) =>
      `<li><b>${esc(x.nombre)}</b> — ${esc(x.descripcion || "")}</li>`)}
    <h4>${icono("proyectos")}Escenas <span class="suave">${p.escenas?.length || 0}${durEsc ? ` · ≈${Math.round(durEsc)} s` : ""}</span></h4>
    <ol class="prop-escenas">${(p.escenas || []).map((e) => `<li><span>${esc(e.resumen)}</span>
      <span class="suave pequeño">${esc(e.localizacion || "")}${e.duracion_s ? ` · ${esc(e.duracion_s)} s` : ""}</span></li>`).join("")}</ol>
  </div>`;
}

function formConfirmarHTML(p, enc, hayGuion) {
  const fijado = enc && enc.fase !== "propuesta" && enc.fase !== "relato";
  const dur = fijado && enc.duracion_objetivo_s ? enc.duracion_objetivo_s : p.duracion_objetivo_s;
  const estilo = fijado && enc.estilo ? enc.estilo : p.estilo;
  const nEsc = fijado && enc.escenas ? enc.escenas : p.escenas?.length;
  const conVoz = fijado && enc.con_voz != null ? enc.con_voz : p.con_voz ?? true;
  const conDial = fijado && enc.con_dialogos != null ? enc.con_dialogos : p.con_dialogos ?? false;
  const previas = [enc?.notas, ...(enc?.indicaciones || [])].filter(Boolean);
  return `<form id="form-confirmar" class="tarjeta asistente-form">
    <h3>Confirma o cambia</h3>
    <div class="campos-confirmar">
      <label>${etqCampo("montaje", "Título")}<input name="titulo" value="${esc(enc?.titulo || p.titulo || "")}"></label>
      <label>${etqCampo("trabajos", "Duración (segundos)")}<input name="duracion" type="number" min="10" max="1800" required value="${esc(dur)}"><small id="c-planos"></small></label>
      <label>${etqCampo("proyectos", "Escenas")}<input name="escenas" type="number" min="1" max="60" value="${esc(nEsc || "")}" placeholder="libre"><small>Vacío = las que decida el guionista.</small></label>
    </div>
    <div class="bloque-op"><span class="etq-op">${icono("estilo")}Estilo visual principal</span>
      <div class="rejilla-op estilos-op">${CFG.estilos.map((e) => `<label class="op"><input type="radio" name="estilo" value="${esc(e.id)}" ${e.id === estilo ? "checked" : ""}>
        <b>${esc(e.nombre)}${e.id === p.estilo ? ' <span class="sello-prop">propuesto</span>' : ""}</b><small>${esc(e.id === p.estilo && p.estilo_motivo ? p.estilo_motivo : e.descripcion || "")}</small></label>`).join("")}</div>
      <small>Después puedes probar la misma historia en otros estilos (comparten guion, música y voz).</small></div>
    <div class="bloque-op"><span class="etq-op">${icono("voz")}Voz</span>
      <div class="rejilla-op voz-op">
        <label class="op"><input type="checkbox" name="con_voz" ${conVoz ? "checked" : ""}><b>Con narración</b><small>Una voz narra la historia. Sin ella, el corto se cuenta solo con imagen y música.</small></label>
        <label class="op"><input type="checkbox" name="con_dialogos" ${conDial ? "checked" : ""}><b>Los personajes hablan</b><small>Diálogos además del narrador, cada personaje con su voz.</small></label>
      </div></div>
    <label class="campo-ancho">${etqCampo("chat", "Indicaciones para el guionista")}
      ${previas.length ? `<span class="indic-previas">${previas.map((x) => `<span>${esc(x)}</span>`).join("")}</span>` : ""}
      <textarea name="indicacion" rows="3" placeholder="Opcional. Ej.: junta las dos primeras escenas, que el zorro no hable, más planos del mar al final…"></textarea>
      <small>${previas.length ? "Las de arriba ya las tiene; lo que escribas aquí se suma." : "En lenguaje natural."} Sirven tanto para el guion como para pedir otra propuesta.</small></label>
    ${selectorGuionistaHTML("sg-guion")}
    ${hayGuion ? `<div class="banda aviso pequeño">⚠ Ya hay guion: se sustituirá (copia en <code>shots.json.bak</code>). Las imágenes y vídeos hechos
      siguen ligados a los ids de plano (E01_P01…): si cambian los planos, habrá que regenerar los afectados.</div>` : ""}
    <div class="fila acciones-form"><button name="escribir" class="pral">${icono("escribir")}Escribir el guion</button>
      <button type="button" class="sec" id="otra-propuesta" title="Vuelve a leer el relato con estos valores e indicaciones y propone de nuevo">${icono("recargar")}Otra propuesta</button>
      <button type="button" class="sec mini ver-prompt" title="Ver exactamente lo que se le mandará al guionista con lo que llevas escrito (no envía nada)">${icono("buscar")}Ver prompt</button></div>
  </form>`;
}

function montarConfirmar(c, p) {
  const f = c.querySelector("#form-confirmar");
  if (!f) return;
  const slug = datos.slug;
  const argsMotor = montarSelectorGuionista("sg-guion", p.motor ? { motor: p.motor, modelo: p.modelo, perfil: p.perfil || null } : null);
  const planos = () => { const s = parseInt(f.duracion.value, 10); c.querySelector("#c-planos").textContent = s ? `≈ ${Math.max(1, Math.round(s / 6))} planos (${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")})` : ""; };
  f.duracion.addEventListener("input", planos);
  planos();
  const voz = () => { f.con_dialogos.disabled = !f.con_voz.checked; f.con_dialogos.closest(".op").classList.toggle("apagada", !f.con_voz.checked); };
  f.con_voz.addEventListener("change", voz);
  voz();
  const guardar = async () => {
    const cuerpo = { titulo: f.titulo.value, duracion_s: parseInt(f.duracion.value, 10), escenas: f.escenas.value ? parseInt(f.escenas.value, 10) : null,
      estilo: f.estilo.value, con_voz: f.con_voz.checked, con_dialogos: f.con_voz.checked && f.con_dialogos.checked, indicacion: f.indicacion.value };
    await api("PUT", `/api/proyectos/${encodeURIComponent(slug)}/encargo`, cuerpo);
  };
  const enviar = async (paso) => {
    let motor;
    try { motor = argsMotor(); } catch (e) { return avisar(e.message, true); }
    if (!f.reportValidity()) return;
    try { await guardar(); } catch (e) { return avisar(e.message, true); }
    await lanzar(["guion", "--proyecto", slug, "--paso", paso, ...motor], { irAlLog: false });
  };
  f.addEventListener("submit", (ev) => { ev.preventDefault(); enviar("guion"); });
  c.querySelector("#otra-propuesta").addEventListener("click", () => enviar("propuesta"));
  f.querySelector(".ver-prompt").addEventListener("click", () => {
    if (!f.reportValidity()) return;
    const encargo = { titulo: f.titulo.value, duracion_s: parseInt(f.duracion.value, 10), escenas: f.escenas.value ? parseInt(f.escenas.value, 10) : null,
      estilo: f.estilo.value, con_voz: f.con_voz.checked, con_dialogos: f.con_voz.checked && f.con_dialogos.checked, indicacion: f.indicacion.value };
    verPrompt([{ paso: "guion", nombre: "Escribir el guion", slug, encargo },
      { paso: "propuesta", nombre: "Otra propuesta", slug, encargo }]);
  });
}

const relatoHTML = () => (datos.relato ? `<details class="tarjeta relato-original"><summary>${icono("api")}Relato original <span class="suave">${datos.relato.split(/\s+/).length} palabras</span></summary><div class="relato">${esc(datos.relato)}</div></details>` : "");

/* contenido de Guion › General cuando aún no hay guion */
function pintarAsistenteGuion(c) {
  const slug = datos.slug, p = datos.propuesta, gj = datos.guionista, enc = datos.encargo;
  const trabajando = gj?.estado === "en_curso";
  const paso = trabajando ? (gj.paso === "guion" ? 3 : 2) : p ? 2 : 1;
  let cuerpo = "";
  if (trabajando) cuerpo = trabajoGuionistaHTML(gj) + (p && gj.paso === "guion" ? propuestaHTML(p) : "");
  else if (p) {
    cuerpo = trabajoGuionistaHTML(gj)
      + (datos.guion_fallido ? `<div class="banda aviso">⚠ El último guion no pasó la validación y se guardó aparte. Puedes pedirlo otra vez
          (quizá con otro modelo) o <a href="#/p/${encodeURIComponent(slug)}/guion.json">corregirlo a mano</a>: el editor lo abre y al guardarlo se valida.</div>` : "")
      + propuestaHTML(p) + formConfirmarHTML(p, enc, false);
  } else {
    cuerpo = trabajoGuionistaHTML(gj) + `<form id="form-proponer" class="tarjeta asistente-form">
      <h3>Pedir la propuesta</h3>
      <p>El guionista lee el relato${enc?.indicaciones?.length || enc?.notas ? " y tus indicaciones" : ""} y propone la adaptación; después la revisas aquí.</p>
      ${datos.relato ? "" : `<div class="banda error">Este proyecto no tiene relato (<code>relato.md</code>): sin él no se puede escribir el guion.</div>`}
      <label class="campo-ancho">${etqCampo("chat", "Indicaciones para el guionista")}<textarea name="indicacion" rows="3" placeholder="Opcional"></textarea></label>
      ${selectorGuionistaHTML("sg-prop")}
      <div class="fila acciones-form"><button ${datos.relato ? "" : "disabled"} class="pral">${icono("escribir")}Pedir la propuesta</button><button type="button" class="sec mini ver-prompt" title="Ver exactamente lo que se le mandará al guionista con lo que llevas escrito (no envía nada)">${icono("buscar")}Ver prompt</button></div></form>`;
  }
  c.innerHTML = `<div class="asistente">${pasosGuionHTML(paso, trabajando)}${cuerpo}${relatoHTML()}</div>`;
  if (!trabajando && p) montarConfirmar(c, p);
  const fp = c.querySelector("#form-proponer");
  if (fp) {
    const argsMotor = montarSelectorGuionista("sg-prop");
    fp.querySelector(".ver-prompt").addEventListener("click", () =>
      verPrompt([{ paso: "propuesta", nombre: "Propuesta", slug, indicaciones: fp.indicacion.value }]));
    fp.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      let motor;
      try { motor = argsMotor(); } catch (e) { return avisar(e.message, true); }
      if (fp.indicacion.value.trim()) {
        try { await api("POST", `/api/proyectos/${encodeURIComponent(slug)}/indicacion`, { texto: fp.indicacion.value }); } catch (e) { return avisar(e.message, true); }
      }
      await lanzar(["guion", "--proyecto", slug, "--paso", "propuesta", ...motor], { irAlLog: false });
    });
  }
}

/* con guion ya hecho: rehacerlo desde la propuesta (plegado, al final de Guion › General) */
function rehacerGuionHTML() {
  if (!datos.propuesta) return "";
  const gj = datos.guionista, trabajando = gj?.estado === "en_curso";
  return `<details class="tarjeta rehacer-guion" ${trabajando ? "open" : ""}><summary>Rehacer el guion con el guionista
      <span class="suave pequeño">— revisa la propuesta, cambia lo que quieras y vuelve a escribirlo</span></summary>
    <div class="asistente">${trabajando ? pasosGuionHTML(gj.paso === "guion" ? 3 : 2, true) + trabajoGuionistaHTML(gj)
      : trabajoGuionistaHTML(gj) + propuestaHTML(datos.propuesta) + formConfirmarHTML(datos.propuesta, datos.encargo, true)}</div></details>`;
}

function montarRehacerGuion(c) {
  const d = c.querySelector(".rehacer-guion");
  if (!d || !d.querySelector("#form-confirmar")) return;
  let montado = false;
  const montar = () => { if (d.open && !montado) { montado = true; montarConfirmar(d, datos.propuesta); } };
  d.addEventListener("toggle", montar);
  montar();
}

/* contadores «hace N s» de los trabajos del guionista: avanzan solos */
setInterval(() => document.querySelectorAll("[data-desde]").forEach((el) => {
  const s = Math.max(0, Math.round(Date.now() / 1000 - parseFloat(el.dataset.desde)));
  el.textContent = s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}), 1000);
