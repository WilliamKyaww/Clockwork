; electron-builder keeps a copy of the installer here for automatic updates,
; which Clockwork does not have, and leaves it behind when uninstalling.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    RMDir /r "$LOCALAPPDATA\clockwork-updater"
  ${endIf}
!macroend
