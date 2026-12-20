Unicode true
Target amd64-unicode
RequestExecutionLevel user
Name "Overdot Community v${VERSION}"
OutFile "${OUTPUT}"
!define APPKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\OverdotCommunity"
InstallDirRegKey HKCU "${APPKEY}" "InstallLocation"
InstallDir "$LOCALAPPDATA\Programs\Overdot"
Icon "${SOURCE}/overdot.ico"
UninstallIcon "${SOURCE}/overdot.ico"
SetCompressor /SOLID zlib
AutoCloseWindow true
ShowInstDetails nevershow
ShowUninstDetails nevershow
ManifestDPIAware true
ManifestSupportedOS all
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Overdot Community"
VIAddVersionKey "FileDescription" "Overdot Community"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Overdot Community contributors"
!addplugindir /amd64-unicode "${PANEL}"
Page instfiles "" Installing
UninstPage instfiles "" un.Removing

Var SetupLanguage

Function .onInit
  StrCpy $LANGUAGE 1033
  StrCpy $SetupLanguage "en"
  IfSilent done
  OverdotPanel::Welcome /NOUNLOAD "$INSTDIR"
  Pop $0
  StrCmp $0 "ok" +2
  Abort
  Pop $LANGUAGE
  Pop $SetupLanguage
  Pop $INSTDIR
  done:
FunctionEnd

Function Installing
  OverdotPanel::Install /NOUNLOAD
FunctionEnd

Function un.onInit
  StrCpy $LANGUAGE 1033
  IfSilent done
  OverdotPanel::Confirm /NOUNLOAD
  Pop $0
  StrCmp $0 "ok" +2
  Abort
  Pop $LANGUAGE
  done:
FunctionEnd

Function un.Removing
  OverdotPanel::Remove /NOUNLOAD
FunctionEnd

LoadLanguageFile "${NSISDIR}/Contrib/Language files/English.nlf"
LoadLanguageFile "${NSISDIR}/Contrib/Language files/Spanish.nlf"
LoadLanguageFile "${NSISDIR}/Contrib/Language files/French.nlf"
LoadLanguageFile "${NSISDIR}/Contrib/Language files/German.nlf"
LoadLanguageFile "${NSISDIR}/Contrib/Language files/Italian.nlf"
LoadLanguageFile "${NSISDIR}/Contrib/Language files/Korean.nlf"

!ifdef SIGNER
  !uninstfinalize 'python3 "${SIGNER}" "%1"' = 0
!endif
!include "${PANEL}/errors.nsh"


Section
  SetShellVarContext current
  SetRegView 64
  IfFileExists "$SYSDIR\vcruntime140.dll" 0 runtime
  IfFileExists "$SYSDIR\vcruntime140_1.dll" 0 runtime
  IfFileExists "$SYSDIR\msvcp140.dll" install
  runtime:
    IfSilent failed
    MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONINFORMATION "$(RuntimeFailed)" /SD IDNO IDNO failed
    ExecShell "open" "https://aka.ms/vc14/vc_redist.x64.exe"
  failed:
    SetErrorLevel 1
    Quit
  install:
    IfFileExists "$INSTDIR\Overdot.exe" 0 copyFiles
    System::Call 'kernel32::CreateFileW(w "$INSTDIR\Overdot.exe", i 0x40000000, i 0, p 0, i 3, i 0x00200000, p 0) p.r0'
    StrCmp $0 -1 locked
    System::Call 'kernel32::CloseHandle(p r0)'
    Goto copyFiles
  locked:
    MessageBox MB_OK|MB_ICONSTOP "$(CloseFirst)" /SD IDOK
    Goto failed
  copyFiles:
    SetOutPath "$INSTDIR"
    File /r "${SOURCE}/*"
    FileOpen $0 "$INSTDIR\resources\setup-language.txt" w
    FileWrite $0 "$SetupLanguage"
    FileClose $0
    WriteRegStr HKCU "${APPKEY}" "InstallLocation" "$INSTDIR"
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
  SetAutoClose true
  SetShellVarContext current
  SetRegView 64
  IfSilent preserve
  OverdotPanel::ClearProfile /NOUNLOAD "$INSTDIR\Overdot.exe"
  Pop $0
  StrCmp $0 "ok" preserve
  SetErrorLevel 1
  Quit
  preserve:
  IfFileExists "$INSTDIR\Overdot.exe" 0 removeFiles
  ClearErrors
  Delete "$INSTDIR\Overdot.exe"
  IfErrors 0 removeFiles
  MessageBox MB_OK|MB_ICONSTOP "$(un.CloseFirst)" /SD IDOK
  SetErrorLevel 1
  Quit
  removeFiles:
  Delete "$SMPROGRAMS\Overdot Community.lnk"
  DeleteRegKey HKCU "${APPKEY}"
  Delete "$INSTDIR\resources\setup-language.txt"
  !include "${MANIFEST}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
