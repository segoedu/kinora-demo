"use strict";
/* Demo pública de Kinora: contesta en el navegador a lo que la página pide a su servidor (/api/…).
   datos.json trae lo que respondió la web real sobre unos cortos de verdad; lo demás (trabajos, servidores, nube, chat y
   proyectos nuevos) se simula en memoria: al recargar, todo vuelve al principio. */

const DEMO = (() => {
  const MODELO = "cometa";                                   // del que salen los inventados y los que se crean (no sale en la lista)
  const AUDIO = ["musica", "voz_diseno", "voz"];             // comunes a todos los estilos de una historia
  const ETAPAS = ["referencias", "vistas", "keyframes", "musica", "voz_diseno", "voz", "video", "acabado"];
  const SEG = { referencias: 15, vistas: 12, keyframes: 15, musica: 40, voz_diseno: 33, voz: 38, video: 95, acabado: 150, montaje: 30 };
  const PESTAÑA = { referencias: "referencias", vistas: "referencias", keyframes: "fotogramas", musica: "audio", voz_diseno: "audio",
    voz: "audio", video: "video", acabado: "acabado", montaje: "montaje" };
  const copia = (x) => structuredClone(x);
  const ahora = () => Date.now() / 1000;
  const fallo = (codigo, texto) => { throw Object.assign(new Error(texto), { codigo }); };
  const arg = (argv, k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);

  let D = null;
  const proyectos = new Map(), trabajos = [];
  const maquinas = {}, ollama = {};
  const nube = new Map();
  let nTrabajo = 0;

  // ---------------------------------------------------------------- arranque
  const listo = fetch("datos.json").then((r) => r.json()).then((d) => {
    D = d;
    grabado("las-gemelas-del-alba", 1);
    grabado("susurro-vientos", 6);
    grabado("costumbres", 2);
    // dos inventados con las imágenes de MODELO, cada uno con su estilo y su portada (kf: qué fotograma): uno terminado y
    // uno a medias con varias escenas
    sembrar("lana-y-viento", "Lana y viento", 14, 1, AUDIO, { croche: ETAPAS }, ["croche"]);
    escenasDeEjemplo();
    nube.set("costumbres", { fecha: "2026-12-23 11:43", equipo: "PORTATIL", estado: "solo_nube", guardado: proyectos.get("costumbres") });
    proyectos.delete("costumbres");
    nube.set("susurro-vientos", { fecha: "2026-12-23 11:47", equipo: "PORTATIL", estado: "al_dia" });
    nube.set("las-gemelas-del-alba", { fecha: "2026-12-22 14:41", equipo: "PORTATIL", estado: "sin_subir" });
    maquinas.aurora = { on: true, slurm: false };
    maquinas.boreal = { on: false, slurm: true };
    const mod = (nombre, familia, parametros, gb, cabe) => ({ nombre, familia, parametros, cuantizacion: "Q4_K_M", gb, cabe, modificado: 1796000000 });
    ollama.aurora = { defecto: "qwen3:8b", modelos: [mod("gemma3:12b", "gemma3", "12.2B", 8.1, "si"), mod("qwen3:8b", "qwen3", "8.2B", 5.2, "si")] };
    ollama.boreal = { defecto: null, modelos: [mod("gpt-oss:20b", "gptoss", "20.9B", 13.8, "si")] };
  });
  const estiloPrincipal = () => D.lista.variantes.find((v) => v.principal).id;

  // --------------------------------------------------------------- proyectos
  const fuente = (p) => (p.fuente === MODELO ? D : D.otros[p.fuente]);
  const real = (p) => p.fuente !== MODELO;                     // grabado tal cual, con sus propios archivos
  function nuevoProyecto(slug, titulo, relato, de = MODELO) {
    const d = de === MODELO ? D : D.otros[de];
    const p = { slug, fuente: de, titulo, relato, creado: ahora(), guion: false, propuesta: null, encargo: null, estilos: [], hojas: false,
      base: copia(d.detalle), textoGuion: d.guion, hechas: new Set(), porEstilo: {}, montados: {}, registros: {}, sueltos: new Set() };
    proyectos.set(slug, p);
    return p;
  }
  function grabado(slug, dias) {
    const d = D.otros[slug], es = d.lista.variantes.map((v) => v.id), p = nuevoProyecto(slug, d.lista.titulo, d.detalle[es[0]].relato, slug);
    Object.assign(p, { creado: ahora() - dias * 86400, guion: true, estilos: es, hojas: true });
    AUDIO.forEach((e) => p.hechas.add(e));
    for (const e of es) {
      p.porEstilo[e] = new Set(d.detalle[e].items.map((i) => i.etapa));
      p.montados[e] = new Set(d.detalle[e].finales.map((f) => f.nombre));
    }
  }
  function sembrar(slug, titulo, dias, kf, audio, estilos, montados = []) {
    const p = nuevoProyecto(slug, titulo, D.detalle[estiloPrincipal()].relato);
    Object.assign(p, { creado: ahora() - dias * 86400, kf });
    p.guion = true;
    audio.forEach((e) => p.hechas.add(e));
    for (const [e, etapas] of Object.entries(estilos)) {
      añadirEstilo(p, e);
      etapas.forEach((x) => p.porEstilo[e].add(x));
      if (montados.includes(e)) montar(p, e, etapas.includes("acabado") ? "final" : "video");
    }
  }
  /* un corto más largo: 3 escenas y 11 planos hechos con las imágenes de los 4 del corto grabado (el número de cada plano es el que presta su imagen) */
  const ESCENAS = [
    { resumen: "Lía sube sola a la colina con la cometa nueva", ambiente: "mañana fresca, expectación", planos: [
      [1, 8, "plano general", "Lía sube por el camino de la colina con la cometa bajo el brazo", 1],
      [2, 6, "plano medio", "Se sienta junto al molino y espera a que se levante el viento", 1],
      [4, 5, "primer plano", "Cierra los ojos y escucha la hierba"]] },
    { resumen: "La cometa se escapa y tira de ella por toda la colina", ambiente: "viento fuerte, juego", planos: [
      [3, 8, "gran plano general", "La cometa sube de golpe; Lía sujeta el hilo", 1],
      [1, 6, "plano general", "Corre ladera arriba detrás del hilo", 0, 3],
      [3, 5, "contrapicado", "La cometa roza las aspas del molino"],
      [4, 4, "primer plano", "Aprieta el hilo con las dos manos"]] },
    { resumen: "Al atardecer, Lía suelta el hilo", ambiente: "calma, luz baja", planos: [
      [2, 7, "plano medio", "Mira el valle mientras se apaga la luz"],
      [4, 6, "primer plano", "Sonríe con los ojos cerrados", 1],
      [2, 6, "plano medio", "Abre la mano y deja ir el hilo", 0, 3],
      [3, 9, "gran plano general", "La cometa se pierde entre las nubes"]] },
  ];
  function escenasDeEjemplo() {
    const REF = ["referencias", "vistas", "keyframes"], slug = "el-ultimo-vuelo", id = (e, n) => `E0${e + 1}_P0${n + 1}`;
    sembrar(slug, "El último vuelo", 3, 6, ["musica", "voz_diseno", "voz"], { realista: REF, anime: [...REF, "keyframes_fin", "video"] });
    const p = proyectos.get(slug), planos = ESCENAS.flatMap((e, i) => e.planos.map((x, n) => ({ id: id(i, n), de: `E01_P0${x[0]}`, fin: x[5] && `E01_P0${x[5]}`, narra: x[4] })));
    p.mapa = Object.fromEntries(planos.map((x) => [x.id, x.de]));
    p.relato = "# El último vuelo\n\nLía estrena cometa en la colina del molino. El viento se la quiere llevar, y ella corre detrás hasta que cae la tarde. Entonces entiende que algunas cosas se quieren mejor soltando el hilo.\n";
    for (const b of Object.values(p.base)) {
      const viejos = b.guion.escenas[0].planos, molde = b.guion.escenas[0];
      b.guion.escenas = ESCENAS.map((e, i) => ({ ...molde, id: `E0${i + 1}`, resumen: e.resumen, ambiente: e.ambiente, planos: e.planos.map(([de, seg, encuadre, accion, narra, fin], n) => ({
        ...copia(viejos[de - 1]), id: id(i, n), duracion_s: seg, encuadre, accion, narracion: narra ? viejos[de - 1].narracion : null,
        ...(fin ? { modo_video: "flf2v", prompt_fotograma_fin: "Same shot, now the red kite flies high above the hill and {lia} looks up at it." } : {}) })) }));
      b.guion.duracion_objetivo_s = 70;
      const de = (clave) => b.items.find((i) => i.clave === clave), nuevos = [];
      for (const x of planos) {
        for (const t of ["kf", "vid", "nar"]) if (de(`${t}/${x.de}`) && (t !== "nar" || x.narra)) nuevos.push({ ...copia(de(`${t}/${x.de}`)), clave: `${t}/${x.id}` });
        if (x.fin) nuevos.push({ ...copia(de(`kf/${x.fin}`)), clave: `kf_fin/${x.id}`, etapa: "keyframes_fin" });
      }
      b.items = [...b.items.filter((i) => !/\/E01_P/.test(i.clave)), ...nuevos];
      const n = { keyframes: planos.length, video: planos.length, voz: planos.filter((x) => x.narra).length, keyframes_fin: planos.filter((x) => x.fin).length };
      Object.assign(b.esperados, n);
      b.progreso.pasos.forEach((x) => { if (x.etapa === "acabado") x.total = n.video; else if (n[x.etapa]) x.total = n[x.etapa]; });
    }
    p.textoGuion = JSON.stringify({ ...p.base.realista.guion, titulo: p.titulo, slug, estilo: "realista" }, null, 2);
    // la primera escena ya tiene clips y uno de los planos con final también lo tiene; el resto, por hacer
    ["vid/E01_P01", "vid/E01_P02", "vid/E01_P03", "vid/E02_P01", "kf_fin/E02_P02"].forEach((c) => p.sueltos.add(`realista|${c}`));
  }
  const proyecto = (slug) => proyectos.get(slug) || fallo(404, `no existe el proyecto ${slug} (en la demo, los que creas se olvidan al recargar)`);
  const hecho = (p, estilo, etapa) => (AUDIO.includes(etapa) ? p.hechas : p.porEstilo[estilo])?.has(etapa);
  const suelto = (estilo, i) => (AUDIO.includes(i.etapa) ? "" : estilo) + "|" + i.clave;   // generado de uno en uno
  const items = (p, estilo) => p.base[estilo].items.filter((i) => hecho(p, estilo, i.etapa) || p.sueltos.has(suelto(estilo, i)));
  const sirve = (i) => i.tomas.some((t) => t.estado === "hecha" && t.archivo?.existe);
  const propio = (p, nombre) => p.slug + nombre.slice(p.fuente.length);
  const base = (p, estilo) => `${p.slug}-${estilo}`;

  function finales(p, estilo) {
    return p.base[estilo].finales.filter((f) => p.montados[estilo].has(f.nombre)).map((f) => ({ ...f, nombre: propio(p, f.nombre) }));
  }
  function videos(p) {
    return p.estilos.flatMap((e) => p.base[e].videos.filter((v) => v.estilo === e && p.montados[e].has(v.nombre))
      .map((v) => ({ ...v, nombre: propio(p, v.nombre), base: base(p, e) })));
  }
  function resumen(p, estilo) {
    const r = {};
    for (const i of items(p, estilo)) {
      const x = (r[i.etapa] ||= {});
      i.tomas.forEach((t) => (x[t.estado] = (x[t.estado] || 0) + 1));
      if (i.elegida) x.elegidas = (x.elegidas || 0) + 1;
    }
    return r;
  }
  function progreso(p, estilo) {
    const its = items(p, estilo), t = enCurso(p.slug);
    const pasos = copia(p.base[estilo].progreso.pasos).map((x) => {
      if (x.etapa === "guion" || !x.aplica) return x;
      if (x.etapa === "montaje") {
        const n = finales(p, estilo).filter((f) => f.tipo === "video"), b = base(p, estilo);
        const nota = n.some((f) => f.nombre === `${b}.mp4`) ? "montaje final" : n.some((f) => f.nombre.includes("_borrador")) ? "borrador" : n.some((f) => f.nombre.includes("_video")) ? "animatic con vídeo" : "";
        return { ...x, listos: nota ? 1 : 0, nota };
      }
      const n = its.filter((i) => (i.etapa === x.etapa || real(p) && x.etapa === "keyframes" && i.etapa === "keyframes_fin") && sirve(i) && !i.clave.startsWith("int/")).length;
      return { ...x, listos: Math.min(x.total, n) };
    });
    const cuentan = pasos.filter((x) => x.aplica && !x.opcional);
    const info = t && infoTrabajo(t);
    return { pasos, porcentaje: Math.round((100 * cuentan.reduce((s, x) => s + x.listos / x.total, 0)) / cuentan.length),
      siguiente: cuentan.find((x) => x.listos < x.total)?.etapa || null,
      en_curso: info && (!info.estilo || info.estilo === estilo) ? info.etapa : null };
  }
  function portada(p, estilo) {
    const kfs = items(p, estilo).filter((i) => i.etapa === "keyframes" && sirve(i)), kf = kfs[p.kf || 0] || kfs[0];
    if (!kf) return null;
    return (kf.tomas.find((t) => t.id === kf.elegida && t.archivo?.existe) || kf.tomas.find((t) => t.archivo?.existe)).archivo;
  }
  const variantes = (p) => p.estilos.map((e, n) => ({ id: e, nombre: D.config.estilos.find((x) => x.id === e).nombre, principal: n === 0,
    progreso: progreso(p, e), portada: portada(p, e), videos: videos(p).filter((v) => v.estilo === e).length }));

  function enLista(p) {
    const e = p.estilos[0], g = p.guion ? p.base[e].guion : null, t = enCurso(p.slug), vs = g ? variantes(p) : [];
    return { slug: p.slug, titulo: p.titulo, tiene_guion: p.guion, finales: [], trabajo: t ? infoTrabajo(t) : null, creado: p.creado,
      encargo: p.encargo, variantes: vs, resumen: g ? resumen(p, e) : {}, portada: vs[0]?.portada || null, portada_estilo: e, progreso: vs[0]?.progreso,
      ...(g ? { estilo: e, duracion_objetivo_s: g.duracion_objetivo_s, escenas: g.escenas.length, planos: g.escenas.flatMap((x) => x.planos).length } : {}) };
  }
  function detalle(p, estilo) {
    const t = enCurso(p.slug), gj = trabajos.find((x) => x.proyecto === p.slug && x.cmd === "guion");
    const comun = { slug: p.slug, relato: p.relato, finales: [], encargo: p.encargo, propuesta: p.propuesta, guion_fallido: false,
      guionista: gj ? { ...publico(gj), paso: arg(gj.argv, "--paso"), log: gj.log.trim() } : null,
      revision: [], trabajo: t ? infoTrabajo(t) : null, creado: p.creado, variantes: [] };
    if (!p.guion) return { ...comun, guion: null, error: "Aún no hay guion (shots.json)" };
    const e = estilo || p.estilos[0];
    if (!p.estilos.includes(e)) fallo(404, `el proyecto ${p.slug} no tiene la variante de estilo ${e}`);
    const b = p.base[e];
    return { ...comun, guion: { ...b.guion, titulo: p.titulo, slug: p.slug, estilo: p.estilos[0] }, avisos: b.avisos, formato: b.formato,
      finales: finales(p, e), revision: p.hojas ? b.revision : [], progreso: progreso(p, e),
      estilo: { ...b.estilo, principal: p.estilos[0], base_salida: base(p, e) }, variantes: variantes(p), videos: videos(p), resumen: resumen(p, e),
      esperados: b.esperados, portada: portada(p, e), items: items(p, e) };
  }

  /* cambios sobre las tomas: el audio es el mismo en todos los estilos */
  function cambiarTomas(p, c, f) {
    let visto = false;
    for (const e of p.estilos) {
      const i = p.base[e].items.find((x) => x.clave === c.clave);
      if (!i || (!AUDIO.includes(i.etapa) && e !== (c.estilo || p.estilos[0]))) continue;
      f(i);
      visto = true;
    }
    if (!visto) fallo(404, `no existe ${c.clave}`);
    tocar(p);
    return { ok: true };
  }
  const tocar = (p) => { const n = nube.get(p.slug); if (n?.estado === "al_dia") n.estado = "sin_subir"; };

  function añadirEstilo(p, e) {
    if (!p.base[e]) fallo(409, "la demo no tiene guardado este estilo para esta historia: pruébalo en «Lana y viento» o en un proyecto nuevo");
    if (!p.estilos.includes(e)) p.estilos.push(e);
    p.porEstilo[e] ||= new Set();
    p.montados[e] ||= new Set();
  }

  // ---------------------------------------------------------------- trabajos
  /* un trabajo es una lista de pasos {seg, linea, hacer}: según el tiempo pasado se escriben sus líneas y sus efectos */
  function avanzar() {
    for (const t of trabajos) {
      while (t.estado === "en_curso" && t.pasos.length && ahora() - t.inicio >= t.pasos[0].en) {
        const x = t.pasos.shift();
        try { x.hacer?.(); } catch (e) { x.linea = `✗ ${e.message}`; x.error = true; }
        if (x.linea) t.log += x.linea + "\n";
        if (x.error || !t.pasos.length) terminar(t, x.error ? "error" : "ok", t.inicio + x.en);
      }
    }
  }
  function terminar(t, estado, fin = ahora()) {
    Object.assign(t, { estado, fin, codigo: estado === "ok" ? 0 : 1, pasos: [] });
    t.log += estado === "cancelado" ? "\n[cancelado]\n" : `\n[fin: código ${t.codigo}, ${(fin - t.inicio).toFixed(1)}s]\n`;
    if (t.registro?.estado === "en_curso") {
      Object.assign(t.registro, { estado: estado === "cancelado" ? "interrumpido" : estado, fin });
      t.registro.pasos.filter((p) => p.estado === "en_curso").forEach((p) => (p.estado = "interrumpido"));
    }
    if (estado !== "cancelado") t.alAcabar?.();
  }
  const enCurso = (slug) => trabajos.find((t) => t.proyecto === slug && t.estado === "en_curso");
  const publico = (t) => ({ id: t.id, orden: "orq " + t.argv.join(" "), argv: t.argv, proyecto: t.proyecto, perfil: t.perfil, cmd: t.cmd,
    accion: t.cmd === "infra" ? t.argv[1] : null, estado: t.estado, codigo: t.codigo ?? null, inicio: t.inicio, fin: t.fin ?? null,
    segundos: Math.round(((t.fin || ahora()) - t.inicio) * 10) / 10 });
  function infoTrabajo(t) {
    const r = publico(t);
    if (!t.proyecto) return r;
    const e0 = t.cmd === "run" ? arg(t.argv, "--etapa") : ["animatic", "assemble"].includes(t.cmd) ? "montaje" : null;
    const etapa = t.cmd === "corto" ? t.registro?.pasos.find((p) => p.estado === "en_curso")?.etapa || null : e0 === "keyframes_fin" ? "keyframes" : e0;
    const deProyecto = ["run", "animatic", "assemble", "contact", "corto"].includes(t.cmd);
    return { ...r, etapa, estilo: deProyecto && !AUDIO.includes(etapa) ? arg(t.argv, "--estilo") || proyectos.get(t.proyecto)?.estilos[0] : null,
      corto: t.cmd === "corto" || undefined, pestaña: t.cmd === "corto" ? "corto" : t.cmd === "guion" ? "guion" : PESTAÑA[etapa] || "resumen" };
  }

  /* el vídeo guardado que mejor corresponde a lo que se pide montar */
  function montar(p, estilo, formato, soloFotos = false) {
    const b = `${p.fuente}-${estilo}`, hay = p.base[estilo].finales.map((f) => f.nombre);
    const orden = soloFotos ? [`${b}_animatic.mp4`] : formato === "final" ? [`${b}.mp4`, `${b}_video.mp4`] : [`${b}_video.mp4`, `${b}.mp4`];
    if (!soloFotos) orden.push(`${b}_borrador_wan22.mp4`, `${b}_borrador_ltx25.mp4`);
    const n = orden.find((x) => hay.includes(x));
    if (!n) fallo(409, "la demo no tiene guardado un animatic solo con fotogramas en este estilo: genera antes el vídeo");
    [n, n.replace(".mp4", ".srt")].filter((x) => hay.includes(x)).forEach((x) => p.montados[estilo].add(x));
    tocar(p);
    return propio(p, n);
  }
  const IMAGEN = ["referencias", "vistas", "keyframes", "keyframes_fin"];
  const FALTA = { vistas: "referencias", keyframes: "referencias", keyframes_fin: "keyframes", voz: "voz_diseno", video: "keyframes", acabado: "video" };
  function etapaHecha(p, estilo, etapa) {
    const f = FALTA[etapa];
    if (f && !hecho(p, estilo, f)) fallo(409, `antes hace falta la etapa «${f}»`);
    (AUDIO.includes(etapa) ? p.hechas : p.porEstilo[estilo]).add(etapa);
    tocar(p);
  }
  const pedido = (i, planos) => !planos || planos.some((x) => i.clave.split("/")[1] === x || i.clave.split("/")[1].startsWith(x + "_"));
  /* completa lo pedido y, en lo que ya estaba, añade las versiones que falten (copias de las guardadas) */
  function generar(p, estilo, etapa, argv) {
    const planos = arg(argv, "--planos")?.split(","), pide = +arg(argv, "--tomas") || 0, nueva = argv.includes("--nueva-toma"), f = FALTA[etapa];
    if (f && !items(p, estilo).some((i) => i.etapa === f)) fallo(409, `antes hace falta la etapa «${f}»`);
    const habia = new Set(items(p, estilo).map((i) => i.clave));
    for (const e of AUDIO.includes(etapa) ? p.estilos : [estilo]) for (const i of p.base[e].items.filter((x) => x.etapa === etapa && sirve(x) && pedido(x, planos))) {
      if (!habia.has(i.clave)) {  // nueva: tantas versiones como se han pedido (la elegida, la primera)
        p.sueltos.add(suelto(e, i));
        const vivas = i.tomas.filter((t) => t.estado !== "descartada" && t.archivo?.existe).sort((a, b) => (b.id === i.elegida) - (a.id === i.elegida));
        if (planos && pide && vivas.length) i.tomas = vivas.slice(0, pide);
        continue;
      }
      const todas = i.tomas.filter((t) => t.archivo?.existe), pedidoM = arg(argv, "--modelo");
      const delModelo = todas.filter((t) => (t.modelo || (etapa === "video" ? "" : "flux3")) === pedidoM);  // del modelo elegido, si hay alguna guardada
      const buenas = delModelo.length ? delModelo : todas, vivas = i.tomas.filter((t) => t.estado !== "descartada").length;
      for (let n = nueva ? pide || 1 : etapa === "voz" ? 0 : pide - vivas; n > 0; n--) {
        const t = copia(buenas[i.tomas.length % buenas.length]);
        delete t.motivo;
        i.tomas.push({ ...t, id: String(Math.max(...i.tomas.map((x) => +x.id)) + 1), estado: "hecha" });
      }
    }
    if (!planos) etapaHecha(p, estilo, etapa);
    tocar(p);
  }
  function lineasEtapa(p, estilo, etapa, perfil, planos) {
    return p.base[estilo].items.filter((i) => i.etapa === etapa && sirve(i) && pedido(i, planos)).flatMap((i) => {
      const t = i.tomas.find((x) => x.id === i.elegida) || i.tomas[0];
      return [`INFO ${i.clave}#t${t.id} → ${perfil}${t.seed ? ` (seed ${t.seed})` : ""}`, `INFO ${i.clave}#t${t.id} ✓`];
    });
  }

  function lanzar(argv) {
    const cmd = argv[0], slug = arg(argv, "--proyecto");
    let perfil = arg(argv, "--perfil") || (["run", "corto"].includes(cmd) ? D.config.perfil_por_defecto : null);
    if (slug && enCurso(slug)) fallo(409, "ya hay un trabajo en curso en este proyecto");
    if (perfil && !slug && trabajos.some((t) => t.perfil === perfil && !t.proyecto && t.estado === "en_curso")) fallo(409, `ya hay un trabajo en ${perfil}`);
    const p = slug && !(cmd === "nube" && argv[1] === "bajar") ? proyecto(slug) : null;
    const t = { id: `demo-${++nTrabajo}`, argv, cmd, proyecto: slug, perfil, estado: "en_curso", inicio: ahora(), pasos: [], log: `$ orq ${argv.join(" ")}\n` };
    let en = 0;
    const paso = (seg, linea, hacer) => t.pasos.push({ en: (en += seg), linea, hacer });
    const estilo = arg(argv, "--estilo") || p?.estilos[0];
    const gpu = () => { if (!maquinas[perfil]?.on) fallo(409, `ComfyUI no responde en ${perfil}: enciéndela en Servidores`); };
    const nota = "(demo: no se genera nada; se muestran las tomas guardadas)";

    if (cmd === "run") {
      const etapa = arg(argv, "--etapa"), ls = lineasEtapa(p, estilo, etapa, perfil, arg(argv, "--planos")?.split(","));
      paso(0.4, `Etapa ${etapa} ${nota}`, gpu);
      ls.forEach((l) => paso(Math.max(0.25, 5 / ls.length), l));
      if (!ls.length) paso(1, etapa === "keyframes_fin" ? "este guion no pide fotogramas finales" : "la demo no tiene tomas guardadas de esta etapa en este estilo");
      paso(0.5, "✓ terminado", () => generar(p, estilo, etapa, argv));
    } else if (cmd === "corto") {
      const formato = arg(argv, "--formato") || "borrador", modelo = arg(argv, "--modelo") || D.config.modelo_video;
      const plan = planCorto(p, { estilo, formato, modelo, escalador: arg(argv, "--escalador") || "" }).plan;
      const reg = { estado: "en_curso", inicio: ahora(), fin: null, opciones: { formato, modelo, modelo_imagen: arg(argv, "--modelo-imagen") || D.config.modelo_imagen, perfil, tomas_imagen: +arg(argv, "--tomas-imagen") || 1,
        tomas_video: +arg(argv, "--tomas-video") || 2, escalador: arg(argv, "--escalador") },
        pasos: plan.map((x) => ({ etapa: x.etapa, nombre: x.nombre, faltan: x.faltan, seg_estimados: null, motivo: x.motivo, estado: "pendiente", lineas: [] })) };
      t.registro = p.registros[`${estilo}|${modelo}`] = reg;
      paso(0.4, `Corto automático de ${slug} ${nota}`, gpu);
      plan.forEach((x, n) => {
        const r = reg.pasos[n], ya = x.aplica && x.etapa !== "montaje" && !x.faltan;
        paso(0.3, `\n══ ${n + 1}/${plan.length} · ${x.nombre} ══`, () => {
          if (!x.aplica) r.estado = "no_aplica";
          else if (ya) r.estado = "ya_hecho";
          else Object.assign(r, { estado: "en_curso", inicio: ahora() });
        });
        if (!x.aplica || ya) return paso(0.1, x.aplica ? "✓ ya estaba hecho" : `– no aplica: ${x.motivo}`);
        const ls = lineasEtapa(p, estilo, x.etapa, perfil);
        ls.forEach((l) => paso(Math.max(0.15, 4 / ls.length), l));
        paso(ls.length ? 0.4 : 2.5, "✓ hecho", () => {
          if (x.etapa === "montaje") reg.salida = montar(p, estilo, formato);
          else {
            etapaHecha(p, estilo, x.etapa);
            for (const i of items(p, estilo)) if (i.etapa === x.etapa && IMAGEN.includes(x.etapa)) {  // se elige una imagen guardada del modelo pedido, si la hay
              const t = i.tomas.find((y) => y.archivo?.existe && y.estado !== "descartada" && (y.modelo || "flux3") === reg.opciones.modelo_imagen);
              if (t) i.elegida = t.id;
            }
          }
          Object.assign(r, { estado: "ok", fin: ahora(), segundos: ahora() - r.inicio, lineas: ls.slice(-6) });
        });
      });
    } else if (cmd === "animatic" || cmd === "assemble") {
      const fotos = cmd === "animatic" && (argv.includes("--sin-video") || !hecho(p, estilo, "video"));
      paso(0.5, `Uniendo planos, voz, música y subtítulos ${nota}`, () => { if (!hecho(p, estilo, "keyframes")) fallo(409, "aún no hay fotogramas"); });
      paso(3, "✓ vídeo montado", () => montar(p, estilo, cmd === "assemble" ? arg(argv, "--formato") || "final" : "video", fotos));
    } else if (cmd === "contact") {
      paso(2, "✓ hojas de contacto listas", () => { p.hojas = true; });
    } else if (cmd === "guion") {
      const esGuion = arg(argv, "--paso") === "guion";
      paso(0.5, `Guionista: ${arg(argv, "--motor")} (${arg(argv, "--modelo")}) · paso ${esGuion ? "guion" : "propuesta"}`);
      paso(1.5, esGuion ? "Escribiendo escenas y planos…" : "Leyendo el relato…");
      paso(4, esGuion ? "✓ shots.json válido: 1 escena, 4 planos (demo: el guion de La cometa roja)" : "✓ propuesta guardada (demo: respuesta preparada)", () => {
        if (!esGuion) { p.propuesta = propuesta(argv); return; }
        const e = p.encargo?.estilo || estiloPrincipal();
        if (!p.guion) p.estilos = [];
        p.guion = true;
        añadirEstilo(p, e);
      });
    } else if (cmd === "infra") {
      const sube = argv[1] === "up", m = maquinas[perfil];
      paso(0.5, sube ? (m.slurm ? "Pidiendo GPU a Slurm…" : `Arrancando el servidor de ${perfil}…`) : `Parando ComfyUI en ${perfil}…`);
      paso(2, sube ? "Servidor listo. ComfyUI lanzado; esperando a que responda…" : "Liberando la GPU…");
      paso(3, sube ? `${perfil}: lista` : `${perfil}: apagada`, () => { m.on = sube; });
    } else if (cmd === "doctor") {
      const on = maquinas[perfil].on;
      ["✓ ffmpeg instalado", "✓ credenciales configuradas", `✓ conexión con ${perfil}`, on ? "✓ ComfyUI responde" : "– ComfyUI parado: enciende la máquina en Servidores",
        ...(on ? ["✓ sin nodos de pago activos", "✓ grupos de modelos completos"] : [])].forEach((l) => paso(0.5, l));
    } else if (cmd === "ollama") {
      const baja = argv[1] === "descargar", modelo = arg(argv, "--modelo");
      paso(0.5, baja ? `Descargando ${modelo}…` : "Descargando la última versión de Ollama…");
      [25, 50, 75].forEach((n) => paso(1, `  ${n} %`));
      paso(1, baja ? `✓ ${modelo} descargado` : "✓ Ollama al día", () => {
        if (baja && !ollama[perfil].modelos.some((x) => x.nombre === modelo))
          ollama[perfil].modelos.push({ nombre: modelo, familia: modelo.split(":")[0], parametros: "", cuantizacion: "", gb: 6, cabe: "si", modificado: ahora() });
      });
    } else if (cmd === "nube") {
      const accion = argv[1];
      if (accion === "subir") {
        paso(0.5, "Comparando con Dropbox…");
        paso(3, "✓ subido (demo: no sale nada de tu navegador)", () => nube.set(slug, { fecha: fechaTxt(), equipo: "ESTE-EQUIPO", estado: "al_dia" }));
      } else if (accion === "liberar") {
        paso(0.5, "Comprobando la copia de Dropbox archivo por archivo…");
        paso(2.5, "✓ copia completa: borrado de este equipo", () => { const n = nube.get(slug); Object.assign(n, { estado: "solo_nube", guardado: p }); proyectos.delete(slug); });
      } else {
        const n = nube.get(slug) || fallo(404, `${slug} no está en la nube`);
        paso(0.5, "Descargando de Dropbox…");
        paso(3, "✓ descargado", () => { if (n.guardado) proyectos.set(slug, n.guardado); delete n.guardado; n.estado = "al_dia"; });
      }
    } else fallo(409, `la demo no simula la orden «${cmd}»`);
    trabajos.unshift(t);
    return publico(t);
  }
  const fechaTxt = () => new Date().toLocaleString("sv-SE").slice(0, 16);

  function propuesta(argv) {
    const g = D.detalle[estiloPrincipal()].guion;
    return { titulo: "La cometa roja", sinopsis: "Una niña vuelve sola a la colina donde volaba cometas con su abuelo y descubre que el viento también sabe recordar.",
      duracion_objetivo_s: g.duracion_objetivo_s, duracion_motivo: "un relato breve y contemplativo", estilo: estiloPrincipal(),
      estilo_motivo: "los fondos pintados a mano van bien con la nostalgia del otoño", tono: "nostálgico y tierno", con_voz: true, con_dialogos: false,
      narrador: g.narrador.voz, musica: g.musica_global, dudas: ["¿Quieres que el abuelo aparezca en pantalla o solo se le recuerde en la narración?"],
      personajes: g.personajes.map((x) => ({ nombre: x.nombre, descripcion: x.descripcion_visual })),
      localizaciones: g.localizaciones.map((x) => ({ nombre: "Colina del molino", descripcion: x.descripcion })),
      escenas: g.escenas.map((e) => ({ resumen: e.resumen, localizacion: "Colina del molino", duracion_s: e.planos.reduce((s, x) => s + x.duracion_s, 0) })),
      motor: arg(argv, "--motor"), modelo: arg(argv, "--modelo"), perfil: arg(argv, "--perfil"), segundos: 6, generada: new Date().toISOString() };
  }

  function planCorto(p, { estilo, formato, modelo, escalador }) {
    const e = estilo || p.estilos[0], r = copia(fuente(p).corto[`${e}|${formato || "borrador"}|${modelo || D.config.modelo_video}|${escalador || ""}`]);
    const reg = p.registros[`${e}|${r.modelo}`];
    r.nombre_salida = propio(p, r.nombre_salida);
    if (p.mapa) for (const x of r.plan) if (x.etapa === "keyframes_fin") Object.assign(x, { aplica: true, motivo: "", tomas: 1 });
    for (const x of r.plan) {
      if (!x.aplica) continue;
      if (x.etapa === "montaje") { x.seg = SEG.montaje; continue; }
      if (p.mapa && p.base[e].esperados[x.etapa]) x.elementos = p.base[e].esperados[x.etapa];
      if (hecho(p, e, x.etapa) && (!real(p) || x.etapa === "video" && r.modelo !== D.config.modelo_video)) x.faltan = x.seg = 0;
      else if (!hecho(p, e, x.etapa)) {
        if (p.mapa) x.elementos = (p.base[e].esperados[x.etapa] || x.elementos) - items(p, e).filter((i) => i.etapa === x.etapa).length;
        x.faltan = x.elementos * (x.tomas || 1); x.seg = x.faltan * (SEG[x.etapa] || SEG.keyframes);
      }
    }
    r.total_seg = r.plan.reduce((s, x) => s + (x.aplica ? x.seg : 0), 0);
    if (reg) r.registro = reg;
    else if (!real(p)) r.registro = null;
    const fs = finales(p, e);
    r.salida = fs.find((f) => f.nombre === r.nombre_salida) || (reg?.salida && fs.find((f) => f.nombre === reg.salida)) || null;
    if (r.salida && reg?.salida === r.salida.nombre && reg.opciones.formato === (formato || "borrador")) r.nombre_salida = r.salida.nombre;  // la demo monta con un vídeo guardado, que puede llamarse de otro modo
    return r;
  }
  function previsto(p, { estilo, formato, escalador }) {
    const e = estilo || p.estilos[0], r = copia(fuente(p).previsto[`${e}|${formato || D.config.formato_mejora}|${escalador || ""}`]);
    if (p.mapa) r.planos = p.base[e].guion.escenas.flatMap((s) => s.planos.map((y) => ({ ...copia(r.planos.find((z) => z.plano === p.mapa[y.id])), plano: y.id, escena: s.id })));
    for (const x of r.planos) {
      const etapa = x.tipo === "fotograma" ? "keyframes" : x.tipo === "crudo" ? "video" : "acabado";
      if (hecho(p, e, etapa)) continue;
      const cual = hecho(p, e, "video") || p.sueltos.has(`${e}|vid/${x.plano}`) ? "vid" : hecho(p, e, "keyframes") ? "kf" : null;
      const i = cual && p.base[e].items.find((y) => y.clave === `${cual}/${x.plano}`), t = i?.tomas.find((y) => y.id === i.elegida) || i?.tomas.find((y) => y.archivo?.existe);
      Object.assign(x, { tipo: cual === "vid" ? "crudo" : "fotograma", clave: i?.clave || null, toma: t?.id || null, archivo: t?.archivo || null,
        detalle: cual === "vid" ? "clip elegido" : cual ? "fotograma con zoom lento" : "sin imagen aún", aviso: cual === "vid" ? "falta el acabado" : "falta el vídeo" });
    }
    return r;
  }

  // ------------------------------------------------------- servidores y nube
  function infra() {
    return D.config.perfiles.map((n) => {
      const m = maquinas[n], i = D.config.perfiles_info[n], t = trabajos.find((x) => x.perfil === n && x.estado === "en_curso");
      const vram = i.tarjetas[0].vram_gb;
      return { nombre: n, tipo: i.tipo, descripcion: i.descripcion, estado: m.on ? "encendida" : "apagada", comfy: m.on, job: null,
        detalle: m.on ? "ComfyUI listo" : m.slurm ? "Sin GPU pedidas" : "Servidor parado", gpu: m.on ? i.tarjetas[0].gpu : null,
        vram_libre_gb: m.on ? vram - 3 : null, vram_total_gb: m.on ? vram : null,
        ...(m.slurm ? { slurm: { vpn: true, gpus: { a100: [m.on ? 2 : 3, 4] } } } : {}), trabajo: t ? publico(t) : null };
    });
  }
  const TB = 2 ** 40, GB = 2 ** 30;
  function disco(n) {
    if (!maquinas[n].slurm && !maquinas[n].on) fallo(409, "El servidor está parado: enciéndelo para ver su disco");
    const [total, usado] = maquinas[n].slurm ? [20 * TB, 13 * TB] : [2 * TB, 0.9 * TB];
    return { montaje: "/datos", sistema: "disco de la demo", total_b: total, usado_b: usado, libre_b: total - usado, modelos_b: 190 * GB };
  }
  function infoOllama(n) {
    const o = ollama[n];
    return { exe: "~/.local/bin/ollama", version: "0.40.25", ultima: "0.40.25", carpeta: "~/.ollama/models", modelos: o.modelos, defecto: o.defecto,
      total_gb: Math.round(o.modelos.reduce((s, m) => s + m.gb, 0) * 10) / 10, vram_gb: D.config.perfiles_info[n].tarjetas[0].vram_gb,
      sirviendo: maquinas[n].on, en_memoria: [], version_servidor: maquinas[n].on ? "0.40.25" : null };
  }
  const motores = () => ({ por_defecto: "claude",
    claude: { disponible: true, modelos: ["opus", "sonnet", "haiku"], modelo: "opus", nombres: { opus: "Opus", sonnet: "Sonnet", haiku: "Haiku" } },
    groq: { disponible: true, modelos: ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"], modelo: "openai/gpt-oss-120b", clave_env: "GROQ_API_KEY" },
    ollama: D.config.perfiles.map((n) => ({ perfil: n, vram_gb: D.config.perfiles_info[n].tarjetas[0].vram_gb, modelos: ollama[n].modelos,
      sirviendo: maquinas[n].on, defecto: ollama[n].defecto, error: maquinas[n].on ? undefined : "Máquina apagada" })) });

  const peso = (p) => (real(p) ? fuente(p).bytes : p.guion ? 8e6 + 38e6 * (p.hechas.size + Object.values(p.porEstilo).reduce((s, x) => s + x.size, 0)) : 4e3);
  function estadoNube() {
    const slugs = [...new Set([...proyectos.keys(), ...nube.keys()])].sort();
    const lista = slugs.map((s) => {
      const p = proyectos.get(s), n = nube.get(s), b = p || n.guardado;
      return { slug: s, titulo: b.titulo, bytes_aqui: p ? peso(p) : null, bytes_nube: n ? peso(b) : null, fecha: n?.fecha || null, equipo: n?.equipo || null,
        estado: n ? n.estado : "solo_aqui" };
    });
    return { conectada: true, cuenta: { email: "tu-cuenta@ejemplo.com", nombre: "Demo" }, proyectos: lista, total: 2 * GB,
      usado: lista.reduce((s, x) => s + (x.bytes_nube || 0), 0), en_curso: slugs.filter((s) => enCurso(s)) };
  }
  const soloNube = () => [...nube].filter(([, n]) => n.estado === "solo_nube").map(([slug, n]) => {
    const l = enLista(n.guardado);
    return { slug, titulo: l.titulo, fecha: n.fecha, equipo: n.equipo, bytes: peso(n.guardado), portada: !!l.portada, ficha: l, trabajando: !!enCurso(slug) };
  });
  function urlPortada(slug) {
    const p = proyectos.get(slug) || nube.get(slug)?.guardado, a = p?.guion && portada(p, p.estilos[0]);
    return a ? `mini/${a.ruta}.jpg` : "";
  }

  // -------------------------------------------------------------------- chat
  const chat = { n: 0, eventos: [], espera: null, modelo: "opus" };
  const evento = (e) => chat.eventos.push({ n: chat.n++, ts: ahora(), ...e });
  function responder(texto, contexto) {
    const slug = (/proyecto ([a-z0-9-]+)/.exec(contexto) || [])[1] || [...proyectos.keys()][0], p = proyectos.get(slug);
    const estilo = (/variante de estilo (\w+)/.exec(contexto) || [])[1] || p?.estilos[0], q = texto.toLowerCase();
    const elige = /elige la toma (\d+) de (\S+)/.exec(q);
    if (elige && p?.guion) {
      const clave = elige[2].replace(/e(\d+)_p(\d+)/, "E$1_P$2").replace(/[.,;]$/, "");
      const i = items(p, estilo).find((x) => x.clave === clave), t = i?.tomas.find((x) => x.id === elige[1] && x.archivo?.existe);
      if (!t) return `No encuentro la toma ${elige[1]} de \`${clave}\` en este proyecto.`;
      cambiarTomas(p, { clave, estilo }, (x) => Object.assign(x, { elegida: t.id, eleccion: "manual" }));
      evento({ t: "herramienta", id: `h${chat.n}`, nombre: "Bash", entrada: { description: `Elegir la toma ${t.id} de ${clave}`, command: `elegir ${slug} ${clave} ${t.id}` } });
      evento({ t: "resultado", id: `h${chat.n - 1}`, error: false, texto: "ok" });
      return `Hecho: **${clave}** usa ahora la toma ${t.id}.`;
    }
    if (/borrador|genera|fotogramas que faltan/.test(q) && p?.guion) {
      try { lanzar(["corto", "--proyecto", slug, "--estilo", estilo, "--formato", "borrador"]); } catch (e) { return `No he podido lanzarlo: ${e.message}.`; }
      return `He lanzado el corto automático de **${p.titulo}**. Puedes seguirlo en **Trabajos**.`;
    }
    if (/máquina|maquina|servidor|encendid/.test(q)) return infra().map((m) => `- **${m.nombre}**: ${m.estado}`).join("\n");
    if (/cómo va|como va|falta/.test(q) && p?.guion) {
      const g = progreso(p, estilo), s = g.pasos.find((x) => x.etapa === g.siguiente);
      return `**${p.titulo}** va al ${g.porcentaje} %. ${s ? `Lo siguiente es la etapa «${s.etapa}»: ${s.listos} de ${s.total} listos.` : "Está terminado: puedes verlo en la pestaña Resumen."}`;
    }
    return "Esto es una demo y mis respuestas están preparadas. En Kinora, aquí responde Claude Code: escribe guiones, compara tomas, lanza etapas y edita el proyecto, "
      + "pidiendo permiso antes de cambiar nada.\n\nPrueba con:\n- ¿Cómo va este proyecto y qué falta?\n- Elige la toma 2 de kf/E01_P01\n- ¿Qué máquinas están encendidas?";
  }
  function estadoChat(desde) {
    if (chat.espera && ahora() - chat.espera.inicio > 1.4) {
      const { texto, contexto, inicio } = chat.espera;
      chat.espera = null;
      evento({ t: "texto", texto: responder(texto, contexto) });
      evento({ t: "fin", ok: true, segundos: ahora() - inicio });
    }
    return { ocupado: !!chat.espera, vivo: true, modelo: chat.modelo, modelos: ["opus", "sonnet", "haiku"], nombres: motores().claude.nombres, session_id: null,
      parcial: "", actividad: "pensando…", pendientes: [], uso: null, segundos: chat.espera ? ahora() - chat.espera.inicio : null, disponible: true,
      eventos: chat.eventos.filter((e) => e.n >= desde), siguiente: chat.n };
  }

  // ------------------------------------------------------------------- rutas
  function guardarGuion(p, texto, soloValidar) {
    let g;
    try { g = JSON.parse(texto); } catch (e) { return { ok: false, errores: [`JSON inválido: ${e.message}`], avisos: [] }; }
    if (!Array.isArray(g.escenas) || !g.escenas.length || !g.personajes || !g.localizaciones) return { ok: false, errores: ["faltan escenas, personajes o localizaciones"], avisos: [] };
    if (soloValidar) return { ok: true, errores: [], avisos: [], guardado: false };
    p.textoGuion = texto;
    p.titulo = g.titulo || p.titulo;
    Object.values(p.base).forEach((b) => (b.guion = copia(g)));
    tocar(p);
    return { ok: true, errores: [], avisos: [], guardado: true };
  }
  const RUTAS = [
    ["GET", /^version$/, () => ({ al_dia: true })],
    ["GET", /^config$/, () => D.config],
    ["GET", /^infra$/, infra],
    ["GET", /^infra\/([^/]+)\/disco$/, (q, c, n) => disco(n)],
    ["GET", /^infra\/([^/]+)\/modelos$/, (q, c, n) => (maquinas[n].on ? { perfil: n, grupos: D.modelos } : fallo(409, "ComfyUI no responde en esta máquina: enciéndela para ver sus modelos"))],
    ["GET", /^infra\/([^/]+)\/ollama$/, (q, c, n) => infoOllama(n)],
    ["PUT", /^infra\/([^/]+)\/ollama\/defecto$/, (q, c, n) => { ollama[n].defecto = c.modelo; return { ok: true }; }],
    ["POST", /^infra\/([^/]+)\/ollama\/borrar$/, (q, c, n) => { ollama[n].modelos = ollama[n].modelos.filter((m) => m.nombre !== c.modelo); return { ok: true, liberado_gb: 0 }; }],
    ["GET", /^guionista\/motores$/, motores],
    ["POST", /^guionista\/prompt$/, (q, c) => {
      const sistema = "(En la demo no se incluyen las instrucciones completas del guionista.)\n\n# Guionista\n\n- Adapta el relato a escenas y planos.\n- Describe qué se ve, no cómo se pinta: el estilo se añade después.\n- Devuelve un JSON que cumpla el esquema.";
      const usuario = `# Relato\n\n${c.relato || proyectos.get(c.slug)?.relato || ""}\n\n# Indicaciones\n\n${c.indicaciones || c.encargo?.indicacion || "(ninguna)"}`;
      return { paso: c.paso, sistema, usuario, caracteres: sistema.length + usuario.length, tokens: Math.round((sistema.length + usuario.length) / 3.5), reintentos: 3 };
    }],
    ["GET", /^proyectos$/, () => [...proyectos.values()].sort((a, b) => a.slug.localeCompare(b.slug)).map(enLista)],
    ["POST", /^proyectos$/, (q, c) => {
      if (proyectos.has(c.slug) || nube.has(c.slug)) fallo(409, `ya existe el proyecto ${c.slug}`);
      const p = nuevoProyecto(c.slug, c.titulo || "La cometa roja", c.relato);
      p.encargo = { titulo: p.titulo, fase: "relato", indicaciones: c.indicaciones ? [c.indicaciones] : [] };
      return { slug: c.slug, ok: true };
    }],
    ["GET", /^proyectos\/([^/]+)$/, (q, c, s) => detalle(proyecto(s), q.estilo)],
    ["DELETE", /^proyectos\/([^/]+)$/, (q, c, s) => { proyecto(s); proyectos.delete(s); if (nube.get(s)) nube.delete(s); return { ok: true, archivos: 0, bytes: 0 }; }],
    ["PUT", /^proyectos\/([^/]+)\/encargo$/, (q, c, s) => {
      const p = proyecto(s);
      p.titulo = c.titulo || p.titulo;
      p.encargo = { titulo: p.titulo, fase: "confirmado", duracion_objetivo_s: c.duracion_s, escenas: c.escenas, estilo: c.estilo, con_voz: c.con_voz,
        con_dialogos: c.con_dialogos, indicaciones: [...(p.encargo?.indicaciones || []), ...(c.indicacion ? [c.indicacion] : [])] };
      return p.encargo;
    }],
    ["POST", /^proyectos\/([^/]+)\/indicacion$/, (q, c, s) => { const p = proyecto(s); ((p.encargo ||= {}).indicaciones ||= []).push(c.texto); return p.encargo; }],
    ["GET", /^proyectos\/([^/]+)\/guion$/, (q, c, s) => { const p = proyecto(s); return { texto: p.guion ? p.textoGuion : "" }; }],
    ["PUT", /^proyectos\/([^/]+)\/guion$/, (q, c, s) => guardarGuion(proyecto(s), c.texto, q.solo_validar === "true")],
    ["GET", /^proyectos\/([^/]+)\/ocupa$/, (q, c, s) => {
      const p = proyecto(s), n = p.estilos.length || 1, x = { archivos: 90, bytes: peso(p) / (n + 0.5) };
      return { archivos: 90 * n + 40, bytes: peso(p), variantes: Object.fromEntries(p.estilos.map((e) => [e, x])) };
    }],
    ["POST", /^proyectos\/([^/]+)\/variantes$/, (q, c, s) => { añadirEstilo(proyecto(s), c.estilo); tocar(proyecto(s)); return { ok: true }; }],
    ["DELETE", /^proyectos\/([^/]+)\/variantes\/([^/]+)$/, (q, c, s, e) => {
      const p = proyecto(s);
      p.estilos = p.estilos.filter((x) => x !== e);
      delete p.porEstilo[e]; delete p.montados[e];
      tocar(p);
      return { ok: true, archivos: 0, bytes: 0 };
    }],
    ["GET", /^proyectos\/([^/]+)\/corto$/, (q, c, s) => planCorto(proyecto(s), q)],
    ["GET", /^proyectos\/([^/]+)\/montaje_previsto$/, (q, c, s) => previsto(proyecto(s), q)],
    ["POST", /^proyectos\/([^/]+)\/elegir$/, (q, c, s) => cambiarTomas(proyecto(s), c, (i) => Object.assign(i, { elegida: c.toma, eleccion: "manual" }))],
    ["POST", /^proyectos\/([^/]+)\/(descartar|borrar)$/, (q, c, s, accion) => cambiarTomas(proyecto(s), c, (i) => i.tomas.forEach((t) => {
      if (!c.tomas.includes(t.id)) return;
      t.estado = "descartada";
      t.motivo = c.motivo || (accion === "borrar" ? "borrada del disco" : "");
      if (accion === "borrar") { t.borrada = true; if (t.archivo) t.archivo.existe = false; }
      if (i.elegida === t.id) Object.assign(i, { elegida: null, eleccion: null });
    }))],
    ["DELETE", /^proyectos\/([^/]+)\/salida$/, (q, c, s) => {
      const p = proyecto(s);
      for (const e of p.estilos) p.base[e].finales.filter((f) => f.ruta === q.ruta).forEach((f) => p.montados[e].delete(f.nombre));
      Object.values(p.base).forEach((b) => (b.revision = b.revision.filter((f) => f.ruta !== q.ruta)));
      return { ok: true };
    }],
    ["GET", /^trabajos$/, () => trabajos.map(infoTrabajo)],
    ["POST", /^trabajos$/, (q, c) => lanzar(c.argv)],
    ["GET", /^trabajos\/([^/]+)$/, (q, c, id) => {
      const t = trabajos.find((x) => x.id === id) || fallo(404, "no existe el trabajo");
      return { ...publico(t), log: t.log.slice(+q.desde || 0), siguiente: t.log.length };
    }],
    ["POST", /^trabajos\/([^/]+)\/cancelar$/, (q, c, id) => { const t = trabajos.find((x) => x.id === id); if (t?.estado === "en_curso") terminar(t, "cancelado"); return publico(t); }],
    ["GET", /^nube$/, estadoNube],
    ["GET", /^nube\/fuera$/, soloNube],
    ["DELETE", /^nube$/, () => fallo(409, "En la demo la nube está siempre conectada (y no guarda nada de verdad)")],
    ["GET", /^chat$/, (q) => estadoChat(+q.desde || 0)],
    ["POST", /^chat\/mensaje$/, (q, c) => { evento({ t: "usuario", texto: c.texto, contexto: c.contexto }); chat.espera = { ...c, inicio: ahora() }; return { ok: true }; }],
    ["POST", /^chat\/parar$/, () => { if (chat.espera) { evento({ t: "fin", ok: false, interrumpido: true, segundos: ahora() - chat.espera.inicio }); chat.espera = null; } return { ok: true }; }],
    ["POST", /^chat\/nueva$/, () => { Object.assign(chat, { n: 0, eventos: [], espera: null }); return { ok: true }; }],
    ["POST", /^chat\/modelo$/, (q, c) => { chat.modelo = c.modelo; return { ok: true }; }],
  ];

  async function contestar(metodo, url, cuerpo) {
    await listo;
    avanzar();
    const u = new URL(url, location.href), camino = u.pathname.replace(/^.*?\/api\//, "");
    for (const [m, re, f] of RUTAS) {
      const x = m === metodo && re.exec(camino);
      if (x) return copia(f(Object.fromEntries(u.searchParams), cuerpo, ...x.slice(1).map(decodeURIComponent)));
    }
    return fallo(404, "La demo no simula esta función");
  }

  const pedir = window.fetch.bind(window);
  window.fetch = async (url, op = {}) => {
    if (typeof url !== "string" || !url.startsWith("/api/")) return pedir(url, op);
    let codigo = 200, r;
    try { r = await contestar(op.method || "GET", url, op.body ? JSON.parse(op.body) : null); }
    catch (e) { if (!e.codigo) console.error(e); codigo = e.codigo || 500; r = { detail: e.message }; }
    return new Response(JSON.stringify(r), { status: codigo, headers: { "Content-Type": "application/json" } });
  };

  /* Nuevo proyecto: el relato ya viene puesto, porque la propuesta y el guion preparados son los suyos */
  document.addEventListener("DOMContentLoaded", () => new MutationObserver(() => {
    const f = document.querySelector("#form-nuevo");
    if (!f || f.dataset.demo || !D) return;
    f.dataset.demo = "1";
    let slug = "mi-cometa", n = 2;
    while (proyectos.has(slug) || nube.has(slug)) slug = `mi-cometa-${n++}`;
    f.titulo.value = n > 2 ? `Mi cometa ${n - 1}` : "Mi cometa";
    f.slug.value = slug;
    f.relato.value = D.detalle[estiloPrincipal()].relato;
    f.relato.readOnly = true;
    f.querySelector(".cargar-relato").remove();
    f.relato.dispatchEvent(new Event("input"));
    f.insertAdjacentHTML("afterbegin", '<div class="banda aviso pequeño">En la demo el relato es siempre este: la propuesta y el guion ya están preparados. Sigue los pasos y luego pulsa <b>Corto automático</b> para ver cómo se genera.</div>');
  }).observe(document.querySelector("#app"), { childList: true }));

  return { portada: urlPortada };
})();
