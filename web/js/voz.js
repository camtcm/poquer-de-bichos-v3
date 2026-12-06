const REVISAR_CADA = 2000;
const PEDIR_OFERTA_TRAS = 5000;
const RENDIRSE_TRAS = 15000;
const CORTE_TOLERADO = 6000;

const ahora = () => Date.now();
const nuevoEnlace = () => Math.random().toString(36).slice(2, 10);

export function crearVoz({ enviarSenal, avisarServidor, alCambiar }) {
  const soloTurn = new URLSearchParams(location.search).has("turn");

  let activa = false;
  let silenciado = false;
  let microfono = null;
  let configuracion = null;
  let miId = null;
  let otros = [];
  let audio = null;
  let revision = null;
  const medidores = new Map();
  const pares = new Map();
  const sinPar = new Map();
  const pedidos = new Map();
  const intentos = new Map();

  const ofrezcoA = (id) => miId < id;

  async function activar() {
    if (activa) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador no permite usar el micrófono aquí (hace falta HTTPS).");
    audio = new AudioContext();
    try {
      configuracion = await fetch("/voz/servidores").then((r) => r.json());
      microfono = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (error) {
      audio.close();
      audio = null;
      throw error;
    }
    medir("yo", microfono);
    activa = true;
    silenciado = false;
    revision = setInterval(revisar, REVISAR_CADA);
    avisarServidor(true);
    alCambiar();
  }

  function desactivar({ avisar = true } = {}) {
    if (!activa) return;
    soltarTodo();
    clearInterval(revision);
    microfono?.getTracks().forEach((t) => t.stop());
    audio?.close();
    medidores.clear();
    microfono = null;
    audio = null;
    activa = false;
    if (avisar) avisarServidor(false);
    alCambiar();
  }

  function soltarTodo() {
    for (const id of [...pares.keys()]) cerrar(id);
    sinPar.clear();
    pedidos.clear();
    intentos.clear();
  }

  function alternarMicrofono() {
    silenciado = !silenciado;
    microfono?.getAudioTracks().forEach((t) => (t.enabled = !silenciado));
    alCambiar();
  }

  function reanudar() {
    if (!activa) return;
    soltarTodo();
    avisarServidor(true);
  }

  function reiniciar() {
    if (!activa) return;
    soltarTodo();
    for (const id of otros) {
      if (ofrezcoA(id)) crearPar(id, nuevoEnlace());
      else pedirOferta(id);
    }
    alCambiar();
  }

  function actualizar(yo, enVoz) {
    miId = yo;
    if (!activa) return;
    otros = enVoz.includes(miId) ? enVoz.filter((id) => id !== miId) : [];
    for (const id of [...pares.keys()]) if (!otros.includes(id)) cerrar(id);
    for (const id of [...intentos.keys()]) if (!otros.includes(id)) intentos.delete(id);
    for (const id of otros) {
      if (pares.has(id)) continue;
      if (ofrezcoA(id)) crearPar(id, nuevoEnlace());
      else if (!pedidos.has(id)) pedidos.set(id, ahora());
    }
  }

  function pedirOferta(id) {
    pedidos.set(id, ahora());
    enviarSenal(id, { pedir: true });
  }

  function revisar() {
    if (!activa) return;
    const t = ahora();
    let cambio = false;
    for (const id of otros) {
      const par = pares.get(id);
      const sinAvanzar = par && ["new", "connecting"].includes(par.estado) && t - par.desde > RENDIRSE_TRAS;
      const cortada = par && par.estado === "disconnected" && t - par.desde > CORTE_TOLERADO;
      const fallida = par && par.estado === "failed";
      if (!par || sinAvanzar || cortada || fallida) {
        cambio = true;
        if (par) intentos.set(id, (intentos.get(id) ?? 0) + 1);
        if (ofrezcoA(id)) {
          if (par) cerrar(id);
          crearPar(id, nuevoEnlace());
        } else if (t - (pedidos.get(id) ?? 0) > PEDIR_OFERTA_TRAS) {
          pedirOferta(id);
        }
      }
    }
    if (cambio) alCambiar();
  }

  function crearPar(id, enlace) {
    const pc = new RTCPeerConnection({
      iceServers: configuracion.iceServers,
      iceTransportPolicy: soloTurn ? "relay" : "all",
    });
    const sonido = document.createElement("audio");
    sonido.autoplay = true;
    sonido.setAttribute("playsinline", "");
    document.body.append(sonido);
    const guardados = sinPar.get(id);
    const par = {
      pc, sonido, enlace,
      ofrezco: ofrezcoA(id),
      pendientes: guardados?.enlace === enlace ? guardados.lista : [],
      estado: "new", desde: ahora(), creado: ahora(), ruta: null,
    };
    sinPar.delete(id);
    pares.set(id, par);

    microfono.getTracks().forEach((pista) => pc.addTrack(pista, microfono));

    pc.ontrack = (evento) => {
      sonido.srcObject = evento.streams[0];
      sonido.play().catch(() => alCambiar());
      medir(id, evento.streams[0]);
    };
    pc.onicecandidate = (evento) => {
      if (evento.candidate) enviarSenal(id, { enlace, candidato: evento.candidate.toJSON() });
    };
    pc.onconnectionstatechange = async () => {
      if (pares.get(id) !== par) return;
      par.estado = pc.connectionState;
      par.desde = ahora();
      if (pc.connectionState === "connected") {
        intentos.delete(id);
        par.ruta = await rutaDe(pc);
      }
      alCambiar();
    };
    if (par.ofrezco) {
      pc.onnegotiationneeded = async () => {
        await pc.setLocalDescription();
        enviarSenal(id, { enlace, descripcion: pc.localDescription.toJSON() });
      };
    }
    alCambiar();
    return par;
  }

  async function recibirSenal(de, datos) {
    if (!activa || !datos) return;
    let par = pares.get(de);
    try {
      if (datos.pedir) {
        if (ofrezcoA(de) && (!par || ahora() - par.creado > 3000)) {
          if (par && par.estado !== "connected") intentos.set(de, (intentos.get(de) ?? 0) + 1);
          if (par) cerrar(de);
          crearPar(de, nuevoEnlace());
          alCambiar();
        }
      } else if (datos.descripcion?.type === "offer") {
        if (ofrezcoA(de)) return;
        if (par && par.enlace !== datos.enlace) {
          if (par.estado !== "connected") intentos.set(de, (intentos.get(de) ?? 0) + 1);
          cerrar(de);
          par = null;
        }
        if (!par) par = crearPar(de, datos.enlace);
        await par.pc.setRemoteDescription(datos.descripcion);
        await par.pc.setLocalDescription();
        enviarSenal(de, { enlace: par.enlace, descripcion: par.pc.localDescription.toJSON() });
        await agregarPendientes(par);
      } else if (datos.descripcion?.type === "answer") {
        if (!par || par.enlace !== datos.enlace || par.pc.signalingState !== "have-local-offer") return;
        await par.pc.setRemoteDescription(datos.descripcion);
        await agregarPendientes(par);
      } else if (datos.candidato) {
        if (par && par.enlace === datos.enlace) {
          if (par.pc.remoteDescription) await par.pc.addIceCandidate(datos.candidato).catch(() => {});
          else par.pendientes.push(datos.candidato);
        } else if (!ofrezcoA(de)) {
          const guardados = sinPar.get(de);
          const lista = guardados?.enlace === datos.enlace ? guardados.lista : [];
          sinPar.set(de, { enlace: datos.enlace, lista: [...lista, datos.candidato] });
        }
      }
    } catch (error) {
      console.warn("Voz:", error);
    }
  }

  async function agregarPendientes(par) {
    for (const candidato of par.pendientes.splice(0)) await par.pc.addIceCandidate(candidato).catch(() => {});
  }

  function cerrar(id) {
    const par = pares.get(id);
    if (!par) return;
    par.pc.close();
    par.sonido.srcObject = null;
    par.sonido.remove();
    medidores.delete(id);
    pares.delete(id);
  }

  function medir(id, flujo) {
    if (!audio) return;
    const analizador = audio.createAnalyser();
    analizador.fftSize = 512;
    audio.createMediaStreamSource(flujo).connect(analizador);
    medidores.set(id, analizador);
  }

  function hablando(id) {
    if (id === "yo" && silenciado) return false;
    const analizador = medidores.get(id);
    if (!analizador) return false;
    const muestras = new Uint8Array(analizador.fftSize);
    analizador.getByteTimeDomainData(muestras);
    const energia = muestras.reduce((suma, m) => suma + (m - 128) ** 2, 0) / muestras.length;
    return energia > 12;
  }

  function desbloquear() {
    if (!activa) return;
    audio?.resume();
    for (const par of pares.values()) if (par.sonido.paused && par.sonido.srcObject) par.sonido.play().catch(() => {});
  }
  const bloqueado = () => [...pares.values()].some((p) => p.sonido.paused && p.sonido.srcObject);

  return {
    activar,
    desbloquear,
    get bloqueado() { return bloqueado(); },
    desactivar,
    alternarMicrofono,
    reanudar,
    reiniciar,
    actualizar,
    recibirSenal,
    hablando: (id) => hablando(id === miId ? "yo" : id),
    get activa() { return activa; },
    get silenciado() { return silenciado; },
    get turn() { return configuracion?.turn ?? null; },
    get soloTurn() { return soloTurn; },
    conexion: (id) => {
      const par = pares.get(id);
      return { estado: par?.estado ?? "esperando", ruta: par?.ruta ?? null, intentos: intentos.get(id) ?? 0 };
    },
  };
}

async function rutaDe(pc) {
  const estadisticas = await pc.getStats();
  let elegido = null;
  estadisticas.forEach((r) => {
    if (r.type === "transport" && r.selectedCandidatePairId) elegido = estadisticas.get(r.selectedCandidatePairId);
  });
  if (!elegido) {
    estadisticas.forEach((r) => {
      if (r.type === "candidate-pair" && r.nominated && r.state === "succeeded") elegido = r;
    });
  }
  if (!elegido) return null;
  const local = estadisticas.get(elegido.localCandidateId);
  const remoto = estadisticas.get(elegido.remoteCandidateId);
  const porTurn = local?.candidateType === "relay" || remoto?.candidateType === "relay";
  return { tipo: porTurn ? "turn" : "directa", protocolo: local?.relayProtocol ?? local?.protocol ?? "" };
}
