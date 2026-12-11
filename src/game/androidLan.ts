export interface DiscoveredLanHost {
  ip: string;
  port: number;
  roomCode: string;
}

export interface HostedLanInfo {
  ip: string;
  port: number;
  roomCode: string;
}

interface NativeLanHostPlugin {
  startHost: () => Promise<{ ok: boolean; ip: string; port: number; roomCode: string }>;
  stopHost: () => Promise<{ ok: boolean }>;
  getLocalIp: () => Promise<{ ip: string; port: number }>;
  scanHosts: () => Promise<{ hosts: DiscoveredLanHost[] }>;
}

function getNativeLanPlugin(): NativeLanHostPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: { Plugins?: { LanHost?: NativeLanHostPlugin } } })
    .Capacitor;
  return cap?.Plugins?.LanHost ?? null;
}

export function hasNativeAndroidLan(): boolean {
  return getNativeLanPlugin() !== null;
}

export async function startPhoneLanHost(): Promise<HostedLanInfo> {
  const plugin = getNativeLanPlugin();
  if (!plugin) {
    throw new Error('Phone Wi-Fi hosting is available inside the installed Android APK.');
  }
  const res = await plugin.startHost();
  return {
    ip: res.ip,
    port: res.port,
    roomCode: res.roomCode,
  };
}

export async function stopPhoneLanHost(): Promise<void> {
  const plugin = getNativeLanPlugin();
  if (!plugin) return;
  try {
    await plugin.stopHost();
  } catch {
    // Ignore stop errors
  }
}

export async function scanNearbyPhoneHosts(): Promise<DiscoveredLanHost[]> {
  const plugin = getNativeLanPlugin();
  if (!plugin) return [];
  try {
    const res = await plugin.scanHosts();
    return Array.isArray(res?.hosts) ? res.hosts : [];
  } catch {
    return [];
  }
}
