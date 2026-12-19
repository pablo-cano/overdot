import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, lstat, readdir } from 'node:fs/promises';
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { version } from '../version.mjs';

const { STORE_IDENTITY: name, STORE_PUBLISHER: publisher, STORE_DISPLAY_NAME: display } = process.env;
if (!name || !/^[a-zA-Z0-9.-]{3,50}$/u.test(name) || !publisher?.startsWith('CN=') || !display?.trim())
  throw Error('Provide STORE_IDENTITY, STORE_PUBLISHER and STORE_DISPLAY_NAME from Partner Center.');
if (process.argv.length !== 4) throw Error('Expected the Windows application directory and an empty staging destination.');
const [major, minor, patch] = version.split('.').map(Number);
const storeVersion = [major + 1, minor, patch, 0].join('.');
const source = resolve(process.argv[2]);
const stage = resolve(process.argv[3]);
const folder = join(stage, 'package');
const target = join(stage, 'Overdot-' + version + '-x64.msix');
const manifest = JSON.parse(await readFile(join(source, 'resources/app/package.json'), 'utf8'));
if (existsSync(stage) || !existsSync(join(source, 'Overdot.exe')) || existsSync(join(source, 'Uninstall.exe')) ||
  manifest.name !== 'overdot-community-desktop' || manifest.version !== version) throw Error('Use a clean matching release tree.');
for (const item of await readdir(source, { recursive: true, withFileTypes: true })) {
  if (item.isSymbolicLink() || /^\.env|\.(pfx|p12|key|overdot|log)$/iu.test(item.name)) throw Error('Unexpected packaged file');
}
await mkdir(stage);
await cp(source, folder, { recursive: true, force: false, errorOnExist: true });
const assets = join(folder, 'Assets');
await mkdir(assets);
for (const size of [44, 50, 150]) {
  await sharp(join(source, 'resources/app/icon.png')).resize(size, size).png().toFile(join(assets, size + '.png'));
}
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
writeFileSync(join(folder, 'AppxManifest.xml'), `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  xmlns:desktop6="http://schemas.microsoft.com/appx/manifest/desktop/windows10/6"
  IgnorableNamespaces="uap rescap desktop6">
  <Identity Name="${escape(name)}" Publisher="${escape(publisher)}" ProcessorArchitecture="x64" Version="${storeVersion}"/>
  <Properties>
    <DisplayName>Overdot Community</DisplayName>
    <PublisherDisplayName>${escape(display)}</PublisherDisplayName>
    <Logo>Assets\\50.png</Logo>
    <desktop6:FileSystemWriteVirtualization>disabled</desktop6:FileSystemWriteVirtualization>
  </Properties>
  <Resources>
    <Resource Language="en-US"/><Resource Language="es-ES"/><Resource Language="de-DE"/>
    <Resource Language="fr-FR"/><Resource Language="it-IT"/><Resource Language="ko-KR"/>
  </Resources>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0"/>
    <PackageDependency Name="Microsoft.VCLibs.140.00.UWPDesktop" MinVersion="14.0.30704.0"
      Publisher="CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US"/>
  </Dependencies>
  <Applications>
    <Application Id="Overdot" Executable="Overdot.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="Overdot Community" Description="Overdot Community"
        BackgroundColor="transparent" Square44x44Logo="Assets\\44.png" Square150x150Logo="Assets\\150.png"/>
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust"/>
    <rescap:Capability Name="unvirtualizedResources"/>
  </Capabilities>
</Package>`);
execFileSync(process.env.MAKEAPPX || 'makeappx.exe', ['pack', '/d', 'package', '/p', 'Overdot-' + version + '-x64.msix', '/h', 'SHA256', '/no'],
  { cwd: stage, stdio: 'inherit' });
if (!(await lstat(target)).isFile()) throw Error('Missing Store submission package');
console.log(target);
