; Pare-feu Windows + copie de l'installateur pour mettre a jour les autres postes.
; (Fichier en ASCII pur : NSIS lirait mal des accents sans BOM.)

!macro customInstall
  ; Autorise l'application dans le pare-feu pour que les autres postes puissent se connecter.
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Deniz Voyages Gestion"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Deniz Voyages Gestion decouverte"'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="Deniz Voyages Gestion" dir=in action=allow protocol=TCP localport=5170 profile=any'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="Deniz Voyages Gestion decouverte" dir=in action=allow protocol=UDP localport=5171 profile=any'

  ; L'installateur se garde lui-meme dans resources\installateur\ (une seule version), pour que le PC
  ; principal puisse le donner aux autres postes. Un echec ici ne doit jamais bloquer l'installation.
  ; Si l'installateur est deja lance depuis ce dossier, il n'y a rien a copier.
  StrCmp "$EXEDIR" "$INSTDIR\resources\installateur" denizInstallateurFin 0
  CreateDirectory "$INSTDIR\resources\installateur"
  Delete "$INSTDIR\resources\installateur\*.partiel"
  ClearErrors
  CopyFiles /SILENT "$EXEPATH" "$INSTDIR\resources\installateur\copie.partiel"
  IfErrors denizInstallateurEchec 0
  Delete "$INSTDIR\resources\installateur\*.exe"
  ClearErrors
  Rename "$INSTDIR\resources\installateur\copie.partiel" "$INSTDIR\resources\installateur\Installer-Deniz-Voyages-Gestion-${VERSION}.exe"
  IfErrors denizInstallateurEchec denizInstallateurFin
  denizInstallateurEchec:
    DetailPrint "Copie de l'installateur pour les autres postes impossible (sans gravite)."
    Delete "$INSTDIR\resources\installateur\copie.partiel"
  denizInstallateurFin:
!macroend

!macro customUnInstall
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Deniz Voyages Gestion"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="Deniz Voyages Gestion decouverte"'
  RMDir /r "$INSTDIR\resources\installateur"
!macroend
