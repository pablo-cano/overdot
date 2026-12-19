Unicode true
Target amd64-unicode
RequestExecutionLevel user
Name "Overdot Community"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\Overdot"
Icon "${SOURCE}/overdot.ico"
UninstallIcon "${SOURCE}/overdot.ico"
SetCompressor /SOLID zlib
AutoCloseWindow true
ShowInstDetails nevershow
ShowUninstDetails nevershow
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
LoadLanguageFile "${NSISDIR}/Contrib/Language files/English.nlf"
LoadLanguageFile "${NSISDIR}/Contrib/Language files/Spanish.nlf"
LoadLanguageFile "${NSISDIR}/Contrib/Language files/French.nlf"
LoadLanguageFile "${NSISDIR}/Contrib/Language files/German.nlf"
LoadLanguageFile "${NSISDIR}/Contrib/Language files/Italian.nlf"
LoadLanguageFile "${NSISDIR}/Contrib/Language files/Korean.nlf"

!define APPKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\OverdotCommunity"

Section
  SetShellVarContext current
  SetRegView 64
  IfFileExists "$SYSDIR\vcruntime140.dll" 0 runtime
  IfFileExists "$SYSDIR\vcruntime140_1.dll" 0 runtime
  IfFileExists "$SYSDIR\msvcp140.dll" install
  runtime:
    IfSilent failed
    InitPluginsDir
    File "/oname=$PLUGINSDIR\vc_redist.x64.exe" "${REDIST}"
    ClearErrors
    ExecShellWait "open" "$PLUGINSDIR\vc_redist.x64.exe" "/install /norestart"
    IfErrors failed
    IfFileExists "$SYSDIR\vcruntime140.dll" 0 failed
    IfFileExists "$SYSDIR\msvcp140.dll" install
  failed:
    SetErrorLevel 1
    Abort
  install:
    SetOutPath "$INSTDIR"
    File /r "${SOURCE}/*"
    CreateShortcut "$SMPROGRAMS\Overdot Community.lnk" "$INSTDIR\Overdot.exe" "" "$INSTDIR\overdot.ico"
    WriteUninstaller "$INSTDIR\Uninstall.exe"
    WriteRegStr HKCU "${APPKEY}" "DisplayName" "Overdot Community"
    WriteRegStr HKCU "${APPKEY}" "DisplayVersion" "${VERSION}"
    WriteRegStr HKCU "${APPKEY}" "DisplayIcon" "$INSTDIR\overdot.ico"
    WriteRegStr HKCU "${APPKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegDWORD HKCU "${APPKEY}" "NoModify" 1
    WriteRegDWORD HKCU "${APPKEY}" "NoRepair" 1
    IfSilent done
    Exec '"$INSTDIR\Overdot.exe"'
  done:
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  SetRegView 64
  IfFileExists "$INSTDIR\Overdot.exe" 0 removeFiles
  ClearErrors
  Delete "$INSTDIR\Overdot.exe"
  IfErrors 0 removeFiles
  SetErrorLevel 1
  Abort
  removeFiles:
  Delete "$SMPROGRAMS\Overdot Community.lnk"
  DeleteRegKey HKCU "${APPKEY}"
  !include "${MANIFEST}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
