param(
  [Parameter(Mandatory=$true)][string]$TemplatePath
)
$ErrorActionPreference='Stop'
if (!(Test-Path -LiteralPath $TemplatePath)) { throw "Template findes ikke: $TemplatePath" }
$excel=$null; $wb=$null
try {
  $excel=New-Object -ComObject Excel.Application
  $excel.Visible=$false; $excel.DisplayAlerts=$false
  $wb=$excel.Workbooks.Open($TemplatePath,$null,$true)
  $ws=$wb.Worksheets.Item(1)
  $used=$ws.UsedRange
  $maxRows=[Math]::Min([int]$used.Rows.Count,25)
  $maxCols=[Math]::Min([int]$used.Columns.Count,50)
  $headerRow=0
  for($r=1;$r -le $maxRows;$r++){
    $vals=@()
    for($c=1;$c -le $maxCols;$c++){ $vals += ([string]$ws.Cells.Item($r,$c).Text).Trim() }
    $norm=@($vals | ForEach-Object { ($_ -replace '[\.\s_\-/()]','').ToLowerInvariant() })
    $hasKonto=($norm -contains 'konto') -or ($norm -contains 'kontonr') -or ($norm -contains 'kontonummer')
    $hasNavn=($norm -contains 'kontonavn') -or ($norm -contains 'navn')
    if($hasKonto -and $hasNavn){ $headerRow=$r; break }
  }
  if($headerRow -eq 0){ throw 'Kunne ikke finde header-række med Konto/Kontonavn i Kontoplan_TilImport.' }
  $headers=@()
  $lastNonBlank=0
  for($c=1;$c -le $maxCols;$c++){
    $h=([string]$ws.Cells.Item($headerRow,$c).Text).Trim()
    if($h){ $lastNonBlank=$c }
    $headers += $h
  }
  if($lastNonBlank -lt 1){ throw 'Template-headeren er tom.' }
  $headers=@($headers[0..($lastNonBlank-1)])
  [pscustomobject]@{headerRow=$headerRow;headers=$headers} | ConvertTo-Json -Depth 4 -Compress
} finally {
  if($wb){try{$wb.Close($false)}catch{}}
  if($excel){try{$excel.Quit()}catch{}}
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}
