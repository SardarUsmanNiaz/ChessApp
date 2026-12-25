; For the small update, which brings everything except the engine, the model and the puzzles.
; It is only used on top of an installed Sessa Chess that has them. The three names are also in
; src/update.rs and scripts/publish-files.mjs.
!define MUI_CUSTOMFUNCTION_GUIINIT OnlyForTheApp

; Someone may open this file by hand. It could not install the app, so it says what to use instead.
Function OnlyForTheApp
  ${GetParameters} $0
  ${GetOptions} $0 "/UPDATE" $1
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONINFORMATION "This small file is for Sessa Chess itself, to bring an installed copy up to date.$\n$\nTo update, open Sessa Chess, go to Settings and choose Look now. To install it, download Sessa-Chess-setup.exe."
    Quit
  ${EndIf}
FunctionEnd

!macro NSIS_HOOK_PREINSTALL
  ${IfNot} ${FileExists} "$INSTDIR\engine\stockfish.exe"
  ${OrIfNot} ${FileExists} "$INSTDIR\models\maia2-rapid.onnx"
  ${OrIfNot} ${FileExists} "$INSTDIR\data\puzzles.db"
    MessageBox MB_OK|MB_ICONSTOP "This update needs an installed Sessa Chess, and there is none here. Nothing was changed. Download Sessa-Chess-setup.exe instead." /SD IDOK
    ; The installer has made the folder by now. It only goes if it is empty.
    SetOutPath "$TEMP"
    RMDir "$INSTDIR"
    SetErrorLevel 2
    Quit
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Windows shows how large the app is. Counted here, because most of it was there already.
  ${GetSize} "$INSTDIR" "/S=0K /G=1" $0 $1 $2
  WriteRegDWORD SHCTX "${UNINSTKEY}" "EstimatedSize" "$0"
!macroend

; The uninstaller made here only knows the files of the small update, so the others are named.
!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
  Delete "$INSTDIR\engine\stockfish.exe"
  Delete "$INSTDIR\models\maia2-rapid.onnx"
  Delete "$INSTDIR\data\puzzles.db"
  RMDir "$INSTDIR\models"
!macroend
