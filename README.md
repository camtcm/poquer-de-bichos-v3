# Póquer de Bichos en línea

Versión multijugador del juego de cartas Póquer de Bichos, hecha en Scala para el proyecto
final de Lenguajes de Programación. Se juega desde el navegador, de 4 a 6 personas por sala.

El juego también está publicado en la web.

## Requisitos

- Java 21
- sbt

## Ejecutar en local

Desde la carpeta del proyecto:

```bash
sbt run
```

La primera vez tarda un poco porque descarga las dependencias. Cuando aparezca
`Póquer de Bichos listo en http://localhost:8080`, abrir esa dirección en el navegador.

El servidor usa el puerto 8080. Para cambiarlo:

macOS / Linux:

```bash
PORT=9000 sbt run
```

Windows (Símbolo del sistema, `cmd`):

```bat
set PORT=9000
sbt run
```

El servidor debe iniciarse desde la carpeta del proyecto para que encuentre `web/`.

Para detenerlo: `Ctrl+C`.

## Jugar

1. Escribir un nombre y pulsar **Crear sala**.
2. Compartir el código de 4 letras o el enlace de invitación.
3. Los demás entran con el código o el enlace, ponen su nombre y pulsan **Unirse**.
4. En la sala de espera, el anfitrión elige el **tiempo por turno** (15 s, 30 s, 60 s o sin límite).
5. Con 4 a 6 jugadores, el anfitrión pulsa **Iniciar partida**.

Si a alguien se le acaba el tiempo, el servidor juega por esa persona: ofrece su primera carta al
siguiente diciendo la verdad, le cree a quien le ofreció la carta o la pasa sin cambiar lo que se dice.

## Chat de voz

- **Unirse a la voz** (abajo a la izquierda) entra al chat de voz; el micrófono se prende y apaga
  con un toque.
- El audio va directo entre navegadores (WebRTC). El servidor Scala reenvía las señales para
  conectarlos.
- Si la conexión directa falla (datos móviles, universidad, firewall), el audio pasa por un servidor
  TURN.
- El número junto al micrófono muestra quién está en la voz y si cada conexión es *directa* o
  *por TURN*.
- El micrófono requiere HTTPS o `localhost`.

### TURN

Se usa **ExpressTURN** (plan gratis, 1,000 GB al mes), con estas variables de entorno en Render:

| Variable | Valor |
|---|---|
| `TURN_URLS` | `turn:free.expressturn.com:3478,turn:free.expressturn.com:3478?transport=tcp` |
| `TURN_USUARIO` | usuario del panel de ExpressTURN |
| `TURN_CLAVE` | contraseña del panel de ExpressTURN |

`TURN_URLS` lleva dos direcciones del mismo servidor separadas por una coma: la primera usa UDP
(menos retraso) y la segunda TCP (para redes que bloquean UDP). Es la dirección del plan gratis y
no cambia; `TURN_USUARIO` y `TURN_CLAVE` sí son de cada cuenta: quien publique su propia copia
debe crear su cuenta en ExpressTURN y poner sus datos.

Sin estas variables (por ejemplo, en local) la voz funciona dentro de la misma red.

### Probar

- `/prueba-voz.html` dice si la voz funciona en la red actual.
- `?turn` al final de la dirección obliga a usar el TURN, para comprobar que responde.
