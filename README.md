# devdesk

A developer desktop for Windows 11: a live dashboard wallpaper, a lock screen that tells you what happened while you were away, a fast and good-looking terminal, and a few fun extras.

![Dashboard](docs/screenshots/dashboard.png)

*All data in the screenshots comes from the built-in demo mode. It's made up. Demo background: [photo by @nitishm on Unsplash](https://unsplash.com/photos/landscape-photography-of-mountains-with-cloudy-skies-during-golden-hour-RbbdzZBKRDY) (Unsplash License).*

## What you get

**Dashboard wallpaper** (Lively Wallpaper + a zero-dependency Node server on `localhost:4317`)
- 12-hour clock, time-of-day greeting (Levantine Arabic), Gregorian, Arabic and Hijri dates
- Pull requests: waiting for your review + your open PRs in one scrollable card, via `gh`
- Big **Pull Requests** button and a launcher grid for your apps, sites, folders and repos
- **Claude card**: chat with Claude right on the desktop (streamed replies through your local Claude Code, no tools), browse your recent Claude Code sessions, and resume any of them in Windows Terminal. Needs Lively's input forwarding set to mouse + keyboard
- CPU and GPU cards: load, temperature, clock, power, memory, load history
- **ASUS mode switch** (ROG / TUF laptops): Silent, Performance and Turbo buttons on the CPU card, so you can switch without opening Armoury Crate. Uses the same ASUS ACPI call as Armoury Crate and G-Helper, and updates Armoury Crate's saved mode so it stays in sync. Changes made with Fn+F5 or in Armoury Crate show up on the card. Hidden on other PCs
- Weather (wttr.in), commits today / this week across your repos, work hours from lock/unlock
- **Video background**: a daily playlist of short nature clips (51 hand-picked clips from [Mixkit](https://mixkit.co/license/#videoFree), free license, no attribution required) played back to back with a crossfade between each. `videosPerDay` sets the playlist length (default 4), `videoSpeed` slows or speeds playback (0.5 to 1.5). ⟳ skips to the next clip and, at the end of the playlist, fetches a new set; 🖼 / 🎬 switches between video and photo; ⏻ restores the normal Windows wallpaper (the desktop **devdesk** shortcut brings it back). Clips download in the background and only the current set plus one is kept. Pauses when another app is focused (Lively) and on battery unless `videoOnBattery` is true. `videoQuality`: `720` (default, about 13% GPU, 5-10 MB a clip), `1080` (about 25% GPU, 50-120 MB a clip), `1440` (downloads the 4K clip and converts it to 1440p once with the built-in Windows hardware encoder, about 10 s a clip; about 23% GPU, 30-90 MB a clip) or `best` (4K where available; about 40% GPU, 70-180 MB a clip). `1440` and `best` fall back to 1080p for clips without a 4K version. Measured on a laptop iGPU at 2560x1440, CPU stays under 1%. Set `videoFolder` to rotate your own clips instead
- Photo mode uses your current Windows wallpaper (Spotlight rotates it daily); caption links to "about this picture"
- Everything is clickable: PRs open on GitHub, repos open in VS Code, CPU/GPU open Task Manager
- Idle cost measured at about 1% CPU and 3% GPU

**Lock screen**

![Lock screen](docs/screenshots/lockscreen.png)

Re-rendered on every lock and every 10 minutes: PRs waiting for review, hours worked, commits, weather, a joke.

**Terminal**
- PowerShell 7 + Oh My Posh theme + Nerd Font + Windows Terminal color scheme
- PSReadLine predictions, zoxide, fzf (Ctrl+R history, Ctrl+T files), Terminal-Icons
- Toast + sound when a command takes longer than 15s
- Profile loads in under 1 second

| Command | Does |
|---|---|
| `gs ga gc gd gl gp gpl gco gcb` | git shortcuts |
| `gclean` | delete local branches already merged into the default branch |
| `nr ni nt nd` | npm run / install / test / run dev |
| `proj` | fzf-jump into any git repo under your project roots |
| `killport <port>` | kill whatever listens on a port |
| `mkcd`, `serve [port]`, `myip`, `weather [city]` | small helpers |
| `prs` | your open PRs + review requests |
| `coffee [min]` | pomodoro timer with toast |
| `matrix`, `joke`, `fortune` | fun |

**Housekeeping**
- `Tidy-Desktop.ps1` moves (never deletes) files older than a day from the Desktop into `Documents\Desktop Inbox\<category>`, daily
- Toast once a day when you pass your long-day threshold
- `Measure-DevDesk.ps1` prints how much CPU, RAM and GPU each part uses

## Requirements

Windows 11, [winget](https://learn.microsoft.com/windows/package-manager/), Node.js 18+, Git, [GitHub CLI](https://cli.github.com/) logged in (`gh auth login`), Microsoft Edge (for rendering the lock screen).

## Install

```powershell
git clone https://github.com/<you>/devdesk $env:USERPROFILE\devdesk
cd $env:USERPROFILE\devdesk
powershell -ExecutionPolicy Bypass -File install.ps1
```

Run it from an elevated PowerShell. The temperature reader and the lock screen need admin rights. The installer is idempotent and backs up every config it touches into `backups/<timestamp>/`.

It installs: PowerShell 7, Oh My Posh, zoxide, fzf, Lively Wallpaper, PowerToys, LibreHardwareMonitor, CaskaydiaCove Nerd Font, Terminal-Icons, PSFzf.

## Configure

Personal settings live in git-ignored files. Copy the examples and edit:

```powershell
copy data\config.example.json data\config.json
copy data\shortcuts.example.json data\shortcuts.json
```

- `config.json`: `nameAr` (name used in the Arabic greeting), `workdayHours`, `longDayHours`
- `shortcuts.json`: launcher tiles. Each tile has one of `app` (an AppID from `Get-StartApps`), `url`, `folder`, or `code` (a folder to open in VS Code). `prButton.url` is where the big button goes.
- Project roots for `proj` and the commit stats: `$DevDeskProjectRoots` in `terminal/commands.ps1`

## Demo mode

```powershell
$env:DEVDESK_DEMO = '1'; $env:DEVDESK_PORT = '4318'; node dashboard\server.js
```

Open http://localhost:4318 for the dashboard and http://localhost:4318/lock for the lock screen. Everything is made up and nothing on your machine is read.

## How it works

| Part | Where |
|---|---|
| Dashboard server | `dashboard/server.js`, run by scheduled task `devdesk-dashboard` at login and on unlock, and re-checked every 5 minutes so it comes back if it ever stops; errors go to `%LOCALAPPDATA%\devdesk\server.log` |
| Wallpaper | Lively shows `dashboard/lively/index.html`, which redirects to the server |
| Temperatures | scheduled task `devdesk-sensors` (elevated, no network port) reads LibreHardwareMonitorLib into `%LOCALAPPDATA%\devdesk\sensors.json` |
| Work hours | tasks `devdesk-worklog-lock` / `-unlock` append to `%LOCALAPPDATA%\devdesk\worklog.csv`; the server adds a heartbeat every minute so sleep isn't counted |
| Lock screen | task `devdesk-lockscreen` renders `/lock` with headless Edge and applies it through the `PersonalizationCSP` registry key |
| ASUS modes | `scripts/Set-PerfMode.ps1` sets the thermal policy (ACPI device `0x00120075` through `AsusAtkWmi_WMNB`); if the dashboard isn't elevated it hands the request to the on-demand task `devdesk-perfmode` (elevated) |
| Clicks | `/api/open` accepts only same-origin POSTs with an `X-DevDesk: 1` header, and only opens https URLs, configured shortcuts and known repos |

## Undo

- Lock screen: `scripts\Restore-LockScreen.ps1` (as admin). While devdesk manages it, Settings shows the lock screen as "managed by your organization".
- Scheduled tasks: `Get-ScheduledTask devdesk-* | Unregister-ScheduledTask`
- Terminal: remove the `devdesk` line from your `$PROFILE` files and restore `backups/`
- Wallpaper: pick another wallpaper in Lively or quit it

## License

MIT
