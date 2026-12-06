const CLAVE_SESION = "bichos.sesion";
const ESPERA_RECONEXION = 2000;
const INTERVALO_PING = 25000;

function leerDe(almacen) {
  try {
    return JSON.parse(almacen.getItem(CLAVE_SESION));
  } catch {
    return null;
  }
}

export const sesion = {
  leer: () => leerDe(sessionStorage),
  guardar(codigo, ficha) {
    const texto = JSON.stringify({ codigo, ficha });
    sessionStorage.setItem(CLAVE_SESION, texto);
    localStorage.setItem(CLAVE_SESION, texto);
  },
  borrar() {
    sessionStorage.removeItem(CLAVE_SESION);
  },
  olvidar() {
    sessionStorage.removeItem(CLAVE_SESION);
    localStorage.removeItem(CLAVE_SESION);
  },
  recuperable: () => (leerDe(sessionStorage) ? null : leerDe(localStorage)),
};

export function conectar({ alMensaje, alCambiarConexion }) {
  let socket = null;

  function abrir() {
    const protocolo = location.protocol === "https:" ? "wss" : "ws";
    socket = new WebSocket(`${protocolo}://${location.host}/ws`);

    socket.onopen = () => {
      alCambiarConexion(true);
      const guardada = sesion.leer();
      if (guardada) enviar({ tipo: "reconectar", codigo: guardada.codigo, ficha: guardada.ficha });
    };
    socket.onmessage = (evento) => alMensaje(JSON.parse(evento.data));
    socket.onclose = () => {
      alCambiarConexion(false);
      setTimeout(abrir, ESPERA_RECONEXION);
    };
  }

  function enviar(mensaje) {
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(mensaje));
  }

  setInterval(() => enviar({ tipo: "ping" }), INTERVALO_PING);

  abrir();
  return enviar;
}
