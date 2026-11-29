foreach ($a in 'gc', 'gl', 'gp', 'gcb', 'gs', 'ga', 'gd', 'gco', 'gpl', 'ni', 'nr', 'nt', 'nd') {
    if (Test-Path "Alias:$a") { Remove-Item "Alias:$a" -Force -ErrorAction SilentlyContinue }
}

function gs { git status -sb @args }
function ga { git add @args }
function gc { git commit @args }
function gd { git diff @args }
function gl { git log --oneline --graph --decorate -n 20 @args }
function gp { git push @args }
function gpl { git pull --rebase @args }
function gco { git checkout @args }
function gcb { git checkout -b @args }

function Get-GitDefaultBranch {
    $ref = git symbolic-ref --quiet refs/remotes/origin/HEAD 2>$null
    if ($ref) { return ($ref -replace '^refs/remotes/origin/', '') }
    foreach ($b in 'main', 'master', 'develop') {
        git show-ref --verify --quiet "refs/heads/$b"
        if ($LASTEXITCODE -eq 0) { return $b }
    }
    'main'
}

function gclean {
    $default = Get-GitDefaultBranch
    $current = git branch --show-current
    $merged = git branch --merged $default --format '%(refname:short)' | Where-Object { $_ -and $_ -ne $default -and $_ -ne $current }
    if (-not $merged) { Write-Host "Nothing to clean - no branches merged into $default." -ForegroundColor Green; return }
    $merged | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
    $answer = Read-Host "Delete these $(@($merged).Count) branch(es)? [y/N]"
    if ($answer -eq 'y') { $merged | ForEach-Object { git branch -d $_ } }
}

function dps { docker ps --format "table {{.Names}}`t{{.Status}}`t{{.Ports}}" @args }
function dcu { docker compose up -d @args }
function dcd { docker compose down @args }
function dlogs { docker logs -f --tail 100 @args }

function nr { npm run @args }
function ni { npm install @args }
function nt { npm test @args }
function nd { npm run dev @args }

function ll { Get-ChildItem -Force @args }
function .. { Set-Location .. }
function ... { Set-Location ..\.. }
function which($name) { (Get-Command $name -ErrorAction SilentlyContinue | Select-Object -First 1).Source }
function touch($path) { if (Test-Path $path) { (Get-Item $path).LastWriteTime = Get-Date } else { New-Item -ItemType File $path | Out-Null } }
function mkcd($dir) { New-Item -ItemType Directory -Force $dir | Out-Null; Set-Location $dir }
function devdesk { Set-Location $global:DevDesk }

function killport([Parameter(Mandatory)][int]$Port) {
    $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if (-not $conns) { Write-Host "Nothing is listening on :$Port" -ForegroundColor DarkGray; return }
    $conns | Select-Object -Expand OwningProcess -Unique | ForEach-Object {
        $proc = Get-Process -Id $_ -ErrorAction SilentlyContinue
        Stop-Process -Id $_ -Force
        Write-Host "Killed $($proc.ProcessName) (pid $_) on :$Port" -ForegroundColor Red
    }
}

function serve([int]$Port = 8000) {
    Write-Host "Serving $(Get-Location) on http://localhost:$Port" -ForegroundColor Cyan
    python -m http.server $Port
}

function prs {
    Write-Host "`n  My open PRs" -ForegroundColor Magenta
    gh search prs --author '@me' --state open --limit 20 --json repository,number,title,url --template '{{range .}}  {{.repository.nameWithOwner}}#{{.number}}  {{.title}}{{"\n"}}{{end}}'
    Write-Host "`n  Waiting for my review" -ForegroundColor Yellow
    gh search prs --review-requested '@me' --state open --limit 20 --json repository,number,title,url --template '{{range .}}  {{.repository.nameWithOwner}}#{{.number}}  {{.title}}{{"\n"}}{{end}}'
}

function myip {
    Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
        ForEach-Object { Write-Host ("  {0,-28} {1}" -f $_.InterfaceAlias, $_.IPAddress) }
    try { Write-Host ("  {0,-28} {1}" -f 'Public', (Invoke-RestMethod https://api.ipify.org -TimeoutSec 5)) -ForegroundColor Cyan } catch {}
}

function weather([string]$City = '') {
    $c = $City -replace ' ', '+'
    (Invoke-WebRequest "https://wttr.in/${c}?0&M" -UserAgent 'curl' -UseBasicParsing -TimeoutSec 8).Content
}

$global:DevDeskProjectRoots = @(
    @{ Path = 'D:\'; Depth = 2 },
    @{ Path = $HOME; Depth = 1 },
    @{ Path = "$HOME\Desktop"; Depth = 2 }
)

function Update-ProjectCache {
    $repos = foreach ($root in $global:DevDeskProjectRoots) {
        if (-not (Test-Path $root.Path)) { continue }
        Get-ChildItem $root.Path -Directory -Force -Recurse -Depth $root.Depth -Filter '.git' -ErrorAction SilentlyContinue |
            ForEach-Object { $_.Parent.FullName }
    }
    $repos | Where-Object { $_ -notmatch '\\(node_modules|AppData)\\' } | Sort-Object -Unique |
        Set-Content "$global:DevDesk\terminal\.projects" -Encoding UTF8
}

function proj([switch]$Refresh) {
    $cache = "$global:DevDesk\terminal\.projects"
    if ($Refresh -or -not (Test-Path $cache) -or (Get-Item $cache).LastWriteTime -lt (Get-Date).AddDays(-1)) {
        Write-Host 'Scanning for repos...' -ForegroundColor DarkGray
        Update-ProjectCache
    }
    $pick = Get-Content $cache | fzf --height 40% --reverse --prompt 'project > '
    if ($pick) { Set-Location $pick }
}
