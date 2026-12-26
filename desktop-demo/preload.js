// Bridge between the studio UI and the main process. The API key never
// enters the renderer: it is saved, read and used in main.js.
const { contextBridge, ipcRenderer } = require("electron");

// Errors thrown in main arrive as "Error invoking remote method 'x': Error: msg".
const call = async (channel, ...args) => {
  try {
    return await ipcRenderer.invoke(channel, ...args);
  } catch (err) {
    throw new Error(String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
  }
};

contextBridge.exposeInMainWorld("svlynnaDesktop", {
  keyStatus: () => call("key:status"),
  saveKey: (key) => call("key:save", key),
  clearKey: () => call("key:clear"),
  generate: (lesson) => call("ai:generate", lesson),
});
