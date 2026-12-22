"use strict";
/* Vistas de un proyecto: resumen, guion, etapas (tomas), montaje. Usa las utilidades de app.js y los textos de textos.js. */

const prefs = { descartadas: false, jsonEditar: false, sub: {}, corto: null };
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
  // al cambiar de pestaña, arriba; al cambiar de subpestaña, donde empieza el contenido (la barra sigue a la vista)
  const nav = $(".nav-proy");
  if (otraPestaña || !nav) window.scrollTo(0, 0);
  else if (window.scrollY > nav.offsetTop) window.scrollTo(0, nav.offsetTop);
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
      ${v.portada ? `<img src="${urlMini(datos.slug, v.portada, 120)}" alt="">` : '<span class="var-vacia">🎨</span>'}
      <span class="var-txt"><b>${esc(v.nombre)}${v.principal ? " <span class='suave'>★</span>" : ""}</b>
        <span class="var-barra"><span style="width:${pct}%"></span></span><span class="var-pct">${pct} %</span></span></button>`;
  }).join("");
  const libres = CFG.estilos.filter((e) => !tiene.has(e.id));
  const nueva = libres.length ? `<details class="var-nueva"><summary>➕ Probar otro estilo</summary><div class="var-menu">
      <p class="suave pequeño">Misma historia, guion, música y voz; se generan de nuevo las imágenes y el vídeo en el estilo elegido.</p>
      ${libres.map((e) => `<button class="var-op" data-nueva-variante="${esc(e.id)}"><b>${esc(e.nombre)}</b><span class="suave pequeño">${esc(e.descripcion || "")}</span></button>`).join("")}
    </div></details>` : "";
  return `<div class="variantes"><span class="var-et">🎨 Estilo</span>${pastillas}${nueva}</div>`;
}

const planosDe = () => (datos.guion ? datos.guion.escenas.flatMap((e) => e.planos.map((p) => ({ ...p, escena: e }))) : []);
const itemDe = (clave) => datos.items?.find((i) => i.clave === clave);

function elegidaDe(clave) {
  const it = itemDe(clave);
  if (!it) return null;
  const t = it.tomas.find((x) => x.id === it.elegida && x.estado === "hecha") || it.tomas.find((x) => x.estado === "hecha");
  return t && t.archivo?.existe ? t : null;
}

/* subpestañas de cada pestaña: [id, nombre, cuenta]; con una sola parte, ninguna */
function subpestañas(pestaña) {
  const g = datos.guion;
  if (pestaña === "resumen") return [["estado", "Estado"], ["storyboard", "Storyboard"], ["videos", "Vídeos", datos.videos?.length || 0]];
  if (pestaña === "guion") return g
    ? [["general", "General"], ["personajes", "Personajes", g.personajes.length], ["localizaciones", "Localizaciones", g.localizaciones.length],
      ["escenas", "Escenas y planos", planosDe().length], ["json", "shots.json"]]
    : [["general", "General"], ["json", "shots.json"]];
  if (pestaña === "montaje") return [["animatic", "Animatic"], ["final", "Montaje final"], ["hojas", "Hojas de contacto", datos.revision.filter((f) => f.tipo === "imagen").length]];
  if (pestaña === "corto") return [["generar", "Generar"], ["modelos", "Modelos"]];
  const pasos = PASOS.filter((p) => p.pestaña === pestaña && p.campos);
  if (pasos.length < 2) return [];
  return pasos.map((p) => {
    const esp = datos.esperados?.[p.etapa], res = datos.resumen?.[p.etapa];
    return [p.etapa, p.nombre, esp ? `${res?.elegidas || 0}/${esp}` : p.opcional ? "—" : null];
  });
}

function pintarProyecto() {
  const g = datos.guion, slug = datos.slug;
  const enCurso = pestañasTrabajo(datos.trabajo);
  const subs = subpestañas(vista.pestaña);
  if (subs.length && !subs.some(([id]) => id === vista.sub)) vista.sub = subs[0][0];
  if (vista.sub) prefs.sub[vista.pestaña] = vista.sub;
  const pest = PESTAÑAS.map(([id, n, d]) => `<a href="#/p/${encodeURIComponent(slug)}/${id}" title="${esc(d)}${enCurso.has(id) ? " · ⏳ trabajando ahora" : ""}"
    class="${id === vista.pestaña ? "activa" : ""} ${enCurso.has(id) ? "trabajando" : ""}">${icono(id)}<span>${n}</span></a>`).join("");
  const pActual = PESTAÑAS.find(([id]) => id === vista.pestaña);
  const subNav = subs.length ? `<nav class="subpestañas"><span class="sub-ruta">${icono(vista.pestaña)}${esc(pActual?.[1] || "")}<i>›</i></span>${subs.map(([id, n, cnt]) =>
    `<a href="#/p/${encodeURIComponent(slug)}/${vista.pestaña}.${id}" class="${id === vista.sub ? "activa" : ""}">${esc(n)}${cnt != null && cnt !== "" ? `<span class="sub-cnt">${esc(cnt)}</span>` : ""}</a>`).join("")}</nav>` : "";
  const titulo = g?.titulo || datos.encargo?.titulo || datos.propuesta?.titulo || slug;
  $("#app").innerHTML = `
    <div class="cabecera-proy">
      ${datos.portada ? `<img class="mini-portada" src="${urlMini(slug, datos.portada, 320)}" alt="">` : ""}
      <div><a class="volver pequeño" href="#/">← Proyectos</a><h1>${esc(titulo)}</h1>
        <div class="fila chips suave">${esc(slug)} · creado ${esc(hace(datos.creado))}
          ${g ? `${chip(`⏱ ${g.duracion_objetivo_s} s objetivo`)} ${g.con_voz === false ? chip("🔇 sin voz") : chip("🎙️ con narración")}` : ""}</div>
      </div>
    </div>
    ${variantesHTML()}
    <div id="banda"></div>
    <div class="nav-proy"><nav class="pestañas">${pest}</nav>${subNav}</div>
    <section id="contenido"></section>`;
  pintarBanda();
  const c = $("#contenido");
  if (!g && vista.pestaña !== "guion") {
    c.innerHTML = `<div class="banda aviso">📝 ${esc(datos.error || "Falta el guion")}. Hasta que exista no se puede generar nada.</div>
      <p><a href="#/p/${encodeURIComponent(slug)}/guion">Ir a la pestaña Guion →</a></p>${zonaBorrarHTML()}`;
    return;
  }
  ({ resumen: pintarResumen, guion: pintarGuion, montaje: pintarMontaje, corto: pintarCorto }[vista.pestaña] || pintarEtapas)(c);
  if (["guion", "audio"].includes(vista.pestaña) && datos.variantes?.length > 1) {
    c.insertAdjacentHTML("afterbegin", `<div class="banda compartido pequeño">🔗 ${vista.pestaña === "guion" ? "El guion" : "La música y las voces"}
      ${vista.pestaña === "guion" ? "es" : "son"} de la historia: ${vista.pestaña === "guion" ? "lo comparten" : "las comparten"} todas las variantes de estilo
      (${datos.variantes.map((v) => esc(v.nombre)).join(", ")}).</div>`);
  }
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
  b.innerHTML = t ? `<div class="banda curso"><div class="fila entre"><span>⏳ En curso: <code>${esc(t.orden)}</code></span>
      <a href="#/t/${t.id}">Ver en Trabajos →</a></div><pre class="log corto" id="cola-log"></pre></div>` : "";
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
function pintarResumen(c) {
  if (vista.sub === "storyboard") return pintarStoryboard(c);
  if (vista.sub === "videos") return pintarVideos(c);
  const slug = datos.slug, res = datos.resumen || {}, esp = datos.esperados || {}, g = datos.guion;
  let num = 0;
  const grupos = GRUPOS.map((gr) => {
    const pasosGr = PASOS.filter((p) => p.grupo === gr.id && (!p.opcional || esp[p.etapa]));
    const pasos = pasosGr.map((p) => {
      num++;
      let cuerpo;
      if (p.etapa === "guion") cuerpo = `<span class="cnt el">✔ ${g.escenas.length} escena${g.escenas.length === 1 ? "" : "s"} · ${planosDe().length} planos</span>`;
      else if (p.etapa === "montaje") {
        const n = datos.finales.filter((f) => f.tipo === "video").length;
        cuerpo = n ? `<span class="cnt el">🎬 ${n} vídeo${n > 1 ? "s" : ""} montado${n > 1 ? "s" : ""}</span>` : '<span class="suave pequeño">sin montar</span>';
      } else if ((p.etapa === "voz" || p.etapa === "voz_diseno") && g.con_voz === false) cuerpo = '<span class="suave pequeño">sin voz (no aplica)</span>';
      else cuerpo = contadores(res[p.etapa], esp[p.etapa]) + barra(res[p.etapa]?.elegidas || 0, esp[p.etapa]);
      const pest = PESTAÑAS.find(([id]) => id === p.pestaña);
      return `<a class="paso" href="#/p/${encodeURIComponent(slug)}/${p.pestaña}${p.sub ? "." + p.sub : ""}" style="--c:${gr.color}" title="Ir a la pestaña ${esc(pest?.[1] || "")}">
        <span class="num">${num}</span>
        <div class="paso-titulo"><span class="paso-icono">${p.icono}</span><h3>${esc(p.nombre)}</h3></div>
        <p class="paso-desc">${esc(p.desc || "")}</p>
        <div class="paso-cuerpo">${cuerpo}</div>
        <span class="paso-pest">${pest ? `${icono(pest[0])} ${esc(pest[1])} →` : ""}</span></a>`;
    }).join("");
    const n = pasosGr.length;
    return `<div class="grupo" style="--c:${gr.color};--n:${n}"><div class="grupo-cab">${gr.icono} ${gr.nombre}</div><div class="grupo-pasos">${pasos}</div></div>`;
  }).join("");
  c.innerHTML = `
    <h2 class="primero">Estado del proyecto${datos.variantes?.length > 1 ? ` <span class="suave">· ${esc(datos.estilo.nombre)}</span>` : ""}</h2>
    ${barraEstado(datos.progreso, slug) || '<p class="suave">No se pudo calcular el estado.</p>'}
    ${avisosHTML()}
    <h2>Proceso y pestañas</h2>
    <p class="suave">Del relato al corto, en orden: cada paso parte de lo elegido en el anterior. Pulsa un paso para ir a su pestaña.
      ⭐ = elegidos de los que pide el guion.</p>
    <div class="pipeline">${grupos}</div>
    ${LEYENDA}
    ${zonaBorrarHTML()}`;
}

/* 🗑 borrar la variante activa o el proyecto entero: plegado al final de Resumen › Estado; pide escribir el nombre */
function zonaBorrarHTML() {
  const v = datos.estilo, vs = datos.variantes || [];
  const varias = datos.guion && v && vs.length > 1, principal = vs.find((x) => x.id === v?.id)?.principal;
  const ocupado = !!datos.trabajo;
  return `<details class="zona-borrar" data-zona-borrar><summary>🗑 Borrar… <span class="suave pequeño">· ${varias ? "esta variante de estilo o " : ""}el proyecto entero (no se puede deshacer)</span></summary>
    <div class="zb-cuerpo">
      ${varias ? `<div class="zb-op"><div><b>Variante «${esc(v.nombre)}»</b>
          <p class="suave pequeño">${principal ? "Es la principal (★, el estilo del guion): no se borra sola. Cambia antes el estilo del guion en Guion › shots.json, o borra el proyecto entero."
            : "Sus referencias, fotogramas, vídeos, acabados, montajes y hojas de contacto. El guion, la música y las voces se quedan: son de la historia."}
          <span data-ocupa="var"></span></p></div>
        <button class="peligro" data-borrar-variante="${esc(v.id)}" ${principal || ocupado ? "disabled" : ""}>Borrar la variante</button></div>` : ""}
      <div class="zb-op"><div><b>Proyecto «${esc(datos.guion?.titulo || datos.slug)}»</b>
          <p class="suave pequeño">Todo: relato, encargo, guion, música, voces${vs.length > 1 ? ` y las ${vs.length} variantes de estilo` : ", imágenes y vídeos"}. <span data-ocupa="proy"></span></p></div>
        <button class="peligro" data-borrar-proyecto ${ocupado ? "disabled" : ""}>Borrar el proyecto</button></div>
      ${ocupado ? '<p class="pequeño">⏳ Hay un trabajo en curso en este proyecto: espera a que acabe para borrar.</p>' : ""}
    </div></details>`;
}

const megasGb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(0.1, b / 1e6).toFixed(1)} MB`);

document.addEventListener("toggle", async (ev) => {
  const det = ev.target;
  if (!det.matches?.("details[data-zona-borrar]") || !det.open || det.dataset.cargado) return;
  det.dataset.cargado = "1";
  try {
    const o = await api("GET", `/api/proyectos/${encodeURIComponent(datos.slug)}/ocupa`);
    const pon = (sel, x) => { const el = det.querySelector(sel); if (el && x) el.textContent = x.archivos ? `Ocupa ${megasGb(x.bytes)} en ${x.archivos} archivo${x.archivos > 1 ? "s" : ""}.` : "Está vacía."; };
    pon('[data-ocupa="proy"]', o);
    pon('[data-ocupa="var"]', o.variantes[datos.estilo?.id]);
  } catch { /* sin tamaño no pasa nada */ }
}, true);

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
      if (!await confirmarBorrado(`Borrar la variante ${nombre}`, `Se borra estilos/${e}/ de «${slug}»: referencias, fotogramas, vídeos y montajes de este estilo. El guion, la música y las voces se quedan.`, e)) return;
      const r = await api("DELETE", `/api/proyectos/${encodeURIComponent(slug)}/variantes/${encodeURIComponent(e)}?confirmar=${encodeURIComponent(e)}`);
      avisar(`🗑 Variante ${nombre} borrada (${megasGb(r.bytes)} liberados).`);
      guardarEstilo(slug, "");
      datos = await cargarDetalle(slug);
      pintarProyecto();
    } else {
      if (!await confirmarBorrado(`Borrar el proyecto ${slug}`, `Se borra la carpeta entera del proyecto: relato, guion, música, voces y todas las variantes de estilo con sus imágenes y vídeos.`, slug)) return;
      const r = await api("DELETE", `/api/proyectos/${encodeURIComponent(slug)}?confirmar=${encodeURIComponent(slug)}`);
      guardarEstilo(slug, "");
      datos = null;
      avisar(`🗑 Proyecto ${slug} borrado (${megasGb(r.bytes)} liberados).`);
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
      : `<div class="hueco">${etiqueta}: —</div>`;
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
  const modelo = fmt === "video" || (fmt === "final" && !mod) ? null : NOMBRE_MODELO_VIDEO[mod || CFG.modelo_video] || mod;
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
        <video controls preload="none" poster="${urlMini(slug, f, 640)}" src="${urlArchivo(slug, f)}"></video>
        <div class="vf-pie"><div class="vf-tit"><span class="vf-ic">${t.icono}</span><b>${esc(t.nombre)}</b>
          ${etiquetaDuracion(f)}${t.modelo ? `<span class="vf-modelo">${esc(t.modelo)}</span>` : ""}</div>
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

function opcionesFiltro(etapa) {
  const g = datos.guion;
  if (etapa === "referencias") return [["Personajes", g.personajes.map((p) => [p.id, p.nombre])], ["Localizaciones", g.localizaciones.map((l) => [l.id, l.id])]];
  if (etapa === "vistas") return [["Personajes", g.personajes.filter((p) => p.tipo !== "objeto").map((p) => [p.id, p.nombre])]];
  if (etapa === "voz_diseno") return [["Hablantes", hablantesDe()]];
  if (etapa === "keyframes_fin") return g.escenas.map((e) => [`Escena ${e.id}`, e.planos.filter(conFin).map((p) => [p.id, p.id])]).filter(([, ops]) => ops.length);
  return g.escenas.map((e) => [`Escena ${e.id}`, [[e.id, `🎬 ${e.id} entera`, "escena"], ...e.planos.map((p) => [p.id, p.id, e.id])]]);
}

function campoHTML(c, paso) {
  const sel = (name, ops, def) => `<select name="${name}">${ops.map(([v, t]) => `<option value="${esc(v)}" ${v === def ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  const td = TOMAS_DEF()[paso?.etapa];
  switch (c) {
    case "filtro": {
      const porEscena = !["referencias", "vistas", "voz_diseno"].includes(paso.etapa);
      return `<div class="campo ancho"><span class="etq">🎯 Qué generar</span>
      <div class="selector">${opcionesFiltro(paso.etapa).map(([grupo, ops]) => `<span class="sel-grupo"><i>${esc(grupo)}</i>${ops.map(([v, t, esc_]) =>
        `<label class="sel-chip ${esc_ === "escena" ? "escena" : ""}"><input type="checkbox" name="filtro" value="${esc(v)}" ${esc_ === "escena" ? `data-escena-todo="${esc(v)}"` : esc_ ? `data-de-escena="${esc(esc_)}"` : ""}>${esc(t)}</label>`).join("")}</span>`).join("")}</div>
      <small>Sin marcar nada = todo.${porEscena ? " Marcar «escena entera» equivale a marcar todos sus planos." : ""} Lo ya hecho no se repite: solo se generan las versiones que falten.</small></div>`;
    }
    case "tomas": return paso.etapa === "video"
      ? `<div class="campo">🔢 Versiones por plano<input name="tomas" type="number" min="1" max="8" placeholder="${td}">
      <span class="modo-tomas pequeño">
        <label title="Completa lo que falte: con 2 hechas y N = 3 genera 1; con 3 hechas no hace nada."><input type="radio" name="nueva_toma" value="" checked> hasta N</label>
        <label title="Genera N nuevas aunque ya haya hechas (otras semillas), sin descartar las que tienes: con 3 hechas y N = 2 acabas con 5."><input type="radio" name="nueva_toma" value="on"> N más</label></span>
      <small>«Hasta N» completa lo que falte; «N más» añade N aunque ya haya. Vacío = ${td}; se cuentan por modelo.</small></div>`
      : `<label class="campo">🔢 Versiones por ${esc(paso.elemento)}<input name="tomas" type="number" min="1" max="8" placeholder="${td}">
      <small>Cuántas candidatas quieres para elegir. Solo se generan las que falten: con 2 hechas y pidiendo 2, no hace nada (las descartadas no cuentan). Vacío = ${td}.</small></label>`;
    case "modelos": return modelosCampo(paso?.etapa === "corto" ? "video" : paso?.etapa, paso?.etapa === "corto" ? "🧠 Modelo de vídeo" : "🧠 Modelo");
    case "formato_corto": return `<label class="campo">🏁 Hasta dónde${sel("formato_corto", [["borrador", "✏️ borrador · rápido (por defecto)"], ["estandar", "📺 estándar · + interpolar a 24 fps"], ["final", "🖥️ final · + interpolar y escalar a 1080p"]], "borrador")}
      <small>Todo se genera en borrador; estándar y final añaden ✨ Acabado (escalador del estilo: ${esc(datos.estilo?.escalador || CFG.escalador)}) y tardan bastante más.</small></label>`;
    case "tomas_imagen": return `<label class="campo">🖼️ Versiones por imagen<input name="tomas_imagen" type="number" min="1" max="4" placeholder="1">
      <small>Referencias y fotogramas (las vistas, la música y las voces van de una en una). Vacío = 1.</small></label>`;
    case "tomas_video": return `<label class="campo">🎞️ Versiones de vídeo por plano<input name="tomas_video" type="number" min="1" max="4" placeholder="${CFG.tomas.video}">
      <small>Se monta la primera; las demás quedan para elegir luego en 🎞️ Vídeo. Vacío = ${CFG.tomas.video}.</small></label>`;
    case "formato": {
      const fs = Object.keys(CFG.formatos).filter((f) => paso?.etapa !== "acabado" || f !== CFG.formato_por_defecto);
      return `<label class="campo">📐 Formato${sel("formato", fs.map((f) => [f, `${FORMATOS_AYUDA[f]?.[0] || ""} ${f} · ${FORMATOS_AYUDA[f]?.[1] || ""}`]), CFG.formato_mejora)}
      <small>${paso?.etapa === "acabado" ? "Estándar solo interpola; final interpola y escala a 1080p (ver la tabla)." : "Resolución de salida: usa lo mejor que haya de cada plano (ver la vista previa)."}</small></label>`;
    }
    case "escalador_corto": return `<div class="campo ancho solo-final" hidden>${modelosCampo("escalado", "🔍 Escalador del acabado · solo en final (1080p)")}</div>`;
    case "escalador": return `<label class="campo">🔍 Escalador${sel("escalador", [["esrgan", "Real-ESRGAN (rápido, 2D)"], ["seedvr2", "SeedVR2 (textura, lento)"]], datos.estilo?.escalador || CFG.escalador)}
      <small>Solo actúa si el formato escala a 1080p (final).</small></label>`;
    case "perfil": return `<span class="aviso-maq pequeño"></span><label class="maq-sel" title="Máquina donde se ejecuta: debe estar encendida (pestaña Servidores)">🖥️${sel("perfil", CFG.perfiles.map((p) => {
      const m = INFRA.find((x) => x.nombre === p);
      return [p, `${p}${m ? (m.estado === "encendida" ? " · 🟢 encendida" : m.estado === "parcial" ? " · 🟡 a medias" : " · ⚪ apagada") : ""}`];
    }), CFG.perfil_por_defecto)}</label>`;
    case "nueva_toma": return `<label class="campo check"><input type="checkbox" name="nueva_toma"> ➕ Versiones extra
      <small>${paso.etapa === "voz" ? "Vuelve a leer cada frase aunque ya esté hecha, sin borrar la anterior: para comparar." : "Genera N versiones más de cada plano aunque ya haya hechas, sin descartar las anteriores: para probar otra semilla."}</small></label>`;
    case "sin_subtitulos": return `<label class="campo check"><input type="checkbox" name="sin_subtitulos"> 💬 Sin subtítulos en la imagen<small>Por defecto el animatic lleva los subtítulos grabados en la imagen; el .srt se genera igual.</small></label>`;
    case "sin_video": return `<label class="campo check"><input type="checkbox" name="sin_video"> 🖼️ Solo fotogramas<small>Ignora los clips: fotogramas con zoom lento (útil antes de generar vídeo).</small></label>`;
    case "subtitulos_quemados": return `<label class="campo check"><input type="checkbox" name="subtitulos_quemados"> 💬 Subtítulos en la imagen<small>Además de la pista que se activa en el reproductor, los graba en la imagen.</small></label>`;
    case "etapa_contact": return `<label class="campo">🗂️ Etapa${sel("etapa_contact", [["referencias", "referencias"], ["vistas", "vistas"], ["keyframes", "fotogramas"], ["keyframes_fin", "fotogramas finales"], ["video", "vídeo"]], "keyframes")}
      <small>Una imagen con todas las tomas de esa etapa.</small></label>`;
  }
  return "";
}
const OPCION = { tomas: "--tomas", modelo: "--modelo", formato: "--formato", escalador: "--escalador",
  formato_corto: "--formato", tomas_imagen: "--tomas-imagen", tomas_video: "--tomas-video",
  motor: "--motor", perfil: "--perfil", etapa_contact: "--etapa", modelo_musica: null };

function argvDe(form) {
  const argv = JSON.parse(form.dataset.base), filtro = [];
  for (const [k, v] of new FormData(form).entries()) {
    if (k === "filtro") filtro.push(v);
    else if (k in OPCION) { if (OPCION[k] && String(v).trim() !== "") argv.push(OPCION[k], String(v).trim()); }
    else if (v === "on") argv.push("--" + k.replace(/_/g, "-"));
  }
  if (filtro.length) argv.splice(argv.indexOf("--etapa") + 2, 0, "--planos", filtro.join(","));
  return argv;
}

function formLanzar(titulo, icono, base, campos, boton = "▶ Lanzar", paso = null, extra = "") {
  const conPerfil = campos.includes("perfil");
  return `<form class="tarjeta lanzar" data-base='${esc(JSON.stringify(base))}'>
    <div class="lanzar-cab"><h3>${icono} ${esc(titulo)}</h3>
      <div class="lanzar-acc">${conPerfil ? campoHTML("perfil", paso) : ""}
      <button ${datos.trabajo ? "disabled title='hay un trabajo en curso en este proyecto'" : ""}>${esc(boton)}</button></div></div>
    ${paso?.desc ? `<p class="suave pequeño lanzar-desc">${esc(paso.desc)}</p>` : ""}
    <div class="campos">${campos.filter((c) => c !== "perfil").map((c) => campoHTML(c, paso)).join("")}</div>
    <div class="orden pequeño">Equivale a: <code></code></div>${extra}</form>`;
}

function activarForms(c) {
  c.querySelectorAll("form.lanzar").forEach((f) => {
    const ver = () => {
      f.querySelector(".orden code").textContent = "orq " + argvDe(f).join(" ");
      const av = f.querySelector(".aviso-maq");
      if (av && f.perfil) {
        const m = INFRA.find((x) => x.nombre === f.perfil.value);
        av.innerHTML = m && m.estado !== "encendida" ? `⚠ no está lista: <a href="#/servidores">enciéndela</a>` : "";
      }
    };
    // «escena entera» marca (y bloquea) sus planos: solo se envía la escena
    f.querySelectorAll("[data-escena-todo]").forEach((e) => e.addEventListener("change", () => {
      f.querySelectorAll(`[data-de-escena="${e.dataset.escenaTodo}"]`).forEach((x) => { x.checked = e.checked; x.disabled = e.checked; });
    }));
    f.addEventListener("input", ver);
    f.addEventListener("change", ver);
    f.addEventListener("submit", (ev) => { ev.preventDefault(); lanzar(argvDe(f)); });
    ver();
  });
}

/* fichas de los modelos de una etapa, siempre a la vista; las que se pueden elegir son el selector del formulario */
function fichaModelo(m, def, hayEleccion) {
  const elegible = !!m.campo, porDefecto = elegible ? m.v === def : m.def;
  const marca = elegible ? (porDefecto ? '<span class="m-def">★ por defecto</span>' : "")
    : `<span class="m-siempre">${hayEleccion ? "siempre" : "el único"}</span>`;
  const cuerpo = `<div class="m-cab"><b>${esc(m.n)}</b>${marca}</div>
    ${m.de ? `<div class="suave pequeño">${esc(m.de)}</div>` : ""}
    <div class="fila chips">${chip("💾 " + m.tam)}${chip("⏱ " + m.t)}</div>
    <div class="pequeño m-uso">${esc(m.uso)}</div>`;
  return elegible
    ? `<label class="modelo op" title="Usar ${esc(m.n)}"><input type="radio" name="${m.campo}" value="${esc(m.v)}" ${porDefecto ? "checked" : ""}><span class="m-check">✔</span>${cuerpo}</label>`
    : hayEleccion ? `<div class="modelo fijo">${cuerpo}</div>`
    : `<div class="modelo op unico" title="Es el único modelo para este paso"><span class="m-check">✔</span>${cuerpo}</div>`;  // como una elegida
}

function modelosCampo(etapa, titulo = "🧠 Modelo") {
  const ms = MODELOS[etapa] || [];
  if (!ms.length) return "";
  const campo = ms.find((m) => m.campo)?.campo;
  const def = campo === "modelo" ? CFG.modelo_video : campo === "escalador" ? (datos.estilo?.escalador || CFG.escalador) : "";
  const varios = ms.filter((m) => m.campo).length > 1;
  return `<div class="campo ancho modelos-campo"><span class="etq">${titulo}${varios ? ' <span class="suave">· pulsa una ficha para cambiarlo</span>' : ""}</span>
    <div class="modelos-rejilla">${ms.map((m) => fichaModelo(m, def, varios)).join("")}</div>
    <small>⏱ medidos en aurora (H100) con el modelo ya cargado; la primera vez se suma la carga.</small></div>`;
}

// ----------------------------------------------------------- pestañas de etapa
/* una subpestaña por paso (Referencias › Vistas, Música y voz › Narración…): se pinta solo el paso elegido */
function pintarEtapas(c) {
  const pasos = PASOS.filter((p) => p.pestaña === vista.pestaña && p.campos);
  const etapas = pasos.map((p) => p.etapa);
  const items = datos.items.filter((i) => etapas.includes(i.etapa));
  const usados = new Set();
  const resultados = Object.fromEntries(pasos.map((p) => [p.etapa, resultadosHTML(p.etapa, items.filter((i) => i.etapa === p.etapa), usados)]));
  const p = pasos.find((x) => x.etapa === vista.sub) || pasos[0];
  const its = items.filter((i) => i.etapa === p.etapa);
  const ndesc = its.reduce((n, i) => n + i.tomas.filter(descartadaVisible).length, 0);
  let cuerpo;
  if (p.opcional && !datos.esperados?.[p.etapa] && !its.length) {
    cuerpo = `<section class="banda info pequeño">${p.icono} <b>${esc(p.nombre)}</b>: ningún plano del guion lo usa. Para que un plano
      acabe en una imagen concreta, ponle <code>"modo_video": "flf2v"</code> y describe el final en <code>"prompt_fotograma_fin"</code>
      (pestaña Guion).</section>`;
  } else {
    const avisoVoz = p.etapa === "voz" && !elegidaDe("voz/narrador")
      ? '<div class="banda aviso pequeño">⚠ Antes hay que diseñar la voz del narrador (subpestaña Diseño de voz) y elegirla: la narración la clona.</div>' : "";
    const tabla = p.etapa === "acabado" ? `<section class="info-formatos"><h3>Formatos de acabado</h3>${tablaFormatos()}</section>` : "";
    const form = formLanzar(p.nombre, p.icono, conEstilo(["run", "--proyecto", datos.slug, "--etapa", p.etapa]), p.campos, "▶ Lanzar", p, avisoVoz);
    const resto = items.filter((i) => !usados.has(i.clave)).map((i) => [i, i.clave]);
    cuerpo = `${tabla}<section class="paso-bloque" style="--c:${GRUPOS.find((g) => g.id === p.grupo).color}">
      <div class="lanzador">${form}</div>
      <div class="resultados"><div class="resultados-cab"><span class="rc-tit">Resultados · ${esc(p.nombre)}</span>
        <span class="res-herr">${LEYENDA}<label class="check pequeño"><input type="checkbox" id="ver-desc" ${prefs.descartadas ? "checked" : ""}> mostrar descartadas (${ndesc})</label></span></div>
      ${resultados[p.etapa] || '<p class="vacio pequeño">Aún no hay nada: lánzalo arriba.</p>'}
      ${resto.length && p === pasos[pasos.length - 1] ? bloque("Otros", "", resto) : ""}</div></section>`;
  }
  c.innerHTML = `<div class="intro">${INTRO[vista.pestaña] || ""}</div>${cuerpo}`;
  activarForms(c);
  $("#ver-desc")?.addEventListener("change", (e) => { prefs.descartadas = e.target.checked; pintarProyecto(); });
}

function tablaFormatos() {
  const def = CFG.formato_por_defecto, gen = CFG.formatos[def];
  return `<table class="formatos"><tr><th>Formato</th><th>Calidad</th><th>↔ Interpola a 24 fps</th><th>🔍 Escala a</th><th>🎬 Montaje a</th><th></th></tr>
    ${Object.entries(CFG.formatos).map(([n, f]) => { const [ic, cal, ay] = FORMATOS_AYUDA[n] || ["", "", ""];
      return `<tr class="${n === def ? "actual" : ""}"><td><span class="fmt-ic">${ic}</span> <b>${n}</b>${n === def ? " <span class='suave pequeño'>(así se genera)</span>" : ""}</td>
      <td>${esc(cal)}</td><td>${f.interpolar ? "✔" : "—"}</td><td>${f.escalar_a ? f.escalar_a.join("×") : "—"}</td><td>${(f.escalar_a || f.video).join("×")}</td>
      <td class="suave">${esc(ay)}</td></tr>`; }).join("")}</table>
    <p class="suave pequeño">Los fotogramas (${gen.keyframe.join("×")}) y el vídeo (${gen.video.join("×")}) se generan siempre en ${esc(def)}, que es rápido.
      Aquí el formato decide cómo se mejoran los clips elegidos: estándar los interpola a 24 fps y final, además, los escala a 1080p.</p>`;
}

/* resultados de una etapa: por personaje, por escena (tira de película), etc.; marca en `usados` lo que pinta */
function resultadosHTML(etapa, items, usados) {
  const coger = (clave) => { const it = items.find((i) => i.clave === clave); if (it) usados.add(clave); return it; };
  const g = datos.guion, bloques = [];
  if (etapa === "referencias") {
    const pers = g.personajes.map((p) => [coger(`ref/${p.id}/frente`), p.tipo === "objeto"
      ? `📜 <b>${esc(p.nombre)}</b><div class="suave pequeño">objeto · ${esc(p.descripcion_visual)}</div>`
      : `🧍 <b>${esc(p.nombre)}</b><div class="suave pequeño">de frente · ${esc(p.descripcion_visual)}</div>`]).filter(([it]) => it);
    if (pers.length) bloques.push(bloque("🧍 Personajes", "De frente, cuerpo entero, fondo neutro", pers));
    const locs = g.localizaciones.map((l) => [coger(`loc/${l.id}`), `📍 <b>${esc(l.id)}</b><div class="suave pequeño">${esc(l.descripcion || "")}</div>`]).filter(([it]) => it);
    if (locs.length) bloques.push(bloque("📍 Localizaciones", "Lugares vacíos, sin personajes", locs));
  } else if (etapa === "vistas") {
    for (const p of g.personajes) {
      const its = [["tres_cuartos", "🔄 Tres cuartos", "se usa en los fotogramas"], ["perfil", "↪️ Perfil", "se usa en los fotogramas"]]
        .map(([v, n, uso]) => [coger(`ref/${p.id}/${v}`), `<b>${n}</b><div class="suave pequeño">${uso}</div>`]).filter(([it]) => it);
      if (its.length) bloques.push(bloque(`🧍 ${esc(p.nombre)}`, "", its));
    }
  } else if (etapa === "musica" || etapa === "voz_diseno") {
    const its = items.map((i) => (usados.add(i.clave), [i, etapa === "musica" ? "🎵 <b>Banda sonora completa</b>"
      : i.clave === "voz/narrador" ? `🎙️ <b>Narrador</b><div class="suave pequeño">${esc(g.narrador.voz)}</div>` : `💬 <b>${esc(i.clave.split("/")[1])}</b>`]));
    if (its.length) bloques.push(bloque("", etapa === "musica" ? `${g.musica_global}${g.musica_tags ? ` · ${g.musica_tags}` : ""}` : "", its));
  } else if (etapa === "acabado") {
    for (const e of g.escenas) {
      const its = e.planos.map((p) => [p, coger(`int/${p.id}`), coger(`acab/${p.id}`)]).filter(([, a, b]) => a || b);
      if (its.length) bloques.push(`<section class="bloque pelicula"><div class="escena-cab"><h3>🎬 Escena ${e.id}</h3><span class="pequeño">${esc(e.resumen)} · 📍 ${esc(e.localizacion)}</span></div>
        <div class="tira">${its.map(([p, a, b]) => `<div class="item">
          <div class="item-cab">${etiquetaPlano(p)}</div>
          <div class="cols-acab">${columnaHTML(a, "↔ Interpolado · 24 fps")}${columnaHTML(b, "🔍 Escalado · 1080p")}</div></div>`).join("")}</div></section>`);
    }
  } else {
    const pref = { keyframes: [["kf", ""]], keyframes_fin: [["kf_fin", "🏁 final"]], video: [["vid", ""]],
      voz: [["nar", "🎙️ narración"], ["dlg", "💬 diálogo"]] }[etapa] || [];
    for (const e of g.escenas) {
      const its = e.planos.flatMap((p) => pref.map(([pr, sub], k) => [coger(`${pr}/${p.id}`),
        etapa === "keyframes_fin" ? etiquetaFin(p) : etiquetaPlano(p, sub, k > 0 && etapa === "acabado")])).filter(([it]) => it);
      if (its.length) bloques.push(bloque(`🎬 Escena ${e.id}`, `${e.resumen} · 📍 ${e.localizacion}`, its, true));
    }
  }
  return bloques.join("");
}

function etiquetaPlano(p, sub = "", compacta = false) {
  const cab = `<div><b>${esc(p.id)}</b>${sub ? ` · ${sub}` : ""}</div>`;
  if (compacta) return cab;
  return `${cab}<div class="suave pequeño">⏱ ${esc(p.duracion_s)} s · ${esc(p.encuadre || "")}</div>
    <div class="pequeño plano-accion">${esc(p.accion || "")}</div>${p.modo_video === "estatico" ? chip("estático: sin vídeo") : ""}${conFin(p) ? chip("🏁 inicio y fin", "", "Este plano lleva además un fotograma final (bloque «Fotograma final» más abajo)") : ""}`;
}

const conFin = (p) => p.modo_video === "flf2v" && !!p.prompt_fotograma_fin;

/* cabecera de un fotograma final: el inicial elegido del que parte y el cambio que pide el guion */
function etiquetaFin(p) {
  const ini = img(`kf/${p.id}`, 160, "fin-ini");
  return `<div><b>${esc(p.id)}</b> · 🏁 final</div>
    <div class="fin-de">${ini ? `<div class="fin-ini-caja">${ini}<span>inicio elegido</span></div>` : '<span class="hueco pequeño">sin inicio elegido</span>'}
      <div class="pequeño plano-accion">→ ${esc(p.prompt_fotograma_fin || "")}</div></div>`;
}

function bloque(titulo, sub, its, pelicula = false) {
  const cab = titulo || sub ? `<div class="${pelicula ? "escena-cab" : "bloque-cab"}">${titulo ? `<h3>${titulo}</h3>` : ""}${sub ? `<span class="pequeño">${esc(sub)}</span>` : ""}</div>` : "";
  return `<section class="bloque ${pelicula ? "pelicula" : ""}">${cab}
    <div class="${pelicula ? "tira" : ""}">${its.map(([it, etiqueta]) => itemHTML(it, etiqueta)).join("")}</div></section>`;
}

function estadoItem(it) {
  const primera = it.tomas.find((t) => t.estado === "hecha");
  const estado = it.elegida
    ? chip(`⭐ t${it.elegida}${it.eleccion === "auto" ? " (auto)" : ""}`, "elegida", it.eleccion === "auto" ? "Elegida automáticamente (la primera hecha) al usarla; elige otra si prefieres" : "Elegida")
    : primera ? chip(`sin elegir · se usará t${primera.id}`, "pendiente", "Si no eliges, se usa automáticamente la primera hecha") : chip("sin elegir", "pendiente");
  return `<div class="item-estado">${estado}${it.rondas ? `<span class="suave pequeño">ronda ${it.rondas}</span>` : ""}</div>`;
}

/* las descartadas sin archivo (borradas o fallidas) no se enseñan: siguen anotadas en estado.json */
const descartadaVisible = (t) => t.estado === "descartada" && !!t.archivo?.existe;

function tomasDe(it) {
  const visibles = it.tomas.filter((t) => t.estado !== "descartada");
  const desc = prefs.descartadas ? it.tomas.filter(descartadaVisible) : [];
  return `<div class="tomas">${visibles.map((t) => tomaHTML(it, t)).join("") || '<span class="suave pequeño">todas descartadas: vuelve a lanzar la etapa</span>'}
      ${desc.length ? `<div class="sep-desc">✖ descartadas</div>${desc.map((t) => tomaHTML(it, t)).join("")}` : ""}</div>`;
}

function itemHTML(it, etiqueta) {
  return `<div class="item">
    <div class="item-cab">${etiqueta}${estadoItem(it)}<code class="pequeño suave">${esc(it.clave)}</code></div>
    ${tomasDe(it)}</div>`;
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

function tomaHTML(it, t) {
  const slug = datos.slug, a = t.archivo, elegida = it.elegida === t.id;
  let media;
  if (a && a.existe && a.tipo === "audio") {
    media = `<div class="audio-caja">${t.texto ? `<div class="texto pequeño">“${esc(t.texto.trim())}”</div>` : ""}
      <audio controls preload="none" src="${urlArchivo(slug, a)}"></audio></div>`;
  } else if (a && a.existe && (a.tipo === "imagen" || a.tipo === "video")) {
    const retrato = it.clave.startsWith("ref/") ? " retrato" : "";
    media = `<div class="media${retrato}" data-ver="${esc(it.clave)}|${t.id}"><img loading="lazy" src="${urlMini(slug, a)}" alt="${esc(it.clave)} t${t.id}">
      ${a.tipo === "video" ? '<span class="play">▶</span>' : ""}</div>`;
  } else {
    media = `<div class="media sin">${t.borrada ? "🗑️ archivo borrado del disco" : t.estado === "error" ? "⚠ " + esc((t.error || "error").slice(0, 160)) : a && !a.existe ? "archivo no encontrado" : esc(ESTADOS[t.estado]?.[1] || t.estado)}</div>`;
  }
  const est = elegida ? "elegida" : t.estado;
  const [ico, nom, ayuda] = ESTADOS[est] || ["", est, ""];
  const extra = [motorVoz(it.clave, t.workflow), t.modelo && "🧠 " + t.modelo, t.escalador && "🔍 " + t.escalador, t.tam,
    t.wer != null && t.wer !== "" ? `WER ${Math.round(parseFloat(t.wer) * 100)}%` : null].filter(Boolean);
  const libre = !datos.trabajo;
  const puede = t.estado !== "descartada" && t.estado !== "encolada" && libre;
  return `<div class="toma ${est}">
    ${media}
    <div class="pie">
      <div class="fila"><b>t${esc(t.id)}</b>${chip(`${ico} ${nom}`, est, ayuda)}${extra.map((x) => chip(x)).join("")}
        ${t.duracion_s ? `<span class="chip" title="tiempo de generación">⏱ ${Math.round(t.duracion_s)} s</span>` : ""}</div>
      ${t.motivo ? `<div class="suave pequeño">${t.estado === "descartada" ? "✖ " : "🗒️ "}${esc(t.motivo)}</div>` : ""}
      <div class="fila">
        ${t.estado === "hecha" && !elegida ? `<button class="mini" data-elegir="${esc(it.clave)}|${t.id}" ${libre ? "" : "disabled"}>⭐ Elegir</button>` : ""}
        ${puede ? `<button class="mini sec" data-descartar="${esc(it.clave)}|${t.id}">✖ Descartar</button>` : ""}
        ${a && a.existe && libre ? `<button class="mini borrar" data-borrar="${esc(it.clave)}|${t.id}" title="Borrar el archivo del disco">🗑️</button>` : ""}
      </div>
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
  const indic = enc ? [enc.notas, ...(enc.indicaciones || [])].filter(Boolean) : [];
  const gen = enc?.guion;
  const encargo = enc ? `<div class="tarjeta encargo"><h3>📮 Encargo</h3><div class="fila chips">
      ${enc.titulo ? chip("📖 " + enc.titulo) : ""}${enc.duracion_objetivo_s ? chip(`⏱ ${enc.duracion_objetivo_s} s`) : ""}
      ${enc.estilo ? chip("🎨 " + (CFG.estilos.find((e) => e.id === enc.estilo)?.nombre || enc.estilo)) : ""}
      ${enc.escenas ? chip(`🎬 ${enc.escenas} escenas`) : ""}${enc.con_voz != null ? chip(enc.con_voz ? "🎙️ con narración" : "🔇 sin voz") : ""}
      ${gen ? chip(`✍️ ${NOMBRE_MOTOR[gen.motor] || gen.motor} ${gen.modelo}`) : ""}</div>
      ${indic.map((x) => `<p class="cita">🗒️ ${esc(x)}</p>`).join("")}</div>` : "";
  c.innerHTML = `
    <div class="intro">El <b>guion de planos</b> (<code>shots.json</code>) traduce el relato a lo que se va a generar: quién aparece y
      cómo es, dónde ocurre, y cada plano con su duración, encuadre, acción, prompt de imagen, movimiento y narración. Todo lo demás sale de aquí.</div>
    ${guionGeneral(g)}
    ${encargo}
    ${datos.relato ? `<details class="tarjeta"><summary>📖 Relato original (${datos.relato.split(/\s+/).length} palabras)</summary><div class="relato">${esc(datos.relato)}</div></details>` : ""}
    ${rehacerGuionHTML()}`;
  montarRehacerGuion(c);
}

async function pintarJson(c) {
  const slug = datos.slug;
  const { texto, fallido } = await api("GET", `/api/proyectos/${encodeURIComponent(slug)}/guion`);
  c.innerHTML = `
    <div class="fila entre">
      <div class="conmutador"><button class="${prefs.jsonEditar ? "sec" : ""}" data-json="ver">🔎 Ver (coloreado)</button><button class="${prefs.jsonEditar ? "" : "sec"}" data-json="editar">✏️ Editar</button></div>
      ${prefs.jsonEditar ? `<span class="fila"><span class="suave pequeño">Se valida contra el esquema antes de guardar (copia en shots.json.bak)</span>
        <button class="sec" id="g-validar">Validar</button><button id="g-guardar">Guardar</button></span>` : `<span class="fila"><button class="mini sec" data-plegar="1">⊞ Desplegar todo</button><button class="mini sec" data-plegar="0">⊟ Plegar todo</button></span>`}
    </div>
    ${fallido ? `<div class="banda aviso pequeño">⚠ Aún no hay guion válido: esto es el <b>último intento del guionista</b>, que no pasó la validación
      (<code>guion_fallido.json</code>). Pulsa ✏️ Editar, corrige lo que diga Validar y Guarda: se convierte en el guion.</div>` : ""}
    <ul class="mensajes" id="g-msg"></ul>
    ${prefs.jsonEditar ? `<textarea class="codigo" id="g-texto" spellcheck="false" placeholder="Aún no hay guion.">${esc(texto)}</textarea>`
      : `<div class="json">${texto ? jsonArbol(texto) : '<span class="suave">vacío</span>'}</div>`}`;
  c.querySelectorAll("[data-json]").forEach((b) => b.addEventListener("click", () => { prefs.jsonEditar = b.dataset.json === "editar"; pintarJson(c); }));
  c.querySelectorAll("[data-plegar]").forEach((b) => b.addEventListener("click", () => c.querySelectorAll(".json details").forEach((d) => (d.open = b.dataset.plegar === "1"))));
  if (!prefs.jsonEditar) return;
  const enviar = async (soloValidar) => {
    try {
      const r = await api("PUT", `/api/proyectos/${encodeURIComponent(slug)}/guion${soloValidar ? "?solo_validar=true" : ""}`, { texto: $("#g-texto").value });
      $("#g-msg").innerHTML = [...r.errores.map((e) => `<li class="err">✗ ${esc(e)}</li>`), ...r.avisos.map((a) => `<li>⚠ ${esc(a)}</li>`),
        r.ok ? `<li style="color:var(--ok)">✓ ${r.guardado ? "guardado" : "válido"}${r.resumen ? ` · ${esc(r.resumen)}` : ""}</li>` : ""].join("");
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

function guionGeneral(g) {
  const planos = planosDe(), suma = planos.reduce((s, p) => s + p.duracion_s, 0);
  return `<div class="tarjeta ficha-general">
    <h3>${esc(g.titulo)}</h3>
    <div class="fila chips">${chip("🎨 estilo principal: " + (CFG.estilos.find((e) => e.id === g.estilo)?.nombre || g.estilo), "", "El estilo con el que se creó; puedes probar otros desde la cabecera (🎨 Estilo)")}${chip("🌐 " + g.idioma)}
      ${chip(`⏱ ${suma} s de ${g.duracion_objetivo_s} s objetivo`)}${chip(`🎬 ${g.escenas.length} escena${g.escenas.length === 1 ? "" : "s"} · ${planos.length} planos`)}${chip(g.con_voz === false ? "🔇 sin voz" : "🎙️ con narración")}</div>
    <div class="fg-datos">${[["🎙️", "Narrador", `${g.narrador.voz}${g.narrador.tono_general ? ", tono " + g.narrador.tono_general : ""}`],
      ["🎵", "Música", g.musica_global],
      ["🏷️", "Etiquetas musicales", [g.musica_tags, g.musica_bpm && g.musica_bpm + " bpm", g.musica_tonalidad].filter(Boolean).join(", ")]]
      .filter(([, , v]) => v).map(([ic, n, v]) => `<div class="fg-fila"><span class="fg-et">${ic} ${n}</span> · ${esc(v)}</div>`).join("")}</div></div>`;
}

function guionPersonajes(g) {
  return `<div class="rejilla ancha">${g.personajes.map((p) => `<div class="tarjeta ficha-pers">
    <div class="fp-img">${img(`ref/${p.id}/frente`, 240) || '<span class="hueco">sin referencia</span>'}</div>
    <div><h3>${esc(p.nombre)} <code class="suave pequeño">${esc(p.id)}</code>${p.tipo === "objeto" ? " " + chip("objeto") : ""}</h3>
      ${mb("👤", "Aspecto", p.descripcion_visual)}${mb("👕", "Vestuario", p.vestuario)}
      ${(p.rasgos_clave || []).length ? mb("🔑", "Rasgos clave (se repiten en cada prompt)", `<div class="fila chips">${p.rasgos_clave.map((r) => chip(r)).join("")}</div>`, true) : ""}
      ${mb("🗣️", "Voz", p.voz)}
      <details class="mb"><summary class="mb-et">🖼️ Prompt de referencia</summary><p class="pequeño suave">${esc(p.prompt_referencia)}</p></details></div></div>`).join("")}</div>`;
}

function guionLocalizaciones(g) {
  return `<div class="rejilla">${g.localizaciones.map((l) => `<div class="tarjeta ficha-loc">
    <div class="fl-img">${img(`loc/${l.id}`, 480) || '<span class="hueco">sin referencia</span>'}</div>
    <h3>${esc(l.id)}</h3>${mb("📝", "Descripción", l.descripcion)}${mb("💡", "Luz", l.luz)}
    ${(l.paleta || []).length ? mb("🎨", "Paleta", `<div class="paleta">${l.paleta.map((c) => `<span style="background:${esc(c)}" title="${esc(c)}"></span>`).join("")}</div>`, true) : ""}
    <details class="mb"><summary class="mb-et">🖼️ Prompt de referencia</summary><p class="pequeño suave">${esc(l.prompt_referencia)}</p></details></div>`).join("")}</div>`;
}

function guionEscenas(g) {
  return g.escenas.map((e) => `<details class="escena-g" open>
    <summary class="escena-cab"><h3>Escena ${esc(e.id)}</h3><span>${esc(e.resumen)}</span>
      <span class="pequeño">· ${e.planos.length} planos · ${e.planos.reduce((s, p) => s + p.duracion_s, 0)} s</span></summary>
    <div class="escena-cuerpo">
    <div class="fila chips">${chip("📍 " + e.localizacion)}${chip("🎭 " + e.ambiente)}${chip("🎵 " + e.musica)}</div>
    <div class="planos-g">${e.planos.map((p) => `<div class="plano-g">
      <div class="pg-img">${img(`kf/${p.id}`, 320) || '<span class="hueco">sin fotograma</span>'}</div>
      <div class="fila entre"><b>${esc(p.id)}</b><span class="pequeño suave">⏱ ${p.duracion_s} s · ${esc(p.encuadre)} · ${esc(p.transicion_entrada)}</span></div>
      ${mb("🎬", "Acción", p.accion)}${mb("🎥", "Cámara", p.camara)}
      ${p.narracion ? mb("🎙️", "Narración", `<span class="cita">“${esc(p.narracion)}”</span>${p.emocion_narracion ? ` <span class="suave pequeño">(${esc(p.emocion_narracion)})</span>` : ""}`, true) : ""}
      ${p.dialogo ? mb("💬", `Diálogo · ${esc(p.dialogo.personaje)}`, `<span class="cita">“${esc(p.dialogo.texto)}”</span>`, true) : ""}
      <div class="fila chips">${(p.personajes || []).map((x) => chip("🧍 " + x)).join("")}${chip("🎞️ " + p.modo_video)}${conFin(p) ? chip("🏁 inicio y fin") : ""}</div>
      <details class="mb"><summary class="mb-et">🖼️ Prompts de imagen y movimiento</summary><p class="pequeño suave">🖼️ ${esc(p.prompt_fotograma)}</p>${p.prompt_fotograma_fin ? `<p class="pequeño suave">🏁 ${esc(p.prompt_fotograma_fin)}</p>` : ""}<p class="pequeño suave">🎞️ ${esc(p.prompt_movimiento)}</p></details>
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
function salidaHTML(f, etiqueta) {
  const slug = datos.slug, borrar = datos.trabajo ? "" : `<button class="mini borrar" data-borrar-salida="${esc(f.ruta)}" title="Borrar del disco">🗑️</button>`;
  const bajar = `<a class="mini bajar" href="${urlArchivo(slug, f)}" download="${esc(f.nombre)}" title="Descargar a este equipo (${megas(f.bytes)})">⬇️ Descargar</a>`;
  if (f.tipo === "video") return `<div class="tarjeta salida">
      <video controls preload="none" poster="${urlMini(slug, f, 640)}" src="${urlArchivo(slug, f)}"></video>
      <div class="fila entre"><span class="fila"><b>${esc(f.nombre)}</b>${etiquetaDuracion(f)}</span><span class="salida-acc">${bajar}${borrar}</span></div>
      <div class="suave pequeño">${etiqueta ? esc(etiqueta) + " · " : ""}${megas(f.bytes)} · ${esc(hace(f.mtime))}</div></div>`;
  if (f.tipo === "imagen") return `<div class="tarjeta salida"><a href="${urlArchivo(slug, f)}" target="_blank">
      <img loading="lazy" src="${urlMini(slug, f, 480)}" style="width:100%"></a>
      <div class="fila entre"><span class="pequeño">${esc(f.nombre)}</span>${borrar}</div><div class="suave pequeño">${esc(hace(f.mtime))}</div></div>`;
  return `<span class="salida-otro">📄 <a href="${urlArchivo(slug, f)}" target="_blank">${esc(f.nombre)}</a>
    <a class="mini bajar" href="${urlArchivo(slug, f)}" download="${esc(f.nombre)}" title="Descargar">⬇️</a> ${borrar}</span>`;
}

function pintarMontaje(c) {
  const slug = datos.slug, base = (cmd) => conEstilo([cmd, "--proyecto", slug]);
  const esAnimatic = (f) => /_(animatic|video)(_|\.)/.test(f.nombre);
  const anim = datos.finales.filter(esAnimatic), fin = datos.finales.filter((f) => !esAnimatic(f));
  const hojas = datos.revision.filter((f) => f.tipo === "imagen");
  const lista = (fs, etq, vacio) => {
    const vids = fs.filter((f) => f.tipo !== "otro" && f.tipo !== "audio"), otros = fs.filter((f) => !vids.includes(f));
    return `<div class="finales">${vids.map((f) => salidaHTML(f, etq(f))).join("") || `<p class="vacio pequeño">${vacio}</p>`}</div>
      ${otros.length ? `<div class="fila pequeño otros-salida">Subtítulos y otros: ${otros.map((f) => salidaHTML(f)).join("")}</div>` : ""}`;
  };
  const sec = (form, cab, cuerpo) => `<section class="paso-bloque" style="--c:${GRUPOS[3].color}"><div class="lanzador">${form}</div>
    <div class="resultados"><div class="resultados-cab"><span class="rc-tit">${cab}</span></div>${cuerpo}</div></section>`;
  const herramienta = `<div class="modelos-campo suelto">${modelosCampo("montaje", "🧠 Herramienta")}</div>`;
  let cuerpo;
  if (vista.sub === "final") {
    cuerpo = herramienta + sec(formLanzar("Montaje final", "🎬", base("assemble"), ["formato", "escalador", "subtitulos_quemados"], "▶ Montar",
        { desc: "El corto terminado con el mejor clip de cada plano. Formato = resolución de salida (1080p en «final»); escalador = qué clips acabados usar si los hay de los dos (no vuelve a escalar nada: eso se hace en ✨ Acabado)." },
        `<div class="previsto">${PREVISTO.slug === slug ? PREVISTO.html : PREVISTO.cargando}</div>`),
      "Montaje final (final/)", lista(fin, (f) => /_(borrador|estandar)(_[a-z0-9]+)?\./.test(f.nombre) ? "🚀 corto automático" : "montaje final", "Aún no hay montaje final."));
  } else if (vista.sub === "hojas") {
    cuerpo = sec(formLanzar("Hojas de contacto", "🗂️", base("contact"), ["etapa_contact"], "▶ Generar", { desc: "Todas las tomas de una etapa en una sola imagen, para revisarlas de un vistazo." }),
      "Hojas de contacto (revision/)", `<div class="rejilla">${hojas.map((f) => salidaHTML(f)).join("") || '<p class="vacio pequeño">No hay hojas.</p>'}</div>`);
  } else {
    cuerpo = herramienta + sec(formLanzar("Animatic", "🧪", base("animatic"), ["sin_subtitulos", "sin_video"], "▶ Montar", { desc: "Montaje rápido de prueba en borrador, con los clips de vídeo elegidos o, si aún no hay, con los fotogramas." }),
      "Animatics (final/)", lista(anim, (f) => f.nombre.includes("_video") ? "con clips de vídeo" : "con fotogramas", "Aún no hay animatics."));
  }
  c.innerHTML = `<div class="intro">${INTRO.montaje}</div>${cuerpo}`;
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
  escalado: ["🔍", "escalado", "El clip acabado (interpolado y escalado): la mejor calidad."],
  interpolado: ["↔", "interpolado", "El clip interpolado a 24 fps, sin escalar."],
  crudo: ["🎞️", "clip crudo", "El clip de vídeo elegido, tal cual salió del modelo."],
  fotograma: ["🖼️", "fotograma", "Sin vídeo: el fotograma clave con un zoom lento."],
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
      const media = a?.existe ? `<div class="prev-media" ${ver}><img loading="lazy" src="${urlMini(datos.slug, a, 200)}" alt="">${a.tipo === "video" ? '<span class="play">▶</span>' : ""}</div>`
        : '<div class="prev-media vacia">—</div>';
      return `<div class="prev-plano t-${p.tipo} ${p.aviso ? "falta" : ""}" title="${esc(p.detalle + (p.aviso ? "\n⚠ " + p.aviso : ""))}">
        ${media}<div class="prev-txt"><b>${esc(p.plano)}</b><span class="prev-tipo">${ic} ${nombre}${p.toma && p.tipo !== "fotograma" ? ` · t${esc(p.toma)}` : ""}</span>
        <span class="prev-det">${esc(p.detalle)}</span>${p.aviso ? `<span class="prev-aviso">⚠ ${esc(p.aviso)}</span>` : ""}</div></div>`;
    }).join("");
    return `<div class="prev-escena"><span class="prev-esc">🎬 ${esc(e)}</span><div class="prev-planos">${cartas}</div></div>`;
  }).join("");
  const [w, h] = r.tam;
  return `<div class="previsto-cab"><b>🔎 Qué clip entrará en cada plano</b>
      <span class="suave pequeño">formato «${esc(r.formato)}» · ${w}×${h}${CFG.formatos[r.formato]?.escalar_a ? ` · escalador ${esc(r.escalador)}` : ""} · se actualiza al cambiar el formato</span></div>
    <div class="prev-resumen">${resumen}${estado}</div>${escenas}`;
}

// --------------------------------------------------------- acciones de tomas
/* visor flotante de una toma: imagen/vídeo/audio grande, sus datos y las mismas acciones que en la tarjeta
   (elegir, descartar, borrar), con anterior/siguiente por las tomas visibles de la pestaña (también con ← →) */
const VISOR = { clave: null, tid: null, idx: 0 };
const listaVisor = () => [...new Set([...document.querySelectorAll("#contenido [data-ver]")].map((e) => e.dataset.ver))];

function verToma(clave, tid) {
  const it = itemDe(clave), t = it?.tomas.find((x) => x.id === tid);
  if (!t) return;
  const lista = listaVisor(), i = lista.indexOf(`${clave}|${tid}`);
  Object.assign(VISOR, { clave, tid }, i >= 0 ? { idx: i } : {});
  const a = t.archivo, url = a?.existe ? urlArchivo(datos.slug, a) : null;
  const media = !url ? `<div class="visor-vacio">${t.borrada ? "🗑️ Archivo borrado del disco" : "Sin archivo"}</div>`
    : a.tipo === "video" ? `<video controls autoplay loop src="${url}"></video>`
    : a.tipo === "audio" ? `<audio controls autoplay src="${url}"></audio>` : `<img src="${url}">`;
  const elegida = it.elegida === tid && t.estado === "hecha", libre = !datos.trabajo;
  const est = elegida ? "elegida" : t.estado, [ico, nom, ayuda] = ESTADOS[est] || ["", est, ""];
  const puede = t.estado !== "descartada" && t.estado !== "encolada" && libre;
  const acciones = [
    elegida ? (it.eleccion === "auto" ? '<span class="suave pequeño">elegida automáticamente (la primera hecha)</span>' : "")
      : t.estado === "hecha" ? `<button class="mini" data-elegir="${esc(clave)}|${esc(tid)}" ${libre ? "" : "disabled"}>⭐ Elegir</button>` : "",
    puede ? `<button class="mini sec" data-descartar="${esc(clave)}|${esc(tid)}">✖ Descartar</button>` : "",
    a?.existe && libre ? `<button class="mini borrar" data-borrar="${esc(clave)}|${esc(tid)}" title="Borrar el archivo del disco">🗑️ Borrar</button>` : "",
    !libre ? '<span class="suave pequeño">hay un trabajo en curso: acciones bloqueadas</span>' : "",
  ].join("");
  const pos = i >= 0 ? i : VISOR.idx, n = lista.length;
  const filas = [["Estado", `${ico} ${nom}`], ["Semilla", t.seed], ["Modelo", t.modelo], ["Escalador", t.escalador],
    ["Tamaño", t.tam], ["Origen", t.origen], ["WER", t.wer != null && t.wer !== "" ? `${Math.round(parseFloat(t.wer) * 100)} %` : null],
    ["Máquina", t.instancia], ["Workflow", t.workflow], ["Tiempo de generación", t.duracion_s ? `${t.duracion_s} s` : null],
    ["Motivo", t.motivo], ["Archivo", a?.ruta]].filter(([, v]) => v != null && v !== "");
  $("#visor-cuerpo").innerHTML = `
    <div class="visor-cab">
      <button class="visor-nav" data-visor-mover="-1" ${i >= 0 && i === 0 || !n ? "disabled" : ""} title="Anterior (←)">◀</button>
      <div class="visor-tit"><b>${esc(clave)} · toma ${esc(tid)}</b> ${chip(`${ico} ${nom}`, est, ayuda)}
        ${n ? `<span class="suave pequeño">${i >= 0 ? pos + 1 : "–"} / ${n}</span>` : ""}</div>
      <div class="visor-acc">${acciones}</div>
      <button class="visor-nav" data-visor-mover="1" ${(i >= 0 ? i >= n - 1 : VISOR.idx >= n) || !n ? "disabled" : ""} title="Siguiente (→)">▶</button>
    </div>
    <div class="visor-media">${media}</div>
    <div class="meta"><table>${filas.map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join("")}</table>
    ${t.prompt ? `<details><summary>Prompt</summary><pre>${esc(t.prompt)}</pre></details>` : ""}</div>`;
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
  const mov = ev.target.closest("[data-visor-mover]");
  if (mov) return moverVisor(Number(mov.dataset.visorMover));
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
    const ok = await preguntar({ titulo: `🗑️ Borrar ${clave} · t${toma} del disco`,
      texto: `Se borra el archivo para siempre (no va a la papelera).${elegida ? " Es la toma ELEGIDA: el elemento quedará sin elegir." : ""} La toma queda anotada como descartada (con su semilla y prompt) y la próxima ejecución de la etapa generará otra si hace falta.`,
      ok: "🗑️ Borrar", tono: "mal" });
    if (ok === null) return;
    try {
      await api("POST", `/api/proyectos/${encodeURIComponent(datos.slug)}/borrar`, { estilo: datos.estilo?.id, clave, tomas: [toma] });
      avisar(`🗑️ ${clave}: borrada la toma ${toma}`);
      await recargarProyecto();
      refrescarVisor();
    } catch (e) { avisar(e.message, true); }
    return;
  }
  const bs = ev.target.closest("[data-borrar-salida]");
  if (bs) {
    const ruta = bs.dataset.borrarSalida;
    if ((await preguntar({ titulo: "🗑️ Borrar del disco", texto: `Se borra ${ruta} para siempre (no va a la papelera). Se puede volver a generar con su botón.`, ok: "🗑️ Borrar", tono: "mal" })) === null) return;
    try {
      await api("DELETE", `/api/proyectos/${encodeURIComponent(datos.slug)}/salida?ruta=${encodeURIComponent(ruta)}`);
      avisar(`🗑️ Borrado ${ruta}`);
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
  const form = formLanzar("Generar corto", "🚀", conEstilo(["corto", "--proyecto", slug]),
    ["formato_corto", "tomas_imagen", "tomas_video", "modelos", "escalador_corto", "perfil"], "▶ Generar corto",
    { etapa: "corto", desc: `Todas las etapas seguidas en la variante ${datos.estilo?.nombre || ""}, solo lo que falte, y el montaje al final.` });
  c.innerHTML = `<div class="intro">${INTRO.corto}</div>
    <section class="paso-bloque corto" style="--c:${GRUPOS[0].color}">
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
    ["referencias", MODELOS.referencias], ["vistas", MODELOS.vistas], ["keyframes", MODELOS.keyframes],
    esp.keyframes_fin ? ["keyframes_fin", MODELOS.keyframes_fin] : null,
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
