"use strict";
/* Vistas de un proyecto: resumen, guion, etapas (tomas), montaje. Usa las utilidades de app.js y los textos de textos.js. */

const prefs = { ref: {}, descartadas: false, jsonEditar: false, sub: {}, corto: null };
const PASO = Object.fromEntries(PASOS.map((p) => [p.etapa, p]));

/* variante de estilo activa de cada proyecto (se recuerda en el navegador; por defecto, la principal) */
const estiloGuardado = (slug) => localStorage.getItem("orq.estilo." + slug) || "";
const guardarEstilo = (slug, e) => (e ? localStorage.setItem("orq.estilo." + slug, e) : localStorage.removeItem("orq.estilo." + slug));
const qEstilo = () => (datos?.estilo ? `estilo=${encodeURIComponent(datos.estilo.id)}` : "");
/* añade la variante activa a una orden de la CLI */
const conEstilo = (argv) => (datos?.estilo ? [...argv, "--estilo", datos.estilo.id] : argv);

async function cargarDetalle(slug) {
  const url = (e) => `/api/proyectos/${encodeURIComponent(slug)}${e ? `?estilo=${encodeURIComponent(e)}` : ""}`;
  let d;
  try {
    d = await api("GET", url(estiloGuardado(slug)));
  } catch (e) {  // la variante recordada ya no existe: la principal
    if (!estiloGuardado(slug)) throw e;
    guardarEstilo(slug, "");
    d = await api("GET", url(""));
  }
  if (d.estilo) guardarEstilo(slug, d.estilo.id);
  return d;
}

async function vistaProyecto(slug, seg) {
  const [pestaña, sub] = (seg || "resumen").split(".");
  const mismo = vista.tipo === "proyecto" && vista.slug === slug;
  const otraPestaña = !mismo || vista.pestaña !== pestaña;
  vista = { tipo: "proyecto", slug, pestaña, sub: sub || prefs.sub[pestaña] || null };
  if (!mismo || !datos) datos = await cargarDetalle(slug);
  pintarProyecto();
  // al cambiar de pestaña, arriba; al cambiar de subpestaña, donde empieza el contenido (el índice sigue a la vista)
  const col = $(".proy-cont"), tope = col ? col.getBoundingClientRect().top + window.scrollY - 72 : 0;
  if (otraPestaña || !col) window.scrollTo(0, 0);
  else if (window.scrollY > tope) window.scrollTo(0, tope);
}

async function recargarProyecto() {
  if (vista.tipo !== "proyecto") return;
  datos = await cargarDetalle(vista.slug);
  if (vista.pestaña === "guion" && vista.sub === "json" && prefs.jsonEditar) pintarBanda();
  else pintarProyecto();
}

async function cambiarEstilo(e) {
  guardarEstilo(vista.slug, e);
  datos = await cargarDetalle(vista.slug);
  pintarProyecto();
}

/* barra de variantes de estilo de la cabecera: una pastilla por variante y «➕ Probar otro estilo» */
function variantesHTML() {
  if (!datos.guion || !datos.variantes?.length) return "";
  const activa = datos.estilo.id, tiene = new Set(datos.variantes.map((v) => v.id));
  const pastillas = datos.variantes.map((v) => {
    const pct = v.progreso?.porcentaje ?? 0;
    const trab = datos.trabajo && datos.trabajo.estilo === v.id;
    return `<button class="variante ${v.id === activa ? "activa" : ""} ${trab ? "trabajando" : ""}" data-estilo="${esc(v.id)}"
        title="${esc(`${v.nombre}${v.principal ? " (principal: el estilo del guion)" : ""} · ${pct} % · ${v.videos} vídeo(s) montado(s)${trab ? " · ⏳ trabajando ahora" : ""}`)}">
      ${v.portada ? `<img src="${urlMini(datos.slug, v.portada, 120)}" alt="">` : '<span class="var-vacia"></span>'}
      <span class="var-txt"><b>${esc(v.nombre)}</b><span class="var-pct">${pct} %${v.principal ? " · principal" : ""}</span></span></button>`;
  }).join("");
  const libres = CFG.estilos.filter((e) => !tiene.has(e.id));
  const nueva = libres.length ? `<details class="var-nueva"><summary title="Probar otro estilo">＋ Otro estilo</summary><div class="var-menu">
      <p class="suave pequeño">Misma historia, guion, música y voz; se generan de nuevo las imágenes y el vídeo en el estilo elegido.</p>
      ${libres.map((e) => `<button class="var-op" data-nueva-variante="${esc(e.id)}"><b>${esc(e.nombre)}</b><span class="suave pequeño">${esc(e.descripcion || "")}</span></button>`).join("")}
    </div></details>` : "";
  return `<div class="estilos-caja"><p class="es-tit" id="es-tit"><b>Estilo visual</b> <span>La misma historia, con otro aspecto</span></p>
    <div class="variantes" role="group" aria-labelledby="es-tit">${pastillas}${nueva}</div></div>`;
}

const planosDe = () => (datos.guion ? datos.guion.escenas.flatMap((e) => e.planos.map((p) => ({ ...p, escena: e }))) : []);
const itemDe = (clave) => datos.items?.find((i) => i.clave === clave);

function elegidaDe(clave) {
  const it = itemDe(clave);
  if (!it) return null;
  const t = it.tomas.find((x) => x.id === it.elegida && x.estado === "hecha") || it.tomas.find((x) => x.estado === "hecha");
  return t && t.archivo?.existe ? t : null;
}

/* pestañas que enseñan juntas dos etapas: la segunda va dentro de lo que genera la primera */
const JUNTAS = { referencias: "vistas", fotogramas: "keyframes_fin" };

/* Referencias se parte en dos: [nombre, «todos», principio de sus claves] */
const GRUPO_REF = { personajes: ["Personajes", "Todos", "ref/"], localizaciones: ["Localizaciones", "Todas", "loc/"] };
const grupoRef = () => (vista.pestaña === "referencias" && GRUPO_REF[vista.sub] ? vista.sub : "");

/* icono de cada subpestaña */
const ICONO_SUB = { estado: "resumen", relato: "relato", storyboard: "storyboard", videos: "video", general: "guion", personajes: "referencias", localizaciones: "lugar", escenas: "proyectos", json: "escribir",
  musica: "audio", voz_diseno: "onda", voz: "voz", animatic: "animatic", final: "montaje", hojas: "hojas", generar: "generar", modelos: "gpu" };

/* subpestañas de cada pestaña: [id, nombre, cuenta]; con una sola parte, ninguna */
function subpestañas(pestaña) {
  const g = datos.guion;
  if (pestaña === "resumen") return [["estado", "General"], ["storyboard", "Storyboard"], ["videos", "Vídeos", datos.videos?.length || 0], ...(datos.relato?.trim() ? [["relato", "Relato"]] : [])];
  if (pestaña === "guion") return g
    ? [["general", "General"], ["personajes", "Personajes", g.personajes.length], ["localizaciones", "Localizaciones", g.localizaciones.length],
      ["escenas", "Escenas y planos", planosDe().length], ["json", "Editar a mano"]]
    : [["general", "General"], ["json", "Editar a mano"]];
  if (pestaña === "montaje") return [["animatic", "Animatic"], ["final", "Montaje final"], ["hojas", "Hojas de contacto", datos.revision.filter((f) => f.tipo === "imagen").length]];
  if (pestaña === "referencias" && g?.personajes.length && g.localizaciones.length) return Object.entries(GRUPO_REF).map(([id, [n]]) => {
    const ids = g[id].map((x) => x.id);
    return [id, n, `${ids.filter((x) => versionesDe("referencias", x)).length}/${ids.length}`];
  });
  if (JUNTAS[pestaña]) return [];
  if (pestaña === "corto") return [["generar", "Generar"], ["modelos", "Modelos"]];
  const pasos = PASOS.filter((p) => p.pestaña === pestaña && p.campos);
  if (pasos.length < 2) return [];
  return pasos.map((p) => {
    const esp = datos.esperados?.[p.etapa], res = datos.resumen?.[p.etapa];
    return [p.etapa, p.nombre, esp ? `${res?.elegidas || 0}/${esp}` : p.opcional ? "—" : null];
  });
}

/* cuánto lleva hecho cada pestaña, sumando sus pasos (los opcionales solo cuentan si la pestaña no tiene otros) */
function estadoPestañas() {
  const r = {}, prog = datos.progreso;
  for (const p of prog?.pasos || []) {
    const id = PASO[p.etapa]?.pestaña;
    if (!id || !p.aplica || (p.opcional && r[id])) continue;
    const x = (r[id] ||= { listos: 0, total: 0, opcional: p.opcional, siguiente: false });
    x.listos += p.listos;
    x.total += p.total;
    if (p.etapa === prog.siguiente) x.siguiente = true;
  }
  return r;
}

/* lo que se cuenta en cada paso */
const UNIDAD = { guion: ["plano", "planos"], referencias: ["imagen", "imágenes"], fotogramas: ["fotograma", "fotogramas"], audio: ["audio", "audios"], video: ["clip", "clips"], acabado: ["clip", "clips"], montaje: ["vídeo", "vídeos"] };

/* los pasos del corto, en orden: [id, nombre, descripción, número, estado, cuenta]; estado: hecho, curso, siguiente, opcional, parcial o "" */
function pasosCorto(enCurso) {
  const est = estadoPestañas();
  return PESTAÑAS.filter(([id]) => !["resumen", "corto"].includes(id)).map(([id, nombre, desc], i) => {
    const e = est[id], hecho = e?.total && e.listos >= e.total, falta = !datos.guion && id === "guion";
    const estado = enCurso.has(id) ? "curso" : hecho ? "hecho" : e?.siguiente || falta ? "siguiente" : e?.opcional ? "opcional" : e?.listos ? "parcial" : "";
    const cuenta = e?.total ? `${e.listos} de ${e.total}` : "", uds = UNIDAD[id];
    const cuantos = id === "guion" ? planosDe().length : id === "montaje" ? datos.finales.filter((f) => f.tipo === "video").length : e?.total || 0, son = cuantos ? ` · ${cuantos} ${uds[cuantos === 1 ? 0 : 1]}` : "";
    const texto = { curso: "En curso", hecho: `<span role="img" aria-label="Hecho" title="Hecho">${icono("hecho")}</span>${son.replace(" · ", "")}`, siguiente: `Siguiente${cuenta && e.total > 1 ? ` · ${cuenta}` : ""}`, opcional: `Opcional${son}`, parcial: `${cuenta} ${uds[1]}`, "": `Pendiente${son}` }[estado];
    return { id, nombre, desc, n: i + 1, estado, texto };
  });
}

/* qué hay en cada parte de un paso: «Música: 1 de 1 elegida» (una línea por parte) */
function detallePaso(id) {
  if (!datos.guion) return "";
  return PASOS.filter((p) => p.pestaña === id && p.campos && datos.esperados?.[p.etapa])
    .map((p) => `${p.nombre}: ${recuento(datos.resumen?.[p.etapa], datos.esperados[p.etapa]).replace(/<[^>]+>/g, "")}`).join("\n");
}

/* índice del proyecto: resumen, la línea de pasos (uno detrás de otro) y el atajo que los hace todos */
function indiceHTML(enCurso) {
  const slug = encodeURIComponent(datos.slug);
  const actual = (id) => (id === vista.pestaña ? 'aria-current="page"' : "");
  const suelto = (id) => {
    const [, n, d] = PESTAÑAS.find(([x]) => x === id);
    return `<a class="in-suelto ${id === vista.pestaña ? "activa" : ""} ${enCurso.has(id) ? "trabajando" : ""}" ${actual(id)} href="#/p/${slug}/${id}" title="${esc(d)}">${icono(id)}${n}</a>`;
  };
  const pasos = pasosCorto(enCurso).map((p) => `<li class="${p.estado}"><a class="${p.id === vista.pestaña ? "activa" : ""}" ${actual(p.id)} href="#/p/${slug}/${p.id}" title="${esc(detallePaso(p.id) || p.desc)}">
      <span class="li-num">${p.n}</span><span class="li-txt"><b>${p.nombre}</b><small>${p.texto}</small></span></a></li>`).join("");
  return `<nav class="indice" aria-label="Partes del proyecto">${suelto("resumen")}<ol class="linea">${pasos}</ol>${suelto("corto")}</nav>`;
}

/* lo siguiente que toca hacer en el proyecto (en el cartel del Resumen) */
function accionHTML(prog) {
  if (!prog || prog.en_curso) return "";
  const p = PASO[prog.siguiente], base = `#/p/${encodeURIComponent(datos.slug)}/`;
  return `<div class="ca-acc">${p ? `<a class="boton pral" href="${base}${p.pestaña}${p.sub ? "." + p.sub : ""}">Ir a ${esc(p.nombre)}</a><a class="boton claro" href="${base}corto">${icono("generar")}Generar todo lo que falta</a>`
    : `<a class="boton pral" href="${base}resumen.videos">Ver los vídeos</a>`}</div>`;
}

/* explicación larga de una pestaña: plegada, a un clic */
const ayudaHTML = (texto) => (texto ? `<details class="ayuda-p"><summary>${icono("info")}Cómo funciona</summary><div>${texto}</div></details>` : "");

function pintarProyecto() {
  const g = datos.guion, slug = datos.slug;
  const enCurso = pestañasTrabajo(datos.trabajo);
  const subs = subpestañas(vista.pestaña);
  if (subs.length && !subs.some(([id]) => id === vista.sub)) vista.sub = subs[0][0];
  if (vista.sub) prefs.sub[vista.pestaña] = vista.sub;
  const [, nombre, desc] = PESTAÑAS.find(([id]) => id === vista.pestaña) || [null, "", ""];
  const subNav = subs.length ? `<nav class="subpestañas" aria-label="${esc(nombre)}">${subs.map(([id, n, cnt]) =>
    `<a href="#/p/${encodeURIComponent(slug)}/${vista.pestaña}.${id}" class="${id === vista.sub ? "activa" : ""}">${ICONO_SUB[id] ? icono(ICONO_SUB[id]) : ""}${esc(n)}${cnt != null && cnt !== "" ? `<span class="sub-cnt">${esc(cnt)}</span>` : ""}</a>`).join("")}</nav>` : "";
  const titulo = g?.titulo || datos.encargo?.titulo || datos.propuesta?.titulo || slug;
  const compartido = g && ["guion", "audio"].includes(vista.pestaña) && datos.variantes?.length > 1
    ? ` <span title="${esc(datos.variantes.map((v) => v.nombre).join(", "))}">${vista.pestaña === "guion" ? "Lo" : "Las"} comparten todos los estilos.</span>` : "";
  // de fondo, el último plano que ya tenga imagen (la portada suele verse justo debajo)
  const conImagen = planosDe().map((x) => elegidaDe(`kf/${x.id}`)).filter(Boolean), fondo = conImagen[conImagen.length - 1]?.archivo || datos.portada;
  const prog = datos.progreso, pasos = pasosCorto(enCurso), n = pasos.findIndex((p) => p.id === vista.pestaña);
  const vecino = (p, txt, cls) => (p ? `<a class="${cls}" href="#/p/${encodeURIComponent(slug)}/${p.id}"><small>${txt}</small><b>${icono(p.id)}${p.nombre}</b></a>` : "<span></span>");
  const seguir = n < 0 ? "" : `<nav class="vecinos" aria-label="Pasos vecinos">${vecino(pasos[n - 1], "← Paso anterior", "")}${vecino(pasos[n + 1], "Paso siguiente →", "sig")}</nav>`;
  $("#app").innerHTML = `
    <header class="cartel ${vista.pestaña === "resumen" ? "" : "bajo"}">
      ${fondo ? `<img class="ca-fondo" src="${urlArchivo(slug, fondo)}" alt="">` : ""}
      <div class="ca-tit"><a class="volver" href="#/">← Proyectos</a><h1>${esc(titulo)}</h1>
        ${prog ? `<p><b>${prog.porcentaje} %</b>${fraseEstado(prog)}</p>` : "<p>Aún sin guion</p>"}
        ${vista.pestaña === "resumen" ? accionHTML(prog) : ""}</div>
      ${variantesHTML()}
    </header>
    <div class="proy">
      ${indiceHTML(enCurso)}
      <div class="proy-cont">
        <div id="banda"></div>
        <div class="cont-cab">${n < 0 ? "" : `<span class="cc-paso ${pasos[n].estado}">Paso ${n + 1} de ${pasos.length} · ${pasos[n].texto}</span>`}<h2>${icono(vista.pestaña)}${esc(nombre)}</h2>${vista.pestaña === "resumen" ? "" : `<p>${esc(desc)}${compartido}</p>`}</div>
        ${subNav}
        <section id="contenido"></section>
        ${seguir}
      </div>
    </div>`;
  pintarBanda();
  const c = $("#contenido");
  if (vista.pestaña === "resumen" && vista.sub === "relato") return pintarRelato(c);  // se puede leer aunque no haya guion
  if (!g && vista.pestaña !== "guion") {
    c.innerHTML = `<div class="vacio-grande"><div class="vg-ic">${icono("guion")}</div><p>${esc(datos.error || "Falta el guion")}.</p>
      <p class="pequeño">Todo lo demás sale de él: hasta que exista no se puede generar nada.</p>
      <p><a class="boton" href="#/p/${encodeURIComponent(slug)}/guion">Ir al guion</a></p></div>${zonaBorrarHTML()}`;
    return;
  }
  ({ resumen: pintarResumen, guion: pintarGuion, montaje: pintarMontaje, corto: pintarCorto }[vista.pestaña] || pintarEtapas)(c);
}

/* pestañas donde se ve lo que hace el trabajo en curso (las de otra variante de estilo no: ahí late su pastilla) */
function pestañasTrabajo(t) {
  const res = new Set();
  if (!t || (t.estilo && datos.estilo && t.estilo !== datos.estilo.id)) return res;
  if (t.corto) res.add("corto");
  if (t.cmd === "guion") res.add("guion");
  if (t.cmd === "contact" || t.etapa === "montaje") res.add("montaje");
  else if (t.etapa && PASO[t.etapa]) res.add(PASO[t.etapa].pestaña);
  return res;
}

/* trabajo en curso en el proyecto: una banda fina con las últimas líneas del registro */
function pintarBanda() {
  const b = $("#banda");
  if (!b) return;
  const t = datos.trabajo;
  b.innerHTML = t ? `<details class="en-marcha" ${prefs.verLog ? "open" : ""}><summary><span class="em-led"></span><b>${esc(t.corto ? "Generando el corto" : t.etapa && PASO[t.etapa] ? `Generando: ${PASO[t.etapa].nombre}` : "Trabajando")}</b>
      <span class="em-ver">Ver el detalle</span><a href="#/t/${t.id}">Abrir en Trabajos</a></summary><p class="pequeño"><code>${esc(t.orden)}</code></p><pre class="log corto" id="cola-log"></pre></details>` : "";
  b.querySelector("summary")?.addEventListener("click", (e) => { if (!e.target.closest("a")) prefs.verLog = !e.currentTarget.parentElement.open; });
  if (t) seguirLog(t.id, $("#cola-log"), 8);
}

/* avisos del proyecto: una cajita plegada (en Resumen › Estado) */
function avisosHTML() {
  const av = datos.avisos || [];
  if (!av.length) return "";
  return `<details class="avisos-caja"><summary><span class="av-ic">⚠</span> ${av.length} aviso${av.length > 1 ? "s" : ""} del proyecto
      <span class="suave pequeño">· pulsa para ver${av.length > 1 ? "los" : "lo"}</span></summary>
    <ul>${av.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></details>`;
}

// ------------------------------------------------------------------ resumen
/* relato.md como página de lectura. Las líneas cortadas a mano se unen en un párrafo; los versos y los diálogos conservan sus saltos */
function relatoLectura(texto) {
  const enLinea = (t) => esc(t).replace(/\*\*(\S(?:.*?\S)?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^\w*])[*_](\S(?:.*?\S)?)[*_](?![\w*])/g, "$1<em>$2</em>");
  let titulo = "";
  const partes = [];
  for (const bloque of texto.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
    let lineas = bloque.split("\n").map((l) => l.trim()).filter(Boolean);
    while (lineas.length && /^#{1,6}\s/.test(lineas[0])) {
      const t = lineas.shift().replace(/^#+\s+/, "");
      if (!titulo && !partes.length) titulo = t; else partes.push(`<h4>${enLinea(t)}</h4>`);
    }
    if (!lineas.length) continue;
    if (lineas.length === 1 && /^([*_-]\s*){3,}$/.test(lineas[0])) { partes.push("<hr>"); continue; }
    const verso = lineas.length > 1 && lineas.every((l) => l.length <= 55 && !/^[—–-]/.test(l));
    if (verso) { partes.push(`<p class="verso">${lineas.map(enLinea).join("<br>")}</p>`); continue; }
    const parrafos = [];
    for (const [i, l] of lineas.entries()) {
      const sigue = i && !/^[—–-]/.test(l) && (/^\p{Ll}/u.test(l) || (lineas[i - 1].length > 55 && lineas[i - 1].length <= 100));
      if (sigue) parrafos[parrafos.length - 1] += ` ${l}`; else parrafos.push(l);
    }
    partes.push(...parrafos.map((p) => `<p>${enLinea(p)}</p>`));
  }
  return { titulo, html: partes.join("") };
}

function pintarRelato(c) {
  const { titulo, html } = relatoLectura(datos.relato);
  const min = Math.max(1, Math.round(datos.relato.trim().split(/\s+/).length / 220));
  c.innerHTML = `<article class="lectura"><header><h3>${esc(titulo || datos.guion?.titulo || datos.encargo?.titulo || datos.slug)}</h3>
    <p>${min} min de lectura</p></header>${html}</article>`;
}

function pintarResumen(c) {
  if (vista.sub === "storyboard") return pintarStoryboard(c);
  if (vista.sub === "videos") return pintarVideos(c);
  const slug = datos.slug, g = datos.guion, planos = planosDe();
  // lo mejor que hay para ver de este estilo: el vídeo montado de más calidad o, si no, la portada
  const mejor = (datos.videos || []).filter((v) => v.estilo === datos.estilo?.id).map((f) => ({ f, t: tipoVideo(f) }))
    .sort((a, b) => (RANGO_VIDEO[a.t.fmt] ?? 9) - (RANGO_VIDEO[b.t.fmt] ?? 9) || b.f.mtime - a.f.mtime)[0];
  const pantalla = mejor
    ? `<video controls preload="none" poster="${urlMini(slug, mejor.f, 960)}" src="${urlArchivo(slug, mejor.f)}"></video>`
    : datos.portada ? `<img src="${urlMini(slug, datos.portada, 960)}" alt="">`
    : `<div class="sin-img">${icono("fotogramas")}Aquí se verá el corto cuando tenga imágenes</div>`;
  const datosP = [["trabajos", "Duración", `${g.duracion_objetivo_s} s`], ["guion", "Guion", `${g.escenas.length} escena${g.escenas.length === 1 ? "" : "s"}, ${planos.length} planos`],
    ["voz", "Voz", g.con_voz === false ? "sin voz" : "con narración"], ["estilo", "Estilo", esc(datos.estilo?.nombre || "")],
    ["pantalla", "En pantalla", mejor ? `${esc(mejor.t.nombre)}${mejor.t.calidad ? `, ${esc(mejor.t.calidad)}` : ""}` : datos.portada ? "fotograma de portada" : ""],
    ["fecha", "Creado", `<span title="${esc(hora(datos.creado))}">${esc(hace(datos.creado))}</span>`], ["carpeta", "Carpeta", `<code>${esc(slug)}</code>`]].filter(([, , v]) => v);

  const tira = planos.map((p) => {
    const t = elegidaDe(`kf/${p.id}`);
    return `<figure class="ti-plano">${t ? `<div class="ti-img" data-ver="kf/${esc(p.id)}|${t.id}"><img loading="lazy" src="${urlMini(slug, t.archivo, 360)}" alt="${esc(p.accion || p.id)}"></div>` : `<div class="ti-img vacia">${faltaHTML("keyframes", p.id, `kf/${p.id}`, true)}</div>`}
      <figcaption title="${esc(p.accion || "")}"><b>${esc(p.id)}</b> ${esc(p.duracion_s)} s</figcaption></figure>`;
  }).join("");

  c.innerHTML = `
    <div class="portal">
      <div class="po-pantalla">${pantalla}</div>
      <div class="po-info">
        <dl class="po-datos">${datosP.map(([ic, k, v]) => `<div>${icono(ic)}<dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
      </div>
    </div>
    ${avisosHTML()}
    <div class="sec-cab"><h3>Planos</h3><a href="#/p/${encodeURIComponent(slug)}/resumen.storyboard">Ver el storyboard</a></div>
    <div class="tira-planos">${tira}</div>
    ${zonaBorrarHTML()}`;
}

/* borrar la variante activa o el proyecto entero: plegado al final de Resumen › Estado; pide escribir el nombre */
/* al pie del Resumen: borrar el estilo que se ve (si hay más y no es el principal) o el proyecto; lo que se pierde se explica al confirmar */
function zonaBorrarHTML() {
  const v = datos.estilo, vs = datos.variantes || [], no = datos.trabajo ? "disabled title='Hay un trabajo en curso en este proyecto: espera a que acabe'" : "";
  const varias = datos.guion && v && vs.length > 1, principal = vs.find((x) => x.id === v?.id)?.principal;
  return `<div class="zona-borrar">
    ${varias && !principal ? `<button type="button" class="borra" data-borrar-variante="${esc(v.id)}" ${no}>${icono("borrar")}Borrar el estilo ${esc(v.nombre)}</button>` : ""}
    <button type="button" class="borra" data-borrar-proyecto ${no}>${icono("borrar")}Borrar el proyecto</button></div>`;
}

const megasGb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(0.1, b / 1e6).toFixed(1)} MB`);

/* «Ocupa 80 MB en 46 archivos.», para saber qué se borra */
async function loQueOcupa(estilo) {
  try {
    const o = await api("GET", `/api/proyectos/${encodeURIComponent(datos.slug)}/ocupa`), x = estilo ? o.variantes[estilo] : o;
    return x?.archivos ? ` Ocupa ${megasGb(x.bytes)} en ${x.archivos} archivo${x.archivos > 1 ? "s" : ""}.` : "";
  } catch { return ""; }  // sin tamaño no pasa nada
}

async function confirmarBorrado(titulo, texto, clave) {
  const v = await preguntar({ titulo, texto: `${texto}\n\nNo hay papelera: no se puede deshacer. Escribe «${clave}» para confirmar.`, campo: true, ok: "Borrar para siempre", tono: "mal" });
  if (v === null) return false;
  if (v.trim() !== clave) { avisar(`No coincide con «${clave}»: no se ha borrado nada.`, true); return false; }
  return true;
}

document.addEventListener("click", async (ev) => {
  const bv = ev.target.closest("[data-borrar-variante]"), bp = ev.target.closest("[data-borrar-proyecto]");
  if ((!bv && !bp) || vista.tipo !== "proyecto") return;
  const slug = datos.slug;
  try {
    if (bv) {
      const e = bv.dataset.borrarVariante, nombre = datos.estilo.nombre;
      if (!await confirmarBorrado(`Borrar el estilo ${nombre}`, `Se borran sus referencias, fotogramas, vídeos y montajes. El guion, la música y las voces se quedan: son de la historia.${await loQueOcupa(e)}`, e)) return;
      const r = await api("DELETE", `/api/proyectos/${encodeURIComponent(slug)}/variantes/${encodeURIComponent(e)}?confirmar=${encodeURIComponent(e)}`);
      avisar(`Estilo ${nombre} borrado (${megasGb(r.bytes)} liberados).`);
      guardarEstilo(slug, "");
      datos = await cargarDetalle(slug);
      pintarProyecto();
    } else {
      if (!await confirmarBorrado(`Borrar «${datos.guion?.titulo || datos.encargo?.titulo || slug}»`, `Se borra el proyecto entero: relato, guion, música, voces y todos los estilos con sus imágenes y vídeos.${await loQueOcupa()}`, slug)) return;
      const r = await api("DELETE", `/api/proyectos/${encodeURIComponent(slug)}?confirmar=${encodeURIComponent(slug)}`);
      guardarEstilo(slug, "");
      datos = null;
      avisar(`Proyecto ${slug} borrado (${megasGb(r.bytes)} liberados).`);
      location.hash = "#/";
    }
  } catch (e) {
    avisar(e.message, true);
  }
});

function pintarStoryboard(c) {
  const slug = datos.slug;
  const sb = planosDe().map((p) => {
    const kf = elegidaDe(`kf/${p.id}`), acab = elegidaDe(`acab/${p.id}`), vid = acab || elegidaDe(`vid/${p.id}`), nar = elegidaDe(`nar/${p.id}`);
    const media = (t, clave, etiqueta) => t
      ? `<div class="sb-media" data-ver="${esc(clave)}|${t.id}"><img loading="lazy" src="${urlMini(slug, t.archivo, 360)}">${t.archivo.tipo === "video" ? '<span class="play">▶</span>' : ""}<span class="sb-et">${etiqueta}</span></div>`
      : `<div class="sb-falta">${faltaHTML(clave.startsWith("kf/") ? "keyframes" : "video", p.id, clave, true)}<span class="sb-et">sin ${etiqueta}</span></div>`;
    return `<div class="plano-sb">
      <div class="medios">${media(kf, `kf/${p.id}`, "fotograma")}${media(vid, acab ? `acab/${p.id}` : `vid/${p.id}`, acab ? "clip acabado" : "clip")}</div>
      <div class="texto">
        <div class="fila entre"><b>${esc(p.id)}</b><span class="suave pequeño">⏱ ${esc(p.duracion_s)} s · ${esc(p.encuadre || "")}</span></div>
        <p class="suave">${esc(p.accion || "")}</p>
        ${p.narracion ? `<p class="cita">“${esc(p.narracion)}”</p>` : ""}
        ${nar ? `<audio controls preload="none" src="${urlArchivo(slug, nar.archivo)}"></audio>` : ""}
      </div></div>`;
  }).join("");
  c.innerHTML = `<p class="suave">Cómo va quedando el corto, plano a plano: el fotograma clave elegido, el clip elegido (el acabado si existe)
      y la narración. Pulsa una imagen para verla en grande.</p>
    <div class="storyboard">${sb}</div>`;
}

/* vídeos ya montados de todas las variantes: lo primero que apetece ver al entrar en un proyecto */
const RANGO_VIDEO = { final: 0, estandar: 1, borrador: 2, video: 3 };

function tipoVideo(f) {
  const partes = f.nombre.slice(f.base.length).replace(/\.[^.]+$/, "").split("_").filter(Boolean);
  let [fmt, mod] = partes;
  if (!fmt || NOMBRE_MODELO_VIDEO[fmt]) { mod = fmt; fmt = "final"; }   // <base>.mp4 o <base>_<modelo>.mp4: montaje final
  const t = { final: ["🖥️", "Montaje final", "1080p · 24 fps"], estandar: ["📺", "Estándar", "24 fps"], borrador: ["✏️", "Borrador", "480p"],
    video: ["🧪", "Animatic con vídeo", "480p"] }[fmt] || ["🎬", fmt, ""];
  // los borradores antiguos sin modelo en el nombre son de Wan; «Montar» puede mezclar modelos y no lo lleva
  const id = ["borrador", "estandar"].includes(fmt) ? mod || "wan22" : fmt === "final" ? mod : null;
  const modelo = id ? NOMBRE_MODELO_VIDEO[id] || id : null;
  return { fmt, icono: t[0], nombre: t[1], calidad: t[2], modelo };
}

function pintarVideos(c) {
  const slug = datos.slug, vids = datos.videos || [];
  if (!vids.length) {
    c.innerHTML = `<div class="vacio-grande"><div class="vg-ic">${icono("video")}</div><p>Aún no hay ningún vídeo montado.</p>
      <p class="suave pequeño">Lánzalo con <a href="#/p/${encodeURIComponent(slug)}/corto">${icono("corto")} Corto automático</a> o desde
      <a href="#/p/${encodeURIComponent(slug)}/montaje">${icono("montaje")} Montaje</a>.</p></div>`;
    return;
  }
  const varias = new Set(vids.map((v) => v.estilo)).size > 1;
  const grupos = [...new Set(vids.map((v) => v.estilo))].map((e) => {
    const lista = vids.filter((v) => v.estilo === e).map((f) => ({ f, t: tipoVideo(f) }))
      .sort((a, b) => (RANGO_VIDEO[a.t.fmt] ?? 9) - (RANGO_VIDEO[b.t.fmt] ?? 9) || b.f.mtime - a.f.mtime);
    const fichas = lista.map(({ f, t }) => `<div class="vid-ficha f-${esc(t.fmt)}">
        ${cajaVideo(f, t.modelo)}
        <div class="vf-pie"><div class="vf-tit"><span class="vf-ic">${t.icono}</span><b>${esc(t.nombre)}</b></div>
          <div class="fila entre"><span class="suave pequeño">${esc(t.calidad)}${t.calidad ? " · " : ""}${megas(f.bytes)} · ${esc(hace(f.mtime))}</span>
            <span class="salida-acc">${f.srt ? `<a class="mini bajar" href="${urlArchivo(slug, { ruta: f.srt, v: f.v })}" download title="Subtítulos (.srt)">💬 .srt</a>` : ""}
            <a class="mini bajar" href="${urlArchivo(slug, f)}" download="${esc(f.nombre)}" title="Descargar (${megas(f.bytes)})">⬇️</a></span></div>
        </div></div>`).join("");
    return `${varias ? `<h3 class="vid-estilo">🎨 ${esc(lista[0].f.estilo_nombre)}</h3>` : ""}<div class="vid-rejilla">${fichas}</div>`;
  }).join("");
  c.innerHTML = `<p class="suave">Los cortos ya montados${varias ? " de todas las variantes de estilo" : ""}, del mejor al más rápido.
    Para montar otros o borrarlos, ve a ${icono("montaje")} <a href="#/p/${encodeURIComponent(slug)}/montaje">Montaje</a>.</p>${grupos}`;
}

// ------------------------------------------------------------- formularios
const TOMAS_DEF = () => ({ referencias: CFG.tomas.keyframe, vistas: 1, keyframes: CFG.tomas.keyframe, keyframes_fin: CFG.tomas.keyframe, musica: 1,
  voz_diseno: CFG.voz.candidatas, video: CFG.tomas.video });

function hablantesDe() {
  const g = datos.guion, ids = new Set(planosDe().filter((p) => p.dialogo).map((p) => p.dialogo.personaje));
  return [["narrador", "Narrador"], ...g.personajes.filter((p) => ids.has(p.id)).map((p) => [p.id, p.nombre])];
}

/* «?» con la explicación al pasar el ratón o al enfocarlo; y una fila de formulario: nombre a la izquierda, control a la derecha */
const ay = (texto) => (texto ? `<span class="ay" tabindex="0" role="note" aria-label="${esc(texto)}" data-ay="${esc(texto)}">?</span>` : "");
/* «i» de los modelos: su ficha, con lo que tarda y lo que ocupa a la vista */
const cifra = (txt) => { const m = /^((?:≈|<)?\s?[\d.,]+(?:-[\d.,]+)?\s?(?:s|min|GB|MB))\s*(.*)$/.exec(txt || ""); return m ? [m[1], m[2].replace(/^\((.*)\)$/, "$1")] : [txt, ""]; };
function ayModelo(ms) {
  if (!ms.length) return "";
  const dato = (ic, txt, que) => { const [n, resto] = cifra(txt); return txt && txt !== "—" ? `<span class="mf-dato">${icono(ic)}<span><b>${esc(n)}</b><small>${esc([que, resto].filter(Boolean).join(" "))}</small></span></span>` : ""; };
  const nombre = (m) => /^([^(·]+?)\s*(?:\((.*)\)|· \S+ (.*))?$/.exec(m.n) || [m.n, m.n];
  return `<span class="ay mf-i" tabindex="0" role="note" aria-label="${esc(ms.map((m) => `${m.n}: ${m.uso} ${m.t}. Ocupa ${m.tam}`).join("\n"))}">i<span class="mf" popover="manual" aria-hidden="true">${ms.map((m) => {
    const [, n, sub, sub2] = nombre(m);
    return `<span class="mf-mod"><span class="mf-cab"><b>${esc(n)}</b>${ms.length > 1 && m.def ? "<em>por defecto</em>" : ""}</span><small>${esc([sub || sub2, m.de].filter(Boolean).join(" · "))}</small>
      <span class="mf-uso">${esc(m.uso)}</span><span class="mf-datos">${dato("trabajos", m.t, "")}${dato("disco", m.tam, "ocupa")}</span></span>`;
  }).join("")}</span></span>`;
}
/* la ficha se abre en la capa superior del navegador (popover): ningún marco ni tira con desplazamiento la recorta.
   Se coloca junto a la «i», debajo o encima según quepa, y siempre dentro de la pantalla */
function abrirFicha(i) {
  const f = i.querySelector(".mf");
  if (!f || f.matches(":popover-open")) return;
  f.showPopover();
  const y = i.getBoundingClientRect(), ancho = f.offsetWidth, alto = f.offsetHeight, W = document.documentElement.clientWidth;
  const abajo = innerHeight - y.bottom - 17, arriba = y.top - 17;
  const top = alto <= abajo || abajo >= arriba ? y.bottom + 9 : y.top - 9 - alto;
  f.style.left = `${Math.max(10, Math.min(y.left - 10, W - 10 - ancho))}px`;
  f.style.top = `${Math.max(8, Math.min(top, innerHeight - 8 - alto))}px`;
}
const cerrarFichas = (menos) => document.querySelectorAll(".mf:popover-open").forEach((f) => { if (f.parentElement !== menos) f.hidePopover(); });
for (const ev of ["mouseover", "focusin"]) document.addEventListener(ev, (e) => {
  const i = e.target.closest?.(".mf-i");
  cerrarFichas(i);
  if (i) abrirFicha(i);
});
document.addEventListener("focusout", () => cerrarFichas());
document.addEventListener("scroll", () => cerrarFichas(), { capture: true, passive: true });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarFichas(); });
const filaCampo = (nombre, control, ayuda = "", cls = "") => `<div class="fo-fila ${cls}"><span class="fo-et">${nombre}${ay(ayuda)}</span><div class="fo-ctl">${control}</div></div>`;

function campoHTML(c, paso) {
  const sel = (name, ops, def, etq) => `<select name="${name}" aria-label="${esc(etq)}">${ops.map(([v, t]) => `<option value="${esc(v)}" ${v === def ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  const num = (name, def, max, etq) => `<input name="${name}" type="number" min="1" max="${max}" placeholder="${def}" aria-label="${esc(etq)}">`;
  const casilla = (name, txt) => `<label class="check"><input type="checkbox" name="${name}"> ${txt}</label>`;
  switch (c) {
    case "modelos": return modelosCampo(paso?.etapa === "corto" ? "video" : paso?.etapa, paso?.etapa === "corto" ? "Modelo de vídeo" : "Modelo");
    case "formato_corto": return filaCampo("Calidad", sel("formato_corto", [["borrador", "Borrador · rápido"], ["estandar", "Estándar · 24 fps"], ["final", "Final · 24 fps y 1080p"]], "borrador", "Calidad"),
      `Todo se genera en borrador; estándar y final añaden el acabado (escalador del estilo: ${datos.estilo?.escalador || CFG.escalador}) y tardan bastante más.`);
    case "tomas_imagen": return filaCampo("Versiones de imagen", num("tomas_imagen", 1, 4, "Versiones por imagen"), "De cada referencia y fotograma. Las vistas, la música y las voces van de una en una. Vacío = 1.");
    case "tomas_video": return filaCampo("Versiones de vídeo", num("tomas_video", CFG.tomas.video, 4, "Versiones de vídeo por plano"), `Por plano. Se monta la primera; las demás quedan para elegir luego en Vídeo. Vacío = ${CFG.tomas.video}.`);
    case "calidad_montaje": {
      const NIVEL = { final: [3, "La mejor"], estandar: [2, "Intermedia"], borrador: [1, "Básica"] };
      const fs = Object.keys(CFG.formatos).sort((x, y) => (NIVEL[y]?.[0] || 0) - (NIVEL[x]?.[0] || 0));
      return filaCampo("Calidad", `<div class="cajas" role="radiogroup" aria-label="Calidad">${fs.map((f) => { const [n, t] = NIVEL[f] || [0, ""], [, cal, txt] = FORMATOS_AYUDA[f] || [];
        return `<label class="caja"><input type="radio" name="formato" value="${esc(f)}" ${f === CFG.formato_mejora ? "checked" : ""}><span><b>${f === "estandar" ? "Estándar" : esc(f[0].toUpperCase() + f.slice(1))}</b>
          <span class="nivel" title="Calidad: ${n} de 3">${[1, 2, 3].map((i) => `<i class="${i <= n ? "si" : ""}"></i>`).join("")}${t}</span><strong>${esc(cal)}</strong><small>${esc(txt)}</small></span></label>`; }).join("")}</div>`);
    }
    case "escalador_montaje": return filaCampo("Escalador", `<div class="cajas cajas-esc" role="radiogroup" aria-label="Escalador">${MODELOS.escalado.map((m) => `<label class="caja"><input type="radio" name="escalador" value="${esc(m.v)}" ${m.v === (datos.estilo?.escalador || CFG.escalador) ? "checked" : ""}>
        <span><b>${esc(m.n.split(" · ")[0])}</b><small>${esc(m.uso)}</small></span></label>`).join("")}</div>`, "Qué clips acabados usar si los hay de los dos. Solo cuenta en calidad final (1080p).");
    case "formato": {
      const fs = Object.keys(CFG.formatos).filter((f) => paso?.etapa !== "acabado" || f !== CFG.formato_por_defecto);
      return filaCampo("Calidad", sel("formato", fs.map((f) => [f, `${f[0].toUpperCase()}${f.slice(1)} · ${FORMATOS_AYUDA[f]?.[1] || ""}`]), CFG.formato_mejora, "Calidad"),
        paso?.etapa === "acabado" ? "Estándar solo añade fluidez (24 fps); final añade fluidez y resolución (1080p)." : "Resolución de salida: usa lo mejor que haya de cada plano (mira la vista previa).");
    }
    case "herramienta": return filaCampo("Herramienta", `<div class="cajas">${MODELOS.montaje.map((m) => { const [, n, sub] = /^([^(]+?)\s*(?:\((.*)\))?$/.exec(m.n) || [m.n, m.n];
      return `<label class="caja"><input type="radio" checked><span><b>${esc(n)}</b>${sub ? `<strong>${esc(sub[0].toUpperCase() + sub.slice(1))}</strong>` : ""}<small>${esc(m.uso)}</small><small>Tarda: ${esc(m.t)}</small></span></label>`; }).join("")}</div>`,
      "El programa que une todas las piezas del corto. Trabaja en este equipo; no hay otro que elegir.");
    case "escalador_corto": return `<div class="solo-final" hidden>${modelosCampo("escalado", "Escalador")}</div>`;
    case "escalador": return filaCampo("Escalador", sel("escalador", [["esrgan", "Real-ESRGAN (rápido, 2D)"], ["seedvr2", "SeedVR2 (textura, lento)"]], datos.estilo?.escalador || CFG.escalador, "Escalador"),
      "Qué clips acabados usar si los hay de los dos. Solo cuenta en calidad final (1080p).");
    case "perfil": return filaCampo("Máquina", maqSel(CFG.perfil_por_defecto), "Dónde se ejecuta. Tiene que estar encendida (menú Servidores).");
    case "sin_subtitulos": return filaCampo("Subtítulos", casilla("sin_subtitulos", "No ponerlos en la imagen"), "Por defecto van grabados en la imagen; el archivo .srt se genera igual.");
    case "sin_video": return filaCampo("Imágenes", casilla("sin_video", "Usar solo los fotogramas"), "Ignora los clips y usa los fotogramas con un zoom lento: útil antes de generar el vídeo.");
    case "subtitulos_quemados": return filaCampo("Subtítulos", casilla("subtitulos_quemados", "Grabarlos en la imagen"), "Además de la pista que se activa en el reproductor.");
    case "etapa_contact": return filaCampo("De qué", sel("etapa_contact", [["referencias", "Referencias"], ["vistas", "Vistas"], ["keyframes", "Fotogramas"], ["keyframes_fin", "Fotogramas finales"], ["video", "Vídeo"]], "keyframes", "Etapa"),
      "Una imagen con todas las versiones de esa etapa.");
  }
  return "";
}
const OPCION = { modelo: "--modelo", formato: "--formato", escalador: "--escalador",
  formato_corto: "--formato", tomas_imagen: "--tomas-imagen", tomas_video: "--tomas-video",
  motor: "--motor", perfil: "--perfil", etapa_contact: "--etapa", modelo_musica: null };

function argvDe(form) {
  const argv = JSON.parse(form.dataset.base);
  for (const [k, v] of new FormData(form).entries()) {
    if (k in OPCION) { if (OPCION[k] && String(v).trim() !== "") argv.push(OPCION[k], String(v).trim()); }
    else if (v === "on") argv.push("--" + k.replace(/_/g, "-"));
  }
  return argv;
}

/* la orden de consola equivalente, para quien la quiera */
const ORDEN = '<details class="orden"><summary>Ver la orden</summary><code></code></details>';
const avisoMaq = '<p class="aviso-maq" hidden></p>';

function formLanzar(titulo, base, campos, boton, paso = null, extra = "") {
  return `<form class="lanzar" data-base='${esc(JSON.stringify(base))}'>
    <div class="lanzar-cab"><div><h3>${esc(titulo)}</h3>${paso?.desc ? `<p>${esc(paso.desc)}</p>` : ""}</div>
      <button ${datos.trabajo ? "disabled title='hay un trabajo en curso en este proyecto'" : ""}>${icono(boton === "Montar" ? "montaje" : "generar")}${esc(boton)}</button></div>${avisoMaq}
    <div class="campos">${campos.map((c) => campoHTML(c, paso)).join("")}</div>${extra}${ORDEN}</form>`;
}

/* etapa de la que sale esta y que aún no está completa */
const ANTES = { vistas: "referencias", keyframes: "referencias", keyframes_fin: "keyframes", voz: "voz_diseno", video: "keyframes", acabado: "video" };
const progresoDe = (etapa) => datos.progreso?.pasos.find((x) => x.etapa === etapa);
function previoDe(etapa) {
  const e = progresoDe(ANTES[etapa]);
  return e?.aplica && e.listos < e.total ? { ...PASO[e.etapa], listos: e.listos, total: e.total } : null;
}

/* ---- generar: los mismos ajustes (versiones, modelo, máquina) en los tres sitios desde donde se lanza una etapa:
   el arranque de una etapa vacía, «Otra versión» en la fila de un elemento y «Generar varios» (salen las casillas y la barra de abajo).
   Salen como la última vez que se usaron (en este navegador). */
const GEN = { modo: false, sel: new Set(), de: "", abierta: null, etapa: "" };   // eligiendo varios · marcados · de qué etapa y variante son · elemento con «Otra versión» abierta
const recordado = () => { try { return JSON.parse(localStorage.getItem("orq.generar")) || {}; } catch { return {}; } };
const bloqueado = () => (datos.trabajo ? "disabled title='hay un trabajo en curso en este proyecto'" : "");
const QUE_SALE = { video: ["clip", "clips"], voz: ["lectura", "lecturas"], voz_diseno: ["voz", "voces"], musica: ["pieza", "piezas"], acabado: ["clip", "clips"] };
const SUJETO = { referencias: ["elemento", "elementos"], vistas: ["personaje", "personajes"], voz_diseno: ["voz", "voces"] };
const cuenta = (n, [uno, varios]) => `${n} ${n === 1 ? uno : varios}`;

/* versiones sin descartar que ya tiene un elemento (las dos vistas de un personaje van juntas: cuenta la que menos tenga) */
function versionesDe(etapa, filtro) {
  const ns = datos.items.filter((i) => i.etapa === etapa && filtroDe(i) === filtro).map(activas);
  return etapa === "vistas" ? (ns.length < 2 ? 0 : Math.min(...ns)) : Math.max(0, ...ns);
}
/* cuántos archivos salen de un elemento por cada versión */
function archivosDe(etapa, filtro) {
  if (etapa === "vistas") return 2;
  if (etapa !== "voz") return 1;
  const p = planosDe().find((x) => x.id === filtro);
  return p ? !!p.narracion + !!p.dialogo : 1;
}

function ajustesHTML(etapa, n, etqVersiones) {
  const p = PASO[etapa], r = recordado(), mio = r[etapa] || {}, ms = MODELOS[etapa === "acabado" ? "escalado" : etapa] || [], elegibles = ms.filter((m) => m.campo);
  const limpio = (m) => (m.campo === "modelo" && NOMBRE_MODELO[m.v] ? esc(NOMBRE_MODELO[m.v]) : esc(m.n.replace(/ · \S+ (interpolar|escalar)$/, "")));
  const ops = (lista, def) => lista.map(([v, t]) => `<option value="${esc(v)}" ${v === def ? "selected" : ""}>${t}</option>`).join("");
  let h = "";
  if (p.campos.includes("tomas")) h += `<div class="aj"><span>${etqVersiones}</span><span class="aj-num"><button type="button" data-mas="-1" aria-label="Una menos">−</button><input name="n" type="number" min="1" max="8" value="${n}" required aria-label="${etqVersiones}"><button type="button" data-mas="1" aria-label="Una más">+</button></span></div>`;
  if (p.campos.includes("formato")) {
    const fs = Object.keys(CFG.formatos).filter((f) => f !== CFG.formato_por_defecto);
    h += `<label class="aj"><span>Calidad</span><select name="formato">${ops(fs.map((f) => [f, `${f === "estandar" ? "Estándar" : f[0].toUpperCase() + f.slice(1)} · ${esc(FORMATOS_AYUDA[f]?.[1] || "")}`]), mio.formato || CFG.formato_mejora)}</select></label>`;
  }
  if (elegibles.length) {
    const campo = elegibles[0].campo, def = mio[campo] ?? (campo === "modelo" ? modeloDefecto(etapa) : campo === "escalador" ? (datos.estilo?.escalador || CFG.escalador) : elegibles[0].v);
    h += `<label class="aj aj-${campo}"><span>${campo === "escalador" ? "Escalador" : "Modelo"}${ayModelo(elegibles)}</span><select name="${campo}">${ops(elegibles.map((m) => [m.v, limpio(m)]), def)}</select></label>`;
  } else if (ms.length) h += `<div class="aj"><span>Modelo</span><span class="aj-fijo">${limpio(ms[0]).replace(/ \(.*\)$/, "")}${ayModelo([ms[0]])}</span></div>`;
  h += `<label class="aj"><span>Máquina</span>${maqSel(CFG.perfiles.includes(r.perfil) ? r.perfil : CFG.perfil_por_defecto)}</label>`;
  return `<div class="ajustes">${h}</div>`;
}

/* orden de un formulario de generar. Sin elementos: la etapa entera. Las versiones que se piden son siempre de más:
   donde la orden cuenta el total (música, voces) se suman a las que ya hay; con modelo a elegir (imágenes, vídeo),
   la orden cuenta las de ese modelo y se piden como tomas nuevas. */
function argvGenerar(f) {
  const etapa = f.dataset.etapa, v = new FormData(f), n = +v.get("n") || 1, conVersiones = PASO[etapa].campos.includes("tomas");
  const quienes = f.dataset.modo === "sel" ? [...GEN.sel] : f.dataset.modo === "uno" ? [f.dataset.filtro] : [];
  const argv = conEstilo(["run", "--proyecto", datos.slug, "--etapa", etapa]), hay = quienes.map((q) => versionesDe(etapa, q)), repite = hay.some((x) => x > 0);
  if (quienes.length && etapa !== "musica") argv.push("--planos", quienes.join(","));
  if (conVersiones) {
    const igual = !v.get("modelo") && hay.every((x) => x === hay[0]);
    argv.push("--tomas", String(igual ? (hay[0] || 0) + n : n));
    if (repite && !igual) argv.push("--nueva-toma");
  } else if (etapa === "voz" && repite) argv.push("--nueva-toma");
  for (const k of ["modelo", "motor", "formato", "escalador", "perfil"]) if (v.get(k) && !(k === "escalador" && v.get("formato") !== "final")) argv.push(OPCION[k], v.get(k));
  return argv;
}

/* al cambiar algo: cuántas cosas van a salir, si la máquina está encendida y la orden equivalente (en el botón) */
function verGenerar(f) {
  const etapa = f.dataset.etapa, n = +f.n?.value || 1, b = f.querySelector("[type=submit]"), m = INFRA.find((x) => x.nombre === f.perfil.value), av = f.querySelector(".aviso-maq");
  {
    const modo = f.dataset.modo, todos = marcables(etapa), quienes = modo === "sel" ? [...GEN.sel] : modo === "uno" ? [f.dataset.filtro] : todos.length ? todos : [""];
    const total = n * quienes.reduce((s, q) => s + archivosDe(etapa, q), 0);
    if (modo === "todo") f.querySelector(".ar-dib").innerHTML = dibujoTodo(etapa, quienes, n);
    const ic = icono(etapa === "acabado" ? "acabado" : "generar");
    b.innerHTML = `${ic}${etapa === "acabado" ? "Mejorar" : "Generar"} ${modo === "todo" && quienes.length > 1 ? "todo: " : ""}${cuenta(total, QUE_SALE[etapa] || ["imagen", "imágenes"])}`;
    if (modo === "sel" && !quienes.length) b.innerHTML = ic + (etapa === "acabado" ? "Mejorar" : "Generar");
  }
  if (!datos.trabajo) b.title = "orq " + argvGenerar(f).join(" ");
  const esc_ = f.querySelector(".aj-escalador");
  if (esc_) esc_.hidden = f.formato?.value !== "final";
  av.hidden = !m || m.estado === "encendida";
  av.innerHTML = av.hidden ? "" : `${esc(m.nombre)} está apagada. <a href="#/servidores">Encenderla</a>`;
}

/* lo que va a salir, dibujado: un montoncito de marcos por elemento, con tantos como versiones */
function dibujoTodo(etapa, quienes, n) {
  const max = 8, forma = FORMA[etapa] || "ancho", capas = Math.min(4, n);
  return quienes.slice(0, max).map((q, i) => `<span class="di-monton ${forma}" style="--n:${capas}">${Array.from({ length: capas }, (_, k) => `<i style="--k:${k}">${k === 0 ? i + 1 : ""}</i>`).join("")}</span>`).join("")
    + (quienes.length > max ? `<span class="di-mas">+${quienes.length - max}</span>` : "");
}

/* cabecera de una etapa: vacía, un botón que lo genera todo; a medias, lo que falta */
function lanzadorEtapa(p, hay, ayuda, ndesc = 0) {
  const e = progresoDe(p.etapa), previo = previoDe(p.etapa), faltan = hay && !previo && seMarca(p.etapa) ? marcablesAqui(p.etapa).filter((q) => !versionesDe(p.etapa, q)) : [];
  const [varios, uno, frase] = ARRANQUE[p.etapa], muchos = marcables(p.etapa).length > 1;
  let cab = "";
  if (previo) {
    cab = `<div class="arranque"><p>Antes hay que completar <b>${esc(previo.nombre)}</b> (${previo.listos} de ${previo.total}).</p>
      <a class="boton" href="#/p/${encodeURIComponent(datos.slug)}/${previo.pestaña}.${previo.etapa}">Ir a ${esc(previo.nombre)}</a></div>`;
  } else if (!hay) {
    cab = `<form class="arranque gen" data-etapa="${p.etapa}" data-modo="todo">
      <div class="ar-txt"><h3>${esc(muchos ? varios : uno)}</h3><p>${esc(frase)}</p></div><div class="ar-dib" aria-hidden="true"></div>
      <div class="ar-acc"><button type="submit" ${bloqueado()}></button>${ajustesHTML(p.etapa, TOMAS_DEF()[p.etapa] || 1, muchos ? "Versiones de cada uno" : "Versiones")}</div>${avisoMaq}
      ${seMarca(p.etapa) ? `<p class="ar-pista">¿Solo algunos? <button type="button" data-elegir-cuales ${bloqueado()}>Elegir cuáles</button></p>` : ""}</form>`;
  } else if (faltan.length && e?.aplica) {
    cab = `<div class="arranque corta"><p>${faltan.length === 1 ? "Falta" : "Faltan"} <b>${faltan.length}</b> de ${marcablesAqui(p.etapa).length}.</p><button type="button" data-marcar-faltan="${esc(faltan.join(","))}" data-etapa="${p.etapa}" ${bloqueado()}>${icono("generar")}Generar lo que falta</button></div>`;
  }
  // la segunda etapa de la pestaña (vistas, fotogramas finales): lo que le falta, si la primera ya está
  const seg = JUNTAS[p.pestaña], quedan = !cab && seg && seMarca(seg) ? marcablesAqui(seg).filter((q) => !versionesDe(seg, q)) : [];
  if (quedan.length) cab = `<div class="arranque corta"><p>${seg === "vistas" ? `Faltan las vistas de <b>${quedan.length}</b> ${quedan.length === 1 ? "personaje" : "personajes"}.` : `${quedan.length === 1 ? "Falta" : "Faltan"} <b>${quedan.length}</b> ${quedan.length === 1 ? "fotograma final" : "fotogramas finales"}.`}</p>
      <button type="button" data-marcar-faltan="${esc(quedan.join(","))}" data-etapa="${seg}" ${bloqueado()}>${icono("generar")}Generar lo que falta</button></div>`;
  const mandos = seMarca(p.etapa) || ndesc ? `<div class="mandos">
    ${ndesc && !GEN.modo ? `<button type="button" class="conmutador menor" role="switch" aria-checked="${!!prefs.descartadas}" data-ver-desc title="Enseñar también las versiones que has descartado">Ver descartadas <small>${ndesc}</small><i aria-hidden="true"></i></button>` : ""}
    ${seMarca(p.etapa) ? `<button type="button" class="conmutador" role="switch" aria-checked="${GEN.modo}" data-modo-varios ${bloqueado()}>Generar varios<i aria-hidden="true"></i></button>` : ""}</div>` : "";
  return `${cab ? `<div class="etapa-cab">${cab}</div>` : ""}${mandos}<div class="herr">${ayuda}</div>`;
}

/* elementos de una etapa que se pueden pedir por separado */
function marcables(etapa) {
  const g = datos.guion, planos = planosDe();
  if (etapa === "referencias") return [...g.personajes, ...g.localizaciones].map((x) => x.id);
  if (etapa === "vistas") return g.personajes.filter((x) => x.tipo !== "objeto").map((x) => x.id);
  if (etapa === "voz_diseno") return g.con_voz === false ? [] : hablantesDe().map(([id]) => id);
  if (etapa === "musica") return [];
  return planos.filter((p) => ({ keyframes_fin: conFin(p), voz: g.con_voz !== false && (p.narracion || p.dialogo), keyframes: true }[etapa] ?? p.modo_video !== "estatico")).map((p) => p.id);
}
/* los de la parte que se está viendo (en Referencias, personajes o localizaciones) */
const marcablesAqui = (etapa) => { const g = grupoRef(); return marcables(etapa).filter((id) => !g || datos.guion[g].some((x) => x.id === id)); };
const seMarca = (etapa) => { const previo = previoDe(etapa); return !(previo && !previo.listos) && marcablesAqui(etapa).length > 1; };
const casillaSel = (etapa, filtro, nombre) => (GEN.modo && GEN.etapa === etapa && seMarca(etapa) && marcables(etapa).includes(filtro) ? `<input type="checkbox" class="sel" data-sel="${esc(filtro)}" aria-label="Marcar ${esc(nombre || filtro)}" ${GEN.sel.has(filtro) ? "checked" : ""} ${bloqueado()}>` : "");
/* en la cabecera de una escena o grupo: marca todo lo suyo */
const casillaGrupo = (etapa, todos) => {
  const ids = GEN.modo && seMarca(GEN.etapa) ? marcables(GEN.etapa).filter((i) => todos.includes(i)) : [];
  return ids.length > 1 ? `<label class="sel-todo"><input type="checkbox" class="sel" data-sel-grupo="${esc(ids.join(","))}" ${bloqueado()}>Marcar todo</label>` : "";
};

/* en las pestañas con dos etapas, cuál de las dos se genera */
function queGenerarHTML(etapa) {
  const otra = JUNTAS[vista.pestaña], ops = otra ? [PASOS.find((p) => p.pestaña === vista.pestaña).etapa, otra].filter(seMarca) : [];
  return ops.length > 1 ? `<label class="aj"><span>Qué</span><select data-gen-etapa>${ops.map((e) => `<option value="${e}" ${e === etapa ? "selected" : ""}>${esc(PASO[e].nombre)}</option>`).join("")}</select></label>` : "";
}

/* barra de «Generar varios»: abajo, siempre a la vista mientras se elige */
const barraGenHTML = (etapa) => (GEN.modo && seMarca(etapa) ? `<form class="barra-gen gen" data-etapa="${etapa}" data-modo="sel" aria-label="Generar varios">
    <div class="bg-que"><b></b></div>${queGenerarHTML(etapa)}${ajustesHTML(etapa, 1, "Versiones de cada uno")}
    <button type="submit" class="pral" ${bloqueado()}>Generar</button>${avisoMaq}</form>` : "");

function pintarSel() {
  const barra = $("#contenido .barra-gen");
  if (!barra) return;
  document.querySelectorAll("#contenido [data-sel]").forEach((x) => { x.checked = GEN.sel.has(x.dataset.sel); });
  document.querySelectorAll("#contenido [data-sel-grupo]").forEach((x) => {
    const ids = x.dataset.selGrupo.split(","), n = ids.filter((i) => GEN.sel.has(i)).length;
    x.checked = n === ids.length;
    x.indeterminate = n > 0 && n < ids.length;
  });
  barra.querySelector(".bg-que b").textContent = GEN.sel.size ? cuenta(GEN.sel.size, SUJETO[barra.dataset.etapa] || ["plano", "planos"]) : "Marca los que quieras";
  verGenerar(barra);
  barra.querySelector("[type=submit]").disabled = !GEN.sel.size;
}

/* entrar o salir de «Generar varios»: salen las casillas y la barra, y se esconde lo que es de un solo elemento */
function modoVarios(si, marcados = [], etapa = "") {
  Object.assign(GEN, { modo: si, sel: new Set(marcados), abierta: null, etapa });
  if (si && grupoRef()) prefs.ref[vista.sub] = marcados.length === 1 ? marcados[0] : "";
  if (marcados.length) {  // que lo marcado se vea: si es todo de una escena, esa; si no, la película entera
    const de = (datos.guion?.escenas || []).filter((e) => e.planos.some((p) => marcados.includes(p.id)));
    prefs.escena = de.length === 1 ? de[0].id : "";
  }
  const y = scrollY;
  pintarEtapas($("#contenido"));
  scrollTo(0, y);
  $("#contenido [data-modo-varios]")?.focus({ preventScroll: true });
}
/* eligiendo, toda la fila marca (también la imagen, que si no se abriría en grande) */
document.addEventListener("click", (ev) => {
  const fila = GEN.modo && ev.target.closest?.("#contenido .item");
  if (!fila || ev.target.closest("label, button, a, audio, input")) return;
  const x = fila.querySelector("[data-sel]");
  if (x) { ev.stopPropagation(); x.click(); }
}, true);

document.addEventListener("change", (ev) => {
  const x = ev.target;
  if ("genEtapa" in (x.dataset || {})) return modoVarios(true, [], x.value);
  if (x.dataset?.sel) GEN.sel[x.checked ? "add" : "delete"](x.dataset.sel);
  else if (x.dataset?.selGrupo) x.dataset.selGrupo.split(",").forEach((i) => GEN.sel[x.checked ? "add" : "delete"](i));
  else { const f = x.closest?.("form.gen"); if (f) verGenerar(f); return; }
  // en el orden del guion, no en el que se han marcado
  const orden = marcables($("#contenido .barra-gen").dataset.etapa);
  GEN.sel = new Set(orden.filter((i) => GEN.sel.has(i)));
  pintarSel();
});
document.addEventListener("input", (ev) => { const f = ev.target.closest?.("form.gen"); if (f) verGenerar(f); });
document.addEventListener("click", (ev) => {
  const mas = ev.target.closest("[data-mas]"), faltan = ev.target.closest("[data-marcar-faltan]"), otra = ev.target.closest("[data-otra]");
  if (mas) {
    const f = mas.closest("form");
    f.n.value = Math.min(8, Math.max(1, (+f.n.value || 1) + +mas.dataset.mas));
    verGenerar(f);
  } else if (faltan) modoVarios(true, faltan.dataset.marcarFaltan.split(","), faltan.dataset.etapa);
  else if (ev.target.closest("[data-modo-varios]")) modoVarios(!GEN.modo);
  else if (ev.target.closest("[data-elegir-cuales]")) modoVarios(true);
  else if (otra || ev.target.closest("[data-cerrar-otra]")) abrirOtra(otra?.dataset.otra || null);
});
document.addEventListener("keydown", (ev) => { if (ev.key !== "Escape" || document.querySelector("dialog[open]")) return;
  if (GEN.abierta && ev.target.closest(".otra-form")) abrirOtra(null);
  else if (GEN.modo && $("#contenido .barra-gen")) modoVarios(false);
});
document.addEventListener("submit", async (ev) => {
  const f = ev.target.closest("form.gen");
  if (!f) return;
  ev.preventDefault();
  const m = INFRA.find((x) => x.nombre === f.perfil.value);
  if (m && m.estado !== "encendida") return avisar(`${m.nombre} está apagada: enciéndela en Servidores o elige otra máquina.`, true);
  if (f.dataset.modo === "sel" && !GEN.sel.size) return;  // sin nada marcado la orden sería la etapa entera
  const etapa = f.dataset.etapa, r = recordado(), argv = argvGenerar(f), b = f.querySelector("[type=submit]");
  r.perfil = f.perfil.value;
  r[etapa] = Object.fromEntries(["modelo", "motor", "formato", "escalador"].filter((k) => f[k]).map((k) => [k, f[k].value]));
  localStorage.setItem("orq.generar", JSON.stringify(r));
  b.disabled = true;
  const antes = { modo: GEN.modo, sel: GEN.sel, abierta: GEN.abierta };
  Object.assign(GEN, { modo: false, sel: new Set(), abierta: null });
  if (!(await lanzar(argv))) { Object.assign(GEN, antes); b.disabled = false; }  // no se ha podido lanzar: todo como estaba
});

/* «Otra versión»: la casilla se abre en el sitio con sus ajustes */
function abrirOtra(cual) {
  const vieja = GEN.abierta;
  GEN.abierta = cual;
  for (const x of [vieja, cual]) {
    const el = x && document.querySelector(`#contenido [data-hueco="${CSS.escape(x)}"]`);
    if (el) el.innerHTML = huecoOtra(...x.split("|"), el.dataset.clave);
  }
  const f = $("#contenido .otra-form");
  if (cual && f) { verGenerar(f); f.querySelector("[type=submit]").focus(); }
  else if (vieja) document.querySelector(`#contenido [data-otra="${CSS.escape(vieja)}"]`)?.focus();
}

/* ¿el trabajo en curso está generando este elemento? */
function generandose(etapa, filtro) {
  const t = datos.trabajo;
  if (!t || (/ --etapa (\S+)/.exec(t.orden)?.[1] || t.etapa) !== etapa || (t.estilo && t.estilo !== datos.estilo?.id)) return false;
  const pl = / --planos (\S+)/.exec(t.orden)?.[1].split(",");
  return !pl || pl.includes(filtro) || pl.some((x) => filtro.startsWith(x + "_"));
}

/* ---- lo que falta: un marco con la forma de lo que saldrá y lo que ya se sabe de ello (lugar, fotograma de partida, frase) */
const FORMA = { referencias: "ancho", vistas: "alto", musica: "sonido", voz_diseno: "sonido", voz: "sonido" };
const ONDA = `<svg class="fa-onda" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true"><path d="${[6, 12, 22, 14, 30, 18, 9, 24, 34, 20, 12, 28, 16, 8, 20, 32, 24, 12, 18, 26, 10, 16, 8, 5].map((h, i) => `M${8 + i * 8} ${20 - h / 2}v${h}`).join("")}"/></svg>`;
function faltaHTML(etapa, filtro, clave, corto = false) {
  const p = planosDe().find((x) => x.id === filtro), g = datos.guion, foto = (c) => { const t = elegidaDe(c); return t ? `<img src="${urlMini(datos.slug, t.archivo, 480)}" alt="">` : ""; };
  const marco = (forma, fondo, ic, txt) => `<div class="fa-marco ${forma} ${fondo ? "con-fondo" : ""}">${fondo}<span class="fa-txt">${icono(ic)}${txt ? `<b>${esc(txt)}</b>` : ""}</span></div>`;
  switch (etapa) {
    case "referencias": return clave.startsWith("loc/") ? marco("ancho", "", "fotogramas", "") : marco("alto", "", "referencias", "");
    case "vistas": return marco("alto", foto(`ref/${filtro}/frente`), "referencias", "");
    case "keyframes": return marco("ancho", foto(`loc/${p?.escena.localizacion}`), "fotogramas", corto ? "" : p?.encuadre);
    case "keyframes_fin": return marco("ancho", foto(`kf/${filtro}`), "fotogramas", corto ? "" : "Así empieza");
    case "video": return marco("ancho", foto(`kf/${filtro}`), "video", corto ? "" : p && `${p.duracion_s} s · ${p.camara || "cámara fija"}`);
    case "acabado": return marco("ancho", foto(`vid/${filtro}`), "acabado", "");
    case "voz": { const d = clave.startsWith("dlg/") ? p?.dialogo?.texto : p?.narracion; return `<div class="fa-marco sonido">${d ? `<p class="cita">“${esc(d)}”</p>` : ""}${ONDA}</div>`; }
    case "musica": case "voz_diseno": return `<div class="fa-marco sonido">${ONDA}</div>`;
  }
  return "";
}

/* final de la fila de un elemento: si aún no tiene nada, su hueco con «Generar»; si ya tiene, «Otra versión» */
function otraHTML(etapa, filtro, clave = "", cls = "") {
  return `<div class="hueco-otra ${cls}" data-hueco="${esc(etapa)}|${esc(filtro)}" data-clave="${esc(clave)}">${huecoOtra(etapa, filtro, clave)}</div>`;
}
function huecoOtra(etapa, filtro, clave = "") {
  const id = `${etapa}|${filtro}`, it = clave && itemDe(clave), n = clave ? (it ? activas(it) : 0) : versionesDe(etapa, filtro);
  const previo = previoDe(etapa), puede = !(previo && !previo.listos), haciendo = generandose(etapa, filtro);
  if (GEN.abierta === id && !datos.trabajo) return `<form class="otra-form gen" data-etapa="${esc(etapa)}" data-modo="uno" data-filtro="${esc(filtro)}">
    <div class="of-cab"><b>${etapa === "acabado" ? "Mejorar clip" : n ? (etapa === "voz" ? "Otra lectura" : "Otra versión") : "Generar"}</b><button type="button" data-cerrar-otra aria-label="Cerrar">×</button></div>
    ${ajustesHTML(etapa, 1, "Cuántas")}<button type="submit" class="pral">Generar</button>${avisoMaq}</form>`;
  if (clave && !n) {
    // si la etapa está vacía y solo tiene esto, ya se lanza desde arriba; las vistas, desde el nombre del personaje
    const boton = puede && !GEN.modo && etapa !== "vistas" && (marcables(etapa).length > 1 || etapa === "keyframes_fin" || datos.items.some((i) => i.etapa === etapa));
    return `<div class="falta ${haciendo ? "haciendo" : ""}">${faltaHTML(etapa, filtro, clave)}<div class="fa-pie"><span ${haciendo ? 'role="status"' : ""}>${haciendo ? "Generando…" : etapa === "acabado" ? "Sin mejorar" : "Sin generar"}</span>
      ${boton && !haciendo ? `<button type="button" class="mini" data-otra="${esc(id)}" ${bloqueado()}>${icono(etapa === "acabado" ? "acabado" : "generar")}${etapa === "acabado" ? "Mejorar" : "Generar"}</button>` : ""}</div></div>`;
  }
  if (haciendo) return '<span class="otra generando" role="status">Generando…</span>';
  if (!puede || GEN.modo) return "";
  return `<button type="button" class="otra" data-otra="${esc(id)}" ${bloqueado()}><span aria-hidden="true">＋</span>${n ? (etapa === "voz" ? "Otra lectura" : "Otra versión") : "Generar"}</button>`;
}
const activas = (it) => it.tomas.filter((t) => t.estado !== "descartada").length;
const filtroDe = (it) => (it.etapa === "musica" ? "" : it.clave.split("/")[1]);

function activarForms(c) {
  c.querySelectorAll("form.lanzar").forEach((f) => {
    const ver = () => {
      f.querySelector(".orden code").textContent = "orq " + argvDe(f).join(" ");
      const av = f.querySelector(".aviso-maq");
      if (av && f.perfil) {
        const m = INFRA.find((x) => x.nombre === f.perfil.value);
        av.hidden = !m || m.estado === "encendida";
        av.innerHTML = av.hidden ? "" : `${esc(m.nombre)} está apagada. <a href="#/servidores">Encenderla en Servidores</a>`;
      }
    };
    f.addEventListener("input", ver);
    f.addEventListener("change", ver);
    f.addEventListener("submit", (ev) => { ev.preventDefault(); lanzar(argvDe(f)); });
    ver();
  });
}

/* modelos de una etapa: los que se pueden elegir, como opciones; los fijos, solo su nombre. La ficha técnica, en el «?» */
function modelosCampo(etapa, titulo = "Modelo") {
  const ms = MODELOS[etapa] || [], elegibles = ms.filter((m) => m.campo), fijos = ms.filter((m) => !m.campo);
  if (!ms.length) return "";
  const def = elegibles[0]?.campo === "modelo" ? modeloDefecto(etapa) : elegibles[0]?.campo === "escalador" ? (datos.estilo?.escalador || CFG.escalador) : "";
  const nombre = (m) => esc(m.n.replace(/ · \S+ (interpolar|escalar)$/, " · $1"));
  return filaCampo(titulo, `<div class="mo-lista">${elegibles.map((m) => `<label class="mo-op"><input type="radio" name="${m.campo}" value="${esc(m.v)}" ${m.v === def ? "checked" : ""}>
      <span><b>${nombre(m)}</b>${ayModelo([m])}<small>${esc(m.t)}</small></span></label>`).join("")}
    ${fijos.map((m) => `<span class="mo-fijo">${elegibles.length ? "Además: " : ""}${nombre(m)}${ayModelo([m])}</span>`).join("")}</div>`);
}

// ----------------------------------------------------------- pestañas de etapa
/* una subpestaña por paso (Referencias › Vistas, Música y voz › Narración…): se pinta solo el paso elegido */
function pintarEtapas(c) {
  const pasos = PASOS.filter((p) => p.pestaña === vista.pestaña && p.campos);
  const etapas = pasos.map((p) => p.etapa);
  const junta = JUNTAS[vista.pestaña], p = junta ? pasos[0] : pasos.find((x) => x.etapa === vista.sub) || pasos[0], grupo = grupoRef(), de = `${datos.slug}|${datos.estilo?.id}|${p.etapa}|${grupo}`;
  if (GEN.de !== de) Object.assign(GEN, { de, modo: false, sel: new Set(), abierta: null, etapa: "" });  // lo marcado es de esta etapa y esta variante
  if (!GEN.modo || !GEN.etapa) GEN.etapa = p.etapa;
  const items = datos.items.filter((i) => etapas.includes(i.etapa) && (!grupo || i.clave.startsWith(GRUPO_REF[grupo][2])));
  const usados = new Set();
  const resultados = Object.fromEntries((junta ? [p] : pasos).map((x) => [x.etapa, resultadosHTML(x.etapa, items.filter((i) => junta || i.etapa === x.etapa), usados)]));
  const its = items.filter((i) => i.etapa === p.etapa);
  const ndesc = (junta ? items : its).reduce((n, i) => n + i.tomas.filter(descartadaVisible).length, 0);
  let cuerpo;
  if (p.opcional && !datos.esperados?.[p.etapa] && !its.length) {
    cuerpo = `<section class="banda info pequeño"><b>${esc(p.nombre)}</b>: ningún plano del guion lo usa. Para que un plano
      acabe en una imagen concreta, ponle <code>"modo_video": "flf2v"</code> y describe el final en <code>"prompt_fotograma_fin"</code>
      (pestaña Guion).</section>`;
  } else {
    const resto = items.filter((i) => !usados.has(i.clave)).map((i) => [i, esc(i.clave)]);
    cuerpo = `<section class="paso-bloque ${GEN.modo ? "eligiendo" : ""}">${lanzadorEtapa(p, datos.items.some((i) => i.etapa === p.etapa), ayudaHTML(INTRO[vista.pestaña] + (p.etapa === "acabado" ? tablaCalidades() : "")), ndesc)}
      <div class="resultados ${its.length ? "" : "vacios"}">${selectorEscenas(p.etapa)}${selectorRef()}${resultados[p.etapa]}
      ${resto.length && (junta || p === pasos[pasos.length - 1]) ? bloque("Otros", "", resto) : ""}${siguienteEscena(p.etapa)}${siguienteRef()}</div>${barraGenHTML(GEN.etapa)}</section>`;
  }
  c.innerHTML = cuerpo;
  c.querySelectorAll("form.gen:not(.barra-gen)").forEach(verGenerar);
  pintarSel();
  $("#contenido [data-ver-desc]")?.addEventListener("click", () => {
    prefs.descartadas = !prefs.descartadas;
    const y = scrollY;
    pintarEtapas(c);
    scrollTo(0, y);
    $("#contenido [data-ver-desc]")?.focus({ preventScroll: true });
  });
}

/* las tres calidades, dentro de «Cómo funciona» de Acabado. Los clips se generan siempre en el formato por defecto;
   tiempos por clip de unos 8 s, los mismos con los que calcula el corto automático (orq/corto.py) */
const CALIDADES = {
  borrador: ["Borrador", "ninguno", "Ver pronto el corto entero"],
  estandar: ["Estándar", "≈10 s", "Movimiento fluido sin esperar mucho"],
  final: ["Final", "de 2,5 a 4 min", "La versión para enseñar"],
};
function tablaCalidades() {
  const tam = (x) => x.join(" × "), gen = CFG.formatos[CFG.formato_por_defecto], dato = (a, b, si) => `<td><b class="${si ? "si" : ""}">${a}</b><small>${b}</small></td>`;
  const filas = Object.entries(CFG.formatos).map(([id, f], i) => { const [nombre, tiempo, para] = CALIDADES[id] || [id, "", ""];
    return `<tr><th scope="row"><b>${esc(nombre)}</b><span class="nivel" title="Calidad: ${i + 1} de 3">${[0, 1, 2].map((k) => `<i class="${k <= i ? "si" : ""}"></i>`).join("")}</span></th>
      ${f.interpolar ? dato("24 fps", "interpolado", true) : dato("16 fps", "sin interpolar")}${f.escalar_a ? dato(`${f.escalar_a[1]}p`, "escalado", true) : dato(`${gen.video[1]}p`, "sin escalar")}
      ${dato(tam(f.escalar_a || f.video), f.interpolar && !f.escalar_a ? "ampliado, sin más detalle" : "24 fps")}${dato(tiempo, f.interpolar || f.escalar_a ? "por clip" : "")}<td>${para}</td></tr>`; }).join("");
  return `<div class="calidades"><table><thead><tr><th>Calidad</th><th>${icono("corto")}Movimiento</th><th>${icono("buscar")}Nitidez</th><th>${icono("pantalla")}Corto montado</th><th>${icono("trabajos")}Tiempo extra</th><th>${icono("hecho")}Para qué</th></tr></thead><tbody>${filas}</tbody></table>
    <p>Son los datos de los clips de Wan 2.2. Los de LTX-2.5 ya se generan a 24 fps y no necesitan interpolarse. Al montar, el corto sale siempre a 24 fps.</p></div>`;
}

/* resultados de una etapa: por personaje, por escena (tira de película), etc.; marca en `usados` lo que pinta */
function resultadosHTML(etapa, items, usados) {
  // los elementos que pide el guion y aún no tienen nada salen vacíos, con su botón para generarlos
  const coger = (clave, debe = true, et = etapa) => {
    const it = items.find((i) => i.clave === clave);
    if (it) usados.add(clave);
    return it || (debe ? { clave, etapa: et, tomas: [], elegida: null } : null);
  };
  const g = datos.guion, bloques = [], ver = escenaVista(etapa), seVe = (e) => !ver || ver === e.id;
  const etq = (nombre, txt) => `<b>${esc(nombre)}</b><div class="suave pequeño">${esc(txt || "")}</div>`;
  if (etapa === "referencias") {
    const grupo = grupoRef(), solo = refVista(), ids = (l) => casillaGrupo(etapa, l.map((x) => x.id));
    // con pestañas, el nombre del grupo ya está arriba; lo que no se está viendo se marca igual como usado
    const cab = (ic, nombre, l) => (grupo ? (ids(l) ? `<div class="bloque-cab">${ids(l)}</div>` : "") : `<div class="bloque-cab">${sello(ic)}<h3>${nombre}</h3>${ids(l)}</div>`);
    const grupoHTML = (id, ic, fila) => {
      const l = g[id].map((x) => [x, fila(x)]);
      if (l.length && (!grupo || grupo === id)) bloques.push(`<section class="bloque grupo-ref">${cab(ic, GRUPO_REF[id][0], g[id])}${l.filter(([x]) => !solo || solo === x.id).map(([, h]) => h).join("")}</section>`);
    };
    grupoHTML("personajes", "referencias", (p) => personajeHTML(p, coger(`ref/${p.id}/frente`), p.tipo === "objeto" ? [] : [["Tres cuartos", coger(`ref/${p.id}/tres_cuartos`, true, "vistas")], ["Perfil", coger(`ref/${p.id}/perfil`, true, "vistas")]], etq(p.nombre, p.descripcion_visual)));
    grupoHTML("localizaciones", "lugar", (l) => itemHTML(coger(`loc/${l.id}`), etq(l.id, l.descripcion)));
  } else if (etapa === "musica") {
    bloques.push(bloque("", "", [[coger("musica/global"), etq("Banda sonora", g.musica_global)]]));
  } else if (etapa === "voz_diseno") {
    if (g.con_voz !== false) bloques.push(bloque("", "", hablantesDe().map(([id, n]) => [coger(`voz/${id}`), etq(n, id === "narrador" ? g.narrador.voz : g.personajes.find((x) => x.id === id)?.voz)])));
  } else if (etapa === "acabado") {
    for (const e of g.escenas) {
      const its = e.planos.filter((p) => p.modo_video !== "estatico").map((p) => [p, coger(`int/${p.id}`, false), coger(`acab/${p.id}`, false)]);
      if (its.length && seVe(e)) bloques.push(`<section class="${claseEscena()}">${cabEscena(e, casillaGrupo(etapa, its.map(([p]) => p.id)))}${its.map(([p, a, b]) => `<div class="item plano">
          ${itemCab(etapa, p.id, etiquetaPlano(p))}
          ${a || b ? `<div class="cols-acab">${columnaHTML(a, "Más fluido · 24 fps")}${columnaHTML(b, "Más resolución · 1080p")}</div>` : `<div class="tomas">${otraHTML("acabado", p.id, `acab/${p.id}`)}</div>`}</div>`).join("")}</section>`);
    }
  } else {
    for (const e of g.escenas) {
      const its = e.planos.flatMap((p) => ({
        keyframes: [[coger(`kf/${p.id}`), etiquetaPlano(p), conFin(p) && coger(`kf_fin/${p.id}`, true, "keyframes_fin")]],
        video: [[coger(`vid/${p.id}`, p.modo_video !== "estatico"), etiquetaPlano(p)]],
        voz: [[coger(`nar/${p.id}`, g.con_voz !== false && !!p.narracion), etiquetaPlano(p)], [coger(`dlg/${p.id}`, g.con_voz !== false && !!p.dialogo), etiquetaPlano(p, "diálogo")]],
      }[etapa] || [])).filter(([it]) => it);
      if (its.length && seVe(e)) bloques.push(`<section class="${claseEscena()}">${cabEscena(e, casillaGrupo(etapa, [...new Set(its.map(([it]) => filtroDe(it)))]))}${its.map(([it, et, fin]) => itemHTML(it, et, fin)).join("")}</section>`);
    }
  }
  return bloques.join("");
}

/* ---- estructura de la película: con varias escenas, cada una es un bloque y se puede mirar de una en una */
const POR_ESCENAS = ["keyframes", "voz", "video", "acabado"];
const variasEscenas = () => (datos.guion?.escenas.length || 0) > 1;
const escenaVista = (etapa) => (POR_ESCENAS.includes(etapa) && variasEscenas() && datos.guion.escenas.some((e) => e.id === prefs.escena) ? prefs.escena : "");
const claseEscena = () => `bloque ${variasEscenas() ? "escena" : ""}`;
const segEscena = (e) => e.planos.reduce((s, p) => s + (+p.duracion_s || 0), 0);
const numEscena = (id) => datos.guion.escenas.findIndex((e) => e.id === id) + 1;
const numPlano = (id) => { for (const e of datos.guion.escenas) { const i = e.planos.findIndex((p) => p.id === id); if (i >= 0) return i + 1; } return ""; };
/* icono que encabeza una escena o un grupo */
const sello = (ic) => `<i class="sello-cab" aria-hidden="true">${icono(ic)}</i>`;
const cabEscena = (e, extra = "") => `<div class="bloque-cab">${sello("proyectos")}<h3>Escena ${numEscena(e.id)}</h3><span>${esc(e.resumen)}</span><small class="es-meta">${e.planos.length} plano${e.planos.length === 1 ? "" : "s"} · ${segEscena(e)} s</small>${extra}</div>`;

function selectorEscenas(etapa) {
  if (!POR_ESCENAS.includes(etapa) || !variasEscenas()) return "";
  const es = datos.guion.escenas, ver = escenaVista(etapa), piden = new Set(marcables(etapa));
  const boton = (id, dentro) => `<button type="button" class="esc-op ${id ? "" : "toda"}" data-escena="${esc(id)}" aria-pressed="${ver === id}">${dentro}</button>`;
  const hecho = (p) => versionesDe(etapa, p.id) && (etapa !== "keyframes" || !conFin(p) || versionesDe("keyframes_fin", p.id));
  const tramos = (e) => `<span class="esc-tramos" aria-hidden="true">${e.planos.filter((p) => piden.has(p.id)).map((p) => `<i class="${hecho(p) ? "si" : ""}"></i>`).join("")}</span>`;
  return `<nav class="escenas-nav" aria-label="Escenas">${boton("", `${icono("proyectos")}<b>Toda la película</b><small>${es.length} escenas · ${planosDe().length} planos</small>`)}
    ${es.map((e, i) => { const pide = e.planos.filter((p) => piden.has(p.id)), hay = pide.filter(hecho).length;
      return boton(e.id, `<span class="esc-foto">${e.planos.map((p) => img(`kf/${p.id}`, 200)).find(Boolean)?.replace(/ data-ver="[^"]*"/, "") || icono("fotogramas")}<em>${i + 1}</em></span>
        <span class="esc-txt" title="${hay} de ${pide.length} planos hechos">${esc(e.resumen)}</span>${tramos(e)}`); }).join("")}</nav>`;
}
/* mirando una escena: al final, la anterior y la siguiente */
function siguienteEscena(etapa) {
  const ver = escenaVista(etapa), es = datos.guion.escenas, i = es.findIndex((e) => e.id === ver);
  if (i < 0) return "";
  const b = (e, n, txt) => (e ? `<button type="button" class="sec" data-escena="${esc(e.id)}">${txt.replace("#", n)}</button>` : "<span></span>");
  return `<div class="esc-pie">${b(es[i - 1], i, "← Escena #")}${b(es[i + 1], i + 2, "Escena # →")}</div>`;
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-escena]");
  if (!b) return;
  const desdePie = b.closest(".esc-pie");
  prefs.escena = b.dataset.escena;
  const y = scrollY;
  pintarEtapas($("#contenido"));
  if (desdePie) $("#contenido .escenas-nav").scrollIntoView({ block: "center" });
  else scrollTo(0, y);
  $(`#contenido .escenas-nav [data-escena="${CSS.escape(prefs.escena)}"]`)?.focus({ preventScroll: true });
});

/* lo mismo en Referencias: con varios personajes o localizaciones, verlos todos o de uno en uno */
const nombreRef = (x) => { const n = x.nombre || x.id.replace(/_/g, " "); return n[0].toUpperCase() + n.slice(1); };
const refVista = () => { const g = grupoRef(), v = prefs.ref[g]; return g && datos.guion[g].length > 1 && datos.guion[g].some((x) => x.id === v) ? v : ""; };
function selectorRef() {
  const g = grupoRef(), l = g ? datos.guion[g] : [], ver = refVista();
  if (l.length < 2) return "";
  const boton = (id, cls, dentro) => `<button type="button" class="esc-op ${cls}" data-ref="${esc(id)}" aria-pressed="${ver === id}">${dentro}</button>`;
  return `<nav class="escenas-nav refs-nav" aria-label="${GRUPO_REF[g][0]}">${boton("", "toda", `${icono(ICONO_SUB[g])}<b>${GRUPO_REF[g][1]}</b><small>${l.length} ${GRUPO_REF[g][0].toLowerCase()}</small>`)}
    ${l.map((x) => { const pers = g === "personajes", clave = pers ? `ref/${x.id}/frente` : `loc/${x.id}`;
      const partes = [versionesDe("referencias", x.id), ...(pers && x.tipo !== "objeto" ? [versionesDe("vistas", x.id)] : [])];
      return boton(x.id, pers ? `pers ${x.tipo === "objeto" ? "" : "cara"}` : "", `<span class="esc-foto">${img(clave, 400)?.replace(/ data-ver="[^"]*"/, "") || icono(ICONO_SUB[g])}</span>
        <span class="esc-txt">${esc(nombreRef(x))}</span><span class="esc-tramos" aria-hidden="true">${partes.map((n) => `<i class="${n ? "si" : ""}"></i>`).join("")}</span>`); }).join("")}</nav>`;
}
function siguienteRef() {
  const ver = refVista(), l = ver ? datos.guion[grupoRef()] : [], i = l.findIndex((x) => x.id === ver);
  if (i < 0) return "";
  const b = (x, antes, despues) => (x ? `<button type="button" class="sec" data-ref="${esc(x.id)}">${antes}${esc(nombreRef(x))}${despues}</button>` : "<span></span>");
  return `<div class="esc-pie">${b(l[i - 1], "← ", "")}${b(l[i + 1], "", " →")}</div>`;
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-ref]");
  if (!b) return;
  const desdePie = b.closest(".esc-pie"), y = scrollY;
  prefs.ref[grupoRef()] = b.dataset.ref;
  pintarEtapas($("#contenido"));
  const nuevo = $(`#contenido .refs-nav [data-ref="${CSS.escape(b.dataset.ref)}"]`);
  if (desdePie) $("#contenido .refs-nav").scrollIntoView({ block: "center" });
  else scrollTo(0, y);
  nuevo?.scrollIntoView({ block: "nearest", inline: "nearest" });
  nuevo?.focus({ preventScroll: true });
});

function etiquetaPlano(p, sub = "") {
  return `<div class="pl-nom"><b>Plano ${numPlano(p.id)}</b>${sub ? ` · ${sub}` : ""} <code>${esc(p.id)}</code></div><div class="suave pequeño">${esc(p.duracion_s)} s · ${esc(p.encuadre || "")}</div>
    <div class="pequeño plano-accion">${esc(p.accion || "")}</div>${p.modo_video === "estatico" ? chip("estático: sin vídeo") : ""}${conFin(p) ? chip("inicio y fin", "", "Este plano tiene una imagen para empezar y otra para acabar") : ""}`;
}

const conFin = (p) => p.modo_video === "flf2v" && !!p.prompt_fotograma_fin;

function bloque(titulo, sub, its, extra = "", ic = "") {
  const cab = titulo || sub || extra ? `<div class="bloque-cab">${ic ? sello(ic) : ""}${titulo ? `<h3>${titulo}</h3>` : ""}${sub ? `<span>${esc(sub)}</span>` : ""}${extra}</div>` : "";
  return `<section class="bloque ${ic ? "grupo-ref" : ""}">${cab}${its.map(([it, etiqueta]) => itemHTML(it, etiqueta)).join("")}</section>`;
}

/* solo se avisa cuando la elección no la ha hecho la persona; la elegida ya se ve marcada */
function estadoItem(it) {
  const primera = it.tomas.find((t) => t.estado === "hecha");
  const txt = it.elegida ? (it.eleccion === "auto" ? "Elegida automáticamente" : "") : primera ? `Sin elegir: se usará la ${primera.id}` : "";
  return txt ? `<div class="item-estado" title="Si no eliges, se usa la primera hecha">${txt}</div>` : "";
}

/* las descartadas sin archivo (borradas o fallidas) no se enseñan: siguen anotadas en estado.json */
const descartadaVisible = (t) => t.estado === "descartada" && !!t.archivo?.existe;

function tomasDe(it, otra = "") {
  const visibles = it.tomas.filter((t) => t.estado !== "descartada");
  const desc = prefs.descartadas ? it.tomas.filter(descartadaVisible) : [];
  return `<div class="tomas">${visibles.map((t) => tomaHTML(it, t)).join("")}${otra}
      ${desc.length ? `<div class="sep-desc">descartadas</div>${desc.map((t) => tomaHTML(it, t)).join("")}` : ""}</div>`;
}

/* nombre de un elemento; si se puede marcar, todo él es la casilla */
function itemCab(etapa, filtro, html, clave = "") {
  const x = etapa ? casillaSel(etapa, filtro) : "";
  return x ? `<label class="item-cab marcable" title="${esc(clave)}">${x}<span>${html}</span></label>` : `<div class="item-cab" title="${esc(clave)}">${html}</div>`;
}

/* un personaje: su referencia de frente y, debajo y más pequeñas, sus vistas */
function personajeHTML(p, ref, vistas, etiqueta) {
  const etapa = GEN.etapa === "vistas" ? "vistas" : "referencias", haciendo = generandose("vistas", p.id), hay = vistas.some(([, v]) => activas(v));
  const columna = ([n, v]) => `<section><h5>${n}</h5>${activas(v) || (prefs.descartadas && v.tomas.some(descartadaVisible)) ? tomasDe(v)
    : `<div class="falta ${haciendo ? "haciendo" : ""}">${faltaHTML("vistas", p.id, v.clave)}</div>`}</section>`;
  const boton = GEN.modo || (!hay && !activas(ref)) ? "" : otraHTML("vistas", p.id, "", "enlinea");
  return `<div class="item">${itemCab(etapa, p.id, etiqueta + estadoItem(ref), ref.clave)}<div class="pers-col">${tomasDe(ref, otraHTML("referencias", p.id, ref.clave))}
    ${vistas.length ? `<div class="pers-vistas"><div class="pv-cab"><h4>Vistas</h4>${boton}</div><div class="pv-fila">${vistas.map(columna).join("")}</div></div>` : ""}</div></div>`;
}

function itemHTML(it, etiqueta, fin = null) {
  const junta = it.etapa === "acabado", otra = junta && activas(it) ? "" : otraHTML(it.etapa, filtroDe(it), it.clave);
  const cab = itemCab(junta ? "" : fin && GEN.etapa === fin.etapa ? fin.etapa : it.etapa, filtroDe(it), etiqueta + estadoItem(it), it.clave);
  const cls = `item ${["keyframes", "video"].includes(it.etapa) ? "plano" : ""}`;
  if (!fin) return `<div class="${cls}">${cab}${tomasDe(it, otra)}</div>`;
  // plano con inicio y fin: las dos imágenes juntas, en el orden en que se ven
  return `<div class="${cls}">${cab}<div class="ini-fin"><section><h4>Empieza así</h4>${tomasDe(it, otra)}</section>
    <section><h4>Acaba así</h4>${tomasDe(fin, otraHTML("keyframes_fin", filtroDe(fin), fin.clave))}</section></div></div>`;
}

function columnaHTML(it, titulo) {
  return `<div class="col-acab"><div class="col-cab"><b>${titulo}</b>${it ? estadoItem(it) : ""}</div>
    ${it ? tomasDe(it) : '<span class="suave pequeño">aún no hay</span>'}</div>`;
}

/* modelo de audio con el que se hizo una voz diseñada (voz/) o una frase (nar/, dlg/), según el workflow guardado */
function motorVoz(clave, wf) {
  const tipo = clave.split("/")[0];
  if (!wf || !["voz", "nar", "dlg"].includes(tipo)) return null;
  if (wf.startsWith("voxcpm")) return "🗣 VoxCPM2";
  if (wf === "qwen_diseno" || (wf === "qwen" && tipo === "voz")) return "🗣 Qwen3-TTS VoiceDesign";
  if (wf === "qwen") return "🗣 Qwen3-TTS Base";
  return "🗣 " + wf;
}

/* con qué modelo se hizo una versión */
const MODELO_WF = [[/^flux3/, "FLUX.3 Klein"], [/^qwen21/, "Qwen-Image 2.1"], [/^acestep/, "ACE-Step 1.5"], [/^rife/, "RIFE"], [/^esrgan/, "Real-ESRGAN"], [/^seedvr2/, "SeedVR2"]];
const modeloDe = (clave, t) => motorVoz(clave, t.workflow)?.replace("🗣 ", "") || (t.modelo && (NOMBRE_MODELO[t.modelo] || t.modelo)) || MODELO_WF.find(([r]) => r.test(t.workflow || ""))?.[1] || t.escalador || "";
/* lo que dura el clip de un plano */
const durClip = (clave) => etiquetaDuracion(planosDe().find((x) => x.id === clave.split("/")[1]) || {});

/* el modelo, sobre la propia imagen o vídeo */
const selloModelo = (m) => (m ? `<span class="mod-img" title="Modelo con el que se hizo">${esc(m)}</span>` : "");
/* un vídeo montado: parado enseña ▶, modelo y duración, como las tarjetas; los controles salen al darle, para que nada los tape */
const cajaVideo = (f, modelo) => `<div class="vid-caja"><video preload="none" poster="${urlMini(datos.slug, f, 640)}" src="${urlArchivo(datos.slug, f)}"></video>
  <button type="button" class="vid-play" data-reproducir aria-label="Reproducir ${esc(f.nombre)}"><span class="play">▶</span></button>${etiquetaDuracion(f)}${selloModelo(modelo)}</div>`;

function tomaHTML(it, t) {
  const slug = datos.slug, a = t.archivo, elegida = it.elegida === t.id, modelo = modeloDe(it.clave, t);
  let media;
  if (a && a.existe && a.tipo === "audio") {
    media = `<div class="audio-caja">${t.texto ? `<div class="texto pequeño">“${esc(t.texto.trim())}”</div>` : ""}
      <audio controls preload="none" src="${urlArchivo(slug, a)}"></audio></div>`;
  } else if (a && a.existe && (a.tipo === "imagen" || a.tipo === "video")) {
    const retrato = it.clave.startsWith("ref/") ? " retrato" : "";
    media = `<div class="media${retrato}" data-ver="${esc(it.clave)}|${t.id}"><img loading="lazy" src="${urlMini(slug, a)}" alt="${esc(it.clave)} t${t.id}">
      ${a.tipo === "video" ? `<span class="play">▶</span>${durClip(it.clave)}` : ""}${selloModelo(modelo)}</div>`;
  } else {
    media = `<div class="media sin">${t.borrada ? "archivo borrado del disco" : t.estado === "error" ? "⚠ " + esc((t.error || "error").slice(0, 160)) : a && !a.existe ? "archivo no encontrado" : esc(ESTADOS[t.estado]?.[1] || t.estado)}</div>`;
  }
  const est = elegida ? "elegida" : t.estado, [, nom, ayuda] = ESTADOS[est] || ["", est, ""];
  const conImagen = a?.existe && a.tipo !== "audio", extra = [modelo && !conImagen && `<span class="mod">${esc(modelo)}</span>`, t.tam && esc(t.tam.replace("x", " × "))].filter(Boolean).join("");
  const tecnico = [t.duracion_s ? `Se generó en ${Math.round(t.duracion_s)} s` : "", t.wer != null && t.wer !== "" ? `Palabras mal leídas (WER): ${Math.round(parseFloat(t.wer) * 100)} %` : ""].filter(Boolean).join(" · ");
  const libre = !datos.trabajo, ref = `${esc(it.clave)}|${t.id}`;
  const puede = t.estado !== "descartada" && t.estado !== "encolada" && libre;
  return `<div class="toma ${est}">
    ${media}
    <div class="pie">
      <div class="to-cab" title="${esc(tecnico)}"><b>Versión ${esc(t.id)}</b>${elegida ? `<span class="to-ok" title="${esc(ayuda)}">✓ Elegida</span>`
        : t.estado === "hecha" ? `<button class="mini sec" data-elegir="${ref}" ${libre ? "" : "disabled"}>Elegir</button>` : `<span class="to-est ${esc(t.estado)}" title="${esc(ayuda)}">${esc(nom)}</span>`}</div>
      ${extra ? `<div class="to-mod">${extra}</div>` : ""}${t.motivo ? `<div class="to-extra">${esc(t.motivo)}</div>` : ""}
      ${puede || (a?.existe && libre) ? `<div class="to-acc">${puede ? `<button data-descartar="${ref}" title="No se usará; el archivo se conserva">Descartar</button>` : ""}
        ${a?.existe && libre ? `<button data-borrar="${ref}" title="Borrar el archivo del disco" aria-label="Borrar la versión ${esc(t.id)}">${icono("borrar")}</button>` : ""}</div>` : ""}
    </div></div>`;
}

// ------------------------------------------------------------- pestaña guion
async function pintarGuion(c) {
  const slug = datos.slug, g = datos.guion, enc = datos.encargo;
  if (g && vista.sub === "personajes") { c.innerHTML = guionPersonajes(g); return; }
  if (g && vista.sub === "localizaciones") { c.innerHTML = guionLocalizaciones(g); return; }
  if (g && vista.sub === "escenas") { c.innerHTML = guionEscenas(g); return; }
  if (vista.sub === "json") return pintarJson(c);
  if (!g) return pintarAsistenteGuion(c);
  c.innerHTML = `
    <details class="ayuda-p"><summary>${icono("info")}Cómo funciona</summary><div>El <b>guion de planos</b> (<code>shots.json</code>) traduce el relato a lo que se va a generar: quién aparece y
      cómo es, dónde ocurre, y cada plano con su duración, encuadre, acción, prompt de imagen, movimiento y narración. Todo lo demás sale de aquí.</div></details>
    ${guionGeneral(g, enc)}
    ${datos.relato ? `<details class="tarjeta relato-original"><summary>${icono("api")}Relato original <span class="suave">${datos.relato.split(/\s+/).length} palabras</span></summary><div class="relato">${esc(datos.relato)}</div></details>` : ""}
    ${rehacerGuionHTML()}`;
  montarRehacerGuion(c);
}

async function pintarJson(c) {
  const slug = datos.slug;
  const { texto, fallido } = await api("GET", `/api/proyectos/${encodeURIComponent(slug)}/guion`);
  c.innerHTML = `
    <div class="fila entre">
      <div class="conmutador"><button class="${prefs.jsonEditar ? "sec" : ""}" data-json="ver">Ver</button><button class="${prefs.jsonEditar ? "" : "sec"}" data-json="editar">Editar</button></div>
      ${prefs.jsonEditar ? `<span class="fila"><span class="suave pequeño">Se valida contra el esquema antes de guardar (copia en shots.json.bak)</span>
        <button class="sec" id="g-validar">Validar</button><button id="g-guardar">Guardar</button></span>` : `<span class="fila"><button class="mini sec" data-plegar="1">Desplegar todo</button><button class="mini sec" data-plegar="0">Plegar todo</button></span>`}
    </div>
    ${fallido ? `<div class="banda aviso pequeño">Aún no hay guion válido: esto es el <b>último intento del guionista</b>, que no pasó la validación
      (<code>guion_fallido.json</code>). Pulsa Editar, corrige lo que diga Validar y Guarda: se convierte en el guion.</div>` : ""}
    <ul class="mensajes" id="g-msg"></ul>
    ${prefs.jsonEditar ? `<textarea class="codigo" id="g-texto" spellcheck="false" placeholder="Aún no hay guion.">${esc(texto)}</textarea>`
      : `<div class="json">${texto ? jsonArbol(texto) : '<span class="suave">vacío</span>'}</div>`}`;
  c.querySelectorAll("[data-json]").forEach((b) => b.addEventListener("click", () => { prefs.jsonEditar = b.dataset.json === "editar"; pintarJson(c); }));
  c.querySelectorAll("[data-plegar]").forEach((b) => b.addEventListener("click", () => c.querySelectorAll(".json details").forEach((d) => (d.open = b.dataset.plegar === "1"))));
  if (!prefs.jsonEditar) return;
  const enviar = async (soloValidar) => {
    try {
      const r = await api("PUT", `/api/proyectos/${encodeURIComponent(slug)}/guion${soloValidar ? "?solo_validar=true" : ""}`, { texto: $("#g-texto").value });
      $("#g-msg").innerHTML = [...r.errores.map((e) => `<li class="err">${esc(e)}</li>`), ...r.avisos.map((a) => `<li>${esc(a)}</li>`),
        r.ok ? `<li style="color:var(--ok)">${r.guardado ? "guardado" : "válido"}${r.resumen ? ` · ${esc(r.resumen)}` : ""}</li>` : ""].join("");
      if (r.guardado) { datos = await cargarDetalle(slug); pintarBanda(); }
    } catch (e) { avisar(e.message, true); }
  };
  $("#g-validar").addEventListener("click", () => enviar(true));
  $("#g-guardar").addEventListener("click", () => enviar(false));
}

function img(clave, w = 360, cls = "") {
  const t = elegidaDe(clave);
  return t && t.archivo.tipo === "imagen" ? `<img loading="lazy" class="${cls}" data-ver="${esc(clave)}|${t.id}" src="${urlMini(datos.slug, t.archivo, w)}" alt="">` : "";
}

function campo(nombre, valor) {
  return valor ? `<div class="campo-g"><span>${nombre}</span><div>${esc(valor)}</div></div>` : "";
}

/* mini-bloque con icono: etiqueta arriba, contenido debajo */
function mb(icono, nombre, valor, html = false) {
  return valor ? `<div class="mb"><div class="mb-et">${icono} ${nombre}</div><div class="mb-v">${html ? valor : esc(valor)}</div></div>` : "";
}

/* tabla de datos con un icono por fila: [icono, nombre, valor] */
const IDIOMAS = { es: "español", en: "inglés", fr: "francés", it: "italiano", pt: "portugués", de: "alemán", ca: "catalán", gl: "gallego", eu: "euskera" };

/* la ficha de la película: lo que hay en el guion y, donde no coincide, lo que se pidió en el encargo */
function guionGeneral(g, enc) {
  const planos = planosDe(), suma = Math.round(planos.reduce((t, p) => t + p.duracion_s, 0)), nEsc = g.escenas.length;
  const estiloDe = (id) => CFG.estilos.find((e) => e.id === id)?.nombre || id;
  const pedida = enc?.duracion_objetivo_s || g.duracion_objetivo_s, gen = enc?.guion;
  const sub = (id) => `#/p/${encodeURIComponent(datos.slug)}/guion.${id}`;
  const foto = (ic, n, uno, varios, ir, nota = "") => `<li><a href="${sub(ir)}" title="Ver ${esc(varios)}">${icono(ic)}<b>${n}</b><span>${n === 1 ? uno : varios}</span>${nota ? `<small>${esc(nota)}</small>` : ""}</a></li>`;
  const tira = `<li class="ft-dur" title="${suma} segundos sumando todos los planos"><span>Duración</span><b>${reloj(suma)}</b><small>${pedida && Math.abs(pedida - suma) >= 1 ? `pediste ${reloj(pedida)}` : "minutos"}</small></li>`
    + foto("proyectos", nEsc, "escena", "escenas", "escenas", enc?.escenas && enc.escenas !== nEsc ? `pediste ${enc.escenas}` : "") + foto("storyboard", planos.length, "plano", "planos", "escenas")
    + foto("referencias", g.personajes.length, "personaje", "personajes", "personajes") + foto("lugar", g.localizaciones.length, "localización", "localizaciones", "localizaciones");
  const etqs = [...(g.musica_tags || "").split(",").map((x) => x.trim()), g.musica_bpm && `${g.musica_bpm} bpm`, g.musica_tonalidad].filter(Boolean);
  const indic = enc ? [enc.notas, ...(enc.indicaciones || [])].filter(Boolean) : [];
  const vozPedida = enc?.con_voz != null && enc.con_voz !== (g.con_voz !== false) ? ` (pediste ${enc.con_voz ? "con narración" : "sin voz"})` : "";
  const filas = [
    ["estilo", "Estilo principal", esc(estiloDe(g.estilo) + (enc?.estilo && enc.estilo !== g.estilo ? ` (pediste ${estiloDe(enc.estilo)})` : "")), "El estilo con el que se creó; puedes probar otros desde la cabecera"],
    ["idioma", "Idioma", esc(IDIOMAS[g.idioma] || g.idioma)],
    ["voz", "Narrador", esc((g.con_voz === false ? "sin voz" : `${g.narrador.voz}${g.narrador.tono_general ? `, tono ${g.narrador.tono_general}` : ""}`) + vozPedida)],
    ["audio", "Música", [g.musica_global && esc(g.musica_global), etqs.length && `<span class="fg-etqs">${etqs.map((x) => `<span>${esc(x)}</span>`).join("")}</span>`].filter(Boolean).join("")],
    ["escribir", "Guionista", gen && esc(`${NOMBRE_MOTOR[gen.motor] || gen.motor} ${gen.modelo}`)],
    ["chat", "Tus indicaciones", indic.map((x) => `<p class="cita">${esc(x)}</p>`).join("")],
  ];
  return `<section class="tarjeta ficha-guion"><ul class="fg-tira">${tira}</ul>
    <dl class="po-datos ancha">${filas.filter(([, , v]) => v).map(([ic, n, v, t]) => `<div ${t ? `title="${esc(t)}"` : ""}>${icono(ic)}<dt>${n}</dt><dd>${v}</dd></div>`).join("")}</dl></section>`;
}

function guionPersonajes(g) {
  return `<div class="rejilla ancha">${g.personajes.map((p) => `<div class="tarjeta ficha-pers">
    <div class="fp-img">${img(`ref/${p.id}/frente`, 240) || '<span class="hueco">sin referencia</span>'}</div>
    <div><h3>${esc(p.nombre)} <code class="suave pequeño">${esc(p.id)}</code>${p.tipo === "objeto" ? " " + chip("objeto") : ""}</h3>
      ${mb(icono("referencias"), "Aspecto", p.descripcion_visual)}${mb(icono("vestuario"), "Vestuario", p.vestuario)}
      ${(p.rasgos_clave || []).length ? mb(icono("etiqueta"), "Rasgos clave (se repiten en cada prompt)", `<div class="fila chips">${p.rasgos_clave.map((r) => chip(r)).join("")}</div>`, true) : ""}
      ${mb(icono("voz"), "Voz", p.voz)}
      <details class="mb"><summary class="mb-et">Texto para la IA</summary><p class="pequeño suave">${esc(p.prompt_referencia)}</p></details></div></div>`).join("")}</div>`;
}

function guionLocalizaciones(g) {
  return `<div class="rejilla">${g.localizaciones.map((l) => `<div class="tarjeta ficha-loc">
    <div class="fl-img">${img(`loc/${l.id}`, 480) || '<span class="hueco">sin referencia</span>'}</div>
    <h3>${esc(l.id)}</h3>${mb(icono("lugar"), "Descripción", l.descripcion)}${mb(icono("sol"), "Luz", l.luz)}
    ${(l.paleta || []).length ? mb(icono("estilo"), "Paleta", `<div class="paleta">${l.paleta.map((c) => `<span style="background:${esc(c)}" title="${esc(c)}"></span>`).join("")}</div>`, true) : ""}
    <details class="mb"><summary class="mb-et">Texto para la IA</summary><p class="pequeño suave">${esc(l.prompt_referencia)}</p></details></div>`).join("")}</div>`;
}

/* cómo se anima un plano, dicho en claro */
const MODO_VIDEO = { i2v: "parte de su fotograma", flf2v: "va del fotograma inicial al final", estatico: "imagen fija con zoom lento" };
function guionEscenas(g) {
  const nombre = (id) => g.personajes.find((x) => x.id === id)?.nombre || id, fila = (ic, n, v) => mb(icono(ic), n, v);
  return g.escenas.map((e, i) => `<details class="escena-g" open>
    <summary class="escena-cab">${sello("proyectos")}<h3>Escena ${i + 1}</h3><span>${esc(e.resumen)}</span>
      <small class="es-meta">${e.planos.length} plano${e.planos.length === 1 ? "" : "s"} · ${segEscena(e)} s</small></summary>
    <div class="escena-cuerpo">
    <dl class="eg-datos">${[["lugar", "Lugar", e.localizacion], ["ambiente", "Ambiente", e.ambiente], ["audio", "Música", e.musica]].filter(([, , v]) => v).map(([ic, n, v]) => `<div>${icono(ic)}<dt>${n}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
    <div class="planos-g">${e.planos.map((p, n) => `<div class="plano-g">
      <div class="pg-img">${img(`kf/${p.id}`, 320) || '<span class="hueco">sin fotograma</span>'}</div>
      <div class="pl-nom"><b>Plano ${n + 1}</b> <code>${esc(p.id)}</code></div>
      ${fila("trabajos", "Duración", `${p.duracion_s} s${p.transicion_entrada ? `, entra por ${p.transicion_entrada.replace(/_/g, " a ")}` : ""}`)}${fila("accion", "Acción", p.accion)}${fila("video", "Cámara", [p.encuadre, p.camara].filter(Boolean).join(", "))}
      ${fila("referencias", "Personajes", (p.personajes || []).map(nombre).join(", "))}${fila("generar", "Animación", MODO_VIDEO[p.modo_video] || p.modo_video)}
      ${p.narracion ? mb(icono("voz"), "Narración", `<span class="cita">“${esc(p.narracion)}”</span>${p.emocion_narracion ? ` <span class="suave pequeño">(${esc(p.emocion_narracion)})</span>` : ""}`, true) : ""}
      ${p.dialogo ? mb(icono("chat"), `Habla ${esc(nombre(p.dialogo.personaje))}`, `<span class="cita">“${esc(p.dialogo.texto)}”</span>`, true) : ""}
      <details class="mb"><summary class="mb-et">Textos para la IA</summary><p class="pequeño suave">${esc(p.prompt_fotograma)}</p>${p.prompt_fotograma_fin ? `<p class="pequeño suave">${esc(p.prompt_fotograma_fin)}</p>` : ""}<p class="pequeño suave">${esc(p.prompt_movimiento)}</p></details>
    </div>`).join("")}</div></div></details>`).join("");
}

function jsonArbol(texto) {
  let v;
  try { v = JSON.parse(texto); } catch (e) { return `<div class="banda error">JSON inválido: ${esc(e.message)}</div><pre>${esc(texto)}</pre>`; }
  const valor = (x) => x === null ? '<span class="j-null">null</span>' : typeof x === "string" ? `<span class="j-cad">"${esc(x)}"</span>`
    : typeof x === "number" ? `<span class="j-num">${x}</span>` : `<span class="j-bool">${x}</span>`;
  const nodo = (k, x, nivel, coma) => {
    const etq = k === null ? "" : `<span class="j-clave">"${esc(k)}"</span>: `;
    if (x === null || typeof x !== "object") return `<div class="j-linea">${etq}${valor(x)}${coma}</div>`;
    const arr = Array.isArray(x), ents = arr ? x.map((y, i) => [null, y]) : Object.entries(x);
    const res = arr ? `${x.length} elemento${x.length === 1 ? "" : "s"}` : (x.id ? `id: ${x.id}` : `${ents.length} campos`);
    return `<details class="j-nodo" ${nivel < 1 || (nivel < 2 && !arr) ? "open" : ""}><summary>${etq}<span class="j-p">${arr ? "[" : "{"}</span><span class="j-res"> ${esc(res)} ${arr ? "]" : "}"}${coma}</span></summary>
      <div class="j-hijos">${ents.map(([kk, y], i) => nodo(kk, y, nivel + 1, i < ents.length - 1 ? "," : "")).join("")}</div><span class="j-p">${arr ? "]" : "}"}</span>${coma}</details>`;
  };
  return nodo(null, v, 0, "");
}

// ------------------------------------------------------------ pestaña montaje
/* los subtítulos de un montaje: el .srt que se llama igual */
const srtDe = (f) => (datos.finales || []).find((x) => x.ruta === f.ruta.replace(/\.[^.]+$/, ".srt"));
function salidaHTML(f, etiqueta) {
  const slug = datos.slug, borrar = datos.trabajo ? "" : `<button class="mini borrar" data-borrar-salida="${esc(f.ruta)}" title="Borrar del disco" aria-label="Borrar ${esc(f.nombre)}">${icono("borrar")}</button>`;
  const bajar = `<a class="mini bajar" href="${urlArchivo(slug, f)}" download="${esc(f.nombre)}" title="Descargar a este equipo (${megas(f.bytes)})">${icono("bajar")}Vídeo</a>`;
  const srt = f.tipo === "video" && srtDe(f), modelo = f.tipo === "video" && tipoVideo({ ...f, base: datos.estilo.base_salida }).modelo;
  const bajarSrt = srt ? `<a class="mini bajar" href="${urlArchivo(slug, srt)}" download="${esc(srt.nombre)}" title="Descargar los subtítulos (${esc(srt.nombre)})">${icono("bajar")}Subtítulos</a>` : "";
  if (f.tipo === "video") return `<div class="tarjeta salida">
      ${cajaVideo(f, modelo)}
      <b class="salida-nom">${esc(f.nombre)}</b>
      <div class="suave pequeño">${etiqueta ? esc(etiqueta) + " · " : ""}${megas(f.bytes)} · ${esc(hace(f.mtime))}</div>
      <div class="salida-acc">${bajar}${bajarSrt}${borrar}</div></div>`;
  if (f.tipo === "imagen") return `<div class="tarjeta salida"><a href="${urlArchivo(slug, f)}" target="_blank">
      <img loading="lazy" src="${urlMini(slug, f, 480)}" style="width:100%"></a>
      <div class="fila entre"><span class="pequeño">${esc(f.nombre)}</span>${borrar}</div><div class="suave pequeño">${esc(hace(f.mtime))}</div></div>`;
  return `<span class="salida-otro"><a href="${urlArchivo(slug, f)}" target="_blank">${esc(f.nombre)}</a>
    <a class="mini bajar" href="${urlArchivo(slug, f)}" download="${esc(f.nombre)}" title="Descargar">Descargar</a> ${borrar}</span>`;
}

function pintarMontaje(c) {
  const slug = datos.slug, base = (cmd) => conEstilo([cmd, "--proyecto", slug]);
  const esAnimatic = (f) => /_(animatic|video)(_|\.)/.test(f.nombre);
  const anim = datos.finales.filter(esAnimatic), fin = datos.finales.filter((f) => !esAnimatic(f));
  const hojas = datos.revision.filter((f) => f.tipo === "imagen");
  const lista = (fs, etq, vacio) => {
    const vids = fs.filter((f) => f.tipo !== "otro" && f.tipo !== "audio"), conVideo = new Set(vids.map((f) => srtDe(f)?.ruta));
    const otros = fs.filter((f) => !vids.includes(f) && !conVideo.has(f.ruta));  // los subtítulos con vídeo van en su ficha
    return `<div class="finales">${vids.map((f) => salidaHTML(f, etq(f))).join("") || `<p class="vacio pequeño">${vacio}</p>`}</div>
      ${otros.length ? `<div class="fila pequeño otros-salida">Otros archivos: ${otros.map((f) => salidaHTML(f)).join("")}</div>` : ""}`;
  };
  const sec = (form, cab, cuerpo, hay) => {  // si ya hay algo montado, va primero
    const partes = [`<div class="lanzador">${form}</div>`, `<div class="resultados"><div class="resultados-cab"><span class="rc-tit">${cab}</span></div>${cuerpo}</div>`];
    return `<section class="paso-bloque">${(hay ? partes.reverse() : partes).join("")}</section>`;
  };
  let cuerpo;
  if (vista.sub === "final") {
    cuerpo = sec(formLanzar("Montar el corto", base("assemble"), ["calidad_montaje", "escalador_montaje", "subtitulos_quemados", "herramienta"], "Montar",
        { desc: "Une el mejor clip de cada plano con la voz, la música y los subtítulos." },
        `<div class="previsto">${PREVISTO.slug === slug ? PREVISTO.html : PREVISTO.cargando}</div>`),
      "Montajes", lista(fin, (f) => /_(borrador|estandar|wan22|ltx25)(_[a-z0-9]+)?\./.test(f.nombre) ? "corto automático" : "montaje final", "Aún no hay montaje final."), fin.length);
  } else if (vista.sub === "hojas") {
    cuerpo = sec(formLanzar("Nueva hoja de contacto", base("contact"), ["etapa_contact"], "Generar", { desc: "Todas las versiones de una etapa en una sola imagen." }),
      "Hojas de contacto", `<div class="rejilla">${hojas.map((f) => salidaHTML(f)).join("") || '<p class="vacio pequeño">No hay hojas.</p>'}</div>`, hojas.length);
  } else {
    cuerpo = sec(formLanzar("Montar un animatic", base("animatic"), ["sin_subtitulos", "sin_video", "herramienta"], "Montar", { desc: "Prueba rápida con los clips elegidos o, si aún no hay, con los fotogramas." }),
      "Animatics", lista(anim, (f) => f.nombre.includes("_video") ? "con clips de vídeo" : "con fotogramas", "Aún no hay animatics."), anim.length);
  }
  c.innerHTML = ayudaHTML(INTRO.montaje) + cuerpo;
  activarForms(c);
  const fm = [...c.querySelectorAll("form.lanzar")].find((f) => JSON.parse(f.dataset.base)[0] === "assemble");
  if (fm) {
    fm.addEventListener("change", (e) => { if (["formato", "escalador"].includes(e.target.name)) cargarPrevisto(fm); });
    cargarPrevisto(fm);
  }
}

/* vista previa del montaje final: qué clip entra en cada plano con el formato y escalador del formulario */
const PREVISTO = { cargando: '<p class="suave pequeño">🔎 Calculando qué clip entrará en cada plano…</p>', html: "", slug: null, n: 0 };
const TIPOS_CLIP = {
  escalado: ["", "1080p", "El clip acabado (interpolado y escalado): la mejor calidad."],
  interpolado: ["", "24 fps", "El clip interpolado a 24 fps, sin escalar."],
  crudo: ["", "vídeo sin acabar", "El clip de vídeo elegido, tal cual salió del modelo."],
  fotograma: ["", "fotograma", "Sin vídeo: el fotograma clave con un zoom lento."],
};

async function cargarPrevisto(form) {
  const n = ++PREVISTO.n, slug = datos.slug;
  const q = new URLSearchParams({ formato: form.formato?.value || "", escalador: form.escalador?.value || "" });
  let html;
  try {
    html = previstoHTML(await api("GET", `/api/proyectos/${encodeURIComponent(slug)}/montaje_previsto?${q}&${qEstilo()}`));
  } catch (e) {
    html = `<p class="suave pequeño">🔎 No se pudo calcular la vista previa: ${esc(e.message)}</p>`;
  }
  if (n !== PREVISTO.n || slug !== datos.slug) return;  // llegó otra petición después
  PREVISTO.html = html;
  PREVISTO.slug = slug;
  const caja = form.querySelector(".previsto");
  if (caja) caja.innerHTML = html;
}

function previstoHTML(r) {
  const cuenta = {}, avisos = r.planos.filter((p) => p.aviso);
  r.planos.forEach((p) => { cuenta[p.tipo] = (cuenta[p.tipo] || 0) + 1; });
  const resumen = Object.entries(TIPOS_CLIP).filter(([t]) => cuenta[t])
    .map(([t, [ic, n, ay]]) => `<span class="prev-cnt t-${t}" title="${esc(ay)}">${ic} ${cuenta[t]} ${n}</span>`).join("");
  const estado = avisos.length
    ? `<span class="prev-falta">⚠ ${avisos.length} plano${avisos.length > 1 ? "s" : ""} sin todo lo que pide este formato →
        <a href="#/p/${encodeURIComponent(datos.slug)}/${avisos.every((p) => p.tipo === "fotograma") ? "video" : "acabado"}">ir a la pestaña</a></span>`
    : '<span class="prev-ok">✔ Todo listo para este formato</span>';
  const escenas = [...new Set(r.planos.map((p) => p.escena))].map((e) => {
    const cartas = r.planos.filter((p) => p.escena === e).map((p) => {
      const [ic, nombre] = TIPOS_CLIP[p.tipo];
      const a = p.archivo, ver = p.clave && p.toma && a?.existe ? `data-ver="${esc(p.clave)}|${esc(p.toma)}"` : "";
      const media = a?.existe ? `<div class="prev-media" ${ver}><img loading="lazy" src="${urlMini(datos.slug, a, 200)}" alt="">${a.tipo === "video" ? '<span class="play">▶</span>' : ""}${durClip(`x/${p.plano}`)}</div>`
        : '<div class="prev-media vacia">—</div>';
      return `<div class="prev-plano t-${p.tipo} ${p.aviso ? "falta" : ""}" title="${esc(p.detalle + (p.aviso ? "\n⚠ " + p.aviso : ""))}">
        ${media}<div class="prev-txt"><b>${esc(p.plano)}</b><span class="prev-tipo">${ic} ${nombre}${p.toma && p.tipo !== "fotograma" ? ` · t${esc(p.toma)}` : ""}</span>
        <span class="prev-det">${esc(p.detalle)}</span>${p.aviso ? `<span class="prev-aviso">⚠ ${esc(p.aviso)}</span>` : ""}</div></div>`;
    }).join("");
    return `<div class="prev-escena"><span class="prev-esc">${esc(e)}</span><div class="prev-planos">${cartas}</div></div>`;
  }).join("");
  const [w, h] = r.tam;
  return `<div class="previsto-cab"><b>Qué clip entrará en cada plano</b>
      <span class="suave pequeño">formato «${esc(r.formato)}» · ${w}×${h}${CFG.formatos[r.formato]?.escalar_a ? ` · escalador ${esc(r.escalador)}` : ""} · se actualiza al cambiar el formato</span></div>
    <div class="prev-resumen">${resumen}${estado}</div>${escenas}`;
}

// --------------------------------------------------------- acciones de tomas
/* visor flotante de una toma: imagen/vídeo/audio grande, sus datos y las mismas acciones que en la tarjeta
   (elegir, descartar, borrar), con anterior/siguiente por las tomas visibles de la pestaña (también con ← →) */
const VISOR = { clave: null, tid: null, idx: 0, mas: false };  // mas: «Prompt y archivo» desplegado, se recuerda al pasar de una a otra
/* «vid/E01_P02» → ["Plano E01_P02", "Vídeo"] */
const TIPO_CLAVE = { ref: "Personaje", loc: "Localización", kf: "Fotograma", kf_fin: "Fotograma final", vid: "Vídeo", int: "Vídeo interpolado", acab: "Vídeo acabado", musica: "Música", voz: "Voz", nar: "Narración", dlg: "Diálogo" };
const VISTA_REF = { tres_cuartos: "tres cuartos", perfil: "perfil" };
function nombreClave(clave) {
  const [tipo, id, vistaRef] = clave.split("/"), g = datos.guion;
  if (tipo === "musica") return ["Música", "Todo el corto"];
  const x = tipo === "loc" ? g?.localizaciones.find((l) => l.id === id) : ["ref", "voz"].includes(tipo) ? g?.personajes.find((p) => p.id === id) : null;
  const nombre = x?.nombre || (id === "narrador" ? "Narrador" : planosDe().some((p) => p.id === id) ? `Plano ${id}` : id[0].toUpperCase() + id.slice(1).replaceAll("_", " "));
  return [nombre, [TIPO_CLAVE[tipo] || tipo, VISTA_REF[vistaRef]].filter(Boolean).join(", ")];
}
const listaVisor = () => [...new Set([...document.querySelectorAll("#contenido [data-ver]")].map((e) => e.dataset.ver))];

function verToma(clave, tid) {
  const it = itemDe(clave), t = it?.tomas.find((x) => x.id === tid);
  if (!t) return;
  const lista = listaVisor(), i = lista.indexOf(`${clave}|${tid}`);
  Object.assign(VISOR, { clave, tid }, i >= 0 ? { idx: i } : {});
  const a = t.archivo, url = a?.existe ? urlArchivo(datos.slug, a) : null;
  const media = !url ? `<div class="visor-vacio">${t.borrada ? "Archivo borrado del disco" : "Sin archivo"}</div>`
    : a.tipo === "video" ? `<video controls autoplay loop src="${url}"></video>`
    : a.tipo === "audio" ? `<div class="visor-audio">${t.texto ? `<p class="cita">“${esc(t.texto.trim())}”</p>` : ""}<audio controls autoplay src="${url}"></audio></div>` : `<img src="${url}" alt="">`;
  const elegida = it.elegida === tid && t.estado === "hecha", libre = !datos.trabajo, ref = `${esc(clave)}|${esc(tid)}`;
  const est = elegida ? "elegida" : t.estado, [, nom, ayuda] = ESTADOS[est] || ["", est, ""];
  const puede = t.estado !== "descartada" && t.estado !== "encolada" && libre;
  const acciones = !libre ? '<span class="suave pequeño">Hay un trabajo en curso: no se puede elegir ni borrar</span>' : [
    a?.existe ? `<button class="mini visor-borrar" data-borrar="${ref}" title="Borrar el archivo del disco, para siempre">${icono("borrar")}Borrar</button>` : "",
    puede ? `<button class="mini sec" data-descartar="${ref}" title="No se usará; el archivo se conserva">Descartar</button>` : "",
    !elegida && t.estado === "hecha" ? `<button class="mini pral" data-elegir="${ref}">${icono("hecho")}Elegir</button>` : "",
  ].join("");
  const pos = i >= 0 ? i : VISOR.idx, n = lista.length;
  const [nombre, tipo] = nombreClave(clave);
  const dato = (ic, etq, v) => (v != null && v !== "" ? `<li title="${esc(etq)}">${icono(ic)}<span class="vd-et">${esc(etq)}</span><b>${esc(v)}</b></li>` : "");
  const badges = [dato("generar", "Modelo", modeloDe(clave, t)), dato("pantalla", "Tamaño", t.tam?.replace("x", " × ")),
    dato("trabajos", "Generada en", t.duracion_s ? `${Math.round(t.duracion_s)} s` : null), dato("gpu", "Máquina", t.instancia), dato("etiqueta", "Semilla", t.seed),
    dato("onda", "Palabras mal leídas", t.wer != null && t.wer !== "" ? `${Math.round(parseFloat(t.wer) * 100)} %` : null)].join("");
  const mas = [["Archivo", a?.ruta], ["Workflow", t.workflow], ["Escalador", t.escalador], ["Origen", t.origen]].filter(([, v]) => v != null && v !== "");
  const nav = (d, no, etq, ic) => `<button class="visor-nav ${d < 0 ? "ant" : "sig"}" data-visor-mover="${d}" ${no ? "disabled" : ""} title="${etq}" aria-label="${etq}">${icono(ic)}</button>`;
  $("#visor-cuerpo").innerHTML = `
    <header class="visor-cab">
      <div class="visor-tit"><h3>${esc(nombre)}</h3><span class="suave">${esc(tipo)} · versión ${esc(tid)}</span></div>
      ${n ? `<span class="visor-cuenta">${i >= 0 ? pos + 1 : "–"} / ${n}</span>` : ""}
      <form method="dialog"><button class="visor-x" aria-label="Cerrar" title="Cerrar (Esc)">×</button></form>
    </header>
    <div class="visor-media ${a?.tipo === "audio" ? "solo-audio" : ""}">
      ${nav(-1, !n || i === 0, "Anterior (←)", "anterior")}${media}${nav(1, !n || (i >= 0 ? i >= n - 1 : VISOR.idx >= n), "Siguiente (→)", "siguiente")}
    </div>
    <footer class="visor-pie">
      <div class="visor-fila"><ul class="visor-datos"><li class="vd-estado ${esc(est)}" title="${esc(ayuda + (elegida && it.eleccion === "auto" ? " Se eligió sola: es la primera hecha." : ""))}"><b>${esc(nom[0].toUpperCase() + nom.slice(1))}</b></li>${badges}</ul>
        <div class="visor-acc">${acciones}</div></div>
      ${t.motivo ? `<p class="visor-motivo"><b>Motivo:</b> ${esc(t.motivo)}</p>` : ""}${t.estado === "error" && t.error ? `<p class="visor-motivo mal">${esc(t.error)}</p>` : ""}
      ${mas.length || t.prompt ? `<details class="visor-mas" ${VISOR.mas ? "open" : ""}><summary>${t.prompt ? "Prompt y archivo" : "Archivo"}</summary>
        ${t.prompt ? `<p class="visor-prompt">${esc(t.prompt)}</p>` : ""}
        <dl>${mas.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></details>` : ""}
    </footer>`;
  $("#visor-cuerpo .visor-mas")?.addEventListener("toggle", (e) => { VISOR.mas = e.target.open; });
  if (!$("#visor").open) $("#visor").showModal();
}

function moverVisor(d) {
  const lista = listaVisor();
  if (!lista.length) return;
  let i = lista.indexOf(`${VISOR.clave}|${VISOR.tid}`);
  if (i < 0) i = d > 0 ? VISOR.idx - 1 : VISOR.idx;  // la actual ya no se ve (p. ej. recién descartada)
  const j = Math.max(0, Math.min(lista.length - 1, i + d));
  const [c, t] = lista[j].split("|");
  verToma(c, t);
}

/* tras una acción: vuelve a pintar el visor (si está abierto) con los datos nuevos */
function refrescarVisor() {
  if ($("#visor").open && VISOR.clave) verToma(VISOR.clave, VISOR.tid);
}

document.addEventListener("keydown", (e) => {
  if (!$("#visor").open || $("#pregunta").open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key === "ArrowLeft") { e.preventDefault(); moverVisor(-1); }
  if (e.key === "ArrowRight") { e.preventDefault(); moverVisor(1); }
});
$("#visor").addEventListener("close", () => { $("#visor-cuerpo").innerHTML = ""; VISOR.clave = null; });
$("#visor").addEventListener("click", (e) => { if (e.target === $("#visor")) $("#visor").close(); });

document.addEventListener("click", async (ev) => {
  const variante = ev.target.closest("button.variante[data-estilo]");
  if (variante && vista.tipo === "proyecto") {
    if (variante.dataset.estilo !== datos.estilo?.id) await cambiarEstilo(variante.dataset.estilo);
    return;
  }
  const nuevaVar = ev.target.closest("[data-nueva-variante]");
  if (nuevaVar && vista.tipo === "proyecto") {
    try {
      await api("POST", `/api/proyectos/${encodeURIComponent(datos.slug)}/variantes`, { estilo: nuevaVar.dataset.nuevaVariante });
      avisar(`🎨 Variante creada: ahora genera sus referencias (pestaña 🧍 Referencias).`);
      await cambiarEstilo(nuevaVar.dataset.nuevaVariante);
    } catch (e) {
      avisar(e.message, true);
    }
    return;
  }
  const rep = ev.target.closest("[data-reproducir]");
  if (rep) {
    const caja = rep.closest(".vid-caja"), v = caja.querySelector("video");
    caja.classList.add("viendo");
    v.controls = true;
    v.onended = () => { if (document.fullscreenElement) return; v.controls = false; caja.classList.remove("viendo"); v.load(); };  // vuelve a la portada
    v.focus();
    v.play().catch((e) => { if (e.name !== "AbortError") avisar("No se pudo reproducir el vídeo", true); });
    return;
  }
  const mov = ev.target.closest("[data-visor-mover]");
  if (mov) {
    moverVisor(Number(mov.dataset.visorMover));
    $(`#visor [data-visor-mover="${mov.dataset.visorMover}"]:not(:disabled)`)?.focus();  // se ha vuelto a pintar: que el teclado siga ahí
    return;
  }
  const ver = ev.target.closest("[data-ver]");
  if (ver) { const [c, t] = ver.dataset.ver.split("|"); return verToma(c, t); }
  const el = ev.target.closest("[data-elegir]");
  if (el) {
    const [clave, toma] = el.dataset.elegir.split("|");
    try {
      await api("POST", `/api/proyectos/${encodeURIComponent(datos.slug)}/elegir`, { estilo: datos.estilo?.id, clave, toma });
      avisar(`⭐ ${clave}: elegida la toma ${toma}`);
      await recargarProyecto();
      refrescarVisor();
    } catch (e) { avisar(e.message, true); }
    return;
  }
  const bo = ev.target.closest("[data-borrar]");
  if (bo) {
    const [clave, toma] = bo.dataset.borrar.split("|");
    const it = itemDe(clave), elegida = it?.elegida === toma;
    const ok = await preguntar({ titulo: `Borrar ${clave} · t${toma} del disco`,
      texto: `Se borra el archivo para siempre (no va a la papelera).${elegida ? " Es la toma ELEGIDA: el elemento quedará sin elegir." : ""} La toma queda anotada como descartada (con su semilla y prompt) y la próxima ejecución de la etapa generará otra si hace falta.`,
      ok: "Borrar", tono: "mal" });
    if (ok === null) return;
    try {
      await api("POST", `/api/proyectos/${encodeURIComponent(datos.slug)}/borrar`, { estilo: datos.estilo?.id, clave, tomas: [toma] });
      avisar(`${clave}: borrada la toma ${toma}`);
      await recargarProyecto();
      refrescarVisor();
    } catch (e) { avisar(e.message, true); }
    return;
  }
  const bs = ev.target.closest("[data-borrar-salida]");
  if (bs) {
    const ruta = bs.dataset.borrarSalida, srt = /\.srt$/.test(ruta) ? null : srtDe({ ruta });
    if ((await preguntar({ titulo: "Borrar del disco", texto: `Se borra ${ruta}${srt ? " y sus subtítulos" : ""} para siempre (no va a la papelera). Se puede volver a generar con su botón.`, ok: "Borrar", tono: "mal" })) === null) return;
    try {
      await api("DELETE", `/api/proyectos/${encodeURIComponent(datos.slug)}/salida?ruta=${encodeURIComponent(ruta)}`);
      if (srt) await api("DELETE", `/api/proyectos/${encodeURIComponent(datos.slug)}/salida?ruta=${encodeURIComponent(srt.ruta)}`);
      avisar(`Borrado ${ruta}`);
      await recargarProyecto();
    } catch (e) { avisar(e.message, true); }
    return;
  }
  const de = ev.target.closest("[data-descartar]");
  if (de) {
    const [clave, toma] = de.dataset.descartar.split("|");
    const motivo = await preguntar({ titulo: `Descartar ${clave} · t${toma}`, texto: "¿Por qué? Queda anotado. La próxima vez que lances la etapa se generará otra toma para cubrir el hueco.", campo: true, ok: "✖ Descartar" });
    if (motivo === null) return;
    try {
      await api("POST", `/api/proyectos/${encodeURIComponent(datos.slug)}/descartar`, { estilo: datos.estilo?.id, clave, tomas: [toma], motivo });
      avisar(`✖ ${clave}: descartada la toma ${toma}`);
      await recargarProyecto();
      refrescarVisor();
    } catch (e) { avisar(e.message, true); }
  }
});

// ----------------------------------------------------------------- arranque
router();
sondearTrabajos();
sondearInfra();

// ------------------------------------------------------- pestaña corto automático
const CORTO = { gen: 0 };
const EST_CORTO = {
  pendiente: ["○", "pendiente"], en_curso: ["⏳", "en curso"], ok: ["✔", "hecho"], ya_hecho: ["✔", "ya estaba hecho"],
  no_aplica: ["–", "no aplica"], error: ["✖", "error"], interrumpido: ["⚠", "interrumpido"],
};
const minutos = (s) => (s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);

/* opciones del corto (se recuerdan al cambiar de subpestaña): formato, versiones, modelo de vídeo y escalador */
function opcionesCorto() {
  const o = prefs.corto || {};
  return { formato: o.formato_corto || "borrador", tomas_imagen: o.tomas_imagen || "", tomas_video: o.tomas_video || "",
    modelo: o.modelo || CFG.modelo_video, escalador: o.escalador || datos.estilo?.escalador || CFG.escalador, perfil: o.perfil || "" };
}

function leerFormCorto(f) {
  prefs.corto = { formato_corto: f.formato_corto.value, tomas_imagen: f.tomas_imagen.value, tomas_video: f.tomas_video.value,
    modelo: f.querySelector("[name=modelo]:checked")?.value || CFG.modelo_video,
    escalador: f.querySelector("[name=escalador]:checked")?.value || "", perfil: f.perfil?.value || "" };
}

function pintarCorto(c) {
  if (vista.sub === "modelos") { c.innerHTML = modelosCortoHTML(); return; }
  const slug = datos.slug, o = opcionesCorto();
  const form = formLanzar("Generar el corto entero", conEstilo(["corto", "--proyecto", slug]),
    ["formato_corto", "tomas_imagen", "tomas_video", "modelos", "escalador_corto", "perfil"], "Generar",
    { etapa: "corto", desc: "Hace seguidos todos los pasos que falten y lo monta al final." });
  c.innerHTML = `${ayudaHTML(INTRO.corto)}
    <section class="paso-bloque corto">
      <div class="lanzador">${form}</div>
      <div class="corto-plan" id="corto-plan"><p class="suave pequeño">🔎 Calculando qué hará cada paso…</p></div>
      <div class="resultados"><div class="resultados-cab"><span class="rc-tit" id="corto-tit">Progreso por etapas</span></div><div id="corto-registro"></div></div>
    </section>`;
  const f = c.querySelector("form.lanzar");
  // restaurar lo elegido antes (al volver de otra subpestaña o tras recargar)
  f.formato_corto.value = o.formato;
  f.tomas_imagen.value = o.tomas_imagen;
  f.tomas_video.value = o.tomas_video;
  f.querySelectorAll("[name=modelo]").forEach((r) => (r.checked = r.value === o.modelo));
  f.querySelectorAll("[name=escalador]").forEach((r) => (r.checked = r.value === o.escalador));
  if (o.perfil && f.perfil) f.perfil.value = o.perfil;
  const soloFinal = () => {
    const caja = f.querySelector(".solo-final"), si = f.formato_corto.value === "final";
    caja.hidden = !si;
    caja.querySelectorAll("input").forEach((i) => (i.disabled = !si));  // desactivado = no entra en la orden
  };
  soloFinal();
  activarForms(c);
  f.addEventListener("submit", async (ev) => {  // antes que el lanzador genérico: avisar si va para largo
    ev.preventDefault(); ev.stopImmediatePropagation();
    const r = CORTO.ultimo;
    if (r && r.total_seg > 1800 && (await preguntar({ titulo: "Generar el corto", ok: "Generar",
      texto: `Con estas opciones tardará unos ${minutos(r.total_seg)} (estimado). ¿Lo lanzo?` })) === null) return;
    lanzar(argvDe(f));
  }, true);
  f.addEventListener("change", () => { soloFinal(); leerFormCorto(f); f.dispatchEvent(new Event("input")); cargarCorto(f); });
  leerFormCorto(f);
  cargarCorto(f, true);
}

async function cargarCorto(f, seguir = false) {
  const gen = ++CORTO.gen, g = generacion;
  const o = opcionesCorto();
  const q = new URLSearchParams({ formato: o.formato, tomas_imagen: o.tomas_imagen || 1, tomas_video: o.tomas_video || 0,
    modelo: o.modelo, escalador: o.formato === "final" ? o.escalador : "", estilo: datos.estilo.id });
  for (;;) {
    let r;
    try { r = await api("GET", `/api/proyectos/${encodeURIComponent(datos.slug)}/corto?${q}`); }
    catch (e) { const p = $("#corto-plan"); if (p) p.innerHTML = `<div class="banda error pequeño">${esc(e.message)}</div>`; return; }
    if (gen !== CORTO.gen || g !== generacion || !document.body.contains(f)) return;
    CORTO.ultimo = r;
    $("#corto-plan").innerHTML = planCortoHTML(r);
    $("#corto-tit").innerHTML = `Progreso por etapas · <span class="rc-modelo">🎞️ ${esc(NOMBRE_MODELO_VIDEO[r.modelo] || r.modelo)}</span>`;
    $("#corto-registro").innerHTML = registroCortoHTML(r);
    if (!seguir || r.registro?.estado !== "en_curso") return;
    await new Promise((res) => setTimeout(res, 3000));
  }
}

function planCortoHTML(r) {
  const filas = r.plan.map((p) => {
    const paso = PASO[p.etapa] || { icono: "•" };
    const que = !p.aplica ? `<span class="suave">– no aplica: ${esc(p.motivo)}</span>`
      : p.etapa === "montaje" ? `une todo en <code>${esc(r.nombre_salida)}</code>`
      : p.faltan === 0 ? `<span class="ok-txt">✔ ya hecho (${p.elementos})</span>`
      : p.etapa === "acabado" ? `${p.faltan} de ${p.elementos} clip${p.elementos === 1 ? "" : "s"} por acabar`
      : `${p.faltan} ${p.etapa === "voz" ? (p.faltan === 1 ? "frase" : "frases") : (p.faltan === 1 ? "versión" : "versiones")} de ${p.elementos} elemento${p.elementos === 1 ? "" : "s"}`;
    return `<tr class="${p.aplica ? "" : "na"}"><td>${paso.icono}</td><td>${esc(p.nombre)}</td><td>${que}</td><td class="suave">${p.aplica && p.seg ? "≈ " + minutos(p.seg) : ""}</td></tr>`;
  }).join("");
  return `<div class="plan-corto"><div class="fila entre"><span class="etq-sec">Qué hará con estas opciones</span>
      <span>⏱ total ≈ <b>${minutos(r.total_seg)}</b> <span class="suave pequeño">(estimado)</span></span></div>
    <table>${filas}</table></div>`;
}

function registroCortoHTML(r) {
  const reg = r.registro;
  const sal = r.salida ? `<div class="rc-salida"><h3>Resultado</h3>${salidaHTML(r.salida, `🚀 corto automático · ${NOMBRE_MODELO_VIDEO[r.modelo] || r.modelo}`)}</div>`
    : `<p class="vacio pequeño">Aún no hay vídeo montado con estas opciones (<code>${esc(r.nombre_salida)}</code>).</p>`;
  if (!reg) return estadoSinRegistroHTML(r, sal);
  const ahora = Date.now() / 1000, o = reg.opciones || {};
  const estado = { en_curso: ["curso", "⏳ generando"], ok: ["ok", "🎉 terminado"], error: ["error", "✖ detenido por un error"],
    interrumpido: ["pendiente", "⚠ interrumpido (cancelado o web reiniciada)"] }[reg.estado] || ["", reg.estado];
  const dur = (reg.fin || ahora) - reg.inicio;
  const pasos = reg.pasos.map((p) => {
    const [ic, txt] = EST_CORTO[p.estado] || ["?", p.estado], paso = PASO[p.etapa] || { icono: "•" };
    const vivo = r.plan.find((x) => x.etapa === p.etapa);
    let barra = "";
    if (p.estado === "en_curso" && p.faltan > 0 && vivo && p.etapa !== "montaje") {
      const hechos = Math.max(0, Math.min(p.faltan, p.faltan - vivo.faltan));
      barra = `<div class="progreso"><span style="width:${Math.round((100 * hechos) / p.faltan)}%"></span></div><span class="pequeño">${hechos} de ${p.faltan}</span>`;
    }
    const t = p.estado === "en_curso" ? `${minutos(ahora - p.inicio)}${p.seg_estimados ? ` de ≈ ${minutos(p.seg_estimados)}` : ""}`
      : p.segundos != null && p.estado !== "ya_hecho" ? minutos(p.segundos) : "";
    const lineas = p.lineas?.length && p.estado !== "ya_hecho"
      ? `<details ${p.estado === "error" ? "open" : ""}><summary class="pequeño suave">registro</summary><pre class="log corto">${esc(p.lineas.join("\n"))}</pre></details>` : "";
    return `<li class="rc-paso rc-${p.estado}"><span class="rc-ic" title="${esc(txt)}">${ic}</span>
      <div class="rc-cuerpo"><div class="fila entre"><span>${paso.icono} <b>${esc(p.nombre)}</b> <span class="suave pequeño">· ${esc(txt)}${p.estado === "no_aplica" && p.motivo ? `: ${esc(p.motivo)}` : ""}</span></span>
        <span class="suave pequeño">${t}</span></div>${barra ? `<div class="rc-barra">${barra}</div>` : ""}${lineas}</div></li>`;
  }).join("");
  return `<div class="rc-cab">${chip(estado[1], estado[0])}<span class="suave pequeño">última vez ${esc(hace(reg.inicio))} · ${minutos(dur)}
      · ${esc(o.formato || "borrador")} · ${o.tomas_imagen || 1} versión/imagen · ${o.tomas_video || ""} vídeo/plano${o.escalador && o.formato === "final" ? ` · 🔍 ${esc(o.escalador)}` : ""} · 🖥️ ${esc(o.perfil || "")}</span></div>
    <ol class="registro-corto">${pasos}</ol>${sal}`;
}

/* sin registro de ejecución con este modelo (nunca lanzado, o lanzado antes de que hubiera un registro por modelo):
   el estado de cada paso según lo que ya hay en disco, calculado con el mismo plan que «Qué hará» */
function estadoSinRegistroHTML(r, sal) {
  const nombre = NOMBRE_MODELO_VIDEO[r.modelo] || r.modelo;
  const pasos = r.plan.map((p) => {
    const paso = PASO[p.etapa] || { icono: "•" };
    const montado = p.etapa === "montaje" && r.salida;
    const [cls, ic, txt] = !p.aplica ? ["no_aplica", "–", `no aplica: ${p.motivo}`]
      : montado ? ["ya_hecho", "✔", "montado"]
      : p.etapa !== "montaje" && p.faltan === 0 ? ["ya_hecho", "✔", `listo (${p.elementos})`]
      : ["pendiente", "○", p.etapa === "montaje" ? "sin montar" : `faltan ${p.faltan}`];
    return `<li class="rc-paso rc-${cls}"><span class="rc-ic">${ic}</span><div class="rc-cuerpo"><span>${paso.icono} <b>${esc(p.nombre)}</b>
      <span class="suave pequeño">· ${esc(txt)}</span></span></div></li>`;
  }).join("");
  const listo = r.plan.every((p) => !p.aplica || (p.etapa === "montaje" ? r.salida : p.faltan === 0));
  return `<div class="rc-cab">${chip(listo ? "✔ todo listo" : "◐ a medias", listo ? "ok" : "pendiente")}
      <span class="suave pequeño">Estado actual según lo que hay en disco y las opciones elegidas arriba (p. ej. versiones de vídeo por plano): no hay registro de una ejecución del corto automático con ${esc(nombre)}
      en esta variante (o es anterior a que hubiera uno por modelo). Al lanzarlo, aquí se verá su progreso paso a paso.</span></div>
    <ol class="registro-corto">${pasos}</ol>${r.salida ? sal : ""}`;
}

/* subpestaña Modelos: qué modelo trabaja en cada paso con las opciones elegidas en «Generar» */
function modelosCortoHTML() {
  const o = opcionesCorto(), g = datos.guion, esp = datos.esperados || {}, conVoz = g.con_voz !== false;
  const hechos = (m) => datos.items.filter((i) => i.etapa === "video")
    .reduce((n, i) => n + i.tomas.filter((t) => t.estado === "hecha" && t.modelo === m).length, 0);
  const secciones = [
    ...["referencias", "vistas", "keyframes", esp.keyframes_fin && "keyframes_fin"].filter(Boolean)
      .map((e) => [e, MODELOS[e].filter((m) => m.v === modeloDefecto(e))]),
    ["musica", MODELOS.musica],
    conVoz ? ["voz_diseno", MODELOS.voz_diseno.filter((m) => m.v === "")] : null,
    conVoz ? ["voz", MODELOS.voz.filter((m) => !m.campo || m.v === "")] : null,
    ["video", MODELOS.video.filter((m) => m.v === o.modelo)],
    o.formato !== "borrador" ? ["acabado", MODELOS.acabado.filter((m) => !m.campo || (o.formato === "final" && m.v === o.escalador))] : null,
    ["montaje", MODELOS.montaje],
  ].filter(Boolean);
  const cajas = secciones.map(([etapa, ms]) => {
    const paso = PASO[etapa], color = GRUPOS.find((x) => x.id === paso.grupo)?.color;
    return `<div class="mc-sec" style="--c:${color}"><div class="mc-cab">${paso.icono} ${esc(paso.nombre)}</div>
      ${ms.map((m) => `<div class="modelo mc-modelo"><div class="m-cab"><b>${esc(m.n)}</b></div>
        ${m.de ? `<div class="suave pequeño">${esc(m.de)}</div>` : ""}
        <div class="fila chips">${chip("💾 " + m.tam)}${chip("⏱ " + m.t)}${etapa === "video" ? chip(`${hechos(m.v)} clips hechos con él`, "ok") : ""}</div>
        <div class="pequeño m-uso">${esc(m.uso)}</div></div>`).join("")}</div>`;
  }).join("");
  return `<p class="suave">Los modelos que usa cada paso con las opciones elegidas en <a href="#/p/${encodeURIComponent(datos.slug)}/corto.generar">Generar</a>:
      ${chip("🏁 " + o.formato)} ${chip("🎞️ " + (NOMBRE_MODELO_VIDEO[o.modelo] || o.modelo))}${o.formato === "final" ? " " + chip("🔍 " + o.escalador) : ""}.
      Todo corre en local en la GPU (sin servicios de pago); el montaje, en este equipo.</p>
    <div class="mc-rejilla">${cajas}</div>
    <p class="suave pequeño">⏱ medidos en aurora (H100) con el modelo ya cargado; la primera vez se suma la carga.</p>`;
}
