/* Nube: conectar Dropbox y subir o bajar proyectos enteros (orq nube …). */
"use strict";

const ESTADO_NUBE = {
  al_dia: ["ok", "hecho", "En los dos sitios", "Aquí y en la nube hay lo mismo"],
  sin_subir: ["n-subir", "subir", "Cambios sin subir", "Has cambiado algo aquí desde la última vez"],
  nube_nueva: ["n-bajar", "bajar", "La nube es más nueva", "Se subió desde otro equipo: bájalo antes de seguir"],
  conflicto: ["error", "aviso", "Cambios en los dos sitios", "Hay cambios aquí y otra versión en la nube: elige cuál se queda"],
  solo_aqui: ["n-subir", "equipo", "Solo en este equipo", "Aún no tiene copia en la nube: súbelo"],
  solo_nube: ["n-bajar", "nube", "Solo en la nube", "Bájalo para trabajar con él en este equipo"],
};
const gigas = (b) => (b == null ? "—" : bytesTxt(b));
const fotoNube = (slug, titulo) => `<img loading="lazy" src="${DEMO.portada(slug)}" alt="${esc(titulo || slug)}" onerror="this.remove()">`;

/* Proyectos: tarjetas de los que solo están en la nube */
async function pintarFuera() {
  const gen = generacion;
  let fuera;
  try { fuera = await api("GET", "/api/nube/fuera"); } catch { return; }
  const caja = $("#app .fichas");
  if (gen !== generacion || vista.tipo !== "inicio" || !caja || !fuera.length) return;
  caja.querySelector(".vacio")?.remove();
  caja.querySelectorAll(".en-nube").forEach((x) => x.remove());
  caja.insertAdjacentHTML("beforeend", fuera.map((p) => `<div class="ficha en-nube" ${datosOrden(p.titulo || p.slug, Date.parse((p.fecha || "").replace(" ", "T")) / 1000, -1, p.ficha.duracion_objetivo_s)}>
      <div class="portada">${p.portada ? fotoNube(p.slug, p.titulo) : ""}<span class="sello">${icono("nube")}${p.trabajando ? "Descargando…" : "Solo en la nube"}</span>${p.trabajando ? "" : `<button class="sello se-bajar" data-nube="bajar|${esc(p.slug)}|" title="Descargar para abrirlo · ${gigas(p.bytes)}" aria-label="Solo en la nube: descargar «${esc(p.titulo || p.slug)}» para abrirlo">${icono("nube")}Solo en la nube<i>${icono("bajar")}</i></button>`}<div class="po-rot"><small>Kinora presenta</small><h3>${esc(p.titulo || p.slug)}</h3><p class="po-cred"><span>${p.ficha.planos ? `${p.ficha.escenas} escena${p.ficha.escenas === 1 ? "" : "s"} · ${p.ficha.planos} planos` : ""}</span><span>${p.ficha.estilo ? esc(nombreEstilo(p.ficha.estilo)) : ""}</span></p></div></div>
      <div class="ficha-cuerpo">
        <p class="fi-meta" title="${esc(p.slug)}"><span title="Última subida">Subido el ${esc(p.fecha)}</span>${p.ficha.duracion_objetivo_s ? `<span title="Duración">${icono("trabajos")}${p.ficha.duracion_objetivo_s} s</span>` : ""}</p>
        <div class="fila entre">${p.trabajando ? chip("Descargando", "trabajando") : `<button class="n-bajar" data-nube="bajar|${esc(p.slug)}|">${icono("bajar")}Descargar para abrirlo · ${gigas(p.bytes)}</button>`}</div></div></div>`).join(""));
  ordenarCartelera();
}

function cuentaHTML(n) {
  const pct = n.total ? Math.min(100, Math.round((100 * n.usado) / n.total)) : 0, nivel = pct >= 90 ? "rojo" : pct >= 75 ? "ambar" : "verde";
  return `<div class="nube-uso">
    ${n.total ? `<div class="nu-esp"><p><span><b>${gigas(Math.max(0, n.total - n.usado))}</b> libres</span><span>${gigas(n.usado)} de ${gigas(n.total)}</span></p><span class="nu-barra ${nivel}"><i style="width:${pct}%"></i></span></div>` : ""}
    <span class="nu-cuenta">${n.cuenta ? `${icono("referencias")}${esc(n.cuenta.email)}` : ""}<button class="nu-abrir" data-nube-abrir="${esc(n.cuenta?.email || "")}" title="Abrir Dropbox en otra pestaña (copia el correo, por si te pide iniciar sesión)" aria-label="Abrir Dropbox en otra pestaña">${icono("abrir")}</button></span>
    ${datosNube(n.proyectos)}</div>`;
}

/* de un vistazo: cuántos proyectos hay aquí, lo que ocupan y qué falta por subir o bajar */
function datosNube(ps) {
  const aqui = ps.filter((p) => p.bytes_aqui != null), hay = (...es) => ps.filter((p) => es.includes(p.estado)).length;
  const subir = hay("solo_aqui", "sin_subir", "conflicto"), nueva = hay("nube_nueva"), fuera = hay("solo_nube");
  const dato = (ic, txt, ayuda, cls = "") => `<span class="nu-dato ${cls}" title="${ayuda}">${icono(ic)}${txt}</span>`;
  return `<div class="nu-datos">${dato("equipo", `<b>${aqui.length}</b> en este equipo`, "Proyectos guardados en este equipo")}
    ${dato("disco", `<b>${gigas(aqui.reduce((t, p) => t + p.bytes_aqui, 0))}</b> en disco`, "Lo que ocupan aquí, sin contar registros ni temporales", "n-subir")}
    ${dato("nube", `<b>${gigas(ps.reduce((t, p) => t + (p.bytes_nube || 0), 0))}</b> en la nube`, "Lo que ocupan los proyectos subidos a Dropbox", "n-bajar")}
    ${subir ? dato("subir", `<b>${subir}</b> por subir`, "Sin copia en la nube o con cambios sin subir", "n-subir") : aqui.length && !nueva ? dato("hecho", "Todo subido", "Todo lo de este equipo tiene copia en la nube", "ok") : ""}
    ${nueva ? dato("bajar", `<b>${nueva}</b> por bajar`, "La nube tiene una versión más nueva", "n-bajar") : ""}
    ${fuera ? dato("nube", `<b>${fuera}</b> solo en la nube`, "No ocupan nada en este equipo", "n-bajar") : ""}</div>`;
}

/* orden de la tabla: [título, valor por el que se ordena, sentido al pulsar la primera vez]; lo que no tiene dato va al final */
const COLS_NUBE = {
  titulo: ["Proyecto", (p) => (p.titulo || p.slug).toLowerCase(), 1],
  estado: ["Situación", (p) => ["conflicto", "nube_nueva", "sin_subir", "solo_aqui", "solo_nube", "al_dia"].indexOf(p.estado), 1],
  aqui: ["Aquí", (p) => p.bytes_aqui, -1],
  nube: ["En la nube", (p) => p.bytes_nube, -1],
};
const ordenNube = () => { const [c, s] = (localStorage.getItem("orq.orden.nube") || "").split("|"); return COLS_NUBE[c] ? [c, s === "-1" ? -1 : 1] : ["titulo", 1]; };
function cabeceraNube() {
  const [col, s] = ordenNube();
  return Object.entries(COLS_NUBE).map(([c, [txt]]) => `<th data-col="${c}" ${c === col ? `aria-sort="${s > 0 ? "ascending" : "descending"}"` : ""}><button class="nu-orden" data-nube-orden="${c}" title="Ordenar por ${txt.toLowerCase()}">${txt}${icono(c === col ? "menos" : "ordenar")}</button></th>`).join("") + "<th></th>";
}
function ordenarNube() {
  const tabla = $(".nube-tabla table"), [col, s] = ordenNube(), valor = COLS_NUBE[col][1];
  const nombre = (a, b) => COLS_NUBE.titulo[1](a).localeCompare(COLS_NUBE.titulo[1](b), "es", { numeric: true });
  const orden = [...vista.proyectos].sort((a, b) => {
    if (col === "titulo") return s * nombre(a, b);
    const x = valor(a), y = valor(b);
    return (x == null) - (y == null) || s * ((x ?? 0) - (y ?? 0)) || nombre(a, b);
  });
  tabla.tHead.rows[0].innerHTML = cabeceraNube();
  const filas = Object.fromEntries([...tabla.tBodies[0].rows].map((f) => [f.dataset.slug, f]));
  orden.forEach((p) => tabla.tBodies[0].append(filas[p.slug]));
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-nube-orden]");
  if (!b) return;
  const c = b.dataset.nubeOrden, [col, s] = ordenNube();
  localStorage.setItem("orq.orden.nube", `${c}|${c === col ? -s : COLS_NUBE[c][2]}`);
  ordenarNube();
  $(`[data-nube-orden="${c}"]`).focus();
});

async function vistaNube() {
  vista = { tipo: "nube" };
  const gen = generacion, n = await api("GET", "/api/nube");
  if (gen !== generacion) return;
  const cab = `<div class="fila entre titulo-vista"><div><a class="volver" href="#/">← Proyectos</a><h1>Nube</h1></div>${n.conectada ? `<button class="sec" data-nube-desconectar>${icono("desconectar")}Desconectar</button>` : ""}</div>
    <p class="nuevo-lema">Guarda proyectos enteros en Dropbox para tener copia y seguir en otro equipo. Trabaja en uno solo a la vez: sube al terminar y baja al empezar en el otro.</p>`;
  if (!n.conectada) {
    $("#app").innerHTML = `${cab}<div class="tarjeta"><h3>Conectar Dropbox</h3>
      <p class="suave">Dropbox te dará un código: cópialo y pégalo aquí. Kinora solo podrá ver su propia carpeta.</p>
      <div class="fila"><button data-nube-enlace>1 · Abrir Dropbox</button>
        <input id="nube-codigo" placeholder="2 · Pega el código" autocomplete="off" aria-label="Código de Dropbox">
        <button data-nube-conectar>3 · Conectar</button></div></div>`;
    return;
  }
  if (n.error) { $("#app").innerHTML = `${cab}<div class="banda error">${esc(n.error)}</div>`; return; }
  const filas = n.proyectos.map((p) => {
    const [cls, ic, txt, ayuda] = ESTADO_NUBE[p.estado], id = esc(p.slug), curso = n.en_curso.includes(p.slug);
    const b = (accion, texto, forzar, sec) => `<button class="mini ${sec ? "sec" : "n-" + accion}" data-nube="${accion}|${id}|${forzar ? 1 : ""}">${icono({ subir: "subir", bajar: "bajar", liberar: "nube" }[accion])}${texto}</button>`;
    const botones = curso ? chip("Trabajando", "trabajando")
      : { al_dia: b("liberar", "Dejar solo en la nube", false, true), sin_subir: b("subir", "Subir cambios"), nube_nueva: b("bajar", "Bajar lo nuevo"), solo_aqui: b("subir", "Subir a la nube"), solo_nube: b("bajar", "Bajar a este equipo"),
        conflicto: b("subir", "Quedarme con lo de aquí", true, true) + b("bajar", "Quedarme con lo de la nube", true, true) }[p.estado];
    return `<tr data-slug="${id}"><td><div class="nube-proy"><span class="nube-foto">${icono("proyectos")}${fotoNube(p.slug, p.titulo)}</span><div><b>${esc(p.titulo || p.slug)}</b><div class="suave pequeño">${id}</div></div></div></td><td><span class="nu-est ${cls}" title="${esc(ayuda)}">${icono(ic)}${txt}</span></td>
      <td>${gigas(p.bytes_aqui)}</td><td>${gigas(p.bytes_nube)}${p.fecha ? `<div class="suave pequeño">${esc(p.fecha)} · ${esc(p.equipo)}</div>` : ""}</td>
      <td><div class="fila">${botones}</div></td></tr>`;
  }).join("");
  $("#app").innerHTML = `${cab}${cuentaHTML(n)}<div class="tarjeta nube-tabla"><table>
    <thead><tr>${cabeceraNube()}</tr></thead>
    <tbody>${filas || '<tr><td colspan="5" class="suave">No hay proyectos.</td></tr>'}</tbody></table></div>`;
  vista.proyectos = n.proyectos;
  if (filas) ordenarNube();
}

document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("[data-nube], [data-nube-enlace], [data-nube-conectar], [data-nube-desconectar], [data-nube-abrir]");
  if (!b) return;
  try {
    if ("nubeEnlace" in b.dataset) {
      const v = window.open("about:blank", "_blank");  // antes del await: si no, el navegador lo bloquea
      const { url } = await api("POST", "/api/nube/enlace");
      if (v) { v.opener = null; v.location = url; } else avisar("El navegador ha bloqueado la ventana de Dropbox: permítela y repite.", true);
    } else if ("nubeAbrir" in b.dataset) {
      const correo = b.dataset.nubeAbrir;
      window.open("https://www.dropbox.com/home", "_blank", "noopener");
      if (correo) {
        await navigator.clipboard.writeText(correo).catch(() => {});
        avisar(`Cuenta de Kinora: ${correo} (correo copiado).`);
      }
    } else if ("nubeConectar" in b.dataset) {
      const codigo = $("#nube-codigo").value.trim();
      if (!codigo) return avisar("Pega antes el código que te da Dropbox.", true);
      b.disabled = true;
      await api("POST", "/api/nube/conectar", { codigo });
      avisar("Dropbox conectado.");
      await vistaNube();
    } else if ("nubeDesconectar" in b.dataset) {
      if (await preguntar({ titulo: "Desconectar Dropbox", texto: "Este equipo olvida la conexión. Lo guardado en Dropbox no se toca.", ok: "Desconectar" }) === null) return;
      await api("DELETE", "/api/nube");
      await vistaNube();
    } else {
      const [accion, slug, forzar] = b.dataset.nube.split("|");
      if (accion === "liberar" && await preguntar({ titulo: "Dejar solo en la nube", ok: "Comprobar y borrar de aquí", tono: "mal",
        texto: `Se comprueba archivo por archivo que la copia de «${slug}» en Dropbox está completa y después se borra de este equipo (también sus registros). Podrás descargarlo cuando quieras.` }) === null) return;
      if (forzar) {
        const texto = accion === "subir" ? `La versión de «${slug}» que hay en la nube se sustituye por la de este equipo.`
          : `Lo de este equipo se sustituye por lo de la nube. Lo que cambie se guarda en respaldo/nube.`;
        if (await preguntar({ titulo: accion === "subir" ? "Quedarme con lo de aquí" : "Quedarme con lo de la nube", texto, ok: "Sustituir" }) === null) return;
      }
      b.disabled = true;
      if (await lanzar(["nube", accion, "--proyecto", slug, ...(forzar ? ["--forzar"] : [])], { irAlLog: false })) await (vista.tipo === "inicio" ? pintarFuera() : vistaNube());
      else b.disabled = false;
    }
  } catch (e) { b.disabled = false; avisar(e.message, true); }
});
