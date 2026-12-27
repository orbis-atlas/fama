#requires -Version 7
<# Abre Trotaclips en este equipo (solo localhost) y renueva los datos cada 30 minutos mientras esté abierto. #>
param([int]$Puerto = 8790, [switch]$SinNavegador)
$web = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'web'))
$datos = Join-Path $web 'data/videos.json'
$tipos = @{ '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.json' = 'application/json; charset=utf-8'; '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.webmanifest' = 'application/manifest+json' }
$url = "http://localhost:$Puerto/"

$oye = [Net.HttpListener]::new(); $oye.Prefixes.Add($url)
try { $oye.Start() }
catch {
  Write-Host "El puerto $Puerto ya está en uso; puede que Trotaclips ya esté abierto: $url"
  if (-not $SinNavegador) { Start-Process $url }
  exit 1
}
Write-Host "Trotaclips está en $url  (cierra esta ventana para apagarlo)"
if (-not $SinNavegador) { Start-Process $url }

$script:tarea = $null; $script:ultimo = [datetime]::MinValue
function Edad { if (Test-Path $datos) { ([datetime]::UtcNow - (Get-Item $datos).LastWriteTimeUtc).TotalMinutes } else { 1e9 } }
function Recolectar {
  if ($script:tarea) { return }
  $script:ultimo = [datetime]::UtcNow
  $script:tarea = Start-ThreadJob { param($f) & $f } -ArgumentList (Join-Path $PSScriptRoot 'recolectar.ps1')
}
function Revisar {
  if ($script:tarea -and $script:tarea.State -notin 'Running', 'NotStarted') {
    Receive-Job $script:tarea -ErrorAction Continue 2>&1 | ForEach-Object { Write-Host "$(Get-Date -Format HH:mm)  $_" }
    Remove-Job $script:tarea; $script:tarea = $null
  }
  # Tras un intento se espera 5 minutos, para no insistir si no hay conexión.
  if ((Edad) -gt 30 -and ([datetime]::UtcNow - $script:ultimo).TotalMinutes -gt 5) { Recolectar }
}

try {
  while ($oye.IsListening) {
    $espera = $oye.GetContextAsync()
    do { Revisar } until ($espera.Wait(1000))
    $c = $espera.Result; $r = $c.Response
    try {
      $ruta = [uri]::UnescapeDataString($c.Request.Url.AbsolutePath)
      $r.Headers['Cache-Control'] = 'no-cache'; $r.Headers['X-Content-Type-Options'] = 'nosniff'
      $cuerpo = $null
      if ($ruta -eq '/api/estado') { $r.ContentType = $tipos['.json']; $cuerpo = [Text.Encoding]::UTF8.GetBytes((@{ local = $true; ocupado = [bool]$script:tarea } | ConvertTo-Json)) }
      elseif ($ruta -eq '/api/actualizar' -and $c.Request.HttpMethod -eq 'POST') {
        if ((Edad) -gt 1) { Recolectar }
        $r.ContentType = $tipos['.json']; $cuerpo = [Text.Encoding]::UTF8.GetBytes((@{ local = $true; ocupado = [bool]$script:tarea } | ConvertTo-Json))
      }
      else {
        if ($ruta -eq '/') { $ruta = '/index.html' }
        $f = [IO.Path]::GetFullPath((Join-Path $web $ruta.TrimStart('/')))
        $tipo = $tipos[[IO.Path]::GetExtension($f)]
        if ($tipo -and $f.StartsWith($web + [IO.Path]::DirectorySeparatorChar) -and [IO.File]::Exists($f)) { $r.ContentType = $tipo; $cuerpo = [IO.File]::ReadAllBytes($f) }
        else { $r.StatusCode = 404 }
      }
      if ($cuerpo) { $r.ContentLength64 = $cuerpo.Length; if ($c.Request.HttpMethod -ne 'HEAD') { $r.OutputStream.Write($cuerpo, 0, $cuerpo.Length) } }
    } catch { Write-Host "Petición fallida: $_" } finally { try { $r.Close() } catch {} }
  }
} finally { $oye.Close() }
