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
`Póquer de Bichos listo en http://localhost:8080`, abre esa dirección en el navegador.

También se puede generar un solo `.jar` y ejecutarlo con Java:

```bash
sbt assembly
java -jar target/scala-3.3.6/poquer-de-bichos.jar
```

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

Hay que iniciarlo desde la carpeta del proyecto para que encuentre `web/`.

Para detenerlo: `Ctrl+C`.

## Jugar

1. Escribe tu nombre y pulsa **Crear sala**.
2. Comparte el código de 4 letras o el enlace de invitación.
3. Los demás entran con el código o el enlace, ponen su nombre y pulsan **Unirse**.
4. En la sala de espera, el anfitrión elige el **tiempo por turno** (15 s, 30 s, 60 s o sin límite).
5. Con 4 a 6 jugadores, el anfitrión pulsa **Iniciar partida**.

Si a alguien se le acaba el tiempo, el servidor juega por esa persona: ofrece su primera carta al
siguiente diciendo la verdad, le cree a quien le ofreció la carta o la pasa sin cambiar lo que se dice.

Para probar en una sola computadora, abre 4 pestañas: cada una es un jugador.
En la misma red, los demás pueden entrar con `http://IP-DE-TU-COMPUTADORA:8080`.

## Chat de voz

Con **Unirse a la voz** (abajo a la izquierda) se habla con los demás de la sala. El audio va directo
entre navegadores (WebRTC); el servidor Scala solo reenvía las señales para conectarlos y entrega
la lista de servidores STUN y TURN en `/voz/servidores`.

- El micrófono solo funciona con HTTPS o en `localhost`. Con `http://IP-DE-TU-COMPUTADORA:8080` el
  navegador no deja usarlo.
- En **Detalles** se ve si cada conexión es *directa* o va *por TURN*.

### TURN

En redes de universidad, datos móviles o con firewall la conexión directa suele fallar, y hace falta
un servidor TURN que retransmita el audio. Render no puede alojarlo (solo publica HTTP), así que se usa
un proveedor y se configura con variables de entorno en Render (*Environment*).

Este proyecto usa **ExpressTURN** (plan gratis, 1,000 GB al mes):

| Variable | Valor |
|---|---|
| `TURN_URLS` | `turn:free.expressturn.com:3478,turn:free.expressturn.com:3478?transport=tcp` |
| `TURN_USUARIO` | el usuario que da su panel |
| `TURN_CLAVE` | la contraseña que da su panel |

El servidor también acepta otros proveedores (basta una opción):

| Proveedor | Variables |
|---|---|
| Cloudflare (pide tarjeta) | `CLOUDFLARE_TURN_ID`, `CLOUDFLARE_TURN_TOKEN` |
| Metered | `METERED_TURN_URL` = `https://<app>.metered.live/api/v1/turn/credentials?apiKey=<clave>` |

Al arrancar, el servidor muestra cuál usa: `(TURN: fijo)`, `(TURN: cloudflare)`, `(TURN: ninguno)`, etc.
Las claves no van en el repositorio. Con credenciales fijas, el navegador sí recibe ese usuario y
contraseña (WebRTC los necesita para conectarse al TURN); con Cloudflare o Metered recibe credenciales
temporales.

### Probar una red

1. Abre `/prueba-voz.html` desde la red que quieres probar y pulsa **Probar esta red**.
   Dice si sale UDP (STUN) y si el TURN responde.
2. Para comprobar que el TURN funciona, entra al juego con `?turn` al final de la dirección
   (por ejemplo `https://tu-app.onrender.com/?turn`): así el audio solo puede ir por el TURN.
   Si en **Detalles** aparece *por TURN*, funcionará aunque la red bloquee la conexión directa.
