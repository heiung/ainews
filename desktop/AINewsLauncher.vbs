Option Explicit
Dim shell, appRoot, hostPs1, cmd
Set shell = CreateObject("WScript.Shell")
appRoot = shell.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\AINews"
hostPs1 = appRoot & "\AINewsHost.ps1"
shell.CurrentDirectory = appRoot
cmd = "powershell.exe -Sta -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & hostPs1 & """"
shell.Run cmd, 0, False
