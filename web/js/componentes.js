import { BICHOS, bicho, imagenDe } from "./bichos.js";

export function limpiar(texto) {
  return String(texto).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function inicial(nombre) {
  return limpiar(nombre.charAt(0).toUpperCase());
}

export function carta(id, opciones = {}) {
  const clases = ["carta", `es-${id}`];
  if (opciones.revelada) clases.push("carta--revelada");
  if (opciones.elegida) clases.push("carta--elegida");

  const contenido = `<img src="${imagenDe(id)}" alt=""><span class="carta__nombre">${bicho(id).nombre}</span>`;

  if (opciones.accion) {
    return `<button class="${clases.join(" ")}" data-accion="${opciones.accion}" data-indice="${opciones.indice}"
              aria-pressed="${Boolean(opciones.elegida)}" ${opciones.desactivada ? "disabled" : ""}>${contenido}</button>`;
  }
  return `<div class="${clases.join(" ")}" title="${bicho(id).nombre}">${contenido}</div>`;
}

export function reverso() {
  return `<div class="carta carta--reverso" role="img" aria-label="Carta boca abajo"></div>`;
}

export function penalizaciones(lista) {
  const fichas = BICHOS.map((b) => ({ ...b, cantidad: lista.filter((id) => id === b.id).length }))
    .filter((b) => b.cantidad > 0)
    .map(
      (b) => `<span class="ficha es-${b.id} ${b.cantidad >= 3 ? "ficha--peligro" : ""}" title="${b.cantidad} de 4 ${b.plural}">
                <img src="${imagenDe(b.id)}" alt="${b.nombre}">${b.cantidad}/4
              </span>`
    );
  return `<div class="penalizaciones">${fichas.join("") || '<span class="suave pequeno">Sin penalizaciones</span>'}</div>`;
}

export function iconoMicrofono(apagado = false) {
  return `<svg class="icono" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
    <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>
    ${apagado ? '<path d="M4 4l16 16" stroke-width="2.4"/>' : ""}</svg>`;
}

export const insigniaVoz = `<span class="insignia-voz" title="En el chat de voz" aria-label="En el chat de voz">${iconoMicrofono()}</span>`;

export function asiento(jugador, opciones = {}) {
  const { posicion = "", enTurno, conectado = true, conReloj, elegible, elegido, enVoz, tu } = opciones;
  const clases = ["asiento"];
  if (posicion) clases.push(`asiento--${posicion}`);
  if (enTurno) clases.push("asiento--turno");
  if (!conectado) clases.push("asiento--ausente");
  if (elegible) clases.push("asiento--elegible");
  if (elegido) clases.push("asiento--elegido");
  const nombre = limpiar(jugador.nombre);
  const accion = elegible
    ? `data-accion="elegirReceptor" data-id="${jugador.id}" role="button" aria-pressed="${Boolean(elegido)}" title="Elegir a ${nombre}"`
    : "";
  const dorsos = '<span class="dorso"></span>'.repeat(Math.min(jugador.cartasEnMano, 8));
  return `
    <div class="${clases.join(" ")}" ${accion}>
      <div class="asiento__avatar" ${conReloj ? "data-reloj" : ""} data-voz-id="${jugador.id}">
        <span class="inicial">${inicial(jugador.nombre)}</span>
        ${enVoz ? insigniaVoz : ""}
      </div>
      <div class="asiento__nombre">
        ${nombre}${tu ? ' <span class="suave pequeno">(tú)</span>' : ""}
      </div>
      ${tu ? "" : `<div class="asiento__cartas" title="${jugador.cartasEnMano} cartas en mano"><span class="abanico">${dorsos}</span>${jugador.cartasEnMano}</div>`}
      ${conectado ? "" : '<span class="etiqueta etiqueta--aviso">Desconectado</span>'}
      ${penalizaciones(jugador.penalizaciones)}
    </div>`;
}

export function selectorJugador(titulo, jugadores, elegido) {
  const botones = jugadores.map(
    (j) => `<button class="opcion ${j.id === elegido ? "opcion--elegida" : ""}" data-accion="elegirReceptor" data-id="${j.id}"
              aria-pressed="${j.id === elegido}" ${j.motivo ? `disabled title="${j.motivo}"` : ""}>${limpiar(j.nombre)}</button>`
  );
  return `<div><div class="opciones__titulo">${titulo}</div><div class="opciones">${botones.join("")}</div></div>`;
}

export function selectorBicho(titulo, elegido) {
  const botones = BICHOS.map(
    (b) => `<button class="opcion ${b.id === elegido ? "opcion--elegida" : ""}" data-accion="elegirDeclaracion" data-bicho="${b.id}"
              aria-pressed="${b.id === elegido}"><img src="${imagenDe(b.id)}" alt="">${b.nombre}</button>`
  );
  return `<div><div class="opciones__titulo">${titulo}</div><div class="opciones">${botones.join("")}</div></div>`;
}
