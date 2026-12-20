/** URL pubblici dell'app desktop (pagina /app/ + JSON-LD). */

/** File pubblicati con DesktopTauri/scripts/pubblica-download.mjs. */
export const DESKTOP_WIN_URL = "/download/Vinili-Setup.exe";

/** Microsoft Store: su Windows è la scelta principale (firma Microsoft). */
export const DESKTOP_STORE_LIVE = true;
export const DESKTOP_STORE_URL = "https://apps.microsoft.com/detail/9PL71VFFNXRW?mode=direct";

/** Mac e Linux: release GitHub «latest» a ogni tag app-v…. */
const RELEASE = "https://github.com/Vinili-Discord/Vinili/releases/latest/download";
/** Nomi asset allineati a `.github/workflows/app-desktop.yml` (`Vinili-$nome.dmg` / …). */
export const DESKTOP_MAC_APPLE_URL = `${RELEASE}/Vinili-Mac-Apple.dmg`;
export const DESKTOP_MAC_INTEL_URL = `${RELEASE}/Vinili-Mac-Intel.dmg`;
export const DESKTOP_LINUX_DEB_URL = `${RELEASE}/Vinili-Linux.deb`;
export const DESKTOP_LINUX_APPIMAGE_URL = `${RELEASE}/Vinili-Linux.AppImage`;
