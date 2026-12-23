"use strict";
/* Textos de ayuda de la web: pestañas, etapas, campos y modelos (tiempos medidos en aurora, H100 MIG 47 GB). */

/* [id, nombre, descripción]: el icono es el SVG #i-<id> de index.html */
const PESTAÑAS = [
  ["resumen", "Resumen", "Estado del proyecto, storyboard plano a plano, los vídeos ya montados y el relato para leerlo."],
  ["guion", "Guion", "El relato convertido en guion de planos: personajes, localizaciones, escenas y planos (shots.json)."],
  ["referencias", "Referencias", "Imágenes que fijan el aspecto de cada personaje y localización durante todo el corto."],
  ["fotogramas", "Fotogramas", "Una imagen fija por plano, compuesta con las referencias: el punto de partida de cada clip."],
  ["audio", "Música y voz", "La banda sonora del corto, la voz del narrador y la lectura de cada frase."],
  ["video", "Vídeo", "Anima cada fotograma clave en un clip con el movimiento que pide el guion."],
  ["acabado", "Acabado", "Pule los clips: movimiento más fluido (24 fps) y más resolución (hasta 1080p)."],
  ["montaje", "Montaje", "Une clips, voz, música y subtítulos; también el animatic de prueba y las hojas de contacto."],
  ["corto", "Corto automático", "Con un solo botón: genera lo que falte en todas las etapas y monta el corto (por defecto en borrador)."],
];

const GRUPOS = [
  { id: "texto", nombre: "Texto", icono: "📝", color: "#6a5acd" },
  { id: "imagen", nombre: "Imagen", icono: "🖼️", color: "#2b7bb9" },
  { id: "audio", nombre: "Audio", icono: "🎵", color: "#c08a17" },
  { id: "video", nombre: "Vídeo", icono: "🎬", color: "#c2502a" },
];

/* pasos del pipeline: etapa de `orq run` (o pseudo-etapa), grupo, pestaña, qué hace y campos de su formulario */
const PASOS = [
  { etapa: "guion", nombre: "Guion", icono: "📝", grupo: "texto", pestaña: "guion",
    desc: "El relato convertido en personajes, localizaciones, escenas y planos (shots.json)." },
  { etapa: "referencias", nombre: "Referencias", icono: "🧍", grupo: "imagen", pestaña: "referencias", campos: ["filtro", "tomas", "modelos", "perfil"], elemento: "personaje o localización",
    desc: "Fijan el aspecto de cada personaje (de frente) y de cada lugar (vacío)." },
  { etapa: "vistas", nombre: "Vistas del personaje", icono: "🔄", grupo: "imagen", pestaña: "referencias", sub: "vistas", campos: ["filtro", "tomas", "modelos", "perfil"], elemento: "vista",
    desc: "El mismo personaje de tres cuartos y de perfil, para que no cambie al girarse." },
  { etapa: "keyframes", nombre: "Fotogramas clave", icono: "🖼️", grupo: "imagen", pestaña: "fotogramas", campos: ["filtro", "tomas", "modelos", "perfil"], elemento: "plano",
    desc: "Una imagen fija por plano, compuesta con las referencias elegidas." },
  { etapa: "keyframes_fin", nombre: "Fotograma final", icono: "🏁", grupo: "imagen", pestaña: "fotogramas", sub: "keyframes_fin", campos: ["filtro", "tomas", "modelos", "perfil"], elemento: "plano",
    opcional: true, desc: "Solo en los planos con inicio y fin (modo flf2v): la imagen con la que acaba el clip, hecha editando el fotograma inicial elegido para que casen." },
  { etapa: "musica", nombre: "Música", icono: "🎵", grupo: "audio", pestaña: "audio", campos: ["tomas", "modelos", "perfil"], elemento: "corto",
    desc: "Una pieza instrumental para todo el corto." },
  { etapa: "voz_diseno", nombre: "Diseño de voz", icono: "🗣️", grupo: "audio", pestaña: "audio", sub: "voz_diseno", campos: ["filtro", "tomas", "modelos", "perfil"], elemento: "hablante",
    desc: "Crea la voz del narrador (y de quien hable) a partir de su descripción." },
  { etapa: "voz", nombre: "Narración", icono: "🎙️", grupo: "audio", pestaña: "audio", sub: "voz", campos: ["filtro", "nueva_toma", "modelos", "perfil"], elemento: "frase",
    desc: "Lee la frase de cada plano con la voz diseñada elegida." },
  { etapa: "video", nombre: "Vídeo", icono: "🎞️", grupo: "video", pestaña: "video", campos: ["filtro", "tomas", "modelos", "perfil"], elemento: "plano",
    desc: "Anima cada fotograma clave en un clip con el movimiento del guion." },
  { etapa: "acabado", nombre: "Acabado", icono: "✨", grupo: "video", pestaña: "acabado", campos: ["filtro", "formato", "modelos", "perfil"], elemento: "plano",
    desc: "Opcional: más fluidez (24 fps) y más resolución (1080p) para los clips elegidos." },
  { etapa: "montaje", nombre: "Montaje", icono: "🎬", grupo: "video", pestaña: "montaje",
    desc: "Une clips, voz, música y subtítulos: animatic de prueba y montaje final." },
];

/* etapa vacía: título del botón que lo genera todo (si solo hay una cosa que generar, el segundo) y qué va a pasar */
const ARRANQUE = {
  referencias: ["Genera todas las referencias de una vez", "Genera la referencia", "Se dibuja cada personaje y cada lugar. Después eliges la versión que más te guste."],
  vistas: ["Genera todas las vistas de una vez", "Genera las vistas", "Se dibuja a cada personaje de tres cuartos y de perfil, a partir de su referencia elegida."],
  keyframes: ["Genera todos los fotogramas de una vez", "Genera el fotograma", "Se compone una imagen para cada plano con las referencias elegidas. Después eliges la mejor de cada uno."],
  keyframes_fin: ["Genera todos los fotogramas finales de una vez", "Genera el fotograma final", "Se crea la imagen con la que acaba cada plano de inicio y fin."],
  musica: ["", "Genera la música", "Se compone una pieza instrumental para todo el corto, con la descripción del guion."],
  voz_diseno: ["Genera todas las voces de una vez", "Genera la voz", "Se crea a partir de la descripción del guion. Pide varias versiones si quieres comparar."],
  voz: ["Genera toda la narración de una vez", "Genera la narración", "Se lee la frase de cada plano con la voz que has elegido."],
  video: ["Genera todos los vídeos de una vez", "Genera el vídeo", "Se anima cada fotograma elegido. Después eliges el mejor clip de cada plano."],
  acabado: ["Mejora todos los clips de una vez", "Mejora el clip", "Paso opcional: los clips elegidos ganan fluidez y resolución."],
};

const INTRO = {
  referencias: `Las <b>referencias</b> fijan cómo es cada personaje (de frente, cuerpo entero, fondo neutro) y cada
    localización (vacía, sin personajes). Las <b>vistas</b> son el mismo personaje girado, generadas a partir de su
    referencia de frente elegida, y salen debajo de ella. Al componer cada fotograma se usan la referencia de frente, las vistas de <b>tres cuartos</b>
    y de <b>perfil</b> y la localización elegidas: más ángulos del personaje = más coherencia al girarse. Si no eliges ninguna,
    se usa automáticamente la primera hecha (pone «Elegida automáticamente»).`,
  fotogramas: `Un <b>fotograma clave</b> por <b>plano</b> (no por escena): la imagen fija con la que arranca su clip de vídeo,
    compuesta con las referencias elegidas del personaje y de la localización. Una escena agrupa varios planos seguidos en el
    mismo lugar; aquí cada escena tiene su cabecera y cada plano es un fotograma de la tira.
    Los planos con <b>inicio y fin</b> (en el guion: <code>modo_video: "flf2v"</code> y <code>prompt_fotograma_fin</code>)
    llevan además un <b>fotograma final</b>, que sale al lado del inicial como «Acaba así»: se genera editando el inicial ya elegido (mismo estilo, luz y ropa) y el vídeo
    viaja de uno a otro. Úsalo en planos con un cambio claro (alguien cruza la habitación, la cometa sube); en los tranquilos
    basta con el inicial. Si cambias de fotograma inicial elegido, vuelve a generar su final.`,
  audio: `Tres pasos independientes del vídeo. <b>Música</b>: una sola pieza instrumental para todo el corto, compuesta con la
    descripción musical del guion (estilo, instrumentos, tempo, tonalidad) y la duración total. <b>Voz</b>, en dos pasos y en
    este orden: ① <b>Diseño de voz</b> crea la voz del narrador a partir de la descripción que trae el guion (siempre sintética,
    nunca copiada de una persona real) → elige la que más te guste → ② <b>Narración</b> lee la frase de cada plano clonando
    esa voz, para que el tono sea el mismo en todo el corto. Whisper comprueba cada frase y la repite si se ha saltado palabras.`,
  video: `Cada fotograma clave elegido se anima en un clip de la duración del plano, con el movimiento que describe el
    guion. Los planos marcados como estáticos no se animan: el montaje usa la imagen con un zoom lento.`,
  acabado: `Mejora los clips de vídeo elegidos de dos maneras. <b>Interpolar</b> añade fotogramas intermedios (de 16 a 24 por segundo):
    el movimiento es más fluido. <b>Escalar</b> añade píxeles (hasta 1920 × 1080): la imagen es más nítida. En calidad estándar solo se
    interpola; en final se hacen las dos cosas, una detrás de otra. Es opcional: el corto ya se puede montar en borrador sin esto.`,
  corto: `<b>Un solo botón para todo el corto</b>, a partir del guion ya hecho: referencias → vistas → fotogramas → música → voz →
    vídeo → montaje, una etapa detrás de otra. <b>Solo genera lo que falta</b>: lo ya hecho se aprovecha y, donde no has elegido
    versión, se usa la primera hecha (lo que hayas elegido a mano se respeta). Por defecto llega hasta el <b>borrador</b> (imágenes
    1024×576 y vídeo 832×480, sin acabado), que es lo práctico para ver el corto entero pronto; con <b>🏁 Hasta dónde</b>
    puedes pedir que lo acabe en estándar (24 fps) o final (1080p); luego puedes elegir otras versiones en cada pestaña y volver a
    montar. Si una etapa falla, se para ahí: arregla el problema y vuelve a pulsar, continúa donde se quedó. La máquina
    (🖥️) tiene que estar encendida. El resultado va a <code>final/</code> como <code>&lt;proyecto&gt;-&lt;estilo&gt;_borrador_&lt;modelo&gt;.mp4</code>
    (o <code>_estandar_&lt;modelo&gt;</code>; en final, es el montaje final <code>&lt;proyecto&gt;-&lt;estilo&gt;_&lt;modelo&gt;.mp4</code>), con el modelo de vídeo siempre en el nombre.`,
  montaje: `El <b>animatic</b> es un montaje rápido de prueba para revisar ritmo y narración (con los clips sin acabar o, si
    aún no hay vídeo, con los fotogramas y un zoom lento). El <b>montaje final</b> usa el mejor clip de cada plano
    (acabado › interpolado › vídeo) con voz, música y subtítulos. Las <b>hojas de contacto</b> ponen todas las tomas de una
    etapa en una sola imagen para revisarlas de un vistazo. Debajo de cada bloque, lo que ha generado.`,
};

const ESTADOS = {
  elegida: ["⭐", "elegida", "La que se usará en el montaje. Solo hay una por elemento."],
  hecha: ["✔", "hecha", "Generada y válida, pero no elegida: se guarda por si cambias de idea."],
  descartada: ["✖", "descartada", "Rechazada: no se usará y la próxima ejecución de la etapa genera otra para cubrir el hueco."],
  error: ["⚠", "error", "Falló al generarse; se reintenta en la próxima ejecución."],
  encolada: ["⏳", "en cola", "Enviada a ComfyUI y aún sin terminar."],
  pendiente: ["⏳", "pendiente", "Creada pero aún no enviada."],
};

/* campo + v: las fichas que se pueden elegir (son el selector del formulario); sin campo, el modelo se usa siempre */
const MODELOS = {
  referencias: [{ n: "FLUX.3 Image Klein", campo: "modelo", v: "flux3", de: "Black Forest Labs · oct-2026", tam: "≈20 GB", t: "≈4 s por imagen", def: true,
    uso: "Texto → imagen de alta calidad. Genera las referencias de personaje y localización." },
    { n: "Qwen-Image 2.1 Turbo", campo: "modelo", v: "qwen21", de: "Alibaba · 7B · uso no comercial", tam: "≈32 GB", t: "≈4 s por imagen",
      uso: "Dibujo más plano y limpio, con fondo liso. Cambiar de modelo recarga (+30-50 s)." }],
  vistas: [{ n: "FLUX.3 Image Klein (con referencia)", campo: "modelo", v: "flux3", tam: "≈20 GB", t: "≈12 s por imagen", def: true,
    uso: "Edita a partir de la referencia de frente: misma cara, ropa y colores, desde otro ángulo." },
    { n: "Qwen-Image 2.1 Turbo", campo: "modelo", v: "qwen21", de: "Alibaba · 7B · uso no comercial", tam: "≈32 GB", t: "≈5-8 s por imagen",
      uso: "Copia muy bien la cara y la ropa de la referencia, con fondo más limpio." }],
  keyframes: [{ n: "FLUX.3 Image Klein (multirreferencia)", campo: "modelo", v: "flux3", tam: "≈20 GB", t: "≈13 s por fotograma con 4 referencias", def: true,
    uso: "Compone el plano con hasta 10 imágenes de referencia: el personaje se mantiene coherente entre planos." },
    { n: "Qwen-Image 2.1 Turbo", campo: "modelo", v: "qwen21", de: "Alibaba · 7B · uso no comercial", tam: "≈32 GB", t: "≈11 s por fotograma con 4 referencias; ≈4 s cada versión más",
      uso: "Sigue mejor la postura y la acción que pide el guion. A veces repite un elemento del lugar (dos molinos)." }],
  keyframes_fin: [{ n: "FLUX.3 Image Klein (edición del inicial)", campo: "modelo", v: "flux3", tam: "≈20 GB (el mismo)", t: "≈15 s por fotograma (estimado)", def: true,
    uso: "Parte del fotograma inicial elegido más las referencias de los personajes y aplica el cambio que pide el guion." },
    { n: "Qwen-Image 2.1 Turbo", campo: "modelo", v: "qwen21", de: "Alibaba · 7B · uso no comercial", tam: "≈32 GB", t: "≈14 s por fotograma",
      uso: "Edita mejor: cambia solo lo que se pide. En la prueba, FLUX.3 dibujó dos veces al personaje y este no." }],
  musica: [{ n: "ACE-Step 1.5 XL Turbo", de: "ACE Studio · 2026", tam: "≈20 GB", t: "≈5 s por 30 s de música (≈30 s la primera vez)", def: true,
    uso: "Música instrumental a partir de etiquetas de estilo, tempo y tonalidad. Es el único instalado." }],
  voz_diseno: [
    { n: "VoxCPM2", campo: "motor", v: "", def: true, de: "OpenBMB · 2B", tam: "≈5 GB", t: "≈2 s por muestra (+30 s de carga)", uso: "Diseña una voz a partir de una descripción (edad, timbre, ritmo). El más rápido." },
    { n: "Qwen3-TTS VoiceDesign", campo: "motor", v: "qwen", de: "Alibaba · 1,7B", tam: "≈4,5 GB", t: "5-7 s por muestra", uso: "Alternativa para el diseño; con instrucciones de emoción tiende a exagerar." }],
  voz: [
    { n: "VoxCPM2 clonando la voz diseñada", campo: "motor", v: "", def: true, de: "OpenBMB · 2B", tam: "≈5 GB", t: "≈2 s por frase (+30 s de carga)", uso: "El más rápido; tono estable entre frases." },
    { n: "Qwen3-TTS Base clonando", campo: "motor", v: "qwen", de: "Alibaba · 0,6B", tam: "≈2,5 GB", t: "5-7 s por frase", uso: "Mantiene el tono aún más constante; no admite emoción por frase." },
    { n: "Qwen3-TTS VoiceDesign frase a frase", campo: "motor", v: "qwen_diseno", de: "Alibaba · 1,7B", tam: "≈4,5 GB", t: "8-17 s por frase", uso: "No clona: rediseña la voz en cada frase con su emoción. En las pruebas, exagerado y con timbre variable." },
    { n: "Whisper large-v3 turbo", de: "OpenAI", tam: "1,6 GB", t: "< 0,5 s por frase", uso: "No genera voz: comprueba lo dicho (WER > 15 % → repite la frase)." }],
  video: [
    { n: "Wan 2.2 I2V 14B + lightx2v (4 pasos)", campo: "modelo", v: "wan22", def: true, de: "Alibaba", tam: "≈38 GB", t: "70-90 s por clip de 8 s (848×480, 16 fps)", uso: "Fiel al guion y con cámara suave. Recomendado." },
    { n: "LTX-2.5 22B destilado", campo: "modelo", v: "ltx25", de: "Lightricks", tam: "≈40 GB", t: "70-80 s por clip de 8 s (896×512, 24 fps)", uso: "Más dinámico, pero exagera la cámara. Cambiar de modelo recarga (+30-50 s)." }],
  acabado: [
    { n: "RIFE 4.26 · ↔ interpolar", def: true, tam: "20 MB", t: "≈10 s por clip", uso: "Interpolación 16 → 48 fps; luego se queda uno de cada dos (24 fps)." },
    { n: "Real-ESRGAN x4 · 🔍 escalar", campo: "escalador", v: "esrgan", def: true, tam: "70 MB", t: "≈2-2,5 min por clip de 8 s a 1080p", uso: "Líneas limpias: ideal para animación 2D plana." },
    { n: "SeedVR2 3B · 🔍 escalar", campo: "escalador", v: "seedvr2", de: "ByteDance", tam: "≈4 GB", t: "≈3,7 min por clip de 8 s", uso: "Más detalle y textura (añade grano): el escalador por defecto de los estilos croché y realista." }],
  montaje: [{ n: "ffmpeg (en este equipo, sin GPU)", tam: "—", t: "animatic ≈20 s; montaje final 1080p ≈45 s", def: true,
    uso: "Une clips, transiciones, voz, música (que baja cuando habla el narrador) y subtítulos." }],
};

/* el escalador del acabado, como selector aparte (corto automático en calidad final) */
MODELOS.escalado = MODELOS.acabado.filter((m) => m.campo === "escalador");
const NOMBRE_MODELO_VIDEO = { wan22: "Wan 2.2", ltx25: "LTX-2.5" };
const NOMBRE_MODELO = { ...NOMBRE_MODELO_VIDEO, flux3: "FLUX.3 Klein", qwen21: "Qwen-Image 2.1" };
/* modelo por defecto de una etapa que deja elegirlo: config.yaml → video.modelo o imagen.modelo */
const modeloDefecto = (etapa) => (etapa === "video" ? CFG.modelo_video : CFG.modelo_imagen || "flux3");

/* grupos de models.lock.yaml, tal como se ven en Servidores (modelos instalados) */
const GRUPOS_MODELOS = {
  imagen: { n: "FLUX.3 Image Klein", uso: "Referencias, vistas y fotogramas", icono: "🖼️", grupo: "imagen" },
  imagen_qwen: { n: "Qwen-Image 2.1 Turbo", uso: "Imágenes: alternativa a FLUX.3 (uso no comercial)", icono: "🖼️", grupo: "imagen" },
  musica: { n: "ACE-Step 1.5 XL Turbo", uso: "Música", icono: "🎵", grupo: "audio" },
  voz: { n: "VoxCPM2", uso: "Diseño de voz y narración", icono: "🗣️", grupo: "audio" },
  asr: { n: "Whisper large-v3 turbo", uso: "Comprueba lo leído por la voz", icono: "👂", grupo: "audio" },
  voz_qwen: { n: "Qwen3-TTS", uso: "Voz alternativa (VoiceDesign + Base)", icono: "🗣️", grupo: "audio" },
  video_ltx: { n: "LTX-2.5 22B", uso: "Vídeo (más dinámico)", icono: "🎞️", grupo: "video" },
  video_wan: { n: "Wan 2.2 I2V 14B", uso: "Vídeo (recomendado)", icono: "🎞️", grupo: "video" },
  acabado: { n: "RIFE · Real-ESRGAN · SeedVR2", uso: "Acabado: interpolar y escalar", icono: "✨", grupo: "video" },
};

const FORMATOS_AYUDA = {
  borrador: ["✏️", "480p · 16 fps", "Como se genera: sin interpolar ni escalar."],
  estandar: ["📺", "24 fps · 480p", "Solo interpola: movimiento más fluido, misma nitidez (al montar se amplía a 720p)."],
  final: ["🖥️", "Full HD 1080p · 24 fps", "Interpola a 24 fps y escala a 1080p: lo mejor."],
};
