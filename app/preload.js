'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('tv', {
  async llamar(metodo, ...args) {
    const r = await ipcRenderer.invoke('api', metodo, args);
    if (r.error) throw new Error(r.error);
    return r.valor;
  },
  rutaDe: (archivo) => webUtils.getPathForFile(archivo),
});
