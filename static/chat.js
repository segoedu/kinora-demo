"use strict";
/* Panel de chat: Claude Code (el CLI `claude`, con la sesión del usuario) con herramientas, en la raíz del repo.
   El servidor lleva el proceso (orq/web/chat.py); aquí se pintan sus eventos y se responden los permisos. */

const CHAT = {
  abierto: localStorage.getItem("orq.chat.abierto") === "1",
  desde: 0,            // siguiente evento que pedir
  estado: null,        // última respuesta de /api/chat
  t: null,             // temporizador del sondeo
  ayuda: null,         // ayuda abierta (true/false); null = sola: se ve mientras la conversación está vacía
  turno: [],           // herramientas del turno en curso (para avisar de recargar/reiniciar al acabar)
  pintados: new Set(), // n de los eventos ya pintados
};

const CH_ICONO = { Bash: "⌨️", PowerShell: "⌨️", Read: "📖", Write: "📝", Edit: "✏️", MultiEdit: "✏️", Grep: "🔎", Glob: "🗂️",
  WebFetch: "🌐", WebSearch: "🌐", Agent: "🤖", Task: "🤖", TodoWrite: "☑️", NotebookEdit: "📓", Skill: "🧩" };

/* ----------------------------------------------------------- markdown sencillo */
function mdHTML(texto) {
  const bloques = [];
  // los bloques de código primero (su contenido no se toca)
  let t = String(texto ?? "").replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_, leng, cod) => {
    bloques.push(`<pre class="ch-cod"><code>${esc(cod.replace(/\n$/, ""))}</code></pre>`);
    return `\u0000${bloques.length - 1}\u0000`;
  });
  const enLinea = (h) => h
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<i>$2</i>")
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|#\/)[^)\s]+)\)/g, (_, txt, url) =>
      `<a href="${url}"${url.startsWith("#") ? "" : ' target="_blank" rel="noopener"'}>${txt}</a>`);
  const lineas = esc(t).split("\n");
  const out = [];
  let lista = null, parrafo = [];
  const cerrarP = () => { if (parrafo.length) { out.push(`<p>${enLinea(parrafo.join("<br>"))}</p>`); parrafo = []; } };
  const cerrarL = () => { if (lista) { out.push(`</${lista}>`); lista = null; } };
  for (const l of lineas) {
    const cod = l.match(/^\u0000(\d+)\u0000$/);
    const vin = l.match(/^\s*([-*]|\d+\.)\s+(.*)$/);
    const tit = l.match(/^(#{1,4})\s+(.*)$/);
    if (cod) { cerrarP(); cerrarL(); out.push(bloques[+cod[1]]); continue; }
    if (tit) { cerrarP(); cerrarL(); out.push(`<div class="ch-h">${enLinea(tit[2])}</div>`); continue; }
    if (vin) {
      cerrarP();
      const tipo = /\d/.test(vin[1]) ? "ol" : "ul";
      if (lista !== tipo) { cerrarL(); out.push(`<${tipo}>`); lista = tipo; }
      out.push(`<li>${enLinea(vin[2])}</li>`);
      continue;
    }
    if (/^\s*$/.test(l)) { cerrarP(); cerrarL(); continue; }
    if (/^&gt;\s?/.test(l)) { cerrarP(); cerrarL(); out.push(`<blockquote>${enLinea(l.replace(/^&gt;\s?/, ""))}</blockquote>`); continue; }
    cerrarL();
    parrafo.push(l);
  }
  cerrarP(); cerrarL();
  return out.join("").replace(/\u0000(\d+)\u0000/g, (_, i) => bloques[+i]);
}

/* ------------------------------------------------------------ herramientas */
const corta = (s, n = 90) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const rutaCorta = (p) => String(p || "").replace(/\\/g, "/").replace(/^.*?(?:movie-animation|kinora)\//i, "");

function resumenHerramienta(nombre, e = {}) {
  if (nombre === "Bash" || nombre === "PowerShell") return e.description || corta(e.command);
  if (["Read", "Write", "Edit", "MultiEdit", "NotebookEdit"].includes(nombre)) return rutaCorta(e.file_path || e.notebook_path);
  if (nombre === "Grep") return `«${corta(e.pattern, 50)}»${e.path ? " en " + rutaCorta(e.path) : ""}`;
  if (nombre === "Glob") return e.pattern;
  if (nombre === "WebFetch") return e.url;
  if (nombre === "WebSearch") return e.query;
  if (nombre === "Agent" || nombre === "Task") return e.description;
  if (nombre === "Skill") return e.skill;
  if (nombre === "TodoWrite") return `${(e.todos || []).length} tareas`;
  return corta(JSON.stringify(e), 80);
}

function entradaHTML(nombre, e = {}) {
  if (nombre === "Bash" || nombre === "PowerShell") return `<pre class="ch-orden">${esc(e.command)}</pre>`;
  if (nombre === "Edit") {
    return `<div class="ch-dif"><pre class="menos">${esc(e.old_string)}</pre><pre class="mas">${esc(e.new_string)}</pre></div>`
      + (e.replace_all ? '<div class="suave pequeño">(todas las apariciones)</div>' : "");
  }
  if (nombre === "MultiEdit") {
    return (e.edits || []).map((x) => `<div class="ch-dif"><pre class="menos">${esc(x.old_string)}</pre><pre class="mas">${esc(x.new_string)}</pre></div>`).join("");
  }
  if (nombre === "Write") return `<pre class="ch-sal">${esc(e.content)}</pre>`;
  if (nombre === "TodoWrite") {
    return `<ul class="ch-todo">${(e.todos || []).map((x) => `<li class="${esc(x.status)}">${x.status === "completed" ? "✔" : x.status === "in_progress" ? "▶" : "○"} ${esc(x.content)}</li>`).join("")}</ul>`;
  }
  return `<pre class="ch-sal">${esc(JSON.stringify(e, null, 2))}</pre>`;
}

/* --------------------------------------------------------------- pintar */
function chatEvento(ev) {
  if (CHAT.pintados.has(ev.n)) return;
  CHAT.pintados.add(ev.n);
  const lista = $("#ch-lista");
  const sub = ev.sub ? " sub" : "";
  const div = document.createElement("div");
  if (ev.t === "usuario") {
    div.className = "ch-usu";
    div.innerHTML = `${ev.contexto ? `<div class="ch-ctx" title="Contexto que se envió con el mensaje">📍 ${esc(ev.contexto)}</div>` : ""}<div class="ch-burbuja">${esc(ev.texto)}</div>`;
  } else if (ev.t === "texto") {
    div.className = "ch-txt" + sub;
    div.innerHTML = mdHTML(ev.texto);
  } else if (ev.t === "herramienta") {
    CHAT.turno.push(ev);
    div.className = "ch-herr" + sub;
    div.dataset.id = ev.id;
    div.innerHTML = `<details><summary><span class="ch-est">⏳</span> <b>${CH_ICONO[ev.nombre] || "🔧"} ${esc(ev.nombre)}</b>
      <span class="ch-res">${esc(resumenHerramienta(ev.nombre, ev.entrada))}</span></summary>
      <div class="ch-det">${entradaHTML(ev.nombre, ev.entrada)}<div class="ch-salida"></div></div></details>`;
  } else if (ev.t === "resultado") {
    const h = lista.querySelector(`.ch-herr[data-id="${CSS.escape(ev.id || "")}"]`);
    if (h) {
      h.querySelector(".ch-est").textContent = ev.error ? "✖" : "✔";
      h.classList.toggle("error", ev.error);
      if (ev.texto) h.querySelector(".ch-salida").innerHTML = `<pre class="ch-sal">${esc(ev.texto)}</pre>`;
    }
    return;
  } else if (ev.t === "permiso") {
    div.className = "ch-permiso";
    div.dataset.id = ev.id;
    const siempre = (ev.sugerencias || []).length
      ? `<button type="button" class="sec" data-dec="siempre" title="${esc(textoSugerencias(ev.sugerencias))}">Siempre en esta conversación</button>` : "";
    div.innerHTML = `<div class="ch-perm-tit">🔐 ¿Permitir <b>${esc(ev.nombre)}</b>?</div>
      <div class="ch-perm-res">${esc(resumenHerramienta(ev.herramienta, ev.entrada))}</div>
      ${entradaHTML(ev.herramienta, ev.entrada)}
      ${ev.motivo ? `<div class="suave pequeño">${esc(ev.motivo)}</div>` : ""}
      <input type="text" class="ch-motivo" placeholder="Motivo o indicación (opcional, si deniegas)">
      <div class="ch-perm-bot"><button type="button" data-dec="permitir">Permitir</button>${siempre}
        <button type="button" class="peligro" data-dec="denegar">Denegar</button></div>`;
  } else if (ev.t === "permiso_resuelto") {
    const c = lista.querySelector(`.ch-permiso[data-id="${CSS.escape(ev.id)}"]`);
    if (c) {
      const txt = { permitir: "✔ permitido", siempre: "✔ permitido (siempre en esta conversación)", denegar: "✖ denegado", cancelado: "— ya no hacía falta" }[ev.decision] || ev.decision;
      c.classList.add("resuelto", ev.decision);
      c.querySelector(".ch-perm-bot")?.remove();
      c.querySelector(".ch-motivo")?.remove();
      c.insertAdjacentHTML("beforeend", `<div class="ch-perm-dec">${esc(txt)}${ev.motivo ? `: ${esc(ev.motivo)}` : ""}</div>`);
      // plegada: solo título y resumen
      c.querySelectorAll(".ch-dif, .ch-orden, .ch-sal, .ch-todo").forEach((x) => x.remove());
    }
    return;
  } else if (ev.t === "fin") {
    div.className = "ch-fin" + (ev.ok ? "" : " error");
    div.textContent = ev.interrumpido ? `⏹ parado (${reloj(ev.segundos)})` : ev.ok ? `✔ ${reloj(ev.segundos)}` : `✖ ${ev.error || "error"}`;
  } else if (ev.t === "sistema") {
    div.className = "ch-sis" + (ev.error ? " error" : "");
    div.textContent = ev.texto;
  } else return;
  lista.appendChild(div);
}

function textoSugerencias(sug) {
  return "No volverá a preguntar en esta conversación: " + sug.map((s) => {
    if (s.type === "setMode") return s.mode === "acceptEdits" ? "editar archivos sin preguntar" : `modo ${s.mode}`;
    if (s.type === "addDirectories") return `acceso a ${(s.directories || []).join(", ")}`;
    if (s.type === "addRules") return (s.rules || []).map((r) => r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName).join(", ");
    return s.type;
  }).join("; ");
}

function contextoChat() {
  if (vista.tipo === "proyecto") {
    const p = [`proyecto ${vista.slug}`];
    if (datos?.estilo) p.push(`variante de estilo ${datos.estilo.id}`);
    p.push(`pestaña ${vista.pestaña}${vista.sub ? "." + vista.sub : ""}`);
    return p.join(", ");
  }
  return { inicio: "lista de proyectos", trabajos: "Trabajos", infra: "Servidores" }[vista.tipo] || (location.hash || "#/");
}

/* ayuda fija del panel (el texto está en index.html) */
function pintarAyuda() {
  const ver = CHAT.ayuda ?? (!!CHAT.estado && CHAT.pintados.size === 0);
  $("#ch-ayuda").hidden = !ver;
  $("#ch-ayuda-b").setAttribute("aria-expanded", String(ver));
  $("#ch-ayuda-b").classList.toggle("activo", ver);
}

function pintarEstadoChat() {
  const s = CHAT.estado;
  if (!s) return;
  const ocupado = s.ocupado;
  $("#ch-enviar").hidden = ocupado;
  $("#ch-parar").hidden = !ocupado;
  $("#ch-texto").placeholder = ocupado ? "Claude está respondiendo…" : "Pide lo que quieras (Enter envía, Mayús+Enter salto de línea)";
  // en directo
  const dir = $("#ch-directo");
  dir.hidden = !ocupado;
  if (ocupado) {
    $("#ch-parcial").innerHTML = s.parcial ? mdHTML(s.parcial) : "";
    $("#ch-actividad").textContent = `${s.actividad || "pensando…"} · ${reloj(s.segundos || 0)}`;
  }
  // modelo y uso del plan
  const sel = $("#ch-modelo");
  const opciones = s.modelos.map((m) => `<option value="${esc(m)}">${esc(s.nombres?.[m] || m)}</option>`).join("");
  if (sel.dataset.html !== opciones) { sel.innerHTML = opciones; sel.dataset.html = opciones; }  // los nombres llegan algo después
  sel.value = s.modelo;
  sel.disabled = ocupado;
  const u = s.uso?.five_hour;
  const uso = $("#ch-uso");
  uso.hidden = !u;
  if (u) {
    const pct = Math.round((u.uso || 0) * 100);
    uso.textContent = `${pct} %`;
    uso.className = "ch-uso" + (pct >= 90 ? " alto" : pct >= 70 ? " medio" : "");
    const sem = s.uso.seven_day ? ` · 7 días: ${Math.round((s.uso.seven_day.uso || 0) * 100)} %` : "";
    uso.title = `Uso del plan de Claude en la ventana de 5 h: ${pct} % (se renueva ${hora(u.reinicio)})${sem}. Sin coste de API.`;
  }
  // insignia del botón de la barra: permisos esperando o respondiendo con el panel cerrado
  const ins = $("#ch-insignia");
  const pend = s.pendientes.length;
  ins.hidden = CHAT.abierto || (!pend && !ocupado);
  ins.textContent = pend ? "!" : "…";
  ins.classList.toggle("urgente", pend > 0);
  $("#ch-boton").classList.toggle("activo", CHAT.abierto);
  $("#ch-nodisp").hidden = s.disponible;
  pintarAyuda();
}

function bajarChat(forzar = false) {
  const l = $("#ch-cuerpo");
  if (forzar || l.scrollHeight - l.scrollTop - l.clientHeight < 140) l.scrollTop = l.scrollHeight;
}

async function sondearChat() {
  clearTimeout(CHAT.t);
  let s = null;
  try {
    s = await api("GET", `/api/chat?desde=${CHAT.desde}`);
  } catch { /* servidor caído o reiniciándose */ }
  if (s) {
    const antes = CHAT.estado;
    if (s.siguiente < CHAT.desde) { reiniciarPanel(); return sondearChat(); }  // conversación nueva (otra pestaña)
    CHAT.estado = s;
    for (const ev of s.eventos) chatEvento(ev);
    CHAT.desde = s.siguiente;
    pintarEstadoChat();
    if (s.eventos.length || s.ocupado) bajarChat();
    if (antes?.ocupado && !s.ocupado) await alAcabarTurno();
  }
  const rapido = s && (s.ocupado || s.pendientes.length);
  CHAT.t = setTimeout(sondearChat, rapido ? 700 : CHAT.abierto ? 3000 : 6000);
}

/* al acabar un turno: refrescar la vista y avisar si hace falta recargar o reiniciar */
async function alAcabarTurno() {
  const tocados = CHAT.turno.filter((h) => ["Write", "Edit", "MultiEdit"].includes(h.nombre)).map((h) => rutaCorta(h.entrada?.file_path));
  const bash = CHAT.turno.some((h) => h.nombre === "Bash" || h.nombre === "PowerShell");
  CHAT.turno = [];
  const estaticos = tocados.some((p) => /orq\/web\/static\//.test(p));
  const python = tocados.some((p) => /^orq\/.*\.py$/.test(p) || /^config\/config\.yaml$/.test(p));
  if (estaticos || python) {
    const div = document.createElement("div");
    div.className = "ch-sis aviso";
    div.innerHTML = python
      ? `Ha cambiado el código del servidor: para que se aplique, cierra la web (Ctrl+C en su consola), ábrela con <code>python -m orq web</code> y recarga.`
      : `Ha cambiado la página: <button type="button" class="mini" data-ch="recargar">Recargar</button> para verlo.`;
    $("#ch-lista").appendChild(div);
    bajarChat(true);
  }
  if (bash || tocados.length) {
    sondearTrabajos();
    try {
      if (vista.tipo === "proyecto") await recargarProyecto();
      else if (vista.tipo === "trabajos") await vistaTrabajos();
    } catch { /* la vista se arreglará en el próximo sondeo */ }
  }
}

function reiniciarPanel() {
  CHAT.desde = 0;
  CHAT.ayuda = null;
  CHAT.pintados.clear();
  CHAT.turno = [];
  $("#ch-lista").innerHTML = "";
}

function abrirChat(abrir = !CHAT.abierto) {
  CHAT.abierto = abrir;
  localStorage.setItem("orq.chat.abierto", abrir ? "1" : "0");
  $("#chat").hidden = !abrir;
  document.body.classList.toggle("con-chat", abrir);
  pintarEstadoChat();
  if (abrir) { bajarChat(true); $("#ch-texto").focus(); sondearChat(); }
}

async function enviarChat() {
  const ta = $("#ch-texto");
  const texto = ta.value.trim();
  if (!texto || CHAT.estado?.ocupado) return;
  try {
    await api("POST", "/api/chat/mensaje", { texto, contexto: contextoChat() });
    ta.value = "";
    ajustarAlto(ta);
    CHAT.ayuda = null;
    CHAT.turno = [];
    sondearChat();
    setTimeout(() => bajarChat(true), 150);
  } catch (e) { avisar(e.message, true); }
}

function ajustarAlto(ta) {
  ta.style.height = "auto";
  ta.style.height = Math.min(ta.scrollHeight, 220) + "px";
}

/* ------------------------------------------------------------ arranque */
function iniciarChat() {
  const panel = $("#chat");
  $("#ch-boton").addEventListener("click", () => abrirChat());
  $("#ch-cerrar").addEventListener("click", () => abrirChat(false));
  $("#ch-enviar").addEventListener("click", enviarChat);
  $("#ch-parar").addEventListener("click", () => api("POST", "/api/chat/parar").then(sondearChat).catch((e) => avisar(e.message, true)));
  $("#ch-nueva").addEventListener("click", async () => {
    if ((await preguntar({ titulo: "Empezar de cero", texto: "Se cierra la conversación actual y Claude la olvida. ¿Seguir?", ok: "Empezar de cero" })) === null) return;
    try { await api("POST", "/api/chat/nueva"); reiniciarPanel(); sondearChat(); } catch (e) { avisar(e.message, true); }
  });
  $("#ch-ayuda-b").addEventListener("click", () => { CHAT.ayuda = $("#ch-ayuda").hidden; pintarAyuda(); });
  $("#ch-ayuda").addEventListener("click", (ev) => {  // un ejemplo: al cuadro de texto, sin enviar
    const b = ev.target.closest("button[data-ej]");
    if (!b) return;
    const ta = $("#ch-texto");
    ta.value = b.dataset.ej;
    ajustarAlto(ta);
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  });
  $("#ch-modelo").addEventListener("change", (ev) => api("POST", "/api/chat/modelo", { modelo: ev.target.value })
    .then(sondearChat).catch((e) => { avisar(e.message, true); sondearChat(); }));
  const ta = $("#ch-texto");
  ta.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); enviarChat(); }
  });
  ta.addEventListener("input", () => ajustarAlto(ta));
  // permisos y avisos (delegado: las tarjetas se pintan después)
  panel.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button[data-dec]");
    if (b) {
      const c = b.closest(".ch-permiso");
      c.querySelectorAll("button").forEach((x) => (x.disabled = true));
      try {
        await api("POST", "/api/chat/permiso", { id: c.dataset.id, decision: b.dataset.dec, motivo: c.querySelector(".ch-motivo")?.value || "" });
      } catch (e) { avisar(e.message, true); c.querySelectorAll("button").forEach((x) => (x.disabled = false)); }
      return sondearChat();
    }
    const a = ev.target.closest("button[data-ch]");
    if (a?.dataset.ch === "recargar") location.reload();
  });
  // ancho: se arrastra el borde izquierdo
  const asa = $("#ch-asa");
  asa.addEventListener("pointerdown", (ev) => {
    asa.setPointerCapture(ev.pointerId);
    const mover = (e) => {
      const w = Math.min(Math.max(window.innerWidth - e.clientX, 320), Math.min(900, window.innerWidth - 360));
      document.documentElement.style.setProperty("--ancho-chat", w + "px");
    };
    const soltar = () => {
      asa.removeEventListener("pointermove", mover);
      localStorage.setItem("orq.chat.ancho", getComputedStyle(document.documentElement).getPropertyValue("--ancho-chat").trim());
    };
    asa.addEventListener("pointermove", mover);
    asa.addEventListener("pointerup", soltar, { once: true });
  });
  const ancho = localStorage.getItem("orq.chat.ancho");
  if (ancho) document.documentElement.style.setProperty("--ancho-chat", ancho);
  abrirChat(CHAT.abierto);
  if (!CHAT.abierto) sondearChat();
}
iniciarChat();
