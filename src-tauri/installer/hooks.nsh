!define MUI_LICENSEPAGE_TEXT_TOP "Terms and Conditions: code license, reserved branding, and third-party rights"
; Current-user install: never enumerate other users or remove shared WebView2.
!macro NSIS_HOOK_PREUNINSTALL
  nsExec::ExecToStack '"$INSTDIR\clip-clip-go.exe" --installer-remove-bridge "${VERSION}"'
  Pop $0
  Pop $1
  StrCmp $0 "0" bridge_cleanup_done
  StrCmp $0 "2" bridge_cleanup_done
  MessageBox MB_OK|MB_ICONEXCLAMATION "Close the browser companion connection and retry uninstall. ClipClipGO could not safely remove its bridge. No application files have been removed."
  Abort
  bridge_cleanup_done:
!macroend

; Cargo's additional host binary is relocated after Tauri copies it. Engine
; resources already map directly into runtime/. Keep NSIS uninstall.exe at root.
!macro NSIS_HOOK_POSTINSTALL
  CreateDirectory "$INSTDIR\runtime"
  Delete "$INSTDIR\runtime\clipclipgo-native-host.exe"
  ClearErrors
  Rename "$INSTDIR\clipclipgo-native-host.exe" "$INSTDIR\runtime\clipclipgo-native-host.exe"
  IfErrors 0 runtime_host_ready
  MessageBox MB_OK|MB_ICONSTOP "The native host could not be placed in the runtime folder. Close programs using this installation and retry setup."
  Abort
  runtime_host_ready:
!macroend
!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$INSTDIR\runtime\clipclipgo-native-host.exe"
  RMDir "$INSTDIR\runtime"
  RMDir "$INSTDIR"
!macroend
; Runs after the finish-page desktop shortcut choice. Update an existing owned
; shortcut only; preserve disabled/no-shortcut/update preferences and Start Menu.
Function .onGUIEnd
  IfFileExists "$INSTDIR\runtime\desktop-shortcut.ps1" 0 shortcut_icon_done
  nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\runtime\desktop-shortcut.ps1" -AppDirectory "$INSTDIR" -ShortcutName "Clip-Clip-Go"'
  Pop $0
  Pop $1
  shortcut_icon_done:
FunctionEnd
