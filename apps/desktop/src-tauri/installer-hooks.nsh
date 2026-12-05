; Windows right-click entries (per user, no admin needed). NOT yet tested on a real Windows machine.
!macro GZ_VERB KEY LABEL ACTION
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\${KEY}\shell\Gizmobit.${ACTION}" "" "${LABEL}"
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\${KEY}\shell\Gizmobit.${ACTION}" "Icon" "$INSTDIR\gizmobit.exe"
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\${KEY}\shell\Gizmobit.${ACTION}\command" "" '"$INSTDIR\gizmobit.exe" --action ${ACTION} "%1"'
!macroend
!macro NSIS_HOOK_POSTINSTALL
  !insertmacro GZ_VERB "image" "Open in Gizmobit" "wheel"
  !insertmacro GZ_VERB "image" "Compress with Gizmobit" "compress"
  !insertmacro GZ_VERB "image" "Crop with Gizmobit" "crop"
  !insertmacro GZ_VERB ".pdf" "Open in Gizmobit" "wheel"
  !insertmacro GZ_VERB ".pdf" "PDF to text with Gizmobit" "to-txt"
  !insertmacro GZ_VERB ".json" "Open in Gizmobit" "wheel"
!macroend
!macro NSIS_HOOK_PREUNINSTALL
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\image\shell\Gizmobit.wheel"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\image\shell\Gizmobit.compress"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\image\shell\Gizmobit.crop"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\Gizmobit.wheel"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\Gizmobit.to-txt"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.json\shell\Gizmobit.wheel"
!macroend
