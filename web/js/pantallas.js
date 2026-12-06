// Cada pantalla recibe app y devuelve HTML

import { bicho, imagenDe } from "./bichos.js";
import { carta, reverso, penalizaciones, asiento, selectorJugador, selectorBicho, limpiar, iconoMicrofono, insigniaVoz } from "./componentes.js";

const MIN_JUGADORES = 4;
const MAX_JUGADORES = 6;

export function dibujar(app, voz) {
  const pantalla = !app.sala ? pantallaInicio(app) : !app.sala.partida ? pantallaSala(app) : app.sala.partida.final ? pantallaFinal(app) : pantallaPartida(app);
  return `
    ${app.conectado ? "" : '<div class="sin-conexion" role="status">Sin conexión. Reconectando…</div>'}
    ${pantalla}
    ${app.sala ? chat(app) : ""}
    ${app.sala ? panelVoz(app, voz) : ""}
    ${app.ui.reglas ? reglas() : ""}
    ${app.aviso ? `<div class="aviso" role="alert">${limpiar(app.aviso)}</div>` : ""}`;
}

// Inicio

function pantallaInicio(app) {
  const { nombre, codigo } = app.ui;
  return `
    <div class="inicio">
      <section>
        <p class="inicio__marca">Póquer de Bichos</p>
        <h1>¿Verdad o mentira?</h1>
        <p class="suave">Ofrece una carta boca abajo, di qué bicho es y deja que los demás decidan si te creen. De 4 a 6 jugadores.</p>
        <div class="inicio__cartas" aria-hidden="true">
          ${carta("sapo")}${carta("arana")}${carta("murcielago")}${reverso()}
        </div>
      </section>

      <section class="panel formulario">
        ${
          app.recuperable
            ? `<button class="boton boton--primario" data-accion="volverAPartida" ${app.conectado ? "" : "disabled"}>Volver a tu partida (sala ${limpiar(app.recuperable.codigo)})</button>
               <div class="separador">o empieza de nuevo</div>`
            : ""
        }
        <div>
          <label for="nombre">Tu nombre</label>
          <input class="campo" id="nombre" data-campo="nombre" value="${limpiar(nombre)}" maxlength="16" autocomplete="nickname" placeholder="Por ejemplo, Ana">
        </div>
        <button class="boton boton--primario" data-accion="crear" ${app.conectado ? "" : "disabled"}>Crear sala</button>
        <div class="separador">o únete a una sala</div>
        <div>
          <label for="codigo">Código de la sala</label>
          <div class="unirse">
            <input class="campo campo--codigo" id="codigo" data-campo="codigo" value="${limpiar(codigo)}" maxlength="4" autocomplete="off" placeholder="ABCD">
            <button class="boton" data-accion="unirse" ${app.conectado ? "" : "disabled"}>Unirse</button>
          </div>
        </div>
        <button class="boton boton--texto" data-accion="abrirReglas">Cómo se juega</button>
      </section>
    </div>`;
}

// Sala de espera

function pantallaSala(app) {
  const { sala } = app;
  const soyAnfitrion = sala.anfitrion === sala.tuId;
  const conectados = sala.miembros.filter((m) => m.conectado).length;
  const faltan = MIN_JUGADORES - conectados;
  const lugaresLibres = Math.max(0, MAX_JUGADORES - sala.miembros.length);

  const jugadores = sala.miembros.map(
    (m) => `
      <li class="panel">
        <span class="avatar">${limpiar(m.nombre.charAt(0).toUpperCase())}${(sala.enVoz ?? []).includes(m.id) ? insigniaVoz : ""}</span>
        <strong>${limpiar(m.nombre)}</strong>
        ${m.id === sala.tuId ? '<span class="etiqueta">Tú</span>' : ""}
        ${m.id === sala.anfitrion ? '<span class="etiqueta">Anfitrión</span>' : ""}
        ${m.conectado ? "" : '<span class="etiqueta etiqueta--aviso">Desconectado</span>'}
      </li>`
  );
  const vacios = Array(lugaresLibres).fill('<li class="panel vacio">Lugar libre</li>');

  return `
    <div class="sala">
      <h1>Sala de espera</h1>
      <section>
        <h2>Jugadores <span class="suave pequeno">${sala.miembros.length} de ${MAX_JUGADORES}</span></h2>
        <ul class="lista-jugadores">${jugadores.join("")}${vacios.join("")}</ul>
      </section>

      <aside class="panel">
        <p class="suave pequeno">Código de la sala</p>
        <p class="sala__codigo">${sala.codigo}</p>
        <p class="suave pequeno">Comparte el código o el enlace para que tus amigos entren.</p>
        <div class="sala__acciones">
          ${selectorTiempo(sala, soyAnfitrion)}
          <button class="boton" data-accion="copiarEnlace">${app.ui.enlaceCopiado ? "¡Enlace copiado!" : "Copiar enlace de invitación"}</button>
          ${
            soyAnfitrion
              ? `<button class="boton boton--primario" data-accion="iniciar" ${faltan > 0 ? "disabled" : ""}>Iniciar partida</button>`
              : '<p class="suave">El anfitrión iniciará la partida.</p>'
          }
          ${faltan > 0 ? `<p class="suave pequeno">${faltan === 1 ? "Falta 1 jugador" : `Faltan ${faltan} jugadores`} para empezar.</p>` : ""}
          <button class="boton boton--texto" data-accion="abrirReglas">Cómo se juega</button>
          <button class="boton boton--texto" data-accion="salir">Salir de la sala</button>
        </div>
      </aside>
    </div>`;
}

// Tiempo por turno (lo decide el anfitrión antes de empezar)

const TIEMPOS = [15, 30, 60, 0]; // 0 = sin límite
const textoTiempo = (segundos) => (segundos ? `${segundos} s` : "Sin límite");

function selectorTiempo(sala, soyAnfitrion) {
  const actual = sala.segundosPorTurno ?? 0;
  if (!soyAnfitrion) return `<p class="suave pequeno">Tiempo por turno: <strong>${textoTiempo(actual)}</strong></p>`;
  const botones = TIEMPOS.map(
    (s) => `<button class="opcion ${s === actual ? "opcion--elegida" : ""}" data-accion="elegirTiempo" data-segundos="${s}"
              aria-pressed="${s === actual}">${textoTiempo(s)}</button>`
  );
  return `<div><div class="opciones__titulo">Tiempo por turno</div><div class="opciones">${botones.join("")}</div></div>`;
}

// Partida: la mesa al centro, los demás alrededor y tú abajo

// orden de juego desde ti: el siguiente a tu izquierda, el último a tu derecha y el resto arriba
function lugares(cantidad) {
  if (cantidad === 1) return ["arriba"];
  if (cantidad === 2) return ["izquierda", "derecha"];
  return ["izquierda", ...Array(cantidad - 2).fill("arriba"), "derecha"];
}

function pantallaPartida(app) {
  const { sala, ui } = app;
  const partida = sala.partida;
  const yo = partida.jugadores.find((j) => j.id === sala.tuId);
  const conectado = (id) => sala.miembros.some((m) => m.id === id && m.conectado);
  const enVoz = (id) => (sala.enVoz ?? []).includes(id);
  const meTocaOfrecer = partida.fase === "oferta" && partida.turno === sala.tuId;
  const elegibles = receptoresPosibles(app);

  // los demás en orden de juego empezando después de mí
  const mio = partida.jugadores.findIndex((j) => j.id === sala.tuId);
  const otros = [...partida.jugadores.slice(mio + 1), ...partida.jugadores.slice(0, mio)];
  const posiciones = lugares(otros.length);
  const asientos = otros.map((j, i) => ({
    posicion: posiciones[i],
    html: asiento(j, {
      enTurno: partida.turno === j.id,
      conectado: conectado(j.id),
      conReloj: partida.turno === j.id,
      elegible: elegibles.includes(j.id),
      elegido: ui.receptor === j.id,
      enVoz: enVoz(j.id),
    }),
  }));
  const en = (posicion) => asientos.filter((a) => a.posicion === posicion).map((a) => a.html).join("");

  const mano = partida.tuMano.map((id, indice) =>
    carta(id, { accion: "elegirCarta", indice, elegida: meTocaOfrecer && ui.carta === indice, desactivada: !meTocaOfrecer })
  );

  return `
    <div class="partida">
      <header class="barra">
        <span class="barra__titulo">Póquer de Bichos</span>
        <span class="etiqueta">Sala ${sala.codigo}</span>
        <span class="etiqueta">Ronda ${partida.ronda}</span>
        <button class="boton boton--texto" data-accion="abrirReglas">Reglas</button>
        ${botonTerminar(ui, sala.anfitrion === sala.tuId)}
      </header>
      ${avisoAusencia(sala)}

      <div class="tapete">
        <div class="tapete__arriba">${en("arriba")}</div>
        <div class="tapete__izquierda">${en("izquierda")}</div>
        <section class="centro" aria-live="polite">
          ${reloj(app)}
          <div class="mesa">${mesa(app)}</div>
        </section>
        <div class="tapete__derecha">${en("derecha")}</div>

        <section class="mi-zona">
          ${asiento(yo, { tu: true, enTurno: partida.turno === sala.tuId, conReloj: partida.turno === sala.tuId, enVoz: enVoz(yo.id) })}
          <div class="mano" id="mano">${mano.join("")}</div>
        </section>
      </div>
    </div>`;
}

// a quién se le puede dar la carta ahora (para resaltar los asientos)
function receptoresPosibles(app) {
  const { sala, ui } = app;
  const partida = sala.partida;
  if (partida.fase === "oferta" && partida.turno === sala.tuId && ui.carta !== null) {
    return partida.jugadores.map((j) => j.id).filter((id) => id !== sala.tuId);
  }
  if (partida.fase === "respuesta" && partida.oferta.receptor === sala.tuId && partida.oferta.mirando) {
    return partida.oferta.destinatarios;
  }
  return [];
}

// barra que se vacía; el texto y el ancho los mueve app.js
function reloj(app) {
  const partida = app.sala.partida;
  if (!app.reloj || partida.final) return "";
  const quien = partida.jugadores.find((j) => j.id === partida.turno);
  const texto = partida.turno === app.sala.tuId ? "Te toca decidir" : `Decide ${limpiar(quien?.nombre ?? "")}`;
  return `
    <div class="reloj" data-reloj role="timer">
      <span class="reloj__barra"></span>
      <span class="reloj__texto">${texto} · <strong data-reloj-texto></strong></span>
    </div>`;
}

// el anfitrión termina la partida, los demás la abandonan
function botonTerminar(ui, soyAnfitrion) {
  if (!ui.confirmarFin) {
    return `<button class="boton boton--texto" data-accion="pedirFin">${soyAnfitrion ? "Terminar partida" : "Abandonar partida"}</button>`;
  }
  return `
    <span class="pequeno">${soyAnfitrion ? "¿Terminar para todos?" : "La partida terminará para todos."}</span>
    <button class="boton boton--texto" data-accion="${soyAnfitrion ? "volverASala" : "salir"}">${soyAnfitrion ? "Sí, terminar" : "Sí, abandonar"}</button>
    <button class="boton boton--texto" data-accion="cancelarFin">No</button>`;
}

// cuando se espera a alguien que se desconectó
function avisoAusencia(sala) {
  const partida = sala.partida;
  const esperado = partida.fase === "oferta" ? partida.turno : partida.oferta.receptor;
  const miembro = sala.miembros.find((m) => m.id === esperado);
  if (!miembro || miembro.conectado) return "";
  const anfitrion = sala.miembros.find((m) => m.id === sala.anfitrion);
  const salida = sala.segundosPorTurno
    ? "Si no vuelve a tiempo, su jugada se hará automáticamente."
    : sala.anfitrion === sala.tuId
      ? "Si no vuelve, puedes terminar la partida."
      : `Si no vuelve, ${limpiar(anfitrion?.nombre ?? "el anfitrión")} puede terminar la partida.`;
  const espera = sala.segundosPorTurno ? "" : " La partida continuará cuando vuelva.";
  return `<p class="ausencia" role="status"><strong>${limpiar(miembro.nombre)}</strong> perdió la conexión.${espera} ${salida}</p>`;
}

// La mesa: la carta que se está jugando y lo que dijeron de ella, con poco texto
function mesa(app) {
  const { sala, ui } = app;
  const partida = sala.partida;
  const nombre = (id) => limpiar(partida.jugadores.find((j) => j.id === id).nombre);
  const quien = (id) => (id === sala.tuId ? "Tú" : nombre(id));
  const otros = partida.jugadores.filter((j) => j.id !== sala.tuId);

  // 1. Alguien debe ofrecer: en la mesa queda la carta de la ronda anterior
  if (partida.fase === "oferta") {
    const anterior = resultado(partida, ui, nombre, quien);
    if (partida.turno !== sala.tuId) {
      return anterior || `<p class="suave">${nombre(partida.turno)} elige una carta…</p>`;
    }
    if (ui.carta === null) {
      return `${anterior}<p class="mesa__pista">Te toca: elige una carta de tu mano</p>`;
    }
    const listo = ui.receptor && ui.declaracion;
    return `
      <div class="jugada">
        ${carta(partida.tuMano[ui.carta])}
        <div class="jugada__elegir">
          ${selectorJugador("¿A quién?", otros, ui.receptor)}
          ${selectorBicho("¿Qué dices que es?", ui.declaracion)}
          <button class="boton boton--primario" data-accion="ofrecer" ${listo ? "" : "disabled"}>Ofrecer</button>
        </div>
      </div>`;
  }

  // 2. Hay una carta en juego
  const oferta = partida.oferta;
  const camino = `<p class="jugada__camino">${[oferta.pasos[0].de, ...oferta.pasos.map((p) => p.a)].map(quien).join(" → ")}</p>`;
  const dice = `<p class="globo">dice ${dicho(oferta.declaracion)}</p>`;

  // 2a. Ya la miré: debo pasarla
  if (oferta.receptor === sala.tuId && oferta.mirando) {
    const destinos = otros.map((j) => ({ ...j, motivo: oferta.destinatarios.includes(j.id) ? null : "Ya vio la carta" }));
    const listo = ui.receptor && ui.declaracion;
    return `
      <div class="jugada">
        ${carta(oferta.carta, { revelada: true })}
        <div class="jugada__elegir">
          ${camino}${dice}
          ${selectorJugador("¿A quién la pasas?", destinos, ui.receptor)}
          ${selectorBicho("¿Qué dices que es?", ui.declaracion)}
          <button class="boton boton--primario" data-accion="pasar" ${listo ? "" : "disabled"}>Pasar</button>
        </div>
      </div>`;
  }

  // 2b. Me la ofrecen: respondo o la miro
  if (oferta.receptor === sala.tuId) {
    const puedoPasar = oferta.destinatarios.length > 0;
    return `
      <div class="jugada">
        ${reverso()}
        <div class="jugada__info">
          ${camino}${dice}
          <div class="fila">
            <button class="boton boton--verdad" data-accion="responder" data-valor="verdad">Verdad</button>
            <button class="boton boton--mentira" data-accion="responder" data-valor="mentira">Mentira</button>
            ${puedoPasar ? '<button class="boton boton--claro" data-accion="mirar">Mirar y pasar</button>' : ""}
          </div>
        </div>
      </div>`;
  }

  // 2c. Lo ven los demás (la carta solo se ve de frente si ya la viste)
  return `
    <div class="jugada">
      ${oferta.carta ? carta(oferta.carta) : reverso()}
      <div class="jugada__info">
        ${camino}${dice}
        ${oferta.mirando ? `<p class="suave pequeno">${nombre(oferta.receptor)} la miró y la va a pasar</p>` : ""}
      </div>
    </div>`;
}

// el bicho que alguien dijo, con su dibujo
function dicho(id) {
  return `<span class="dicho es-${id}"><img src="${imagenDe(id)}" alt="">${bicho(id).nombre}</span>`;
}

// La ronda anterior: la carta boca arriba con un sello de verdad o mentira
function resultado(partida, ui, nombre, quien) {
  const r = partida.ultima;
  if (!r) return "";
  const eraVerdad = r.carta === r.declaracion;
  return `
    <div class="jugada">
      <div class="resultado__carta">
        ${carta(r.carta, { revelada: ui.rondaNueva })}
        <span class="sello sello--${eraVerdad ? "verdad" : "mentira"}">${eraVerdad ? "Verdad" : "Mentira"}</span>
      </div>
      <div class="jugada__info">
        <p class="jugada__camino">${quien(r.oferente)} → ${quien(r.receptor)}</p>
        <p class="globo">dijo ${dicho(r.declaracion)}</p>
        <p class="pequeno">${
          r.acerto
            ? `${nombre(r.receptor)} acertó, <strong>${nombre(r.penalizado)}</strong> se queda la carta`
            : `${nombre(r.receptor)} falló y se queda la carta`
        }</p>
      </div>
    </div>`;
}

// Final

function pantallaFinal(app) {
  const { sala } = app;
  const partida = sala.partida;
  const fin = partida.final;
  const perdedor = partida.jugadores.find((j) => j.id === fin.perdedor);
  const perdi = fin.perdedor === sala.tuId;
  const sujeto = perdi ? "Reuniste" : `${limpiar(perdedor.nombre)} reunió`;

  const motivo =
    fin.motivo === "cuatroIguales"
      ? `${sujeto} cuatro ${bicho(fin.bicho).plural}.`
      : perdi
        ? "Te tocaba iniciar la ronda y no te quedaban cartas."
        : `A ${limpiar(perdedor.nombre)} le tocaba iniciar la ronda y no le quedaban cartas.`;

  const resumen = partida.jugadores.map(
    (j) => `<div><strong>${limpiar(j.nombre)}</strong>${j.id === fin.perdedor ? '<span class="etiqueta etiqueta--aviso">Perdió</span>' : ""}${penalizaciones(j.penalizaciones)}</div>`
  );

  return `
    <div class="panel final">
      <p class="suave pequeno">PARTIDA TERMINADA</p>
      <h1>${perdi ? "Perdiste" : "¡Ganaste!"}</h1>
      <p>${motivo}${perdi ? "" : " Los demás comparten la victoria."}</p>
      ${
        fin.motivo === "cuatroIguales"
          ? `<div class="final__cartas">${carta(fin.bicho, { revelada: true }).repeat(4)}</div>`
          : ""
      }
      <div class="final__resumen">${resumen.join("")}</div>
      ${
        sala.anfitrion === sala.tuId
          ? `<div class="fila">
               <button class="boton boton--primario" data-accion="iniciar">Jugar otra vez</button>
               <button class="boton" data-accion="volverASala">Volver a la sala</button>
             </div>`
          : `<p class="suave">Esperando a que el anfitrión inicie otra partida…</p>
             <button class="boton boton--texto" data-accion="salir">Salir de la sala</button>`
      }
    </div>`;
}

// Chat de la sala

// el botón o el chat abierto
function chat(app) {
  const { sala, ui } = app;
  if (!ui.chatAbierto) {
    const sinLeer = sala.chat.filter((m) => m.numero > ui.chatVisto && m.idAutor !== sala.tuId).length;
    return `
      <button class="boton chat__abrir" data-accion="abrirChat">
        Chat${sinLeer ? ` <span class="chat__sin-leer" aria-label="${sinLeer} sin leer">${sinLeer}</span>` : ""}
      </button>`;
  }
  // limpiar() para que nadie meta HTML
  const mensajes = sala.chat.map(
    (m) => `<li${m.idAutor === sala.tuId ? ' class="chat__mio"' : ""}><strong>${limpiar(m.autor)}</strong> ${limpiar(m.texto)}</li>`
  );
  return `
    <section class="panel chat" aria-label="Chat de la sala">
      <header class="chat__cabecera">
        <h3>Chat de la sala</h3>
        <button class="boton boton--texto" data-accion="cerrarChat">Cerrar</button>
      </header>
      <ul class="chat__mensajes" id="chat-mensajes" aria-live="polite">
        ${mensajes.join("") || '<li class="suave">Todavía no hay mensajes.</li>'}
      </ul>
      <div class="chat__escribir">
        <input class="campo" id="mensaje" data-campo="mensaje" value="${limpiar(ui.mensaje)}" maxlength="200" autocomplete="off" placeholder="Escribe un mensaje" aria-label="Mensaje">
        <button class="boton boton--primario" data-accion="enviarChat">Enviar</button>
      </div>
    </section>`;
}

// Chat de voz (abajo a la izquierda): un botón para entrar y, ya dentro, el micrófono que se prende y apaga

function panelVoz(app, voz) {
  const { sala, ui } = app;
  const enVoz = sala.enVoz ?? [];
  const nombre = (id) => limpiar(sala.miembros.find((m) => m.id === id)?.nombre ?? id);
  if (!voz.activa) {
    return `
      <button class="boton voz__abrir" data-accion="unirseVoz">
        ${iconoMicrofono()} Unirse a la voz${enVoz.length ? ` <span class="voz__cuantos">${enVoz.length} dentro</span>` : ""}
      </button>`;
  }
  const filas = enVoz
    .filter((id) => id !== sala.tuId)
    .map((id) => `<li><strong>${nombre(id)}</strong> <span class="suave">${estadoVoz(voz.conexion(id), voz.turn)}</span></li>`);
  return `
    <section class="voz" aria-label="Chat de voz">
      ${
        ui.vozAbierta
          ? `<div class="panel voz__detalles">
               <ul class="voz__lista">${filas.join("") || '<li class="suave">Nadie más en la voz.</li>'}</ul>
               <p class="suave pequeno">TURN: ${voz.turn ?? "no configurado"}${voz.soloTurn ? " (forzado)" : ""}</p>
               <div class="fila">
                 <button class="boton boton--texto" data-accion="reiniciarVoz">Reconectar</button>
                 <button class="boton boton--texto" data-accion="salirVoz">Salir de la voz</button>
               </div>
             </div>`
          : ""
      }
      ${voz.bloqueado ? '<button class="boton boton--primario" data-accion="escucharVoz">Toca para escuchar</button>' : ""}
      <div class="voz__barra">
        <button class="voz__mic ${voz.silenciado ? "voz__mic--apagado" : ""}" data-accion="alternarMicrofono" data-voz-id="${sala.tuId}"
                aria-pressed="${!voz.silenciado}" title="${voz.silenciado ? "Micrófono apagado: toca para hablar" : "Micrófono prendido: toca para silenciar"}">
          ${iconoMicrofono(voz.silenciado)}
        </button>
        <button class="voz__mas" data-accion="alternarPanelVoz" aria-expanded="${ui.vozAbierta}" title="Quién está en la voz">${enVoz.length}</button>
      </div>
    </section>`;
}

// Texto del estado de una conexión de voz
function estadoVoz(c, turn) {
  if (c.estado === "connected") return c.ruta?.tipo === "turn" ? `por TURN (${c.ruta.protocolo})` : "directa";
  // tras dos intentos fallidos lo más probable es que entre esas dos redes no haya camino directo
  if (c.intentos >= 2) return turn ? "no conecta ni por TURN" : "sin camino directo: hace falta TURN";
  if (c.estado === "esperando") return "esperando su oferta…";
  if (c.estado === "disconnected") return "se cortó, reconectando…";
  if (c.estado === "failed") return "falló, reintentando…";
  return c.intentos ? `conectando… (intento ${c.intentos + 1})` : "conectando…";
}

// Reglas

function reglas() {
  return `
    <div class="velo" data-accion="cerrarReglas">
      <div class="panel reglas" role="dialog" aria-label="Cómo se juega">
        <h2>Cómo se juega</h2>
        <ul>
          <li>Hay 64 cartas: 8 de cada bicho. Se reparten todas entre 4 a 6 jugadores.</li>
          <li>En tu turno ofreces una carta boca abajo a otro jugador y dices qué bicho es. Puedes mentir.</li>
          <li>Quien la recibe elige: decir si es <strong>verdad</strong> o <strong>mentira</strong>, o <strong>mirarla y pasarla</strong> a alguien que aún no la haya visto, manteniendo o cambiando lo que se dice.</li>
          <li>El último jugador en recibirla está obligado a responder.</li>
          <li>Si quien responde acierta, la carta es para quien se la ofreció; si falla, se la queda.</li>
          <li>La carta queda boca arriba frente a quien la recibe, y ese jugador inicia la siguiente ronda.</li>
          <li>Pierde quien junta <strong>cuatro cartas del mismo bicho</strong> o quien debe iniciar una ronda y <strong>no tiene cartas</strong>. Todos los demás ganan.</li>
        </ul>
        <button class="boton" data-accion="cerrarReglas">Cerrar</button>
      </div>
    </div>`;
}
