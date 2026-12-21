# 按固定帧率抓屏，内容没变的帧自动跳过，输出 PNG 序列 + 时间戳索引。
# 用法：pwsh -File tools/xmind/capture-frames.ps1 -Seconds 30 -Fps 8 -Out tmp/frames-xmind
param(
  [int]$Seconds = 30,
  [int]$Fps = 8,
  [string]$Out = "tmp/frames",
  [int]$Left = 0,
  [int]$Top = 0,
  [int]$Width = 0,
  [int]$Height = 0,
  [int]$ChangeThreshold = 6
)

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$Out = [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $Out))
New-Item -ItemType Directory -Force -Path $Out | Out-Null
Get-ChildItem $Out -Filter *.png | Remove-Item -Force

$screen = [System.Windows.Forms.Screen]::PrimaryScreen
if ($Width -le 0 -or $Height -le 0) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $Left = $b.X; $Top = $b.Y; $Width = $b.Width; $Height = $b.Height
}

$bitmap = New-Object System.Drawing.Bitmap $Width, $Height
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.CopyFromScreen($Left, $Top, 0, 0, $bitmap.Size)

# 用一个很小的缩略图算差异，避免整图比较太慢
$probe = New-Object System.Drawing.Bitmap 48, 27
$probeGfx = [System.Drawing.Graphics]::FromImage($probe)

function Get-ProbeBytes($src, $gfx, $w, $h) {
  $gfx.DrawImage($src, 0, 0, $w, $h)
  $rect = New-Object System.Drawing.Rectangle 0, 0, $w, $h
  $data = $probe.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $bytes = New-Object byte[] ($data.Stride * $h)
  [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)
  $probe.UnlockBits($data)
  return $bytes
}

$prev = $null
$index = [System.Collections.Generic.List[object]]::new()
$interval = [int](1000 / [Math]::Max(1, $Fps))
$sw = [System.Diagnostics.Stopwatch]::StartNew()
$saved = 0
$lastSave = -100000

while ($sw.Elapsed.TotalSeconds -lt $Seconds) {
  $graphics.CopyFromScreen($Left, $Top, 0, 0, $bitmap.Size)
  $bytes = Get-ProbeBytes $bitmap $probeGfx 48 27
  $diff = 0
  if ($null -ne $prev) {
    for ($i = 0; $i -lt $bytes.Length; $i += 3) { $diff += [Math]::Abs([int]$bytes[$i] - [int]$prev[$i]) }
    $diff = [int]($diff / ($bytes.Length / 3))
  } else { $diff = 999 }

  $tick = [int]$sw.ElapsedMilliseconds
  # 变化明显，或距上次保存超过 1.5 秒（保证有"静止"锚点），就存一帧
  if ($diff -ge $ChangeThreshold -or ($tick - $lastSave) -ge 1500) {
    $name = ("f{0:d4}.png" -f $saved)
    $bitmap.Save((Join-Path $Out $name), [System.Drawing.Imaging.ImageFormat]::Png)
    $index.Add([pscustomobject]@{ file = $name; ms = $tick; diff = $diff })
    $saved++
    $lastSave = $tick
  }
  $prev = $bytes

  $wait = $interval - ($sw.ElapsedMilliseconds % $interval)
  if ($wait -gt 0) { Start-Sleep -Milliseconds $wait }
}

$graphics.Dispose()
$bitmap.Dispose()
$index | ConvertTo-Json | Set-Content (Join-Path $Out "index.json") -Encoding utf8
Write-Output ("captured {0} frames in {1:N1}s -> {2}" -f $saved, $sw.Elapsed.TotalSeconds, $Out)
