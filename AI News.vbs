Option Explicit
Dim fso, shell, installedVbs, dir, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
installedVbs = shell.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\AINews\AINewsLauncher.vbs"
If fso.FileExists(installedVbs) Then
  shell.Run "wscript.exe """ & installedVbs & """", 0, False
Else
  dir = fso.GetParentFolderName(WScript.ScriptFullName)
  cmd = "powershell.exe -Sta -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File ""launch_app.ps1"""
  shell.CurrentDirectory = dir
  shell.Run cmd, 0, False
End If
