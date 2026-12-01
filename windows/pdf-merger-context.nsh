!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\MergePDFs" "" "Merge PDFs..."
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\MergePDFs" "Icon" "$INSTDIR\pdf-merger.exe"
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\MergePDFs\command" "" '"$INSTDIR\pdf-merger.exe" "%1"'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\MergePDFs"
!macroend

