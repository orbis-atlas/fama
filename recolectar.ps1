#requires -Version 7
<# Trotaclips: reúne vídeos virales de YouTube (RSS público) y Bluesky (API pública). No usa claves.
   Escribe web/data/videos.json. Conserva 7 días de noticias y 30 del resto. #>
param(
  [string]$Salida = (Join-Path $PSScriptRoot 'web/data/videos.json'),
  [string]$Anterior = $Salida
)
$ErrorActionPreference = 'Stop'
$ahora = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
function Limite($seccion) { $ahora - ($seccion -eq 'noticias' ? 7 : 30) * 86400 }
$canales = Get-Content (Join-Path $PSScriptRoot 'canales.json') -Raw | ConvertFrom-Json

# ── Lo que ya teníamos: sirve para medir el crecimiento real entre dos lecturas ──
$previos = @{}
if (Test-Path $Anterior) {
  try { foreach ($v in (Get-Content $Anterior -Raw | ConvertFrom-Json).videos) {
    if (-not $v.sec) { $v | Add-Member sec 'noticias' -Force }
    if ($v.t -gt (Limite $v.sec)) { $previos[$v.id] = $v }
  } }
  catch { Write-Warning "No se pudo leer el archivo anterior: $_" }
}

# ── YouTube ──
$yt = $canales | ForEach-Object -ThrottleLimit 12 -Parallel {
  $c = $_
  foreach ($intento in 1..3) {
    try {
      [xml]$x = (Invoke-WebRequest "https://www.youtube.com/feeds/videos.xml?channel_id=$($c.id)" -TimeoutSec 12).Content
      $vs = foreach ($e in @($x.feed.entry)) {
        if (-not $e.videoId) { continue }
        [pscustomobject]@{
          id = "yt:$($e.videoId)"; red = 'youtube'; sec = $c.seccion; tipo = $c.tipo; es = ($c.idioma -eq 'es'); titulo = [string]$e.title; canal = $c.nombre; cid = $c.id; pais = $c.pais
          t = [DateTimeOffset]::Parse($e.published, [cultureinfo]::InvariantCulture).ToUnixTimeSeconds()
          n = [long]$e.group.community.statistics.views
          corto = [string]$e.link.href -like '*/shorts/*'
          img = "https://i.ytimg.com/vi/$($e.videoId)/hqdefault.jpg"; url = [string]$e.link.href
        }
      }
      return [pscustomobject]@{ canal = $c.nombre; ok = $true; videos = @($vs) }
    } catch { $fallo = $_.Exception.Message; Start-Sleep -Milliseconds (400 * $intento) }
  }
  [pscustomobject]@{ canal = $c.nombre; ok = $false; error = $fallo; videos = @() }
}

# ── Bluesky: publicaciones más destacadas de 3 días que llevan vídeo ──
$consultas = 'noticias', 'última hora', 'gobierno', 'protesta', 'mundo', 'breaking', 'news', 'world', 'protest', 'war', 'president', 'police', 'storm', 'climate', 'election', 'science' | ForEach-Object { "noticias|$_" }
# En humor, curiosidades o hazañas la búsqueda por palabras trae demasiado ruido: ahí solo se usan canales.
$consultas += 'animals', 'cat', 'dog', 'gato', 'perro', 'wildlife' | ForEach-Object { "animales|$_" }
$bs = $consultas | ForEach-Object -ThrottleLimit 4 -Parallel {
  $sec, $q = $_ -split '\|'
  $desde = [DateTimeOffset]::UtcNow.AddDays($sec -eq 'noticias' ? -3 : -7).ToString('yyyy-MM-ddTHH:mm:ssZ')
  try {
    $r = Invoke-RestMethod "https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?sort=top&limit=100&since=$desde&q=$([uri]::EscapeDataString($q))" -TimeoutSec 15
    $vs = foreach ($p in $r.posts) {
      if ($p.embed.'$type' -ne 'app.bsky.embed.video#view') { continue }
      # Fuera lo etiquetado como sensible y los autores que piden no mostrarse sin sesión.
      $marcas = @($p.labels.val) + @($p.author.labels.val) + @($p.record.labels.values.val) | Where-Object { $_ }
      if ($marcas -match 'porn|sexual|nudity|graphic|gore|no-unauthenticated|spam|^!') { continue }
      $txt = ([string]$p.record.text -replace '\s+', ' ').Trim()
      if (-not $txt -or $txt -match '\b(nsfw|porn\w*|onlyfans|18\+)\b') { continue }
      $rkey = ($p.uri -split '/')[-1]
      [pscustomobject]@{
        id = "bs:$($p.author.did)/$rkey"; red = 'bluesky'; sec = $sec; es = $false; titulo = $txt
        canal = $p.author.displayName ? $p.author.displayName : $p.author.handle; cid = $p.author.did; pais = ''
        t = ([DateTimeOffset]$p.indexedAt).ToUnixTimeSeconds()
        n = [long]$p.likeCount + [long]$p.repostCount + [long]$p.quoteCount
        corto = [bool]($p.embed.aspectRatio -and $p.embed.aspectRatio.height -gt $p.embed.aspectRatio.width)
        hls = [string]$p.embed.playlist; img = [string]$p.embed.thumbnail; url = "https://bsky.app/profile/$($p.author.did)/post/$rkey"
      }
    }
    [pscustomobject]@{ canal = "Bluesky: $q"; ok = $true; videos = @($vs) }
  } catch { [pscustomobject]@{ canal = "Bluesky: $q"; ok = $false; error = $_.Exception.Message; videos = @() } }
}

$fallos = @(@($yt) + @($bs) | Where-Object { -not $_.ok })
foreach ($f in $fallos) { Write-Warning "$($f.canal): $($f.error)" }

# ── Unir lecturas y calcular ritmo (por hora) ──
$todos = @{}
foreach ($v in @($yt.videos) + @($bs.videos)) {
  if (-not $v -or $v.t -lt (Limite $v.sec) -or $todos.ContainsKey($v.id)) { continue }
  $edad = [Math]::Max(1, ($ahora - $v.t) / 3600)
  $ritmo = $v.n / $edad
  $base = $v.n; $medido = $ahora
  $p = $previos[$v.id]
  if ($p) {
    $dt = ($ahora - $p.m) / 3600
    if ($dt -ge 0.3) { $ritmo = [Math]::Max(0, ($v.n - $p.nb) / $dt) }
    else { $ritmo = $p.ritmo; $base = $p.nb; $medido = $p.m }
  }
  $v | Add-Member ritmo ([Math]::Round($ritmo, 1))
  # Lectura de referencia: solo se renueva pasado un rato, para que la diferencia signifique algo.
  $v | Add-Member m $medido
  $v | Add-Member nb $base
  $todos[$v.id] = $v
}
if ($todos.Count -eq 0) { throw 'Ninguna fuente ha respondido. Se conservan los datos anteriores.' }
foreach ($id in $previos.Keys) { if (-not $todos.ContainsKey($id)) { $todos[$id] = $previos[$id] } }
$videos = @($todos.Values)

# ── Comparar cada vídeo con lo normal de su canal ──
function Mediana($xs) { $o = @($xs | Sort-Object); if ($o.Count) { $o[[int][Math]::Floor($o.Count / 2)] } else { 0 } }
$normal = @{}
foreach ($g in $videos | Where-Object red -EQ 'youtube' | Group-Object cid) { if ($g.Count -ge 6) { $normal[$g.Name] = Mediana $g.Group.n } }

$temas = [ordered]@{
  conflicto = '\b(guerra|misil\w*|ataque\w*|bombarde\w*|ej[eé]rcito|militar\w*|drones?|tropas|alto el fuego|tregua|war|missiles?|strikes?|attack\w*|bomb\w*|army|military|troops|ceasefire|guerre|attaques?|frappes?|krieg|angriff\w*|guerra|ataques|gaza|hamas|hezbollah|hezbol[aá]|ukrain\w*|ucrania\w*|nato|otan|nuclear|navy|warships?|airstrikes?|invasi[oó]n|soldad\w+|soldiers?|terror\w*)\b|युद्ध|हमला|攻撃|ミサイル|戦争|미사일|전쟁|군사|미군|حرب|غارات|قصف|هجوم|الجيش'
  politica  = '\b(president\w*|gobierno|elecci\w+|congreso|senado|senador\w*|ministr\w+|diputad\w+|trump|putin|kast|boric|milei|petro|maduro|government|election\w*|parliament|minister|congress|senate|white house|gouvernement|ministre|élection\w*|governo|elei[cç]\w+|regierung|wahl\w*|bundestag|kremlin|protest\w*|r[eé]gimen|regime|oposici[oó]n|canciller|alcalde\w*|ministerio|embajador\w*|ambassador|diplom\w+|sanction\w*|sancion\w*|prime minister|PM|modi|bjp|starmer|macron|merz|lula|bolsonaro|petro|netanyahu|zelensk\w+|xi jinping|hasina)\b|मोदी|योगी|सरकार|चुनाव|首相|大統領|国会|대통령|국회|رئيس|حكومة'
  economia  = '\b(econom[ií]a|inflaci[oó]n|d[oó]lar|bolsa|arancel\w*|petr[oó]leo|empleo|precios?|econom\w+|inflation|tariffs?|oil|stocks?|markets?|prices?|jobs|économie|wirtschaft\w*|trade)\b'
  desastre  = '\b(terremoto|sismo|temblor|incendio\w*|inundaci\w+|hurac[aá]n|tormenta\w*|volc[aá]n|tsunami|temporal|accidente|earthquake|quake|wildfires?|fire|floods?|flooding|hurricane|storms?|volcano|crash|cyclone|typhoon|landslide|blizzard|snow|nieve|lluvias?|calor|heatwave|rains?|weather|incêndio|explosi[oó]n|explosion|blast|el ni[nñ]o|séisme|inondations?|incendie|erdbeben|alluvion\w*|chuvas?)\b|भूकंप|地震|津波|台風|火災|大雪|지진|زلزال'
  ciencia   = '\b(ciencia|cient[ií]fic\w+|espacio|nasa|inteligencia artificial|tecnolog[ií]a|vacuna\w*|salud|virus|science|scientists?|space|spacex|artificial intelligence|AI|IA|technology|tech|robots?|vaccine\w*|health|disease|santé|gesundheit)\b'
  sucesos   = '\b(polic[ií]a\w*|detenid\w+|detuvo|asesin\w+|homicidio\w*|crimen|robo|asalto|tiroteo|muert[oe]s?|muri[oó]|falleci\w+|v[ií]ctimas?|juez\w*|juicio|tribunal|c[aá]rcel|fiscal\w*|narco\w*|secuestr\w+|police|arrest\w*|murder\w*|kill\w*|shooting|shot|dead|dies|died|death|court|judge|trial|prison|jail|suspect\w*|charged|crime|meurtre|mort[es]?|tribunal|polizei|mortos?|pol[ií]cia|preso|morto)\b|पुलिस|हत्या|警察|逮捕|死亡|경찰|مقتل|الشرطة'
  deporte   = '\b(f[uú]tbol|gol|goles|partido|mundial|liga|messi|campe[oó]n\w*|football|soccer|nba|nfl|goal|match|champion\w*|olympic\w*|cricket|tennis|tenis|futebol|sport|kohli|boxing|f1|baloncesto|madrid cf|barcelona)\b|क्रिकेट|サッカー|野球|축구'
}
foreach ($v in $videos) {
  $mult = $null
  if ($normal[$v.cid] -gt 0) { $mult = [Math]::Round($v.n / $normal[$v.cid], 1) }
  $tema = 'otros'
  foreach ($k in $temas.Keys) { if ($v.titulo -match $temas[$k]) { $tema = $k; break } }
  # Informativos completos y directos suman visitas a diario: no son un vídeo que se hace viral.
  $rutina = $v.red -eq 'youtube' -and $v.titulo -match 'full (episode|broadcast|show)|\d\d:\d\d uhr|nightly news|good morning america|newsroom|newshour|\b(live|directo|ao vivo|en vivo|livestream|liveblog|noticiero|emisi[oó]n|jornal|headlines|bulletin|resumen|programa completo|diretta|en direct)\b|ライブ|LIVE|नॉनस्टॉप|बुलेटिन|مباشر|نشرة|뉴스특보'
  if ($v.sec -ne 'noticias') { $rutina = $false }
  $acot = [Math]::Min(20, [Math]::Max(0.1, ($mult ?? 1)))
  $dias = ($ahora - $v.t) / 86400
  $v | Add-Member mult $mult -Force
  $v | Add-Member tema $tema -Force
  $v | Add-Member rut ([bool]$rutina) -Force
  $v | Add-Member bruto ([Math]::Log10($v.ritmo + 10) + 0.7 * [Math]::Log10($acot) - ($v.sec -eq 'noticias' ? 0.15 : 0.04) * $dias - ($rutina ? 1 : 0)) -Force
}
# Visitas e interacciones no son comparables: cada red se puntúa por su propio orden (0 a 1).
# Las búsquedas de animales de Bluesky arrastran política: esas publicaciones se descartan.
$videos = @($videos | Where-Object { $_.sec -eq 'noticias' -or $_.red -ne 'bluesky' -or $_.tema -notin 'politica', 'conflicto', 'sucesos' })
foreach ($g in $videos | Group-Object red, sec) {
  $i = 0; foreach ($v in $g.Group | Sort-Object bruto) { $i++; $v | Add-Member p ([Math]::Round($i / $g.Count, 4)) -Force }
}

# ── Lo que se repite: palabras presentes en varios canales distintos en 48 h ──
$vacias = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$null = 'de la el los las del que por para con una uno unos unas este esta estos estas ese esa como más mas sin sobre tras entre desde hasta pero sus fue son está están era han hay ser muy qué quién quien cómo cuándo dónde donde cuando porque todo todos toda todas nos les también contra ante durante según así dos tres años año día días hoy ayer noticias noticia vivo directo última hora completo programa edición video vídeo videos vídeos nuevo nueva nuevos tiene tienen hace horas momento shorts viral news live breaking full the and for with from that this these those was were are has have had will would can could after before over under into about what why how who when where which while more most his her their its our your you they she him them not but all out off than then just now new one two first last says say said year years day days today watch latest update world report video people man woman amid against back down here there get gets make made top still may must inside between during being been some also only other les des une est dans pour avec sur par qui que pas plus sont aux ses ces cette leur mais und der die das den dem des ein eine ist nicht mit von für auf dem zum zur sich auch wie bei nach aus wird werden não uma com dos das nos nas pelo pela mais sobre diz após são foi ter seu sua che non per una con del della dei delle sono nel alla gli morning tonight night week december diciembre enero january dec 2025 2026 2027 cnn bbc cbs nbc abc fox ndtv wion dw rcn noticiero journal interview entrevista christmas navidad navideño navideña dice va vez parte caso país países personas gente vida casa tel aviv sheikh'.Split(' ', [StringSplitOptions]::RemoveEmptyEntries).ForEach({ $vacias.Add($_) })
$cuenta = @{}
foreach ($v in $videos | Where-Object { $_.red -eq 'youtube' -and $_.sec -eq 'noticias' -and $_.t -gt $ahora - 172800 }) {
  $vistos = @{}
  foreach ($m in [regex]::Matches($v.titulo, "(?<![#@\p{L}])\p{Lu}[\p{L}]{2,}")) {
    $w = $m.Value; $k = $w.ToLowerInvariant().Normalize('FormD') -replace '\p{Mn}'
    if ($vacias.Contains($w) -or $vacias.Contains($k) -or $vistos[$k]) { continue }
    $vistos[$k] = 1
    if (-not $cuenta[$k]) { $cuenta[$k] = @{ canales = @{}; formas = @{}; n = 0 } }
    $cuenta[$k].canales[$v.cid] = 1; $cuenta[$k].n++
    $f = $w -ceq $w.ToUpperInvariant() -and $w.Length -gt 4 ? $w.Substring(0, 1) + $w.Substring(1).ToLowerInvariant() : $w
    $cuenta[$k].formas[$f]++
  }
}
function Forma($fs) { $o = @($fs.GetEnumerator() | Sort-Object { $_.Key -ceq $_.Key.ToUpperInvariant() }, { -$_.Value }); $o[0].Key }
$claves = @($cuenta.Keys | Where-Object { $cuenta[$_].canales.Count -ge 4 })
foreach ($k in $claves) { if ($claves | Where-Object { $_ -ne $k -and $_.Length -ge 4 -and $k.StartsWith($_) }) { $cuenta.Remove($k) } }   # Russian ya entra al buscar Russia
$repite = @($cuenta.GetEnumerator() | Where-Object { $_.Value.canales.Count -ge 4 } |
  Sort-Object { $_.Value.canales.Count }, { $_.Value.n } -Descending | Select-Object -First 14 |
  ForEach-Object { [ordered]@{ q = (Forma $_.Value.formas); canales = $_.Value.canales.Count } })

$lista = @($videos | Sort-Object p -Descending | Select-Object id, red, sec, tipo, es, titulo, canal, cid, pais, t, n, ritmo, mult, tema, rut, corto, img, url, hls, m, nb, p)
$json = [ordered]@{ generado = $ahora; canales = @($canales).Count; fallos = @($fallos.canal); repite = $repite; videos = $lista } | ConvertTo-Json -Depth 5 -Compress
$dir = Split-Path $Salida
if (-not (Test-Path $dir)) { $null = New-Item -ItemType Directory $dir }
$tmp = "$Salida.tmp"
[IO.File]::WriteAllText($tmp, $json)          # escribir aparte y cambiar de golpe: nunca queda a medias
Move-Item $tmp $Salida -Force
"$($lista.Count) vídeos ($(@($lista | Where-Object red -EQ 'bluesky').Count) de Bluesky), $($fallos.Count) fuentes con fallo"
