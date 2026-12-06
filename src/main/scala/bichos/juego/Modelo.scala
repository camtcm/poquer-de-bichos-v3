package bichos.juego

enum Bicho:
  case Arana, Cucaracha, Sapo, Mosca, Rata, Escorpion, Murcielago, Chinche

case class Jugador(
    id: String,
    nombre: String,
    mano: Vector[Bicho],
    penalizaciones: Vector[Bicho]
)

case class Paso(de: String, a: String, declaracion: Bicho)

case class Oferta(
    carta: Bicho,
    pasos: Vector[Paso],
    mirando: Boolean
):
  def oferente: String    = pasos.last.de
  def receptor: String    = pasos.last.a
  def declaracion: Bicho  = pasos.last.declaracion

  def vieron: Vector[String] =
    pasos.map(_.de) ++ (if mirando then Vector(receptor) else Vector.empty)

case class Resolucion(
    carta: Bicho,
    declaracion: Bicho,
    oferente: String,
    receptor: String,
    acerto: Boolean,
    penalizado: String
)

enum Motivo:
  case CuatroIguales(bicho: Bicho)
  case SinCartas

enum Fase:
  case EsperandoOferta(turno: String)
  case EsperandoRespuesta(oferta: Oferta)
  case Terminada(perdedor: String, motivo: Motivo)

case class Partida(
    jugadores: Vector[Jugador],
    fase: Fase,
    ultima: Option[Resolucion],
    ronda: Int
):
  def jugador(id: String): Option[Jugador] = jugadores.find(_.id == id)

  def terminada: Boolean = fase match
    case Fase.Terminada(_, _) => true
    case _                    => false

enum Accion:
  case Ofrecer(carta: Bicho, receptor: String, declaracion: Bicho)
  case Responder(esVerdad: Boolean)
  case Mirar
  case Pasar(receptor: String, declaracion: Bicho)
