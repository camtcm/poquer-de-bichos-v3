package bichos.actores

import bichos.juego.*
import bichos.red.Json
import org.apache.pekko.actor.typed.{ActorRef, Behavior}
import org.apache.pekko.actor.typed.scaladsl.{Behaviors, TimerScheduler}
import java.util.UUID
import scala.concurrent.duration.*
import scala.util.Random

// Cada sala procesa un mensaje a la vez, por eso no hacen falta candados
object ActorSala:

  type RefJugador = ActorRef[ActorJugador.Mensaje]

  enum Mensaje:
    case Unirse(nombre: String, jugador: RefJugador)
    case Reconectar(ficha: String, jugador: RefJugador)
    case Desconectar(jugador: RefJugador)
    case Salir(jugador: RefJugador)
    case Iniciar(jugador: RefJugador)
    case VolverASala(jugador: RefJugador)
    case Jugar(jugador: RefJugador, accion: Accion)
    case Chat(jugador: RefJugador, texto: String)
    case ElegirTiempo(jugador: RefJugador, segundos: Int) // 0 = sin límite
    case TiempoAgotado(marca: String)
    case Voz(jugador: RefJugador, activa: Boolean)
    case Senal(jugador: RefJugador, para: String, datos: ujson.Value) // WebRTC, se reenvía tal cual
    case Inactividad
  import Mensaje.*

  // ficha sirve para reconectarse; conexion es None si se desconectó
  case class Miembro(id: String, nombre: String, ficha: String, conexion: Option[RefJugador])

  // marca: qué decisión se está cronometrando; vence: hora límite en milisegundos
  case class Reloj(marca: String, vence: Long, segundos: Int)

  case class Estado(
      codigo: String,
      miembros: Vector[Miembro],
      partida: Option[Partida],
      creados: Int,
      chat: Vector[Json.MensajeChat] = Vector.empty,
      segundosPorTurno: Option[Int] = Some(30), // None = sin límite
      reloj: Option[Reloj] = None,
      partidas: Int = 0, // cuántas partidas se iniciaron
      enVoz: Set[String] = Set.empty // ids en el chat de voz
  ):
    def enJuego: Boolean            = partida.exists(!_.terminada)
    def conectados: Vector[Miembro] = miembros.filter(_.conexion.isDefined)

    // el conectado más antiguo
    def anfitrion: Option[String] = conectados.headOption.map(_.id)

    def miembroDe(jugador: RefJugador): Option[Miembro] = miembros.find(_.conexion.contains(jugador))
    def esAnfitrion(jugador: RefJugador): Boolean       = miembroDe(jugador).map(_.id) == anfitrion

    def conMiembro(miembro: Miembro): Estado =
      copy(miembros = miembros.map(m => if m.id == miembro.id then miembro else m))

  val tiempoMaximoInactiva: FiniteDuration = 2.hours
  val largoMaximoNombre                    = 16
  val largoMaximoChat                      = 200
  val mensajesGuardados                    = 30
  val tiemposPermitidos                    = Vector(15, 30, 60)
  private case object ClaveReloj

  def apply(codigo: String): Behavior[Mensaje] =
    Behaviors.setup { contexto =>
      // si nadie la usa en un rato, se cierra
      contexto.setReceiveTimeout(tiempoMaximoInactiva, Inactividad)
      Behaviors.withTimers(timers => activa(Estado(codigo, Vector.empty, None, 0), timers))
    }

  private def activa(estado: Estado, timers: TimerScheduler[Mensaje]): Behavior[Mensaje] =
    Behaviors.receive { (contexto, mensaje) =>
      // manda el estado a todos y sigue con él
      def continuar(nuevo: Estado): Behavior[Mensaje] =
        val conReloj = programarReloj(nuevo, timers)
        difundir(conReloj)
        activa(conReloj, timers)

      mensaje match
        case Unirse(nombre, jugador) =>
          agregarMiembro(estado, nombre, jugador, UUID.randomUUID().toString) match
            case Left(motivo) =>
              rechazar(jugador, motivo)
              if estado.miembros.isEmpty then Behaviors.stopped else Behaviors.same
            case Right(nuevo) =>
              val miembro = nuevo.miembros.last
              jugador ! ActorJugador.Mensaje.EntroASala(contexto.self, Json.sesion(nuevo.codigo, miembro.id, miembro.ficha))
              continuar(nuevo)

        case Reconectar(ficha, jugador) =>
          estado.miembros.find(_.ficha == ficha) match
            case None =>
              jugador ! ActorJugador.Mensaje.Enviar(Json.sinSala("Tu sesión ya no es válida."))
              Behaviors.same
            case Some(miembro) =>
              // si la ficha ya estaba abierta en otra ventana, esa se saca
              miembro.conexion.filter(_ != jugador).foreach { anterior =>
                anterior ! ActorJugador.Mensaje.SalioDeSala(Json.sinSala("Tu sesión se abrió en otra ventana."))
              }
              jugador ! ActorJugador.Mensaje.EntroASala(contexto.self, Json.sesion(estado.codigo, miembro.id, ficha))
              // la ventana nueva vuelve a pedir la voz si la quiere
              val nuevo = estado.conMiembro(miembro.copy(conexion = Some(jugador)))
              continuar(nuevo.copy(enVoz = nuevo.enVoz - miembro.id))

        case Desconectar(jugador) =>
          // no pierde su lugar ni su turno
          estado.miembroDe(jugador) match
            case Some(miembro) =>
              val nuevo = estado.conMiembro(miembro.copy(conexion = None))
              continuar(nuevo.copy(enVoz = nuevo.enVoz - miembro.id))
            case None => Behaviors.same

        case Salir(jugador) =>
          estado.miembroDe(jugador) match
            case None => Behaviors.same
            case Some(miembro) =>
              jugador ! ActorJugador.Mensaje.SalioDeSala(Json.sinSala("Saliste de la sala."))
              val quedan = estado.miembros.filterNot(_.id == miembro.id)
              val enVoz  = estado.enVoz - miembro.id
              if quedan.isEmpty then Behaviors.stopped
              else if estado.enJuego then
                // sin sus cartas no se puede seguir, todos regresan a la sala
                val nuevo = estado.copy(miembros = quedan.filter(_.conexion.isDefined), partida = None, enVoz = enVoz)
                avisar(nuevo, s"${miembro.nombre} abandonó la partida.")
                continuar(nuevo)
              else continuar(estado.copy(miembros = quedan, enVoz = enVoz))

        case Iniciar(jugador) =>
          iniciarPartida(estado, jugador, Random.nextLong()) match
            case Right(nuevo) => continuar(nuevo)
            case Left(motivo) =>
              rechazar(jugador, motivo)
              Behaviors.same

        case VolverASala(jugador) =>
          // los desconectados pierden su lugar
          if estado.esAnfitrion(jugador) then continuar(estado.copy(miembros = estado.conectados, partida = None))
          else
            rechazar(jugador, "Solo el anfitrión puede volver a la sala de espera.")
            Behaviors.same

        case Jugar(jugador, accion) =>
          aplicarJugada(estado, jugador, accion) match
            case Right(nuevo) => continuar(nuevo)
            case Left(motivo) =>
              rechazar(jugador, motivo)
              Behaviors.same

        case Chat(jugador, texto) =>
          agregarChat(estado, jugador, texto) match
            case Right(nuevo) => continuar(nuevo)
            case Left(motivo) =>
              rechazar(jugador, motivo)
              Behaviors.same

        case ElegirTiempo(jugador, segundos) =>
          elegirTiempo(estado, jugador, segundos) match
            case Right(nuevo) => continuar(nuevo)
            case Left(motivo) =>
              rechazar(jugador, motivo)
              Behaviors.same

        case TiempoAgotado(marca) =>
          // si ya se jugó, la marca no coincide y no pasa nada
          jugarPorTiempo(estado, marca) match
            case None => Behaviors.same
            case Some((nuevo, nombre)) =>
              avisar(nuevo, s"A $nombre se le acabó el tiempo: se jugó automáticamente.")
              continuar(nuevo)

        case Voz(jugador, activa) =>
          estado.miembroDe(jugador) match
            case None => Behaviors.same
            case Some(miembro) =>
              continuar(estado.copy(enVoz = if activa then estado.enVoz + miembro.id else estado.enVoz - miembro.id))

        case Senal(jugador, para, datos) =>
          // solo se reenvía entre dos que están en la voz; no cambia el estado
          for
            de      <- estado.miembroDe(jugador) if estado.enVoz.contains(de.id)
            destino <- estado.miembros.find(_.id == para) if estado.enVoz.contains(para)
            ref     <- destino.conexion
          do ref ! ActorJugador.Mensaje.Enviar(Json.senal(de.id, datos))
          Behaviors.same

        case Inactividad =>
          estado.conectados.flatMap(_.conexion).foreach { jugador =>
            jugador ! ActorJugador.Mensaje.SalioDeSala(Json.sinSala("La sala se cerró por inactividad."))
          }
          Behaviors.stopped
    }

  // si cambió la decisión pendiente, arranca un reloj nuevo; si no hay, lo apaga
  private def programarReloj(estado: Estado, timers: TimerScheduler[Mensaje]): Estado =
    (marca(estado), estado.segundosPorTurno) match
      case (Some(actual), _) if estado.reloj.exists(_.marca == actual) => estado
      case (Some(actual), Some(segundos)) =>
        timers.startSingleTimer(ClaveReloj, TiempoAgotado(actual), segundos.seconds)
        estado.copy(reloj = Some(Reloj(actual, System.currentTimeMillis() + segundos * 1000L, segundos)))
      case _ =>
        timers.cancel(ClaveReloj)
        estado.copy(reloj = None)

  // cada jugador recibe solo lo que puede ver
  private def difundir(estado: Estado): Unit =
    val participantes = estado.miembros.map(m => Json.Participante(m.id, m.nombre, m.conexion.isDefined))
    val ahora         = System.currentTimeMillis()
    val tiempo = Json.Tiempo(
      estado.segundosPorTurno,
      estado.reloj.map(r => (math.max(0L, r.vence - ahora), r.segundos))
    )
    val enVoz = estado.conectados.map(_.id).filter(estado.enVoz.contains)
    for
      miembro  <- estado.miembros
      conexion <- miembro.conexion
    do
      conexion ! ActorJugador.Mensaje.Enviar(
        Json.estado(estado.codigo, participantes, estado.anfitrion, estado.partida, estado.chat, tiempo, enVoz, para = miembro.id)
      )

  private def avisar(estado: Estado, texto: String): Unit =
    estado.conectados.flatMap(_.conexion).foreach(_ ! ActorJugador.Mensaje.Enviar(Json.aviso(texto)))

  private def rechazar(jugador: RefJugador, motivo: String): Unit =
    jugador ! ActorJugador.Mensaje.Enviar(Json.error(motivo))

  // Funciones puras sobre el estado

  def agregarMiembro(estado: Estado, nombre: String, jugador: RefJugador, ficha: String): Either[String, Estado] =
    val limpio = nombre.trim
    // si está llena, se liberan los lugares de los desconectados
    val miembros =
      if estado.miembros.size >= Reglas.maxJugadores then estado.conectados else estado.miembros

    if limpio.isEmpty then Left("Escribe tu nombre.")
    else if limpio.length > largoMaximoNombre then Left(s"El nombre puede tener hasta $largoMaximoNombre letras.")
    else if estado.partida.isDefined then Left("Esa sala ya está jugando una partida.")
    else if estado.miembroDe(jugador).isDefined then Left("Ya estás en la sala.")
    else if miembros.exists(_.nombre.equalsIgnoreCase(limpio)) then Left("Ya hay alguien con ese nombre en la sala.")
    else if miembros.size >= Reglas.maxJugadores then Left("La sala está llena.")
    else
      val miembro = Miembro(s"j${estado.creados + 1}", limpio, ficha, Some(jugador))
      Right(estado.copy(miembros = miembros :+ miembro, creados = estado.creados + 1))

  def iniciarPartida(estado: Estado, jugador: RefJugador, semilla: Long): Either[String, Estado] =
    if !estado.esAnfitrion(jugador) then Left("Solo el anfitrión puede iniciar la partida.")
    else if estado.enJuego then Left("Ya hay una partida en curso.")
    else
      val jugadores = estado.conectados
      Reglas
        .nuevaPartida(jugadores.map(m => (m.id, m.nombre)), semilla)
        .map(partida => estado.copy(miembros = jugadores, partida = Some(partida), partidas = estado.partidas + 1))

  def aplicarJugada(estado: Estado, jugador: RefJugador, accion: Accion): Either[String, Estado] =
    (estado.miembroDe(jugador), estado.partida) match
      case (None, _)       => Left("No estás en esta sala.")
      case (_, None)       => Left("La partida todavía no empezó.")
      case (Some(miembro), Some(partida)) =>
        Reglas.jugar(partida, miembro.id, accion).map(nueva => estado.copy(partida = Some(nueva)))

  def agregarChat(estado: Estado, jugador: RefJugador, texto: String): Either[String, Estado] =
    val limpio = texto.trim
    estado.miembroDe(jugador) match
      case None                                    => Left("No estás en esta sala.")
      case _ if limpio.isEmpty                     => Left("Escribe un mensaje.")
      case _ if limpio.length > largoMaximoChat    => Left(s"El mensaje puede tener hasta $largoMaximoChat caracteres.")
      case Some(miembro) =>
        val numero  = estado.chat.lastOption.map(_.numero + 1).getOrElse(1)
        val mensaje = Json.MensajeChat(numero, miembro.id, miembro.nombre, limpio)
        Right(estado.copy(chat = (estado.chat :+ mensaje).takeRight(mensajesGuardados)))

  def elegirTiempo(estado: Estado, jugador: RefJugador, segundos: Int): Either[String, Estado] =
    if !estado.esAnfitrion(jugador) then Left("Solo el anfitrión puede cambiar el tiempo por turno.")
    else if estado.enJuego then Left("El tiempo se cambia antes de empezar la partida.")
    else if segundos == 0 then Right(estado.copy(segundosPorTurno = None))
    else if tiemposPermitidos.contains(segundos) then Right(estado.copy(segundosPorTurno = Some(segundos)))
    else Left("Ese tiempo no está permitido.")

  // identifica la decisión pendiente: cambia con cada jugada y con cada partida nueva
  def marca(estado: Estado): Option[String] =
    for
      partida <- estado.partida
      _       <- Reglas.quienDecide(partida)
    yield
      val paso = partida.fase match
        case Fase.EsperandoRespuesta(oferta) => s"${oferta.pasos.size}-${oferta.mirando}"
        case _                               => "oferta"
      s"${estado.partidas}-${partida.ronda}-$paso"

  // la jugada automática y el nombre de quien se quedó sin tiempo
  def jugarPorTiempo(estado: Estado, marcaVencida: String): Option[(Estado, String)] =
    for
      actual          <- marca(estado) if actual == marcaVencida
      partida         <- estado.partida
      (id, accion)    <- Reglas.jugadaAutomatica(partida)
      nueva           <- Reglas.jugar(partida, id, accion).toOption
      jugador         <- partida.jugador(id)
    yield (estado.copy(partida = Some(nueva)), jugador.nombre)
