param(
  [Parameter(Mandatory=$true)][string]$SourcePath,
  [Parameter(Mandatory=$true)][string]$OutputPath,
  [Parameter(Mandatory=$true)][string]$OperationsPath
)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
$request=Get-Content -LiteralPath $OperationsPath -Raw -Encoding UTF8 | ConvertFrom-Json
$excel=$null; $wb=$null; $ws=$null; $saved=$false
try {
  # A saved but open workbook must not be silently replaced beneath Excel.
  $probe=[IO.File]::Open($SourcePath,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
  $probe.Close()
  Copy-Item -LiteralPath $SourcePath -Destination $OutputPath -ErrorAction Stop
  $excel=New-Object -ComObject Excel.Application
  $excel.Visible=$false; $excel.DisplayAlerts=$false
  $wb=$excel.Workbooks.Open($OutputPath,0,$false)
  if($wb.ReadOnly){throw 'MappingKilde er skrivebeskyttet. Ingen mapping er gemt.'}
  foreach($op in $request.operations){
    $ws=$null
    foreach($sheet in $wb.Worksheets){if($sheet.Name -ceq $op.sheet){$ws=$sheet;break}}
    if($null -eq $ws){$ws=$wb.Worksheets.Add([System.Reflection.Missing]::Value,$wb.Worksheets.Item($wb.Worksheets.Count));$ws.Name=[string]$op.sheet}
    $headers=New-Object 'System.Collections.Generic.Dictionary[string,int]' ([StringComparer]::Ordinal); $lastCol=0
    for($c=1;$c -le $ws.UsedRange.Columns.Count;$c++){
      $h=[string]$ws.Cells.Item(1,$c).Value2
      if(-not [string]::IsNullOrWhiteSpace($h)){if($headers.ContainsKey($h)){throw "Dubleret kolonne $h"};$headers[$h]=$c;$lastCol=$c}
    }
    foreach($h in $request.schema.($op.sheet)){
      if(-not $headers.ContainsKey([string]$h)){$lastCol++;$headers[[string]$h]=$lastCol;$ws.Cells.Item(1,$lastCol).Value2=[string]$h}
    }
    $keyCol=$headers[[string]$op.keyColumn]
    if(-not $keyCol){throw "Nøglekolonnen $($op.keyColumn) mangler"}
    $lastRow=1; $rowByKey=New-Object 'System.Collections.Generic.Dictionary[string,int]' ([StringComparer]::Ordinal)
    for($r=2;$r -le $ws.UsedRange.Rows.Count;$r++){
      $key=([string]$ws.Cells.Item($r,$keyCol).Value2).Trim()
      if($key){if($rowByKey.ContainsKey($key)){throw "Dubleret nøgle $key"};$rowByKey[$key]=$r;$lastRow=$r}
    }
    foreach($row in $op.rows){
      $key=([string]$row.($op.keyColumn)).Trim();if(-not $key){continue}
      if($rowByKey.ContainsKey($key)){$r=$rowByKey[$key]}else{$lastRow++;$r=$lastRow;$rowByKey[$key]=$r}
      foreach($prop in $row.PSObject.Properties){
        $c=$headers[$prop.Name];if(-not $c){throw "Kolonnen $($prop.Name) mangler"}
        $old=([string]$ws.Cells.Item($r,$c).Value2).Trim()
        if($op.mode -ceq 'manual' -or [string]::IsNullOrWhiteSpace($old)){
          $ws.Cells.Item($r,$c).NumberFormat='@'
          $ws.Cells.Item($r,$c).Value2=[string]$prop.Value
        }
      }
    }
    $used=$ws.UsedRange
    $used.WrapText=$false
    $used.Font.Name='Arial';$used.Font.Size=10
    $ws.Rows.Item(1).Font.Bold=$true
    $used.Columns.AutoFit() | Out-Null
    # Widths follow content. No truncation cap and no wrapping.
  }
  $wb.Save();$saved=$true
} finally {
  if($wb){$wb.Close($false)}
  if($excel){$excel.Quit()}
  foreach($o in @($ws,$wb,$excel)){if($o){try{[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($o)}catch{}}}
  [GC]::Collect();[GC]::WaitForPendingFinalizers()
  if(-not $saved -and (Test-Path -LiteralPath $OutputPath)){Remove-Item -LiteralPath $OutputPath -Force}
}
