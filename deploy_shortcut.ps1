$Shell = New-Object -ComObject WScript.Shell
$DesktopPath = [System.Environment]::GetFolderPath("Desktop")
$Shortcut = $Shell.CreateShortcut("$DesktopPath\GEN2K TACTICAL COMMAND.lnk")

$Shortcut.TargetPath = "wscript.exe"
$Shortcut.Arguments = "`"c:\Users\Founder Desk\Downloads\project-bolt-github-jeomk5xs\project\silent_launcher.vbs`""
$Shortcut.WorkingDirectory = "c:\Users\Founder Desk\Downloads\project-bolt-github-jeomk5xs\project"
$Shortcut.IconLocation = "c:\Users\Founder Desk\Downloads\project-bolt-github-jeomk5xs\project\favicon.png"
$Shortcut.Description = "Launch GEN2K TACTICAL COMMAND center"
$Shortcut.Save()

Write-Host "[SUCCESS] MISSION COMMAND SHORTCUT DEPLOYED TO DESKTOP"
