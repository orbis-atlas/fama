"""Traduce al español los títulos con MADLAD-400 (Google, Apache 2.0), un modelo abierto que corre en el propio
equipo que publica la web: sin claves, sin coste y sin enviar nada a terceros.
Uso: python traducir.py CARPETA_DEL_MODELO MINUTOS [--ver]
Lee web/data/videos.json y populares.json, y escribe web/data/traducciones.json: {id: [huella del título, traducción]}.
La traducción queda vacía si el título ya estaba en español. Solo se traduce lo nuevo; si no da tiempo a todo,
empieza por lo más viral y sigue en la siguiente pasada."""
import hashlib, json, re, sys, time, unicodedata
from pathlib import Path

DATOS = Path(__file__).parent / 'web' / 'data'
SALIDA = DATOS / 'traducciones.json'
CONFIANZA = -0.7    # media por palabra; por debajo, el modelo suele inventar
PRUEBA = '--ver' in sys.argv


def leer(ruta):
    try:
        return json.loads(ruta.read_text('utf-8'))
    except (OSError, ValueError):
        return {}


def huella(t):
    return hashlib.sha1(t.encode()).hexdigest()[:8]


def limpiar(t):
    """Quita enlaces, emojis y etiquetas finales: el modelo los estropea y no aportan a la traducción."""
    t = re.sub(r'(https?://|www\.)\S+|\b\w+\.(com|org|net|tv|ly)/\S*', ' ', t)
    t = ''.join(c for c in t if unicodedata.category(c) not in ('So', 'Sk', 'Cs', 'Co', 'Cn', 'Cf') and c != '\ufe0f')
    sin = re.sub(r'(\s*#[^\s#]+)+\s*$', '', t)
    t = sin if sum(c.isalpha() for c in sin) > 3 else t.replace('#', ' ')
    return re.sub(r'\s+', ' ', t).strip(' |-–—·')


def igual(a, b):
    n = lambda s: re.sub(r'[\W_]+', '', unicodedata.normalize('NFKD', s)).lower()
    return n(a) == n(b)


def palabras(s):
    return re.findall(r'\w+', s.lower())


def repetidos(ps):
    tres = list(zip(ps, ps[1:], ps[2:]))
    return len(tres) - len(set(tres))


def en_espanol(t, idioma):
    if re.search('[¿¡]', t):
        return True
    lengua, prob = idioma.classify(t)
    return lengua == 'es' and prob > 0.6


def frase(t):
    t = t.lower()
    return t[:1].upper() + t[1:]


def bajar_mayusculas(t):
    """Los GRITOS EN MAYÚSCULAS confunden al modelo; las siglas sueltas se respetan."""
    return re.sub(r"\b[^\W\d_a-z]{2,}(?:['’]?\w+)?(?:[\s,'’-]+[^\W\d_a-z]{1,}\b)+|\b[A-ZÀ-Þ]{5,}\b", lambda m: frase(m[0]) if m[0].isupper() else m[0], t)


def pulir(origen, t):
    t = re.sub(r'\s+([.,;:!?])', r'\1', t).strip()
    t = re.sub(r'^(.{8,}[.?!])\s*\1$', r'\1', t)                         # frase entera dicha dos veces
    nombres = {x.lower(): x for x in re.findall(r'\w+', origen) if not x.isupper()}
    t = re.sub(r'\w+', lambda m: nombres.get(m[0], m[0]) if len(m[0]) > 3 else m[0], t)      # los nombres recuperan su mayúscula
    return t[:-1] if t.endswith('.') and not t.endswith('..') and origen[-1] not in '.。।' else t


def valida(origen, t):
    """Descarta lo que sale repetido, cortado o casi sin traducir: ahí es mejor dejar el título original."""
    a, b = palabras(origen), palabras(t)
    largas = [x for x in b if len(x) > 2]
    copiadas = sum(x in a for x in largas)
    return bool(largas) and '⁇' not in t and '<2' not in t and len(t) < 3 * len(origen) + 40 \
        and repetidos(b) <= repetidos(a) and copiadas <= len(largas) * 0.6


def pendientes(previas):
    videos = leer(DATOS / 'videos.json').get('videos', [])
    popu = leer(DATOS / 'populares.json')
    a = [(v['id'], v['titulo'], v.get('es')) for v in sorted(videos, key=lambda v: -(v.get('p') or 0))]
    ids = dict.fromkeys(i for lista in popu.get('listas', {}).values() for i in lista)
    b = [('yt:' + i, popu['videos'][i]['titulo'], False) for i in ids if i in popu['videos']]
    orden = [x for par in zip(a, b) for x in par] + a[len(b):] + b[len(a):]      # turnos entre el muro y Populares
    hechas, faltan = {}, []
    for i, titulo, es in orden:
        if i in hechas:
            continue
        h = huella(titulo)
        if previas.get(i, [''])[0] == h:
            hechas[i] = previas[i]
        elif es:
            hechas[i] = [h, '']
        else:
            hechas[i] = None
            faltan.append((i, titulo, h))
    return {k: v for k, v in hechas.items() if v}, faltan


def main():
    modelo, minutos = Path(sys.argv[1]), float(sys.argv[2])
    hechas, faltan = pendientes(leer(SALIDA))
    print(f'{len(hechas)} ya resueltos, {len(faltan)} por traducir')
    if faltan:
        import ctranslate2, py3langid, sentencepiece
        from py3langid.langid import LanguageIdentifier, MODEL_FILE
        idioma = LanguageIdentifier.from_modelpath(Path(py3langid.__file__).parent / MODEL_FILE, norm_probs=True)
        sp = sentencepiece.SentencePieceProcessor(str(next(modelo.glob('*.model'))))
        motor = ctranslate2.Translator(str(modelo), device='cpu', compute_type='int8', intra_threads=4)
        fin, n = time.time() + minutos * 60, 0
        for k in range(0, len(faltan), 64):
            if time.time() > fin:
                break
            lote = []
            for i, titulo, h in faltan[k:k + 64]:
                t = limpiar(titulo)
                if sum(c.isalpha() for c in t) < 4 or en_espanol(t, idioma):
                    hechas[i] = [h, '']
                else:
                    lote.append((i, h, t))
            if not lote:
                continue
            n += len(lote)
            for i, h, t in lote:
                hechas[i] = [h, '']
            for intento in (bajar_mayusculas, frase):          # si sale mal, otra vez en minúsculas: con Cada Palabra En Mayúscula a veces copia
                entrada = [intento(t) for _, _, t in lote]
                res = motor.translate_batch([sp.encode('<2es> ' + t, out_type=str)[:220] for t in entrada], return_scores=True,
                                            beam_size=1, repetition_penalty=1.1, max_decoding_length=160, max_batch_size=32)
                otra = []
                for (i, h, t), r in zip(lote, res):
                    s = pulir(t, sp.decode(r.hypotheses[0]))
                    if r.scores[0] > CONFIANZA and valida(t, s):
                        hechas[i] = [h, s]
                    else:
                        otra.append((i, h, t))
                    if PRUEBA:
                        print(f'{r.scores[0]:.2f}', intento.__name__[0], hechas[i][1] != '', t[:90], '=>', s[:110])
                lote = otra
                if not lote:
                    break
        print(f'{n} títulos traducidos')
    SALIDA.write_text(json.dumps(hechas, ensure_ascii=False, separators=(',', ':')), 'utf-8')


if __name__ == '__main__':
    main()
