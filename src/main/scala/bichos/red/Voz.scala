package bichos.red

import org.apache.pekko.actor.typed.ActorSystem
import org.apache.pekko.http.scaladsl.Http
import org.apache.pekko.http.scaladsl.model.*
import org.apache.pekko.http.scaladsl.model.headers.{Authorization, OAuth2BearerToken}
import scala.concurrent.Future
import scala.concurrent.duration.*

// Servidores que usa el navegador para conectar la voz (WebRTC).
// El audio va directo entre navegadores; si la red no lo permite, pasa por un servidor TURN.
// Render solo publica HTTP, así que el TURN es de un proveedor externo y se configura con variables de entorno.
object Voz:

  enum Turn:
    case Ninguno
    case Fijo(urls: Vector[String], usuario: String, clave: String) // TURN_URLS, TURN_USUARIO, TURN_CLAVE
    case Cloudflare(idLlave: String, token: String)                 // CLOUDFLARE_TURN_ID, CLOUDFLARE_TURN_TOKEN
    case Metered(url: String) // METERED_TURN_URL: https://<app>.metered.live/api/v1/turn/credentials?apiKey=...

  // STUN públicos y gratuitos: solo le dicen al navegador cuál es su dirección pública
  val stun: ujson.Value =
    ujson.Obj("urls" -> ujson.Arr("stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"))

  def desdeEntorno(entorno: Map[String, String]): Turn =
    val valor = (clave: String) => entorno.get(clave).map(_.trim).filter(_.nonEmpty)
    (valor("CLOUDFLARE_TURN_ID"), valor("CLOUDFLARE_TURN_TOKEN"), valor("METERED_TURN_URL"), valor("TURN_URLS")) match
      case (Some(id), Some(token), _, _) => Turn.Cloudflare(id, token)
      case (_, _, Some(url), _)          => Turn.Metered(url)
      case (_, _, _, Some(urls)) =>
        Turn.Fijo(urls.split(",").map(_.trim).filter(_.nonEmpty).toVector, valor("TURN_USUARIO").getOrElse(""), valor("TURN_CLAVE").getOrElse(""))
      case _ => Turn.Ninguno

  def nombre(turn: Turn): String = turn match
    case Turn.Ninguno          => "ninguno"
    case Turn.Fijo(_, _, _)    => "fijo"
    case Turn.Cloudflare(_, _) => "cloudflare"
    case Turn.Metered(_)       => "metered"

  // {"iceServers": [...], "turn": "cloudflare"}; si el proveedor falla se manda solo STUN
  def servidores(turn: Turn)(using sistema: ActorSystem[?]): Future[ujson.Value] =
    given scala.concurrent.ExecutionContext = sistema.executionContext
    val delTurn: Future[Vector[ujson.Value]] = turn match
      case Turn.Ninguno => Future.successful(Vector.empty)
      case Turn.Fijo(urls, usuario, clave) =>
        Future.successful(Vector(ujson.Obj("urls" -> urls, "username" -> usuario, "credential" -> clave)))
      case Turn.Cloudflare(id, token) =>
        val pedido = HttpRequest(
          method = HttpMethods.POST,
          uri = s"https://rtc.live.cloudflare.com/v1/turn/keys/$id/credentials/generate-ice-servers",
          headers = List(Authorization(OAuth2BearerToken(token))),
          entity = HttpEntity(ContentTypes.`application/json`, """{"ttl": 86400}""")
        )
        pedir(pedido)
      case Turn.Metered(url) => pedir(HttpRequest(uri = url))

    delTurn
      .recover { case error =>
        sistema.log.warn(s"No se pudieron obtener los servidores TURN: ${error.getMessage}")
        Vector.empty
      }
      .map { lista =>
        ujson.Obj(
          "iceServers" -> (stun +: lista.filterNot(esStun)),
          "turn"       -> (if lista.isEmpty then ujson.Null else ujson.Str(nombre(turn)))
        )
      }

  private def pedir(pedido: HttpRequest)(using sistema: ActorSystem[?]): Future[Vector[ujson.Value]] =
    given scala.concurrent.ExecutionContext = sistema.executionContext
    for
      respuesta <- Http().singleRequest(pedido)
      cuerpo    <- respuesta.entity.toStrict(5.seconds).map(_.data.utf8String)
      _ <-
        if respuesta.status.isSuccess() then Future.unit
        else Future.failed(RuntimeException(s"${respuesta.status}: ${cuerpo.take(200)}"))
    yield normalizar(ujson.read(cuerpo)).map(sinPuerto53)

  // los proveedores responden con una lista, un objeto o {"iceServers": ...}
  def normalizar(respuesta: ujson.Value): Vector[ujson.Value] = respuesta match
    case ujson.Arr(lista)                                 => lista.toVector.flatMap(normalizar)
    case objeto: ujson.Obj if objeto.obj.contains("iceServers") => normalizar(objeto("iceServers"))
    case objeto: ujson.Obj if objeto.obj.contains("urls")       => Vector(objeto)
    case _                                                => Vector.empty

  // algunos navegadores bloquean el puerto 53
  private def sinPuerto53(servidor: ujson.Value): ujson.Value =
    servidor("urls") match
      case ujson.Arr(urls) =>
        val copia = ujson.copy(servidor)
        copia("urls") = urls.filterNot(_.str.matches(""".*:53(\?.*)?$"""))
        copia
      case _ => servidor

  // el STUN de la lista se reemplaza por el nuestro
  private def esStun(servidor: ujson.Value): Boolean =
    val urls = servidor("urls") match
      case ujson.Arr(lista) => lista.map(_.str).toVector
      case texto            => Vector(texto.str)
    urls.forall(_.startsWith("stun:"))
