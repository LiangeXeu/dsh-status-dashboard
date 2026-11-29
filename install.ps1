param(
  [string]$DshHome = 'C:\DSH-NEXT',
  [string]$Profile = 'default',
  [string]$ElectronPath = ''
)
$ErrorActionPreference = 'Stop'
$source = $PSScriptRoot
$meta = Get-Content (Join-Path $source 'package.json') -Encoding UTF8 -Raw | ConvertFrom-Json
$version = $meta.version
$target = Join-Path $DshHome "plugins\dsh-status-dashboard\$version"
$profileDir = Join-Path $DshHome "profiles\$Profile"
if (-not (Test-Path $profileDir)) { throw "profile 不存在: $profileDir" }

if (-not $ElectronPath) {
  $candidates = @(
    (Join-Path $source 'companion\node_modules\electron\dist\electron.exe'),
    (Join-Path $source '..\..\packages\skin-desktop\node_modules\electron\dist\electron.exe')
  )
  $ElectronPath = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $ElectronPath -or -not (Test-Path $ElectronPath)) {
  throw '未找到 Electron，请通过 -ElectronPath 指定 electron.exe'
}
$ElectronPath = (Resolve-Path $ElectronPath).Path

Write-Host "复制插件 $version 到 $target"
New-Item -ItemType Directory -Force -Path $target | Out-Null
Get-ChildItem $target -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force
Copy-Item "$source\package.json","$source\client.js","$source\cordis.patch.yml","$source\README.md","$source\LICENSE","$source\MARKET.md","$source\NOTICE" -Destination $target -Force
Copy-Item "$source\lib" -Destination $target -Recurse -Force
Copy-Item "$source\assets" -Destination $target -Recurse -Force
Copy-Item "$source\companion" -Destination $target -Recurse -Force
Copy-Item "$source\docs" -Destination $target -Recurse -Force

# companion 需要能自己找到 Electron：DSH host 不一定读得到 User 级 DSH_ELECTRON_PATH，
# 所以直接把 electron 链进 companion/node_modules，走标准模块解析。
$electronRoot = Split-Path (Split-Path $ElectronPath -Parent) -Parent
$compModules = Join-Path $target 'companion\node_modules'
if (-not (Test-Path $compModules)) { New-Item -ItemType Directory -Force -Path $compModules | Out-Null }
$compElectron = Join-Path $compModules 'electron'
if (Test-Path $compElectron) {
  cmd /c rmdir "$compElectron" 2>$null | Out-Null
  if (Test-Path $compElectron) { Remove-Item $compElectron -Recurse -Force }
}
cmd /c mklink /J "$compElectron" "$electronRoot" | Out-Null
Write-Host "已链接 Electron 到 companion：$compElectron"

$link = Join-Path $profileDir 'node_modules\dsh-status-dashboard'
if (Test-Path $link) {
  $item = Get-Item $link -Force
  if ($item.LinkType -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    cmd /c rmdir "$link" | Out-Null
  } else {
    Remove-Item $link -Recurse -Force
  }
}
cmd /c mklink /J "$link" "$target" | Out-Null

$pkgPath = Join-Path $profileDir 'package.json'
Copy-Item $pkgPath "$pkgPath.bak-status-dashboard" -Force
$env:STATUS_PKG_PATH = $pkgPath
$env:STATUS_VERSION = $version
node -e "const fs=require('fs'); const p=process.env.STATUS_PKG_PATH; const v=process.env.STATUS_VERSION; const raw=fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''); const pkg=JSON.parse(raw); pkg.dependencies=pkg.dependencies||{}; pkg.dependencies['dsh-status-dashboard']='file:../../plugins/dsh-status-dashboard/'+v; const bundles=(pkg.dsh&&pkg.dsh.profile&&pkg.dsh.profile.bundles)||[]; if(!bundles.includes('dsh-status-dashboard')) bundles.push('dsh-status-dashboard'); pkg.dsh=pkg.dsh||{}; pkg.dsh.profile=pkg.dsh.profile||{}; pkg.dsh.profile.bundles=bundles; fs.writeFileSync(p, JSON.stringify(pkg,null,2)+'\n');"
[Environment]::SetEnvironmentVariable('DSH_ELECTRON_PATH', $ElectronPath, 'User')

Write-Host "已安装 $version。重启 DSH 后生效。"
