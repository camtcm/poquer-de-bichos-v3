import { conectar, sesion } from "./conexion.js";
import { dibujar } from "./pantallas.js";
import { crearVoz } from "./voz.js";

const raiz = document.getElementById("app");
const TIEMPO_AVISO = 4000;

const app = {
  conectado: false,
  sala: null,
  aviso: null,
  reloj: null,
  recuperable: null,
  ui: {
    nombre: "",
    codigo: new URLSearchParams(location.search).get("sala") ?? "",
    carta: null,
    receptor: null,
    declaracion: null,
    reglas: false,
    enlaceCopiado: false,
    confirmarFin: false,
    mensaje: "",
    chatAbierto: false,
    chatVisto: 0,
    rondaNueva: false,
    vozAbierta: false,
  },
};

const voz = crearVoz({
  enviarSenal: (para, datos) => enviar({ tipo: "senal", para, datos }),
  avisarServidor: (activa) => enviar({ tipo: "voz", activa }),
  alCambiar: () => render(),
});

// Mensajes del servidor

const enviar = conectar({
  alCambiarConexion(conectado) {
    app.conectado = conectado;
    render();
  },

  alMensaje(mensaje) {
    switch (mensaje.tipo) {
      case "sesion":
        sesion.guardar(mensaje.codigo, mensaje.ficha);
        voz.reanudar();
        break;
      case "senal":
        voz.recibirSenal(mensaje.de, mensaje.datos);
        return;
      case "estado":
        recibirEstado(mensaje);
        break;
      case "sinSala":
        if (app.sala) sesion.borrar();
        else sesion.olvidar();
        app.sala = null;
        app.reloj = null;
        voz.desactivar({ avisar: false });
        mostrarAviso(mensaje.mensaje);
        break;
      case "aviso":
      case "error":
        mostrarAviso(mensaje.mensaje);
        break;
    }
    render();
  },
});

function recibirEstado(nuevo) {
  const anterior = app.sala?.partida;
  const actual = nuevo.partida;
  if (momento(anterior) !== momento(actual)) {
    app.ui.carta = null;
    app.ui.receptor = null;
    app.ui.declaracion = actual?.oferta?.mirando ? actual.oferta.declaracion : null;
    app.ui.confirmarFin = false;
  }
  if (!app.sala) app.aviso = null;
  if (!app.sala || app.ui.chatAbierto) app.ui.chatVisto = ultimoMensaje(nuevo);
  app.ui.rondaNueva = Boolean(anterior && actual && anterior.ronda !== actual.ronda);
  app.reloj = nuevo.reloj ? { vence: performance.now() + nuevo.reloj.restante, total: nuevo.reloj.total * 1000 } : null;
  app.sala = nuevo;
  voz.actualizar(nuevo.tuId, nuevo.enVoz ?? []);
}

function ultimoMensaje(sala) {
  return sala.chat.at(-1)?.numero ?? 0;
}

const enfocarChat = () => queueMicrotask(() => document.getElementById("mensaje")?.focus());

function momento(partida) {
  if (!partida) return "sin partida";
  return [partida.ronda, partida.fase, partida.turno, partida.oferta?.pasos.length, partida.oferta?.mirando].join("|");
}

let temporizadorAviso = null;
function mostrarAviso(texto) {
  app.aviso = texto;
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => {
    app.aviso = null;
    render();
  }, TIEMPO_AVISO);
}

// Acciones

const acciones = {
  crear: () => enviar({ tipo: "crear", nombre: app.ui.nombre }),
  unirse: () => enviar({ tipo: "unirse", codigo: app.ui.codigo, nombre: app.ui.nombre }),
  iniciar: () => enviar({ tipo: "iniciar" }),
  salir() {
    sesion.olvidar();
    enviar({ tipo: "salir" });
  },
  volverAPartida: () => enviar({ tipo: "reconectar", ...app.recuperable }),
  volverASala: () => enviar({ tipo: "volverASala" }),

  elegirCarta: (datos) => (app.ui.carta = Number(datos.indice)),
  elegirReceptor: (datos) => (app.ui.receptor = datos.id),
  elegirDeclaracion: (datos) => (app.ui.declaracion = datos.bicho),

  ofrecer: () =>
    enviar({
      tipo: "ofrecer",
      carta: app.sala.partida.tuMano[app.ui.carta],
      receptor: app.ui.receptor,
      declaracion: app.ui.declaracion,
    }),
  responder: (datos) => enviar({ tipo: "responder", esVerdad: datos.valor === "verdad" }),
  mirar: () => enviar({ tipo: "mirar" }),
  pasar: () => enviar({ tipo: "pasar", receptor: app.ui.receptor, declaracion: app.ui.declaracion }),

  abrirChat() {
    app.ui.chatAbierto = true;
    app.ui.chatVisto = ultimoMensaje(app.sala);
    enfocarChat();
  },
  cerrarChat: () => (app.ui.chatAbierto = false),
  enviarChat() {
    const texto = app.ui.mensaje.trim();
    if (texto) enviar({ tipo: "chat", texto });
    app.ui.mensaje = "";
    enfocarChat();
  },

  elegirTiempo: (datos) => enviar({ tipo: "tiempo", segundos: Number(datos.segundos) }),

  unirseVoz() {
    voz.activar().catch((error) => {
      mostrarAviso(error.name === "NotAllowedError" ? "Necesitas dar permiso al micrófono." : error.message);
      render();
    });
  },
  salirVoz: () => voz.desactivar(),
  escucharVoz: () => {},
  reiniciarVoz: () => voz.reiniciar(),
  alternarMicrofono: () => voz.alternarMicrofono(),
  alternarPanelVoz: () => (app.ui.vozAbierta = !app.ui.vozAbierta),

  abrirReglas: () => (app.ui.reglas = true),
  cerrarReglas: () => (app.ui.reglas = false),
  pedirFin: () => (app.ui.confirmarFin = true),
  cancelarFin: () => (app.ui.confirmarFin = false),

  copiarEnlace() {
    const enlace = `${location.origin}/?sala=${app.sala.codigo}`;
    navigator.clipboard?.writeText(enlace).then(() => {
      app.ui.enlaceCopiado = true;
      render();
    });
    if (!navigator.clipboard) mostrarAviso(enlace);
  },
};

raiz.addEventListener("click", (evento) => {
  voz.desbloquear();
  const elemento = evento.target.closest("[data-accion]");
  if (!elemento || elemento.disabled) return;
  if (elemento.classList.contains("velo") && evento.target !== elemento) return;
  acciones[elemento.dataset.accion](elemento.dataset);
  render();
});

raiz.addEventListener("input", (evento) => {
  const campo = evento.target.dataset.campo;
  if (campo) app.ui[campo] = evento.target.value;
});

raiz.addEventListener("keydown", (evento) => {
  const campo = evento.target.dataset.campo;
  if (evento.key !== "Enter" || !campo) return;
  const alPulsarEnter = { nombre: "crear", codigo: "unirse", mensaje: "enviarChat" };
  acciones[alPulsarEnter[campo]]();
  render();
});

// Dibujo

function render() {
  const activo = document.activeElement;
  const campoActivo = activo?.id;
  const cursor = activo?.tagName === "INPUT" ? [activo.selectionStart, activo.selectionEnd] : null;
  const desplazamiento = document.getElementById("mano")?.scrollLeft ?? 0;

  app.recuperable = app.sala ? null : sesion.recuperable();
  raiz.innerHTML = dibujar(app, voz);
  app.ui.rondaNueva = false;
  actualizarReloj();

  const campo = campoActivo && document.getElementById(campoActivo);
  if (campo) {
    campo.focus();
    if (cursor && campo.tagName === "INPUT") campo.setSelectionRange(...cursor);
  }
  const mensajes = document.getElementById("chat-mensajes");
  if (mensajes) mensajes.scrollTop = mensajes.scrollHeight;
  const mano = document.getElementById("mano");
  if (mano) mano.scrollLeft = desplazamiento;
}

// Reloj

const INTERVALO_RELOJ = 200;
let ultimoPitido = null;

setInterval(() => {
  actualizarReloj();
  document.querySelectorAll("[data-voz-id]").forEach((el) => {
    el.classList.toggle("hablando", voz.activa && voz.hablando(el.dataset.vozId));
  });
}, INTERVALO_RELOJ);

function actualizarReloj() {
  if (!app.reloj) return;
  const restante = Math.max(0, app.reloj.vence - performance.now());
  const segundos = Math.ceil(restante / 1000);
  const urgente = restante <= 5000;
  if (!urgente) ultimoPitido = null;
  document.querySelectorAll("[data-reloj]").forEach((el) => {
    el.style.setProperty("--progreso", restante / app.reloj.total);
    el.classList.toggle("urgente", urgente);
  });
  document.querySelectorAll("[data-reloj-texto]").forEach((el) => (el.textContent = `${segundos} s`));
  const meToca = app.sala?.partida?.turno === app.sala?.tuId;
  if (meToca && urgente && segundos > 0 && segundos !== ultimoPitido) {
    ultimoPitido = segundos;
    pitido(segundos <= 2 ? 880 : 660);
  }
}

// Sonido
let sonido = null;
function prepararSonido() {
  const Contexto = window.AudioContext ?? window.webkitAudioContext;
  if (!sonido && Contexto) {
    sonido = new Contexto();
    const fuente = sonido.createBufferSource();
    fuente.buffer = sonido.createBuffer(1, 1, 22050);
    fuente.connect(sonido.destination);
    fuente.start(0);
  }
  if (sonido && sonido.state !== "running") sonido.resume();
}
for (const evento of ["pointerdown", "touchend", "click", "keydown"]) {
  document.addEventListener(evento, prepararSonido, { capture: true });
}
function pitido(frecuencia) {
  if (!sonido) return;
  if (sonido.state !== "running") sonido.resume();
  const oscilador = sonido.createOscillator();
  const volumen = sonido.createGain();
  const duracion = 0.3;
  oscilador.type = "square";
  oscilador.frequency.value = frecuencia;
  volumen.gain.setValueAtTime(0.35, sonido.currentTime);
  volumen.gain.exponentialRampToValueAtTime(0.001, sonido.currentTime + duracion);
  oscilador.connect(volumen).connect(sonido.destination);
  oscilador.start();
  oscilador.stop(sonido.currentTime + duracion);
}

render();
