import os from 'node:os';

/**
 * Discovers non-internal IPv4 LAN URLs for phone-browser uploads on the local network.
 */
export function getLanUrls(port: number): string[] {
  const interfaces = os.networkInterfaces();
  const urls = new Set<string>();

  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        urls.add(`http://${entry.address}:${port}`);
      }
    }
  }

  return Array.from(urls);
}
