// Browser storage, wrapped so the game still works when storage is blocked
// (private windows, strict privacy settings, sandboxed previews).

function read(store: () => Storage, key: string): string | null {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
}

function write(store: () => Storage, key: string, value: string | null): void {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
  } catch {
    // Ignore: persistence is a convenience only.
  }
}

const local = () => localStorage;
const session = () => sessionStorage;

export const prefs = {
  name: () => read(local, 'thalassocracy.name') ?? '',
  setName: (name: string) => write(local, 'thalassocracy.name', name),
  serverUrl: () => read(local, 'thalassocracy.serverUrl') ?? '',
  setServerUrl: (url: string) => write(local, 'thalassocracy.serverUrl', url || null),
  signalingUrl: () => read(local, 'thalassocracy.signalingUrl') ?? '',
  setSignalingUrl: (url: string) => write(local, 'thalassocracy.signalingUrl', url || null),
};

/** Seat tokens let a reloaded tab reclaim its seat. Kept per tab (sessionStorage). */
export const seats = {
  token: (mode: string, code: string) => read(session, `thalassocracy.token.${mode}.${code}`) ?? undefined,
  setToken: (mode: string, code: string, token: string | null) =>
    write(session, `thalassocracy.token.${mode}.${code}`, token),
};

export interface ResumeInfo {
  mode: 'server' | 'p2p';
  code: string;
  name: string;
  serverUrl?: string;
  signalingUrl?: string;
}

/** The online game this tab is in, so a reload can reconnect to it. */
export const resume = {
  get(): ResumeInfo | null {
    const raw = read(session, 'thalassocracy.resume');
    if (!raw) return null;
    try {
      return JSON.parse(raw) as ResumeInfo;
    } catch {
      return null;
    }
  },
  set(info: ResumeInfo | null) {
    write(session, 'thalassocracy.resume', info ? JSON.stringify(info) : null);
  },
};
