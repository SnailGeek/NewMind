# 把帧序列拼成对比用的联系表（每张 4x3 格），便于快速浏览拖拽过程。
# 用法：pwsh -File tools/xmind/montage.ps1 -In tmp/frames-xmind -Out tmp/montage -Cols 4 -Rows 3 -Scale 0.35
param(
  [Parameter(Mandatory = $true)][string]$In,
  [string]$Out = "tmp/montage",
  [int]$Cols = 4,
  [int]$Rows = 3,
  [double]$Scale = 0.35,
  [string]$Filter = "*.png"
)

Add-Type -AssemblyName System.Drawing

$In = [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $In))
$Out = [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $Out))
New-Item -ItemType Directory -Force -Path $Out | Out-Null

$files = Get-ChildItem $In -Filter $Filter | Where-Object { $_.Name -match '^f\d+\.png$' } | Sort-Object Name
if ($files.Count -eq 0) { throw "没有帧文件：$In" }

$indexPath = Join-Path $In "index.json"
$times = @{}
if (Test-Path $indexPath) {
  foreach ($row in (Get-Content $indexPath -Raw | ConvertFrom-Json)) { $times[$row.file] = $row.ms }
}

$sample = [System.Drawing.Image]::FromFile($files[0].FullName)
$cellW = [int]($sample.Width * $Scale)
$cellH = [int]($sample.Height * $Scale)
$sample.Dispose()

$perSheet = $Cols * $Rows
$sheet = 0
for ($i = 0; $i -lt $files.Count; $i += $perSheet) {
  $canvas = New-Object System.Drawing.Bitmap ($cellW * $Cols), ($cellH * $Rows)
  $gfx = [System.Drawing.Graphics]::FromImage($canvas)
  $gfx.Clear([System.Drawing.Color]::FromArgb(20, 20, 24))
  $font = New-Object System.Drawing.Font("Consolas", 9)
  $brush = [System.Drawing.Brushes]::White

  for ($j = 0; $j -lt $perSheet -and ($i + $j) -lt $files.Count; $j++) {
    $file = $files[$i + $j]
    $img = [System.Drawing.Image]::FromFile($file.FullName)
    $x = ($j % $Cols) * $cellW
    $y = [Math]::Floor($j / $Cols) * $cellH
    $gfx.DrawImage($img, $x, $y, $cellW, $cellH)
    $img.Dispose()
    $ms = if ($times.ContainsKey($file.Name)) { $times[$file.Name] } else { 0 }
    $gfx.DrawString(("{0} {1}ms" -f $file.Name, $ms), $font, $brush, $x + 4, $y + 4)
  }

  $target = Join-Path $Out ("sheet-{0:d2}.png" -f $sheet)
  $canvas.Save($target, [System.Drawing.Imaging.ImageFormat]::Png)
  $gfx.Dispose(); $canvas.Dispose()
  $sheet++
}
Write-Output ("wrote {0} contact sheets to {1}" -f $sheet, $Out)
