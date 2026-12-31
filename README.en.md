# RenewYourTV

[Español](README.md)

Desktop app to **clean, customize and control** every Android TV and Google TV on your network. No root, no accounts, no ads: everything stays between your PC and your TVs. On startup it only checks GitHub for a new version.

![My TVs](docs/tvs-en.png)

## Features

| | |
|---|---|
| **My TVs** | Finds them on the network and shows storage, memory and status |
| **Optimize** | Measures RAM and frees it: closes apps, disables the ones you don’t need or stops them from running in the background |
| **Cleanup** | Clears cache, closes background apps, disables unneeded apps and moves forgotten files to the PC |
| **Apps** | Installs APK, APKS, XAPK and APKM; tick the ones you don’t want and remove them in one go, on several TVs; also opens, closes, backs up or clears data |
| **Files** | Browse the TV and its USB drives; send, download and delete |
| **Customize** | Installs RenewYourTV Launcher, an ad-free home screen, and changes colors, wallpaper, clock, cards and favorites with a live preview |
| **Remote** | Control from the PC keyboard, live screen, screenshots, recording and link opening |
| **Settings** | Animations, screensaver, ad-blocking DNS, text size, CEC |
| **Profiles** | Save how one TV is set up and repeat it on others |
| **Add-ons** | Install and set up your own apps from a single `.rytv` file |
| **Console** | ADB commands for advanced users |
| **Undo** | Re-enable anything you disabled |

![Customize](docs/customize-en.png)

## Install

Download the latest version from **Releases**:

- **Windows:** `Windows-Installer.exe`, or `Windows-Portable.zip` to run without installing. It isn’t signed, so Windows may warn you: “More info” > “Run anyway”.
- **macOS:** `macOS-Apple-Silicon-Installer.dmg` (M1 chip or later) or `macOS-Intel-Installer.dmg`. The first time, allow it in System Settings > Privacy & Security.
- **Linux:** `Linux-Portable.AppImage` (single file) or `Linux-Portable.tar.gz` (compressed folder). Neither needs installing.

**Portable mode:** create a folder called `datos` next to the program and everything is stored there.

## Prepare the TV

1. Settings > About > press “Build” 7 times. On some models, press the device name.
2. In Developer options, turn on USB, ADB or network debugging.
3. In RenewYourTV press **Search for TVs**. On the TV, tick “Always allow” and accept.

If your TV only offers “Wireless debugging” (Android 11 or later), use **Pair**. If it’s on another subnet, add it under **Networks**.

> Debugging lets the TV be controlled over the network. Only accept your own computers, and turn it off if you don’t use it.

## Safety

- Apps are **disabled**, not deleted, and can be re-enabled.
- The app refuses to disable known system parts (settings, HDMI inputs, updates…) and the active home screen. No list covers every model: review the selection before cleaning.
- During cleanup, a file is only deleted from the TV if its copy on the PC is complete.
- The **Console** has no safeguards.

## Limitations

- Debugging must be enabled on each TV. Tizen, webOS, Roku and VIDAA are not supported.
- ADB can’t type accented characters.
- Protected video (Netflix, etc.) appears black in screenshots and recordings.
- Turning a TV on from the PC only works if it stays on the network in standby.

## Development

Requires Node.js 22 or later.

```bash
cd app
npm ci
npm start        # opens the app (downloads ADB the first time)
npm test         # tests with simulated TVs
npm run dist     # builds the installers into app/dist
```

- `app/`: desktop app (Electron). `lanzador/`: RenewYourTV Launcher, the Android launcher.
- **Release:** change `version` in `app/package.json` and push a `v1.2.3` tag; GitHub builds the installers.
- **Translate:** copy `app/idiomas/en.json` using your language code (`fr.json`, `pt.json`…) and translate the values. It shows up in the app automatically, and `npm test` reports anything missing.

## Add-ons

A `.rytv` file contains one of your own apps and everything it needs to work. Load it from **Add-ons**, which shows what will change before installing and lets you remove it later. It isn’t uploaded anywhere: share it only with the people you choose.

To create one, put the APK, an optional `icono.png` and this `paquete.json` in a folder. Only the fields up to `apps` are required, except `versionApp` and `descripcion`:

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
node scripts/crear-paquete.js ../my-folder
```

`appTv` makes the launcher’s **Inputs** button open your app, passing the input ID in the given extra. A package can’t run commands, touch system parts or request permissions outside the list in `app/src/paquetes.js`.

## License

[MIT](LICENSE). Installers include Google’s ADB under its own license (`NOTICE.txt`). Independent project, not affiliated with Google, Amazon, Xiaomi or any other brand mentioned.
