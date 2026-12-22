/* Nube: conectar Dropbox y subir o bajar proyectos enteros (orq nube …). */
"use strict";

const ESTADO_NUBE = {
  al_dia: ["ok", "✓ En los dos sitios", "Aquí y en la nube hay lo mismo"],
  sin_subir: ["n-subir", "⬆ Cambios sin subir", "Has cambiado algo aquí desde la última vez"],
  nube_nueva: ["n-bajar", "⬇ La nube es más nueva", "Se subió desde otro equipo: bájalo antes de seguir"],
  conflicto: ["error", "⚠ Cambios en los dos sitios", "Hay cambios aquí y otra versión en la nube: elige cuál se queda"],
  solo_aqui: ["n-subir", "💻 Solo en este equipo", "Aún no tiene copia en la nube: súbelo"],
  solo_nube: ["n-bajar", "☁️ Solo en la nube", "Bájalo para trabajar con él en este equipo"],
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
  caja.insertAdjacentHTML("beforeend", fuera.map((p) => `<div class="ficha en-nube">
      <div class="portada">${p.portada ? fotoNube(p.slug, p.titulo) : "<span>☁️ en la nube</span>"}<span class="sello">☁️ solo en la nube</span></div>
      <div class="ficha-cuerpo"><h3>${esc(p.titulo || p.slug)}</h3><div class="suave pequeño">${esc(p.slug)}</div>
        <div class="fila chips">${p.ficha.estilo ? chip("🎨 " + nombreEstilo(p.ficha.estilo)) : ""}${p.ficha.planos ? chip(`🎬 ${p.ficha.escenas} esc. · ${p.ficha.planos} planos`) : ""}
          ${p.ficha.duracion_objetivo_s ? chip(`⏱ ${p.ficha.duracion_objetivo_s} s`) : ""}</div>
        <div class="fila entre">${p.trabajando ? chip("⏳ descargando", "trabajando") : `<button class="n-bajar" data-nube="bajar|${esc(p.slug)}|">⬇ Descargar para abrirlo · ${gigas(p.bytes)}</button>`}
          <span class="suave pequeño" title="Última subida">${esc(p.fecha)}</span></div></div></div>`).join(""));
}

function cuentaHTML(n) {
  const pct = n.total ? Math.min(100, Math.round((100 * n.usado) / n.total)) : 0, nivel = pct >= 90 ? "rojo" : pct >= 75 ? "ambar" : "verde";
  return `<div class="nube-cuenta">
    ${n.total ? `<span class="disco-ficha ${nivel}" title="${gigas(n.usado)} usados de ${gigas(n.total)}"><span class="df-ic">☁️ Espacio</span>
      <span class="df-dato"><b>${gigas(Math.max(0, n.total - n.usado))}</b> libres · ${gigas(n.usado)} usados de ${gigas(n.total)}
        <span class="df-barra"><i style="width:${pct}%"></i></span><span class="df-pct">${pct} %</span></span></span>` : ""}
    ${n.cuenta ? `<span class="disco-ficha"><span class="df-ic">👤 Cuenta</span><span class="df-dato"><b>${esc(n.cuenta.email)}</b></span></span>` : ""}
    <button class="sec mini" data-nube-abrir="${esc(n.cuenta?.email || "")}" title="Abre Dropbox en otra pestaña y copia el correo, por si te pide iniciar sesión">Abrir Dropbox ↗</button></div>`;
}

async function vistaNube() {
  vista = { tipo: "nube" };
  const gen = generacion, n = await api("GET", "/api/nube");
  if (gen !== generacion) return;
  const cab = `<div class="fila entre titulo-vista"><h1>Nube</h1>${n.conectada ? '<button class="sec" data-nube-desconectar>Desconectar</button>' : ""}</div>
    <p class="suave">Guarda proyectos enteros en Dropbox para tener copia y seguir con ellos en otro equipo. Se suben guion, imágenes, vídeos, audio y
      elecciones; no los registros. Trabaja en un solo equipo a la vez: sube al terminar y baja al empezar en el otro.
      Un proyecto terminado se puede dejar <b>solo en la nube</b>: seguirá en Proyectos, listo para descargarlo.</p>`;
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
    const [cls, txt, ayuda] = ESTADO_NUBE[p.estado], id = esc(p.slug), curso = n.en_curso.includes(p.slug);
    const b = (accion, texto, forzar, sec) => `<button class="mini ${sec ? "sec" : "n-" + accion}" data-nube="${accion}|${id}|${forzar ? 1 : ""}">${texto}</button>`;
    const botones = curso ? chip("⏳ trabajando", "trabajando")
      : { al_dia: b("liberar", "☁️ Dejar solo en la nube", false, true), sin_subir: b("subir", "⬆ Subir cambios"), nube_nueva: b("bajar", "⬇ Bajar lo nuevo"), solo_aqui: b("subir", "⬆ Subir a la nube"), solo_nube: b("bajar", "⬇ Bajar a este equipo"),
        conflicto: b("subir", "⬆ Quedarme con lo de aquí", true, true) + b("bajar", "⬇ Quedarme con lo de la nube", true, true) }[p.estado];
    return `<tr><td><div class="nube-proy"><span class="nube-foto">${fotoNube(p.slug, p.titulo)}</span><div><b>${esc(p.titulo || p.slug)}</b><div class="suave pequeño">${id}</div></div></div></td><td>${chip(txt, cls, ayuda)}</td>
      <td>${gigas(p.bytes_aqui)}</td><td>${gigas(p.bytes_nube)}${p.fecha ? `<div class="suave pequeño">${esc(p.fecha)} · ${esc(p.equipo)}</div>` : ""}</td>
      <td><div class="fila">${botones}</div></td></tr>`;
  }).join("");
  $("#app").innerHTML = `${cab}${cuentaHTML(n)}<div class="tarjeta nube-tabla"><table>
    <thead><tr><th>Proyecto</th><th>Situación</th><th>Aquí</th><th>En la nube</th><th></th></tr></thead>
    <tbody>${filas || '<tr><td colspan="5" class="suave">No hay proyectos.</td></tr>'}</tbody></table></div>`;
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
