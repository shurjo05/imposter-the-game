import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { PrivacyScreen } from '@capacitor/privacy-screen';
import { Share } from '@capacitor/share';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { CapacitorAdapter } from '../storage/capacitorAdapter';
import { BrowserAdapter } from '../storage/browserAdapter';
import { DocumentStore } from '../storage/store';
import type { Format } from './appService';

const native = Capacitor.isNativePlatform();
export function createStore() {
  return new DocumentStore(native ? new CapacitorAdapter() : new BrowserAdapter());
}

export async function pickFile(format: Format): Promise<{ name: string; text: string } | null> {
  const mime = format === 'csv' ? 'text/csv' : 'application/json';
  if (native) {
    const result = await FilePicker.pickFiles({ types: [mime], readData: true, limit: 1 });
    const file = result.files[0];
    if (!file) return null;
    if (file.data === undefined) throw new Error('Could not read the file. Pick a local copy.');
    const bytes = Uint8Array.from(atob(file.data), c => c.charCodeAt(0));
    return { name: file.name, text: new TextDecoder().decode(bytes) };
  }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.' + format + ',' + mime;
  input.hidden = true;
  document.body.append(input);
  try {
    const file = await new Promise<File | undefined>(resolve => {
      input.onchange = () => resolve(input.files?.[0]);
      input.oncancel = () => resolve(undefined);
      input.click();
    });
    return file ? { name: file.name, text: await file.text() } : null;
  } finally { input.remove(); }
}

export async function saveExport(fileName: string, text: string, mime: string) {
  if (native) {
    const { uri } = await Filesystem.writeFile({ directory: Directory.Cache, path: fileName, data: text, encoding: Encoding.UTF8 });
    await Share.share({ files: [uri], title: fileName });
    return;
  }
  const href = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

let privacyTail = Promise.resolve();
let requestedPrivacy: boolean | undefined;
export function setPrivacy(enabled: boolean) {
  if (!native || requestedPrivacy === enabled) return privacyTail;
  requestedPrivacy = enabled;
  privacyTail = privacyTail.then(async () => {
    try {
      if (enabled) await PrivacyScreen.enable();
      else await PrivacyScreen.disable();
    } catch { /* Some platform versions do not provide a privacy screen. */ }
  });
  return privacyTail;
}
export function onBackground(hide: () => void) {
  const visibility = () => { if (document.hidden) hide(); };
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', hide);
  const handles = native ? [
    App.addListener('pause', hide),
    App.addListener('appStateChange', state => { if (!state.isActive) hide(); }),
  ] : [];
  return () => {
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('pagehide', hide);
    handles.forEach(h => { void h.then(listener => listener.remove()); });
  };
}
export function onDeviceBack(callback: () => void) {
  const handle = native ? App.addListener('backButton', callback) : null;
  return () => { void handle?.then(listener => listener.remove()); };
}
export function exitApp() { if (native) void App.exitApp(); }
