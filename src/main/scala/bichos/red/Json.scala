package bichos.red

import bichos.juego.*
import scala.util.Try

object Json:

  // Navegador -> servidor

  enum Comando:
    case Crear(nombre: String)
    case Unirse(codigo: String, nombre: String)
    case Reconectar(codigo: String, ficha: String)
    case Iniciar
    case VolverASala
    case Salir
    case Jugar(accion: Accion)
    case Chat(texto: String)
    case ElegirTiempo(segundos: Int)
    case Voz(activa: Boolean)
    case Senal(para: String, datos: ujson.Value)
    case Ping

  def leerComando(texto: String): Either[String, Comando] =
    Try(ujson.read(texto)).toOption.flatMap(comandoDesdeJson).toRight("Mensaje no válido.")

  private def comandoDesdeJson(json: ujson.Value): Option[Comando] =
    Try {
      json("tipo").str match
        case "crear"       => Some(Comando.Crear(json("nombre").str))
        case "unirse"      => Some(Comando.Unirse(json("codigo").str.trim.toUpperCase, json("nombre").str))
        case "reconectar"  => Some(Comando.Reconectar(json("codigo").str, json("ficha").str))
        case "iniciar"     => Some(Comando.Iniciar)
        case "volverASala" => Some(Comando.VolverASala)
        case "salir"       => Some(Comando.Salir)
        case "ping"        => Some(Comando.Ping)
        case "chat"        => Some(Comando.Chat(json("texto").str))
        case "tiempo"      => Some(Comando.ElegirTiempo(json("segundos").num.toInt))
        case "voz"         => Some(Comando.Voz(json("activa").bool))
        case "senal"       => Some(Comando.Senal(json("para").str, json("datos")))
        case "responder"   => Some(Comando.Jugar(Accion.Responder(json("esVerdad").bool)))
        case "mirar"       => Some(Comando.Jugar(Accion.Mirar))
        case "ofrecer" =>
          for
            carta       <- bichoDesdeTexto(json("carta").str)
            declaracion <- bichoDesdeTexto(json("declaracion").str)
          yield Comando.Jugar(Accion.Ofrecer(carta, json("receptor").str, declaracion))
        case "pasar" =>
          bichoDesdeTexto(json("declaracion").str)
            .map(declaracion => Comando.Jugar(Accion.Pasar(json("receptor").str, declaracion)))
        case _ => None
    }.toOption.flatten

  // Servidor -> navegador

  case class Participante(id: String, nombre: String, conectado: Boolean)

  case class MensajeChat(numero: Int, idAutor: String, autor: String, texto: String)

  def error(mensaje: String): ujson.Value =
    ujson.Obj("tipo" -> "error", "mensaje" -> mensaje)

  def aviso(mensaje: String): ujson.Value =
    ujson.Obj("tipo" -> "aviso", "mensaje" -> mensaje)

  def sesion(codigo: String, ficha: String): ujson.Value =
    ujson.Obj("tipo" -> "sesion", "codigo" -> codigo, "ficha" -> ficha)

  def sinSala(mensaje: String): ujson.Value =
    ujson.Obj("tipo" -> "sinSala", "mensaje" -> mensaje)

  def senal(de: String, datos: ujson.Value): ujson.Value =
    ujson.Obj("tipo" -> "senal", "de" -> de, "datos" -> datos)

  case class Tiempo(segundosPorTurno: Option[Int], reloj: Option[(Long, Int)])

  def estado(
      codigo: String,
      participantes: Vector[Participante],
      anfitrion: Option[String],
      partida: Option[Partida],
      chat: Vector[MensajeChat],
      tiempo: Tiempo,
      enVoz: Vector[String],
      para: String
  ): ujson.Value =
    ujson.Obj(
      "tipo"      -> "estado",
      "codigo"    -> codigo,
      "tuId"      -> para,
      "anfitrion" -> opcional(anfitrion.map(ujson.Str(_))),
      "miembros" -> participantes.map(p =>
        ujson.Obj("id" -> p.id, "nombre" -> p.nombre, "conectado" -> p.conectado)
      ),
      "partida" -> opcional(partida.map(vistaPartida(_, para))),
      "chat" -> chat.map(m =>
        ujson.Obj("numero" -> m.numero, "idAutor" -> m.idAutor, "autor" -> m.autor, "texto" -> m.texto)
      ),
      "segundosPorTurno" -> tiempo.segundosPorTurno.map(ujson.Num(_)).getOrElse(ujson.Null),
      "reloj" -> opcional(tiempo.reloj.map { case (restante, total) =>
        ujson.Obj("restante" -> restante.toDouble, "total" -> total)
      }),
      "enVoz" -> enVoz
    )

  def vistaPartida(partida: Partida, para: String): ujson.Value =
    val oferta = partida.fase match
      case Fase.EsperandoRespuesta(o) => Some(o)
      case _                          => None
    val (fase, turno) = partida.fase match
      case Fase.EsperandoOferta(turno) => ("oferta", turno)
      case Fase.EsperandoRespuesta(o)  => ("respuesta", o.receptor)
      case Fase.Terminada(perdedor, _) => ("terminada", perdedor)

    ujson.Obj(
      "ronda" -> partida.ronda,
      "fase"  -> fase,
      "turno" -> turno,
      "jugadores" -> partida.jugadores.map(j =>
        ujson.Obj(
          "id"             -> j.id,
          "nombre"         -> j.nombre,
          "cartasEnMano"   -> j.mano.size,
          "penalizaciones" -> j.penalizaciones.map(texto)
        )
      ),
      "tuMano" -> partida.jugador(para).map(_.mano).getOrElse(Vector.empty).map(texto),
      "oferta" -> opcional(oferta.map(vistaOferta(partida, _, para))),
      "ultima" -> opcional(partida.ultima.map(vistaResolucion)),
      "final"  -> opcional(vistaFinal(partida.fase))
    )

  private def vistaOferta(partida: Partida, oferta: Oferta, para: String): ujson.Value =
    val cartaVisible = if oferta.vieron.contains(para) then Some(oferta.carta) else None
    ujson.Obj(
      "pasos" -> oferta.pasos.map(p =>
        ujson.Obj("de" -> p.de, "a" -> p.a, "declaracion" -> texto(p.declaracion))
      ),
      "receptor"      -> oferta.receptor,
      "declaracion"   -> texto(oferta.declaracion),
      "mirando"       -> oferta.mirando,
      "destinatarios" -> Reglas.destinatariosValidos(partida, oferta),
      "carta"         -> opcional(cartaVisible.map(c => ujson.Str(texto(c))))
    )

  private def vistaResolucion(r: Resolucion): ujson.Value =
    ujson.Obj(
      "carta"       -> texto(r.carta),
      "declaracion" -> texto(r.declaracion),
      "oferente"    -> r.oferente,
      "receptor"    -> r.receptor,
      "acerto"      -> r.acerto,
      "penalizado"  -> r.penalizado
    )

  private def vistaFinal(fase: Fase): Option[ujson.Value] = fase match
    case Fase.Terminada(perdedor, Motivo.CuatroIguales(bicho)) =>
      Some(ujson.Obj("perdedor" -> perdedor, "motivo" -> "cuatroIguales", "bicho" -> texto(bicho)))
    case Fase.Terminada(perdedor, Motivo.SinCartas) =>
      Some(ujson.Obj("perdedor" -> perdedor, "motivo" -> "sinCartas"))
    case _ => None

  // Auxiliares

  def texto(bicho: Bicho): String = bicho.toString.toLowerCase

  def bichoDesdeTexto(texto: String): Option[Bicho] =
    Bicho.values.find(bicho => this.texto(bicho) == texto)

  private def opcional(valor: Option[ujson.Value]): ujson.Value = valor.getOrElse(ujson.Null)
