// Chat de voz con WebRTC. El audio va de navegador a navegador (o por el TURN si la red no deja);
// el servidor Scala solo reenvía las señales (oferta, respuesta y candidatos) por el WebSocket.

const ESPERA_REINTENTO = 4000; // ms antes de reintentar una conexión que falló

export function crearVoz({ enviarSenal, avisarServidor, alCambiar }) {
  // ?turn en la dirección obliga a usar el TURN: sirve para probar que funciona
  const soloTurn = new URLSearchParams(location.search).has("turn");

  let activa = false;
  let silenciado = false;
  let microfono = null; // MediaStream
  let configuracion = null; // { iceServers, turn }
  let miId = null;
  let audio = null; // AudioContext para medir quién habla
  const medidores = new Map(); // id -> AnalyserNode
  const pares = new Map(); // id -> { pc, sonido, pendientes, estado, ruta }
  const sinPar = new Map(); // id -> candidatos que llegaron antes que la oferta

  async function activar() {
    if (activa) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador no permite usar el micrófono aquí (hace falta HTTPS).");
    // se crea durante el clic: Safari no deja crearlo después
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
    avisarServidor(true);
    alCambiar();
  }

  function desactivar({ avisar = true } = {}) {
    if (!activa) return;
    for (const id of [...pares.keys()]) cerrar(id);
    sinPar.clear();
    microfono?.getTracks().forEach((t) => t.stop());
    audio?.close();
    medidores.clear();
    microfono = null;
    audio = null;
    activa = false;
    if (avisar) avisarServidor(false);
    alCambiar();
  }

  function alternarMicrofono() {
    silenciado = !silenciado;
    microfono?.getAudioTracks().forEach((t) => (t.enabled = !silenciado));
    alCambiar();
  }

  // Tras reconectar el WebSocket se rehacen todas las conexiones
  function reanudar() {
    if (!activa) return;
    for (const id of [...pares.keys()]) cerrar(id);
    avisarServidor(true);
  }

  // Se llama con cada estado del servidor: conecta con los que entraron y suelta a los que salieron
  function actualizar(yo, enVoz) {
    miId = yo;
    if (!activa) return;
    const otros = enVoz.includes(miId) ? enVoz.filter((id) => id !== miId) : [];
    for (const id of [...pares.keys()]) if (!otros.includes(id)) cerrar(id);
    // para no ofrecer los dos a la vez, ofrece el de id menor
    for (const id of otros) if (!pares.has(id) && miId < id) crearPar(id, true);
  }

  function crearPar(id, ofrezco) {
    const pc = new RTCPeerConnection({
      iceServers: configuracion.iceServers,
      iceTransportPolicy: soloTurn ? "relay" : "all",
    });
    const sonido = document.createElement("audio");
    sonido.autoplay = true;
    sonido.setAttribute("playsinline", "");
    document.body.append(sonido);
    const par = { pc, sonido, pendientes: sinPar.get(id) ?? [], estado: "conectando", ruta: null, ofrezco };
    sinPar.delete(id);
    pares.set(id, par);

    microfono.getTracks().forEach((pista) => pc.addTrack(pista, microfono));

    pc.ontrack = (evento) => {
      sonido.srcObject = evento.streams[0];
      sonido.play().catch(() => alCambiar()); // si el navegador no deja, se reintenta con el próximo clic
      medir(id, evento.streams[0]);
    };
    pc.onicecandidate = (evento) => {
      if (evento.candidate) enviarSenal(id, { candidato: evento.candidate.toJSON() });
    };
    pc.onconnectionstatechange = async () => {
      par.estado = pc.connectionState;
      if (pc.connectionState === "connected") par.ruta = await rutaDe(pc);
      if (pc.connectionState === "failed" && par.ofrezco) setTimeout(() => pares.get(id) === par && pc.restartIce(), ESPERA_REINTENTO);
      alCambiar();
    };
    if (ofrezco) {
      pc.onnegotiationneeded = async () => {
        await pc.setLocalDescription();
        enviarSenal(id, { descripcion: pc.localDescription.toJSON() });
      };
    }
    alCambiar();
    return par;
  }

  async function recibirSenal(de, datos) {
    if (!activa || !datos) return;
    let par = pares.get(de);
    try {
      if (datos.descripcion) {
        if (!par) par = crearPar(de, false);
        await par.pc.setRemoteDescription(datos.descripcion);
        if (datos.descripcion.type === "offer") {
          await par.pc.setLocalDescription();
          enviarSenal(de, { descripcion: par.pc.localDescription.toJSON() });
        }
        for (const candidato of par.pendientes.splice(0)) await par.pc.addIceCandidate(candidato);
      } else if (datos.candidato && !par) {
        sinPar.set(de, [...(sinPar.get(de) ?? []), datos.candidato]);
      } else if (datos.candidato) {
        // los candidatos que llegan antes de la descripción se guardan
        if (par.pc.remoteDescription) await par.pc.addIceCandidate(datos.candidato);
        else par.pendientes.push(datos.candidato);
      }
    } catch (error) {
      console.warn("Voz:", error);
    }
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

  // Analizador de volumen para marcar a quien habla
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

  // El navegador puede bloquear el sonido hasta que la persona haga clic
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
    actualizar,
    recibirSenal,
    hablando: (id) => hablando(id === miId ? "yo" : id),
    get activa() { return activa; },
    get silenciado() { return silenciado; },
    get turn() { return configuracion?.turn ?? null; },
    get soloTurn() { return soloTurn; },
    // estado de cada conexión para mostrarlo
    conexiones: () => [...pares].map(([id, p]) => ({ id, estado: p.estado, ruta: p.ruta })),
  };
}

// Por dónde va el audio: "directa" o "turn" (más el protocolo)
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
