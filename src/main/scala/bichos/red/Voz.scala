package bichos.red

object Voz:

  enum Turn:
    case Ninguno
    case Fijo(urls: Vector[String], usuario: String, clave: String)

  val stun: ujson.Value =
    ujson.Obj("urls" -> ujson.Arr("stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"))

  def desdeEntorno(entorno: Map[String, String]): Turn =
    val valor = (clave: String) => entorno.get(clave).map(_.trim).filter(_.nonEmpty)
    valor("TURN_URLS") match
      case Some(urls) =>
        Turn.Fijo(urls.split(",").map(_.trim).filter(_.nonEmpty).toVector, valor("TURN_USUARIO").getOrElse(""), valor("TURN_CLAVE").getOrElse(""))
      case None => Turn.Ninguno

  def nombre(turn: Turn): String = turn match
    case Turn.Ninguno       => "ninguno"
    case Turn.Fijo(_, _, _) => "fijo"

  def servidores(turn: Turn): ujson.Value = turn match
    case Turn.Ninguno =>
      ujson.Obj("iceServers" -> ujson.Arr(stun), "turn" -> ujson.Null)
    case Turn.Fijo(urls, usuario, clave) =>
      val delTurn = ujson.Obj("urls" -> urls, "username" -> usuario, "credential" -> clave)
      ujson.Obj("iceServers" -> ujson.Arr(stun, delTurn), "turn" -> nombre(turn))
