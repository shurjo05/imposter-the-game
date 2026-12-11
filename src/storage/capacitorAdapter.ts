import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { FsAdapterCore } from './fsAdapterCore';
import type { FsLike } from './fsAdapterCore';

async function exists(path: string): Promise<boolean> {
  try {
    await Filesystem.stat({ path, directory: Directory.Data });
    return true;
  } catch {
    return false;
  }
}

/** FsLike over @capacitor/filesystem (app-private Directory.Data). */
export const capacitorFs: FsLike = {
  async readFile(path) {
    if (!(await exists(path))) return null;
    const res = await Filesystem.readFile({ path, directory: Directory.Data, encoding: Encoding.UTF8 });
    return typeof res.data === 'string' ? res.data : await res.data.text();
  },
  async writeFile(path, data) {
    await Filesystem.writeFile({ path, data, directory: Directory.Data, encoding: Encoding.UTF8, recursive: true });
  },
  async copy(from, to) {
    if (await exists(to)) await Filesystem.deleteFile({ path: to, directory: Directory.Data });
    await Filesystem.copy({ from, to, directory: Directory.Data, toDirectory: Directory.Data });
  },
  async rename(from, to) {
    // Replace semantics: if the old file is removed and we crash, read() falls back to `.bak`.
    if (await exists(to)) await Filesystem.deleteFile({ path: to, directory: Directory.Data });
    await Filesystem.rename({ from, to, directory: Directory.Data, toDirectory: Directory.Data });
  },
  async remove(path) {
    if (await exists(path)) await Filesystem.deleteFile({ path, directory: Directory.Data });
  },
  async list(dir) {
    const res = await Filesystem.readdir({ path: dir, directory: Directory.Data });
    return res.files.map((f) => f.name);
  },
  async ensureDir(dir) {
    if (await exists(dir)) return;
    await Filesystem.mkdir({ path: dir, directory: Directory.Data, recursive: true });
  },
};

export class CapacitorAdapter extends FsAdapterCore {
  constructor() {
    super(capacitorFs, 'undercover');
  }
}
