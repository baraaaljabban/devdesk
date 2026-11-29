# devdesk design — 2026-11-28

Goal: turn a plain Windows 11 desktop (2560x1440, light theme, cluttered with PDFs) into a developer-useful, fun setup. Approved scope: terminal, live dashboard wallpaper, tidy + automation, fun.

## 1. Terminal
- PowerShell 7 installed and set as Windows Terminal default; profile shared by 5.1 and 7 (one file dot-sourced from both `$PROFILE` paths).
- Oh My Posh with custom theme `terminal/devdesk.omp.json`; CaskaydiaCove Nerd Font; dark scheme "devdesk" + acrylic in WT.
- PSReadLine ListView predictions, Terminal-Icons, zoxide, PSFzf (Ctrl+R history, Ctrl+T files).
- Aliases + helper functions listed in README.
- Long-command notifier: prompt hook compares last history entry duration; >15s → BurntToast-free toast via WinRT + system sound.
- Arabic time-of-day greeting + random joke from local list on startup.
- Target profile load < 1.5s.

## 2. Dashboard (Lively)
- `dashboard/server.js`: Node built-ins only, port 4317, serves `index.html` and `/api/stats`.
- `/api/stats`: cpu %, ram, disk C:, uptime; GitHub PRs authored by me + review-requested (`gh search prs`, cached 2 min); weather via wttr.in (cached 30 min).
- Page: clock, Arabic + English date, greeting, tiles, quote/joke rotating, animated gradient whose palette follows time of day. Display-only.
- Started hidden at login via a Startup-folder `.vbs`; Lively configured to the URL.

## 3. Tidy + automation
- One-time migration: proposed move plan shown to user before execution; moves only, never deletes.
- `Tidy-Desktop.ps1` daily scheduled task, moves files older than 1 day by category; ignores folders and `.lnk`/`.url`.
- PowerToys (Run, FancyZones, Color Picker).

## 4. Fun
- `matrix`, `fortune`, `joke`, `coffee` pomodoro.
- System-wide dark mode.

## Safety
- Every overwritten config is copied to `backups/<timestamp>/` first.
- No secrets stored; gh uses existing auth.

## Verification
- Measure profile load time; curl `/api/stats`; screenshot dashboard in browser before setting as wallpaper.
