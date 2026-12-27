<# Trotaclips: listas de YouTube con su API oficial (PowerShell 7). Necesita la variable de entorno YOUTUBE_API_KEY; sin ella no hace nada.
   Escribe web/data/populares.json en cada lectura, sin conservar datos antiguos ni calcular métricas propias:
   las normas de la API no lo permiten. Se respeta el orden que da YouTube. #>
param(
  [string]$Salida = (Join-Path $PSScriptRoot 'web/data/populares.json'),
  [string]$Base = 'https://www.googleapis.com/youtube/v3'
)
$ErrorActionPreference = 'Stop'
$ahora = [DateTimeOffset]::UtcNow
$clave = "$env:YOUTUBE_API_KEY".Trim()
if (-not $clave) { Remove-Item $Salida -ErrorAction Ignore; 'Sin YOUTUBE_API_KEY: la sección Populares queda oculta.'; return }

$paises = 'AR BR CL CO MX PE US CA ES FR DE IT GB NG ZA EG KE IN JP KR ID PH TR AU NZ'.Split(' ')
$cab = @{ 'X-Goog-Api-Key' = $clave }          # en la cabecera, para que la clave no salga en direcciones ni errores
$partes = 'part=snippet,statistics,contentDetails,status,player&maxHeight=800&maxWidth=800&fields=items(id,snippet(title,channelTitle,channelId,publishedAt,defaultAudioLanguage,defaultLanguage),statistics/viewCount,contentDetails/contentRating,status/embeddable,player(embedWidth,embedHeight))'

function Pedir($ruta) { Invoke-RestMethod "$Base/$ruta" -Headers $cab -TimeoutSec 12 }
function Motivo($e) { try { ($e.ErrorDetails.Message | ConvertFrom-Json).error.message } catch { $e.Exception.Message } }

# Los identificadores de YouTube distinguen mayúsculas; los diccionarios normales de PowerShell, no.
$videos = [Collections.Generic.Dictionary[string,object]]::new(); $listas = [ordered]@{}; $fallos = @()
function Anotar($nombre, $items) {
  $ids = foreach ($i in $items) {
    if (-not $i.id -or $i.status.embeddable -eq $false -or $i.contentDetails.contentRating.ytRating) { continue }
    $videos[$i.id] = [ordered]@{ titulo = $i.snippet.title; canal = $i.snippet.channelTitle; cid = $i.snippet.channelId
      t = ([DateTimeOffset]$i.snippet.publishedAt).ToUnixTimeSeconds(); n = $i.statistics.viewCount ? [long]$i.statistics.viewCount : $null
      corto = [int]$i.player.embedHeight -gt [int]$i.player.embedWidth }
    $i.id
  }
  if ($ids) { $listas[$nombre] = @($ids) }
}

# YouTube apenas aplica el idioma pedido: se comprueba el que declara el vídeo y, si falta, el del título.
function EsEspanol($i) {
  $l = $i.snippet.defaultAudioLanguage ? $i.snippet.defaultAudioLanguage : $i.snippet.defaultLanguage
  if ($l -and $l -notmatch '^(und|zxx)') { return $l -match '^es\b' }
  $i.snippet.title -match '[ñ¿¡]' -or [regex]::Matches($i.snippet.title, '(?i)(?<!\p{L})(el|los|las|una|del|con|por|para|que|qué|cómo|mi|su|más|pero|cuando|esta|este|y)(?!\p{L})').Count -ge 2 -and $i.snippet.title -notmatch '(?i)(?<!\p{L})(the|and|não|uma|com|você|meu|minha|em)(?!\p{L})'
}

# Lo más visto de lo publicado en 48 h. Buscar es lo que más cuota gasta: solo dos búsquedas por lectura.
$desde = $ahora.AddHours(-48).ToString('yyyy-MM-ddTHH:mm:ssZ')
foreach ($b in @('mundo', ''), @('espanol', "&relevanceLanguage=es&q=$([uri]::EscapeDataString('que|para|cómo|mi|los|una|español'))")) {
  try {
    $ids = @((Pedir "search?part=id&type=video&order=viewCount&maxResults=50&safeSearch=strict&videoEmbeddable=true&publishedAfter=$desde$($b[1])").items.id.videoId | Where-Object { $_ })
    if (-not $ids) { continue }
    $por = [Collections.Generic.Dictionary[string,object]]::new(); foreach ($i in (Pedir "videos?$partes&id=$($ids -join ',')").items) { $por[$i.id] = $i }
    Anotar $b[0] @($ids | Where-Object { $por.ContainsKey($_) } | ForEach-Object { $por[$_] } | Where-Object { $b[0] -ne 'espanol' -or (EsEspanol $_) })
  } catch { $fallos += "$($b[0]): $(Motivo $_)" }
}
# Lista oficial de cada país. Desde julio de 2025 solo reúne música, cine y videojuegos.
foreach ($p in $paises) {
  if (-not $listas.Count -and $fallos.Count -ge 4) { break }   # clave mala o YouTube caído: no insistir
  try { Anotar $p (Pedir "videos?$partes&chart=mostPopular&maxResults=50&regionCode=$p").items } catch { $fallos += "${p}: $(Motivo $_)" }
}

foreach ($f in $fallos | Select-Object -First 4) { Write-Warning $f }
if (-not $listas.Count) {
  # Si YouTube falla, vale la lectura anterior mientras sea de hoy.
  if (Test-Path $Salida) { try { if ((Get-Content $Salida -Raw | ConvertFrom-Json -AsHashtable).generado -lt $ahora.AddHours(-24).ToUnixTimeSeconds()) { Remove-Item $Salida } } catch { Remove-Item $Salida } }
  if ($env:GITHUB_ACTIONS) { "::warning::YouTube no ha dado ninguna lista: $($fallos[0])" }
  return
}
$null = New-Item -ItemType Directory -Force (Split-Path $Salida)
[IO.File]::WriteAllText("$Salida.tmp", ([ordered]@{ generado = $ahora.ToUnixTimeSeconds(); listas = $listas; videos = $videos } | ConvertTo-Json -Depth 5 -Compress))
Move-Item "$Salida.tmp" $Salida -Force
"$($listas.Count) listas, $($videos.Count) vídeos, $($fallos.Count) fallos"
