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

Para probar en una computadora, abrir 4 pestañas: cada una es un jugador.
En la misma red, los demás pueden entrar con `http://IP-DE-LA-COMPUTADORA:8080`.

## Chat de voz

Con **Unirse a la voz** (abajo a la izquierda) se habla con los demás de la sala. El audio va directo
entre navegadores (WebRTC). El servidor Scala reenvía las señales para conectarlos y entrega la lista
de servidores STUN y TURN en `/voz/servidores`.

- El micrófono funciona con HTTPS o en `localhost`. Con `http://IP-DE-LA-COMPUTADORA:8080` el
  navegador no deja usarlo.
- Al tocar el número junto al micrófono se ve quién está en la voz y si cada conexión es *directa*
  o va *por TURN*.

### TURN

En redes de universidad, datos móviles o con firewall la conexión directa suele fallar, y hace falta
un servidor TURN que retransmita el audio. Render no puede alojarlo porque publica únicamente HTTP, así
que se usa un proveedor y se configura con variables de entorno en Render (*Environment*).

Se usa **ExpressTURN** (plan gratis, 1,000 GB al mes):

| Variable | Valor |
|---|---|
| `TURN_URLS` | `turn:free.expressturn.com:3478,turn:free.expressturn.com:3478?transport=tcp` |
| `TURN_USUARIO` | el usuario que da su panel |
| `TURN_CLAVE` | la contraseña que da su panel |

Al arrancar, el servidor muestra `(TURN: fijo)` si encontró las variables o `(TURN: ninguno)` si no.
Sin ellas (por ejemplo, en local) la voz usa STUN y funciona dentro de la misma red.
Las claves no van en el repositorio, pero el navegador sí recibe ese usuario y contraseña
(WebRTC los necesita para conectarse al TURN).

### Probar una red

1. Abrir `/prueba-voz.html` desde la red que se quiere probar. La prueba se hace sola y en unos
   segundos dice si la voz funciona en esa red.
2. Para comprobar que el TURN funciona, entrar al juego con `?turn` al final de la dirección
   (por ejemplo `https://tu-app.onrender.com/?turn`): así el audio no puede ir directo y pasa por el
   TURN. Si en la lista de la voz aparece *por TURN*, la voz funcionará aunque la red bloquee la
   conexión directa.
