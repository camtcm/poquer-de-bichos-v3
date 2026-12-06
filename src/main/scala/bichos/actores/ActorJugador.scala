package bichos.actores

import bichos.red.Json
import bichos.red.Json.Comando
import org.apache.pekko.actor.typed.{ActorRef, Behavior, Terminated}
import org.apache.pekko.actor.typed.scaladsl.Behaviors

// Hay uno por cada navegador conectado
object ActorJugador:

  enum Mensaje:
    case TextoRecibido(texto: String) // del navegador
    case ConexionCerrada
    case Enviar(json: ujson.Value) // para el navegador
    case EntroASala(sala: ActorRef[ActorSala.Mensaje], sesion: ujson.Value)
    case SalioDeSala(aviso: ujson.Value)
  import Mensaje.*

  // salida = WebSocket del jugador
  def apply(recepcion: ActorRef[ActorRecepcion.Mensaje], salida: ActorRef[String]): Behavior[Mensaje] =
    activo(recepcion, salida, sala = None)

  private def activo(
      recepcion: ActorRef[ActorRecepcion.Mensaje],
      salida: ActorRef[String],
      sala: Option[ActorRef[ActorSala.Mensaje]]
  ): Behavior[Mensaje] =
    Behaviors
      .receive[Mensaje] { (contexto, mensaje) =>
        val yo = contexto.self
        mensaje match
          case TextoRecibido(texto) =>
            (Json.leerComando(texto), sala) match
              case (Left(motivo), _)   => salida ! ujson.write(Json.error(motivo))
              case (Right(Comando.Ping), _) => () // mantiene viva la conexión

              // Sin sala
              case (Right(Comando.Crear(nombre)), None) =>
                recepcion ! ActorRecepcion.Mensaje.CrearSala(nombre, yo)
              case (Right(Comando.Unirse(codigo, nombre)), None) =>
                recepcion ! ActorRecepcion.Mensaje.UnirseASala(codigo, nombre, yo)
              case (Right(Comando.Reconectar(codigo, ficha)), None) =>
                recepcion ! ActorRecepcion.Mensaje.ReconectarASala(codigo, ficha, yo)
              case (Right(_), None) =>
                salida ! ujson.write(Json.error("Primero entra a una sala."))

              // Ya en una sala
              case (Right(Comando.Iniciar), Some(ref))       => ref ! ActorSala.Mensaje.Iniciar(yo)
              case (Right(Comando.VolverASala), Some(ref))   => ref ! ActorSala.Mensaje.VolverASala(yo)
              case (Right(Comando.Salir), Some(ref))         => ref ! ActorSala.Mensaje.Salir(yo)
              case (Right(Comando.Jugar(accion)), Some(ref)) => ref ! ActorSala.Mensaje.Jugar(yo, accion)
              case (Right(Comando.Chat(texto)), Some(ref))   => ref ! ActorSala.Mensaje.Chat(yo, texto)
              case (Right(Comando.ElegirTiempo(s)), Some(ref)) => ref ! ActorSala.Mensaje.ElegirTiempo(yo, s)
              case (Right(Comando.Voz(activa)), Some(ref))   => ref ! ActorSala.Mensaje.Voz(yo, activa)
              case (Right(Comando.Senal(para, datos)), Some(ref)) => ref ! ActorSala.Mensaje.Senal(yo, para, datos)
              case (Right(_), Some(_)) =>
                salida ! ujson.write(Json.error("Ya estás en una sala."))
            Behaviors.same

          case Enviar(json) =>
            salida ! ujson.write(json)
            Behaviors.same

          case EntroASala(nuevaSala, sesion) =>
            contexto.watch(nuevaSala) // para saber si la sala se cierra
            salida ! ujson.write(sesion)
            activo(recepcion, salida, Some(nuevaSala))

          case SalioDeSala(aviso) =>
            sala.foreach(contexto.unwatch)
            salida ! ujson.write(aviso)
            activo(recepcion, salida, None)

          case ConexionCerrada =>
            sala.foreach(_ ! ActorSala.Mensaje.Desconectar(yo))
            Behaviors.stopped
      }
      .receiveSignal { case (_, Terminated(_)) =>
        salida ! ujson.write(Json.sinSala("La sala se cerró."))
        activo(recepcion, salida, None)
      }
