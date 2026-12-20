import { z } from 'zod';

export const releases = 'https://github.com/pablo-cano/overdot/releases';
export const productVersion = z.string().regex(/^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/u);
export const packages = {
  windows: 'Setup-x64.exe',
  mac: 'mac-arm64.zip',
  ubuntu: 'ubuntu-26.04-amd64.deb',
  linux: 'linux-x64.tar.gz',
} as const;
export type DesktopPackage = keyof typeof packages;

export const releaseSchema = z.object({
  version: productVersion,
  preview: z.boolean(),
  downloads: z.array(z.enum(['windows', 'mac', 'ubuntu', 'linux'])),
});
export type Release = z.infer<typeof releaseSchema>;

export function packageName(version: string, platform: DesktopPackage) {
  return 'Overdot-' + version + '-' + packages[platform];
}

export function newer(version: string, current: string) {
  const parts = current.split('.').map(Number);
  for (const [index, value] of version.split('.').entries()) {
    const difference = Number(value) - parts[index]!;
    if (difference) return difference > 0;
  }
  return false;
}
