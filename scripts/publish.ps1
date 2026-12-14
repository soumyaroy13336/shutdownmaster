param(
  [string]$Owner = '',
  [string]$Repo = 'shutdownmaster',
  [string]$Branch = 'main',
  [string]$Message = ''
)

$ErrorActionPreference = 'Stop'
$env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')

$root = Split-Path -Parent $PSScriptRoot
if (-not $Message) {
  $Message = "Publish update ($(Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))"
}

function Get-GitBlobSha([byte[]]$bytes) {
  $header = [System.Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)`0")
  $combined = New-Object byte[] ($header.Length + $bytes.Length)
  [Buffer]::BlockCopy($header, 0, $combined, 0, $header.Length)
  [Buffer]::BlockCopy($bytes, 0, $combined, $header.Length, $bytes.Length)
  $sha1 = [System.Security.Cryptography.SHA1]::Create()
  try {
    $hash = $sha1.ComputeHash($combined)
    return ([BitConverter]::ToString($hash) -replace '-', '').ToLower()
  } finally {
    $sha1.Dispose()
  }
}

function Invoke-GhJson([string]$Method, [string]$Endpoint, $PayloadObj) {
  $tmp = [System.IO.Path]::GetTempFileName()
  try {
    $json = $PayloadObj | ConvertTo-Json -Depth 10 -Compress
    [System.IO.File]::WriteAllText($tmp, $json, [System.Text.UTF8Encoding]::new($false))
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $out = gh api -X $Method $Endpoint --input $tmp 2>&1
    $code = $LASTEXITCODE
    $ErrorActionPreference = $prev
    if ($code -ne 0) {
      throw "gh api $Method $Endpoint failed ($code): $($out -join "`n")"
    }
    return (($out | Out-String) | ConvertFrom-Json)
  } finally {
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue
  }
}

function Test-GhApi([string]$Endpoint) {
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $null = gh api $Endpoint 2>&1
  $ok = ($LASTEXITCODE -eq 0)
  $ErrorActionPreference = $prev
  return $ok
}

Write-Host "Checking authentication and repository $Owner/$Repo..."
$prevEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
gh auth status 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'GitHub CLI is not authenticated. Run: gh auth login' }
$ErrorActionPreference = $prevEap

if (-not $Owner) {
  $Owner = (gh api user --jq .login).Trim()
}

if (-not (Test-GhApi "repos/$Owner/$Repo")) {
  Write-Host "Creating public repository $Owner/$Repo..."
  gh repo create "$Owner/$Repo" --public --add-readme --description "Shutdown Planning & HR/Payroll Command Dashboard" | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'Failed to create repository.' }
  Start-Sleep -Seconds 3
}

$refObj = gh api "repos/$Owner/$Repo/git/ref/heads/$Branch" | ConvertFrom-Json
$headSha = $refObj.object.sha

$remoteMap = @{}
try {
  $remoteTree = gh api "repos/$Owner/$Repo/git/trees/${headSha}?recursive=1" | ConvertFrom-Json
  foreach ($item in $remoteTree.tree) {
    if ($item.type -eq 'blob') { $remoteMap[$item.path] = $item.sha }
  }
} catch {}

$files = Get-ChildItem -Path $root -Recurse -File | Where-Object {
  $rel = $_.FullName.Substring($root.Length + 1).Replace('\', '/')
  -not $rel.StartsWith('.git/') -and -not $rel.StartsWith('node_modules/') -and -not $rel.StartsWith('.reference/') -and -not $rel.StartsWith('.antigravity/') -and -not $rel.StartsWith('.vscode/')
}

$treeEntries = @()
$uploaded = 0
$skipped = 0

foreach ($f in $files) {
  $relPath = $f.FullName.Substring($root.Length + 1).Replace('\', '/')
  $bytes = [System.IO.File]::ReadAllBytes($f.FullName)
  $localSha = Get-GitBlobSha $bytes

  if ($remoteMap.ContainsKey($relPath) -and $remoteMap[$relPath] -eq $localSha) {
    $blobSha = $localSha
    $skipped++
  } else {
    Write-Host "Uploading $relPath ($($bytes.Length) bytes)..."
    $b64 = [Convert]::ToBase64String($bytes)
    $blobRes = Invoke-GhJson 'POST' "repos/$Owner/$Repo/git/blobs" @{ content = $b64; encoding = 'base64' }
    $blobSha = $blobRes.sha
    $uploaded++
  }

  $treeEntries += @{
    path = $relPath
    mode = '100644'
    type = 'blob'
    sha  = $blobSha
  }
}

if ($uploaded -eq 0 -and $treeEntries.Count -eq $remoteMap.Count) {
  Write-Host "No file changes detected ($skipped files checked). Live site is already up to date!"
  Write-Host "Live URL: https://$Owner.github.io/$Repo/"
  exit 0
}

Write-Host "Uploaded $uploaded file(s), reused $skipped unchanged file(s). Creating commit..."
$newTree = Invoke-GhJson 'POST' "repos/$Owner/$Repo/git/trees" @{ tree = $treeEntries }
$newCommit = Invoke-GhJson 'POST' "repos/$Owner/$Repo/git/commits" @{
  message = $Message
  tree    = $newTree.sha
  parents = @($headSha)
}
Invoke-GhJson 'PATCH' "repos/$Owner/$Repo/git/refs/heads/$Branch" @{ sha = $newCommit.sha; force = $false } | Out-Null

# Ensure GitHub Pages is enabled
if (-not (Test-GhApi "repos/$Owner/$Repo/pages")) {
  Write-Host "Enabling GitHub Pages on $Branch branch..."
  Invoke-GhJson 'POST' "repos/$Owner/$Repo/pages" @{ source = @{ branch = $Branch; path = '/' } } | Out-Null
}

Write-Host "Published commit $($newCommit.sha.Substring(0, 7)) to https://github.com/$Owner/$Repo"
Write-Host "Live URL: https://$Owner.github.io/$Repo/"
