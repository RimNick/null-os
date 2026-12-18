; NULL Windows installer (NSIS 3, compiled natively with makensis; no Wine needed).
; Per-user install: no administrator rights required.
; Build via `npm run dist:win`, which passes VERSION, SRC_DIR, OUT_FILE and ICON.
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"

!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!define APPNAME "NULL"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\NULL"

Name "${APPNAME}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\NULL"
InstallDirRegKey HKCU "Software\NULL" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "NULL ${VERSION} (development prototype)"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "NULL"
VIAddVersionKey "FileDescription" "NULL Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "NULL (development prototype)"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install NULL"
!define MUI_WELCOMEPAGE_TEXT "NULL is a competitive crypto paper-trading game. No real money is used.$\r$\n$\r$\nThis is a development prototype. Opponents are simulated. Markets are either a synthetic practice simulator or replays of genuine historical Binance spot data (downloaded on request).$\r$\n$\r$\nClick Next to continue."
!define MUI_FINISHPAGE_RUN "$INSTDIR\NULL.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch NULL"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "NULL" SecMain
  SectionIn RO
  ; 0.3.15 auto-update: NULL runs this installer with /S when it closes. Give the app a moment to exit fully.
  IfSilent 0 +2
    Sleep 3000
  ; Replace any previous version cleanly.
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  SetOutPath "$INSTDIR"
  File /r "${SRC_DIR}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall NULL.exe"

  CreateDirectory "$SMPROGRAMS\NULL"
  CreateShortcut "$SMPROGRAMS\NULL\NULL.lnk" "$INSTDIR\NULL.exe"
  CreateShortcut "$SMPROGRAMS\NULL\Uninstall NULL.lnk" "$INSTDIR\Uninstall NULL.exe"
  CreateShortcut "$DESKTOP\NULL.lnk" "$INSTDIR\NULL.exe"

  WriteRegStr HKCU "Software\NULL" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "NULL"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "NULL"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\NULL.exe"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall NULL.exe"'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINSTKEY}" "EstimatedSize" "$0"
  ; "Restart now" passes /RUN: open the new version straight away.
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/RUN" $R1
  IfErrors norun
    Exec '"$INSTDIR\NULL.exe"'
  norun:
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\NULL.lnk"
  RMDir /r "$SMPROGRAMS\NULL"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "Software\NULL"
  ; Player settings, profile and window state (%APPDATA%\NULL) are kept on purpose.
SectionEnd
