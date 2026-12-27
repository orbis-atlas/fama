# Trotaclips: vídeos virales del mundo

Muro con los vídeos que más rápido crecen en YouTube y Bluesky, en secciones: Culturas, Noticias, Curiosos, Divertidos, Animales e Increíbles. «Para comentar» reúne de todas menos Noticias los que mejor sirven para vídeos de reacción. Sin claves ni coste.

## Usarlo en este equipo
Doble clic en `Abrir Trotaclips.cmd` (necesita PowerShell 7). Los datos se renuevan cada 30 minutos mientras la ventana siga abierta.

## Añadir o quitar canales
Edita `canales.json`: sección (`noticias`, `culturas`, `curiosos`, `divertidos`, `animales` o `increibles`), tipo (solo en `culturas`: `comida`, `musica`, `viajes` o `tradiciones`), idioma (`es` si es en español), país (dos letras), identificador del canal (empieza por `UC`) y nombre.

## Publicarlo gratis en GitHub Pages
1. Sube esta carpeta como raíz de un repositorio, en la rama `main`.
2. En Settings > Pages, elige **GitHub Actions** como origen.
3. `.github/workflows/publicar.yml` recolecta y publica cada hora.

GitHub detiene las tareas programadas de los repositorios públicos tras 60 días sin cambios; se reactivan en la pestaña Actions.

## Límites
- YouTube no se rastrea entero: solo los canales de la lista, que dan sus 15 vídeos más recientes por lectura.
- TikTok, Instagram y X no están: no tienen una vía abierta y gratuita para esto.
- El tema se deduce de palabras del título y el país es el del canal.

## TikTok, Instagram y Facebook

La sección «TikTok y más» incrusta los recuadros oficiales de perfil de cada red. No hay clasificación por viralidad porque esas redes no la ofrecen en abierto. Los perfiles se eligen en `REDES`, dentro de `web/app.js`.

## Populares de YouTube

`populares.ps1` usa la API oficial y necesita el secreto `YOUTUBE_API_KEY` del repositorio (Settings > Secrets and variables > Actions). Sin él, la sección queda oculta. La clave nunca se escribe en el código ni en los datos.

## Títulos en español

`traducir.py` traduce los títulos en GitHub Actions con [MADLAD-400](https://huggingface.co/google/madlad400-3b-mt), un modelo abierto de Google (Apache 2.0), sin claves ni coste. Solo traduce lo nuevo, hasta 10 minutos por pasada y empezando por lo más viral. Si no confía en una traducción, deja el título original. Con `--ver` muestra cada traducción y su confianza.
