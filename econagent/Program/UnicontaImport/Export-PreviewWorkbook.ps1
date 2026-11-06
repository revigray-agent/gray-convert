param(
  [Parameter(Mandatory=$true)][string]$JsonPath,
  [Parameter(Mandatory=$true)][string]$OutputPath
)
$ErrorActionPreference = 'Stop'

function Safe-Text([object]$v) {
  if ($null -eq $v) { return '' }
  return [string]$v
}

$data = Get-Content -LiteralPath $JsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
$excel = $null
$wb = $null
try {
  $excel = New-Object -ComObject Excel.Application
  $excel.Visible = $false
  $excel.DisplayAlerts = $false
  $wb = $excel.Workbooks.Add()

  $sheetCount = @($data.sheets).Count
  $hasDropdowns = @($data.sheets | Where-Object { $_.dropdowns -and @($_.dropdowns).Count -gt 0 }).Count -gt 0
  $totalSheets = $sheetCount + $(if ($hasDropdowns) { 1 } else { 0 })
  if ($sheetCount -lt 1) { throw 'Workbook-specifikationen indeholder ingen faner.' }

  while ($wb.Worksheets.Count -lt $totalSheets) { [void]$wb.Worksheets.Add() }
  while ($wb.Worksheets.Count -gt $totalSheets) { $wb.Worksheets.Item($wb.Worksheets.Count).Delete() }

  $listWs = $null
  $listCol = 1
  if ($hasDropdowns) {
    $listWs = $wb.Worksheets.Item($totalSheets)
    $listWs.Name = 'EconAgent Lister'
  }

  for ($s = 0; $s -lt $sheetCount; $s++) {
    $spec = $data.sheets[$s]
    $ws = $wb.Worksheets.Item($s + 1)
    $name = Safe-Text $spec.name
    if ([string]::IsNullOrWhiteSpace($name)) { $name = "Ark$($s + 1)" }
    if ($name.Length -gt 31) { $name = $name.Substring(0,31) }
    $ws.Name = $name

    $headers = @($spec.headers)
    $rows = @($spec.rows)
    $cCount = $headers.Count
    $rCount = $rows.Count + 1
    if ($cCount -eq 0) { continue }

    $arr = New-Object 'object[,]' $rCount, $cCount
    for ($c = 0; $c -lt $cCount; $c++) {
      $arr[0,$c] = Safe-Text $headers[$c]
    }
    for ($r = 0; $r -lt $rows.Count; $r++) {
      $vals = @($rows[$r])
      for ($c = 0; $c -lt $cCount; $c++) {
        $v = if ($c -lt $vals.Count) { $vals[$c] } else { '' }
        if ($null -eq $v) { $v = '' }
        $arr[($r + 1),$c] = $v
      }
    }

    $range = $ws.Range($ws.Cells.Item(1,1), $ws.Cells.Item($rCount,$cCount))
    $range.NumberFormat = '@'
    $range.Value2 = $arr

    if ($spec.numericColumns) {
      foreach ($numericHeader in @($spec.numericColumns)) {
        $numericCol = 0
        for ($hc = 0; $hc -lt $headers.Count; $hc++) {
          if ((Safe-Text $headers[$hc]) -eq (Safe-Text $numericHeader)) { $numericCol = $hc + 1; break }
        }
        if ($numericCol -gt 0 -and $rCount -gt 1) {
          $nr = $ws.Range($ws.Cells.Item(2,$numericCol), $ws.Cells.Item($rCount,$numericCol))
          $nr.NumberFormat = '0'
          for ($rr = 2; $rr -le $rCount; $rr++) {
            $cell = $ws.Cells.Item($rr,$numericCol)
            $raw = Safe-Text $cell.Value2
            $n = 0.0
            if ([double]::TryParse($raw, [Globalization.NumberStyles]::Integer, [Globalization.CultureInfo]::InvariantCulture, [ref]$n)) {
              $cell.Value2 = $n
            }
          }
        }
      }
    }

    $header = $ws.Range($ws.Cells.Item(1,1), $ws.Cells.Item(1,$cCount))
    $header.Font.Bold = $true
    $header.Font.Color = 16777215
    $header.Interior.Color = 5855577
    $header.HorizontalAlignment = -4108
    try { $header.AutoFilter() | Out-Null } catch {}

    $used = $ws.UsedRange
    $used.Font.Name = 'Aptos'
    $used.Font.Size = 10
    $used.VerticalAlignment = -4160
    $used.WrapText = $false
    [void]$used.EntireColumn.AutoFit()

    for ($c = 1; $c -le $cCount; $c++) {
      $h = Safe-Text $headers[$c - 1]
      if ($rCount -gt 1 -and $h -match 'Status|Handling|NavnMatcher|Klar') {
        $ws.Range($ws.Cells.Item(2,$c), $ws.Cells.Item($rCount,$c)).Interior.Color = 13434879
      }
    }

    if ($spec.dropdowns -and $listWs -ne $null) {
      foreach ($dd in @($spec.dropdowns)) {
        $targetHeader = Safe-Text $dd.columnHeader
        $targetCol = 0
        for ($hc = 0; $hc -lt $headers.Count; $hc++) { if ((Safe-Text $headers[$hc]) -eq $targetHeader) { $targetCol = $hc + 1; break } }
        $vals = @($dd.values | Where-Object { -not [string]::IsNullOrWhiteSpace((Safe-Text $_)) })
        if ($targetCol -gt 0 -and $vals.Count -gt 0) {
          $listWs.Cells.Item(1,$listCol).Value2 = "$name - $targetHeader"
          for ($vi=0; $vi -lt $vals.Count; $vi++) { $listWs.Cells.Item($vi+2,$listCol).Value2 = Safe-Text $vals[$vi] }
          $letter = $listWs.Cells.Item(1,$listCol).Address($false,$false) -replace '\d',''
          $formula = "='EconAgent Lister'!" + '$' + $letter + '$2:$' + $letter + '$' + (1 + $vals.Count)
          if ($rCount -gt 1) {
            $vr = $ws.Range($ws.Cells.Item(2,$targetCol),$ws.Cells.Item($rCount,$targetCol))
            try { $vr.Validation.Delete() } catch {}
            $vr.Validation.Add(3,1,1,$formula) | Out-Null
            $vr.Validation.IgnoreBlank = $true
            $vr.Validation.InCellDropdown = $true
            $vr.Interior.Color = 10092543
          }
          $listCol++
        }
      }
    }

    $ws.Activate() | Out-Null
    try {
      $excel.ActiveWindow.SplitRow = 1
      $excel.ActiveWindow.FreezePanes = $true
    } catch {}
  }

  if ($listWs -ne $null) { $listWs.Visible = 0 }
  $wb.Worksheets.Item(1).Activate() | Out-Null
  $dir = Split-Path -Parent $OutputPath
  if (!(Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  if (Test-Path -LiteralPath $OutputPath) { Remove-Item -LiteralPath $OutputPath -Force }

  $wb.SaveAs($OutputPath, 51)
  $wb.Close($true)
  $wb = $null
  $excel.Quit()
  $excel = $null

  if (!(Test-Path -LiteralPath $OutputPath)) { throw "Excel-filen blev ikke oprettet: $OutputPath" }
  $item = Get-Item -LiteralPath $OutputPath
  if ($item.Length -lt 1000) { throw "Excel-filen ser ugyldig ud (kun $($item.Length) bytes)." }
  Write-Output $OutputPath
}
finally {
  if ($wb -ne $null) { try { $wb.Close($false) } catch {} }
  if ($excel -ne $null) { try { $excel.Quit() } catch {} }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
