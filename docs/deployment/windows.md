# Windows distribution

Use a clean [desktop build](desktop.md) with the release version in the root package manifest. Keep every signing credential outside the checkout. The cross-builder requires one explicit distribution mode. The desktop application, Windows installer artwork and six interface languages come from the same source. Direct installation and removal work without downloading the carousel.

## Microsoft Store

Use Store distribution for installations without a SmartScreen download prompt. See [Microsoft’s reputation guidance](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation). Reserve the application in Partner Center and use its assigned identity. Run the following from the checked-out revision after assembling Linux.

```sh
python3 deployment/desktop/cross.py "$LINUX_APP" "$INPUTS" "$STAGE" --store-only
```

On Windows with the same revision, Node 22, locked dependencies and Windows SDK MakeAppx on PATH, point the environment variables at the exact Partner Center values and the staged Windows directory.

```powershell
$env:STORE_IDENTITY = '<Package/Identity/Name>'
$env:STORE_PUBLISHER = '<Package/Identity/Publisher>'
$env:STORE_DISPLAY_NAME = '<Package/Properties/PublisherDisplayName>'
node deployment/desktop/windows/store.mjs $env:WINDOWS_TREE $env:NEW_DESTINATION
```

Use a short staging path. The destination must be new. The package includes the x64 runtime and declares the Visual C++ framework dependency. Store package versions add one to the Community major number and reserve the last field for Microsoft. See [package requirements](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-package-requirements).

Submit only through the reserved listing. Request review of full trust for the bundled desktop services and [unvirtualized resources](https://learn.microsoft.com/en-us/windows/msix/desktop/flexible-virtualization) for the existing per-user data directory. Verify profile preservation, key access, backup and recovery on a test device before widening access. The Store signs approved packages and manages their installation UI. Building an MSIX locally does not confer Store trust.

## Direct installer

From WSL, provide Windows SDK SignTool through the Windows PATH or set OVERDOT_SIGNTOOL to the executable accessible from WSL. Select an authorized public code-signing certificate in the current Windows user's personal store. Set OVERDOT_WINDOWS_CERT_SHA1 to its 40-character thumbprint. The signing key stays with the certificate provider. The thumbprint only selects the certificate. Signing uses SHA-256 and a trusted timestamp.

```sh
python3 deployment/desktop/cross.py "$LINUX_APP" "$INPUTS" "$STAGE" --signed
```

The build signs and verifies Overdot.exe, the UI plug-in, the embedded uninstaller and the completed installer. Discard incomplete outputs on failure. Confirm the publisher on a clean Windows machine. Even signed direct downloads can trigger SmartScreen while a file builds reputation. Never disable protection. Label `--unsigned-preview` builds clearly and use them only for testing with disposable data. If a runtime component is missing, the installer asks before opening the Microsoft download. Install that component and run setup again.

## Remove or reinstall

Setup starts in English. Use the language button to switch languages. The selected language carries over into the first launch. Choose a short, writable folder on a local drive. The default is `%LOCALAPPDATA%\Programs\Overdot`. Reinstallation keeps existing profiles, including remembered sessions.

Close the app and open **Installed apps → Overdot Community → Uninstall**. Change the language if desired. Keep the profile to resume work after reinstalling. For a fresh start, export a backup **outside** the application and profile folders. Choose **Also delete my local data**, then confirm **Delete and uninstall**. This removes the current Windows user's Overdot profile, including local PostgreSQL data, files, sessions, saved keys and connection settings. External PostgreSQL servers and files outside the profile are untouched. Keep your server credentials and recovery codes separately. Silent removal always keeps the profile.

The installer embeds a private [Korean font subset](../../deployment/desktop/windows/fonts/OFL.txt) to display the menu on systems without Korean fonts. When changing Korean setup strings, regenerate it with FontTools using `python3 deployment/desktop/windows/fonts/subset.py /path/to/NotoSansCJK-Regular.ttc` from the repository root. Check the [font attribution](../../THIRD_PARTY_NOTICES.md).

## Acceptance

As the repository owner, use the private **Community checks** manual workflow with a reviewed release asset ID and its independently computed SHA-256 digest. GitHub requires write access to download unpublished release assets. Only the isolated fetch job has that permission. It checks out no sources, executes no downloaded code and passes the verified file through a one-day artifact. The read-only Windows job rechecks the digest, checks installation, packs an MSIX with a disposable test identity, exercises first launch and uninstalls. It never publishes packages. The automated test does not measure SmartScreen reputation. Check the real download separately on Windows 10 and 11. Test cancellation, current-user installation, uninstallation with the app closed, high contrast and reduced motion. Back up the profile before trying a new release. Uninstalling the direct installer keeps the local workspace, files and protected keys.
