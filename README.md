# RenewYourTV

[English](README.en.md)

Programa de PC para **limpiar, personalizar y controlar** todas las Android TV y Google TV de tu red. Sin root, sin cuentas y sin anuncios: todo ocurre entre tu PC y tus teles. Al abrirse, solo consulta en GitHub si hay una versión nueva.

![Mis teles](docs/teles.png)

## Qué hace

| | |
|---|---|
| **Mis teles** | Las busca en la red y muestra su espacio, memoria y estado |
| **Optimizar** | Mide la memoria RAM y la libera: cierra apps, desactiva las que sobran o impide que trabajen en segundo plano |
| **Limpieza** | Vacía la caché, cierra apps en segundo plano, desactiva apps prescindibles y mueve archivos olvidados al PC |
| **Aplicaciones** | Instala APK, APKS, XAPK y APKM; marca las que no quieras y quítalas de una vez, en varias teles; también abre, cierra, copia al PC o borra datos |
| **Archivos** | Explora la tele y sus USB; envía, descarga y borra |
| **Personalizar** | Instala el RenewYourTV Launcher, una pantalla de inicio sin anuncios, y cambia colores, fondo, reloj, tarjetas y favoritas con vista previa |
| **Mando** | Control desde el PC con el teclado, pantalla en directo, capturas, grabación y apertura de enlaces |
| **Ajustes** | Animaciones, salvapantallas, DNS sin anuncios, tamaño del texto, CEC |
| **Perfiles** | Guarda cómo tienes una tele y repítelo en otras |
| **Implementaciones** | Instala y configura tus propias apps con un solo archivo `.rytv` |
| **Consola** | Órdenes de ADB para usuarios avanzados |
| **Deshacer** | Reactiva lo que hayas desactivado |

![Personalizar](docs/personalizar.png)

## Instalar

Descarga la última versión en **Releases**:

- **Windows:** `Windows-Installer.exe`, o `Windows-Portable.zip` para usarlo sin instalar. Como no está firmado, Windows puede avisar: «Más información» > «Ejecutar de todas formas».
- **macOS:** `macOS-Apple-Silicon-Installer.dmg` (chip M1 o posterior) o `macOS-Intel-Installer.dmg`. La primera vez, autorízalo en Ajustes del Sistema > Privacidad y seguridad.
- **Linux:** `Linux-Portable.AppImage` (un solo archivo) o `Linux-Portable.tar.gz` (carpeta comprimida). Ninguno necesita instalación.

**Modo portátil:** crea una carpeta `datos` junto al programa y todo se guardará ahí.

## Preparar la tele

1. Ajustes > Información > pulsa 7 veces en «Compilación». En algunos modelos, sobre el nombre del dispositivo.
2. En Opciones de desarrollador, activa la depuración USB, ADB o por red.
3. En RenewYourTV pulsa **Buscar teles**. En la tele, marca «Permitir siempre» y acepta.

Si tu tele solo ofrece «Depuración inalámbrica» (Android 11 o superior), usa **Emparejar**. Si está en otra subred, añádela en **Redes**.

> La depuración permite controlar la tele desde la red. Acepta solo equipos tuyos y desactívala si no la usas.

## Seguridad

- Las apps se **desactivan**, no se borran, y se pueden reactivar.
- La app se niega a desactivar piezas del sistema conocidas (ajustes, entradas HDMI, actualizaciones…) y la pantalla de inicio en uso. Ninguna lista cubre todos los modelos: revisa lo marcado antes de limpiar.
- Un archivo solo se borra de la tele al limpiar si la copia en el PC está completa.
- La **Consola** no tiene protecciones.

## Límites

- Hace falta activar la depuración en cada tele. No funciona con Tizen, webOS, Roku ni VIDAA.
- ADB no permite escribir tildes ni ñ.
- El vídeo protegido (Netflix, etc.) sale en negro en capturas y grabaciones.
- Encender una tele desde el PC solo funciona si sigue conectada a la red en reposo.

## Desarrollo

Necesitas Node.js 22 o superior.

```bash
cd app
npm ci
npm start        # abre la app (descarga ADB la primera vez)
npm test         # pruebas con teles simuladas
npm run dist     # crea los instaladores en app/dist
```

- `app/`: programa de escritorio (Electron).
- `lanzador/`: RenewYourTV Launcher para Android 5.1 o superior. Con el SDK de Android: `./gradlew :app:assembleRelease`, copia el APK a `app/recursos/RenewYourTVLauncher.apk` y pon su versión en `VERSION_LANZADOR` (`app/src/tele.js`).
- **Publicar una versión:** cambia `version` en `app/package.json` y sube una etiqueta `v1.2.3`; GitHub crea los instaladores.
- **Traducir:** copia `app/idiomas/en.json` con el código de tu idioma (`fr.json`, `pt.json`…) y traduce los valores. Aparecerá solo en la app, y `npm test` avisa si falta algo.
- **Apps prescindibles:** están en `app/src/catalogo.js`. Marca como `segura` solo lo comprobado en una tele real; ante la duda, `opcional`.

## Implementaciones

Un archivo `.rytv` lleva una app tuya y lo que necesita para funcionar. Se carga desde **Implementaciones**, que enseña lo que va a cambiar antes de instalar y permite quitarlo después. No se sube a ningún sitio: compártelo solo con quien quieras.

Para crear uno, pon en una carpeta el APK, un `icono.png` opcional y este `paquete.json`. Solo son obligatorios los campos hasta `apps`, salvo `versionApp` y `descripcion`:

```json
{
  "formato": "renewyourtv-paquete", "version": 1,
  "id": "org.ejemplo.tele", "nombre": "Mi app", "versionApp": "1.0", "descripcion": "",
  "apps": [{ "archivo": "app.apk", "pkg": "org.ejemplo.tele" }],
  "permisos": [{ "pkg": "org.ejemplo.tele", "permiso": "android.permission.READ_TV_LISTINGS" }],
  "accesibilidad": ["org.ejemplo.tele/.MiServicio"],
  "favoritas": ["org.ejemplo.tele"],
  "appTv": { "pkg": "org.ejemplo.tele", "extra": "input" },
  "desactivar": ["com.ejemplo.app_sustituida"],
  "requiere": { "sdk": 23, "instaladas": [] }
}
```

```bash
cd app
node scripts/crear-paquete.js ../mi-carpeta
```

`appTv` hace que el botón **Entrada** del lanzador abra tu app, con el identificador de la entrada en el extra indicado. Un paquete no puede ejecutar órdenes, tocar piezas del sistema ni pedir permisos fuera de la lista de `app/src/paquetes.js`.

## Licencia

[MIT](LICENSE). Los instaladores incluyen ADB, de Google, con su propia licencia (`NOTICE.txt`). Proyecto independiente, sin relación con Google, Amazon, Xiaomi ni otras marcas mencionadas.
