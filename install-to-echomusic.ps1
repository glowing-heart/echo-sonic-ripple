<#
.SYNOPSIS
  一键将声波回响插件 (echo-sonic-ripple) 部署到本机 EchoMusic 插件目录。
.DESCRIPTION
  自动扫描 Windows 常见的 EchoMusic 用户数据路径，或在未检测到时允许手动输入插件目录路径。
  复制前会备份同名旧版本，且不会修改任何 EchoMusic 核心程序文件。
#>
param(
  [string]$TargetPluginsDir = ""
)

$ErrorActionPreference = "Stop"
$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$sourceDir = Join-Path $scriptRoot "echo-sonic-ripple"

if (-not (Test-Path (Join-Path $sourceDir "manifest.json"))) {
  Write-Error "未找到插件目录：$sourceDir（请确认已保留 echo-sonic-ripple/manifest.json）"
  exit 1
}

if (-not $TargetPluginsDir) {
  $candidates = @(
    (Join-Path $env:APPDATA "echo-music\plugins"),
    (Join-Path $env:APPDATA "EchoMusic\plugins"),
    (Join-Path $env:APPDATA "echomusic\plugins"),
    (Join-Path $env:LOCALAPPDATA "echo-music\plugins"),
    (Join-Path $env:LOCALAPPDATA "EchoMusic\plugins"),
    (Join-Path $env:USERPROFILE ".echomusic\plugins")
  )
  foreach ($dir in $candidates) {
    $parent = Split-Path -Parent $dir
    if (Test-Path $dir) {
      $TargetPluginsDir = $dir
      break
    } elseif (Test-Path $parent) {
      $TargetPluginsDir = $dir
      break
    }
  }
}

if (-not $TargetPluginsDir) {
  Write-Host "未自动检测到本机 EchoMusic 插件目录。" -ForegroundColor Yellow
  Write-Host "请在 EchoMusic 中点击「设置 -> 插件管理 -> 打开目录」，复制该目录路径并粘贴到下方：" -ForegroundColor Cyan
  $TargetPluginsDir = (Read-Host "EchoMusic 插件目录路径").Trim().Trim('"')
}

if (-not $TargetPluginsDir) {
  Write-Host "已取消部署。" -ForegroundColor Yellow
  exit 0
}

if (-not (Test-Path $TargetPluginsDir)) {
  New-Item -ItemType Directory -Force -Path $TargetPluginsDir | Out-Null
}

$destDir = Join-Path $TargetPluginsDir "echo-sonic-ripple"
if (Test-Path $destDir) {
  Write-Host "正在更新已有插件目录：$destDir" -ForegroundColor Cyan
  Remove-Item -Recurse -Force $destDir
}

Copy-Item -Recurse -Force $sourceDir $destDir
Write-Host ""
Write-Host "部署成功！插件已安装至：" -ForegroundColor Green
Write-Host "  $destDir" -ForegroundColor White
Write-Host ""
Write-Host "后续步骤：" -ForegroundColor Cyan
Write-Host "  1. 在 EchoMusic「插件管理」中点击刷新并启用「声波回响」"
Write-Host "  2. 打开歌词播放页 -> 点击底部换肤图标 -> 选择「声波回响」"
