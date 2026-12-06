package bichos.red

import bichos.actores.{ActorJugador, ActorRecepcion}
import org.apache.pekko.actor.typed.{ActorSystem, Props}
import org.apache.pekko.http.scaladsl.Http
import org.apache.pekko.http.scaladsl.model.{ContentTypes, HttpEntity}
import org.apache.pekko.http.scaladsl.model.headers.`Cache-Control`
import org.apache.pekko.http.scaladsl.model.headers.CacheDirectives.{`no-cache`, `no-store`}
import org.apache.pekko.http.scaladsl.model.ws.{BinaryMessage, Message, TextMessage}
import org.apache.pekko.http.scaladsl.server.Directives.*
import org.apache.pekko.http.scaladsl.server.Route
import org.apache.pekko.stream.OverflowStrategy
import org.apache.pekko.stream.scaladsl.{Flow, Sink}
import org.apache.pekko.stream.typed.scaladsl.{ActorSink, ActorSource}
import java.util.UUID
import scala.concurrent.Future
import scala.concurrent.duration.*

object Servidor:

  val largoMaximoMensaje = 64 * 1024

  def iniciar(
      sistema: ActorSystem[ActorRecepcion.Mensaje],
      puerto: Int,
      carpetaWeb: String,
      turn: Voz.Turn
  ): Future[Http.ServerBinding] =
    given ActorSystem[ActorRecepcion.Mensaje] = sistema
    Http().newServerAt("0.0.0.0", puerto).bind(rutas(sistema, carpetaWeb, turn))

  def rutas(sistema: ActorSystem[ActorRecepcion.Mensaje], carpetaWeb: String, turn: Voz.Turn): Route =
    concat(
      path("ws")(handleWebSocketMessages(flujoDeJugador(sistema))),
      path("voz" / "servidores") {
        get {
          respondWithHeader(`Cache-Control`(`no-store`)) {
            complete(HttpEntity(ContentTypes.`application/json`, ujson.write(Voz.servidores(turn))))
          }
        }
      },
      path("salud")(complete("ok")),
      respondWithHeader(`Cache-Control`(`no-cache`)) {
        concat(
          pathEndOrSingleSlash(getFromFile(s"$carpetaWeb/index.html")),
          getFromDirectory(carpetaWeb)
        )
      }
    )

  private def flujoDeJugador(sistema: ActorSystem[ActorRecepcion.Mensaje]): Flow[Message, Message, Any] =
    given ActorSystem[ActorRecepcion.Mensaje] = sistema

    val (salida, haciaNavegador) = ActorSource
      .actorRef[String](
        completionMatcher = PartialFunction.empty,
        failureMatcher = PartialFunction.empty,
        bufferSize = 64,
        overflowStrategy = OverflowStrategy.dropHead
      )
      .preMaterialize()

    val jugador = sistema.systemActorOf(ActorJugador(sistema, salida), s"jugador-${UUID.randomUUID()}", Props.empty)

    val desdeNavegador = Flow[Message]
      .mapAsync(1) {
        case texto: TextMessage     => texto.toStrict(5.seconds).map(t => Some(t.text))(sistema.executionContext)
        case binario: BinaryMessage => binario.dataStream.runWith(Sink.ignore).map(_ => None)(sistema.executionContext)
      }
      .collect { case Some(texto) if texto.length <= largoMaximoMensaje => ActorJugador.Mensaje.TextoRecibido(texto) }
      .to(
        ActorSink.actorRef(
          jugador,
          onCompleteMessage = ActorJugador.Mensaje.ConexionCerrada,
          onFailureMessage = _ => ActorJugador.Mensaje.ConexionCerrada
        )
      )

    Flow.fromSinkAndSourceCoupled(desdeNavegador, haciaNavegador.map(TextMessage(_)))
