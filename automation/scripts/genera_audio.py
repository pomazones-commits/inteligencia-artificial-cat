#!/usr/bin/env python3
"""Genera un MP3 per notícia amb la veu neuronal catalana i el puja al servidor.

S'executa dins de GitHub Actions. Veus, per ordre (decisió d'en Rafael del
23.10.2026): 1) la Joana de Microsoft (edge-tts, ca-ES-JoanaNeural), gratuïta;
2) només si Microsoft tanca la porta (403), Gemini «Kore» (gemini-3.8-flash-lite-tts),
de pagament; un tall temporal de la Joana AJORNA la peça a la passada següent
(25.11.2026);
3) si també falla Gemini, la veu catalana local de Piper (ca_ES-upc_ona-medium).
Història: Joana fins al 12.10.2026 (Microsoft la va tallar amb un 403), Kore
del 12 al 23.10.2026, i Joana un altre cop quan es va comprovar que tornava.
Els MP3 NO es guarden al repositori: es pugen directament al servidor,
a assets/audio/<slug>.mp3. Si una síntesi falla, la notícia conserva el lector
de veu del navegador com a xarxa de seguretat (article.php ho gestiona sol).

Transport (fase A2, 04.08.2026): si els secrets SSH_* estan definits, els MP3
es pugen per SSH (scp) amb la mateixa clau que fa servir desplega.yml — una
sola llista remota inicial substitueix les desenes de comprovacions per fitxer
de l'FTP. Des del 06.11.2026 (migració al pla Premium) l'SSH és l'únic
transport: el recurs FTP, que apuntava al servidor vell, s'ha retirat.

A més de les notícies, també sintetitza les peces editorials fixes
(anàlisi de la setmana, tribuna, estudi i imatge del dia) llegint els seus
fitxers window.IA_* de public/. Els noms de fitxer inclouen la data perquè cada
edició nova tingui el seu àudio: analisi-AAAA-MM-DD.mp3, tribuna-AAAA-MM-DD.mp3,
estudi-AAAA-MM-DD.mp3, imatge-AAAA-MM-DD.mp3, quadern-AAAA-MM-DD.mp3 (el Quadern
setmanal, que surt de reflection.js) i reflexio-AAAA-MM-DD.mp3 (la reflexió del
dia, que surt de reflexio-diaria.js). Les pàgines calculen la mateixa URL a partir del camp
`date` de cada peça. Qualsevol errada en aquestes peces extres NO fa fallar
la síntesi de les notícies.
"""
import json
import os
import re
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path

# Veu principal (23.10.2026): la Joana d'edge-tts, gratuïta i sense clau. Va
# caure del 12 al 23.10.2026 (rany2/edge-tts#490); si torna a caure, cada peça
# passa sola a la Kore. SENSE_EDGE=1 se la salta a mà.
EDGE_VEU = os.environ.get("EDGE_TTS_VEU", "ca-ES-JoanaNeural")
_EDGE_KO = os.environ.get("SENSE_EDGE", "") == "1"
# Excepcions a mà (02.12.2026, decisió d'en Rafael): MP3 concrets que fa la
# Kore en lloc de la Joana (p. ex. si la Joana pronuncia malament una peça).
# Entrada «kore_per» del workflow, noms de MP3 sense .mp3 separats per comes.
# Combinar-la amb «regenera» perquè el MP3 es refaci encara que ja existeixi.
KORE_PER = {s.strip() for s in os.environ.get("KORE_PER", "").split(",") if s.strip()}
# Primer recanvi (des del 23.10.2026; veu principal del 12 al 23.10.2026,
# triada per Rafael d'oïda): Gemini «Kore» amb el model econòmic, a ritme
# normal. La clau arriba NOMÉS pel secret GEMINI_API_KEY de GitHub.
GEMINI_URL = os.environ.get("GEMINI_URL", "https://generativelanguage.googleapis.com/v1beta/interactions")
GEMINI_MODEL = os.environ.get("GEMINI_TTS_MODEL", "gemini-3.8-flash-lite-tts")
GEMINI_VEU = os.environ.get("GEMINI_TTS_VEU", "Kore")
GEMINI_ESTIL = ("Locució de notícies en català central, to informatiu i serè, "
                "ritme normal i natural, pronúncia catalana genuïna.")
GEMINI_MAX_CARACTERS = 3500  # per petició; els textos llargs es parteixen per paràgrafs
# Segon recanvi (12.10.2026): Piper, local i sense claus. El workflow la baixa
# a PIPER_DIR abans de començar. Es fa servir quan fallen la Joana i la Kore.
PIPER_VOICE = "ca_ES-upc_ona-medium"
PIPER_DIR = Path(os.environ.get("PIPER_DIR", str(Path.home() / "piper-veus")))
# Si Gemini falla de manera persistent (sense clau, quota, servei caigut), no
# ho tornem a provar a cada peça de la passada. NOMES_PIPER=1 ho força a mà.
_GEMINI_KO = os.environ.get("NOMES_PIPER", "") == "1"
if _GEMINI_KO:
    _EDGE_KO = True
SSH_PATH_DEFECTE = "domains/inteligencia-artificial.cat/public_html"
ARTICLES = Path("public/data/articles.json")
ARXIU_PLA = Path("public/data/archive.json")  # totes les notícies publicades (fins a 1.000)
MIDA_MINIMA = 20000  # bytes: per sota d'això considerem l'àudio corrupte

# Peces editorials fixes: (fitxer window.IA_*, prefix del nom del MP3, camps de text)
PECES_EXTRES = [
    (Path("public/analysis.js"), "analisi", ("title", "excerpt", "body")),
    (Path("public/tribuna.js"), "tribuna", ("title", "excerpt", "body")),
    (Path("public/estudis.js"), "estudi", ("title", "abstract", "body")),
    (Path("public/daily-image.js"), "imatge", ("title", "caption", "body")),
    (Path("public/reflection.js"), "quadern", ("title", "dek", "body")),
    (Path("public/reflexio-diaria.js"), "reflexio", ("title", "dek", "body")),
]

# Marques de format del cos dels estudis que la veu no ha de llegir:
# «## » encapçala un títol de secció i «• » un pic d'una llista.
MARQUES = re.compile(r"(?m)^[ \t]*(?:#{1,6}|•)[ \t]*")
# Figura dins del cos (25.10.2026): «![peu](./assets/…)» → només el peu.
FIGURA = re.compile(r"!\[([^\]]*)\]\([^)\s]*\)")
# Cursiva amb asteriscs (05.11.2026): «*Mind*» → «Mind», que la veu no llegeixi l'asterisc.
CURSIVA = re.compile(r"\*(?=\S)([^*\n]*?\S)\*")
# Enllaç amb text (07.12.2026): «[ICN2](https://icn2.cat/)» → «ICN2».
ENLLAC = re.compile(r"\[([^\]\n]+)\]\(https?://[^\s)]+\)")


def camp_com_a_text(valor) -> str:
    """Un camp pot ser text o una llista de paràgrafs (p. ex. el body del quadern)."""
    if isinstance(valor, list):
        text = "\n\n".join(str(part).strip() for part in valor if str(part).strip())
    else:
        text = str(valor or "").strip()
    text = FIGURA.sub(lambda m: m.group(1), text)
    text = ENLLAC.sub(lambda m: m.group(1), text)
    text = CURSIVA.sub(lambda m: m.group(1), text)
    return MARQUES.sub("", text).strip()


def llegeix_ia_js(path: Path) -> dict:
    """Extreu l'objecte JSON d'un fitxer window.IA_* = {...};"""
    if not path.is_file():
        return {}
    raw = path.read_text(encoding="utf-8")
    start, end = raw.find("{"), raw.rfind("}")
    if start == -1 or end <= start:
        return {}
    try:
        data = json.loads(raw[start:end + 1])
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}


def darrera_veu_civicai(path: Path = Path("public/tribuna-arxiu.js"), variable: str = "IA_TRIBUNA_ARXIU") -> dict:
    """La peça més recent de «Veus de CIVICAi» d'un arxiu (per defecte, el de la tribuna).

    Des del 14.10.2026 les veus de CIVICAi es publiquen directament a
    tribuna-arxiu.js (mai a tribuna.js), de manera que no passen mai per la
    tribuna vigent: aquesta funció les fa entrar a l'àudio igualment.
    Des del 16.10.2026 els estudis de membres de CIVICAi van, de la mateixa
    manera, a estudis-arxiu.js (variable IA_ESTUDIS_ARXIU): vegeu
    darrer_estudi_civicai()."""
    if not path.is_file():
        return {}
    raw = path.read_text(encoding="utf-8")
    m = re.search(r"^window\." + re.escape(variable) + r"\s*=\s*", raw, re.M)
    if not m:
        return {}
    cos = raw[m.end():].strip().rstrip(";").strip()
    try:
        llista = json.loads(cos)
    except json.JSONDecodeError:
        return {}
    millor = {}
    for peca in llista if isinstance(llista, list) else []:
        if not isinstance(peca, dict) or peca.get("serie") != "veus-de-civicai":
            continue
        iso = data_iso(str(peca.get("date", "")))
        if iso and iso > data_iso(str(millor.get("date", ""))):
            millor = peca
    return millor


def darrer_estudi_civicai(path: Path = Path("public/estudis-arxiu.js")) -> dict:
    """L'estudi més recent de «Veus de CIVICAi» (16.10.2026, decisió d'en Rafael:
    la secció recull totes les col·laboracions dels membres de CIVICAi, també els
    estudis). Es publiquen directament a estudis-arxiu.js, mai a estudis.js."""
    return darrera_veu_civicai(path, "IA_ESTUDIS_ARXIU")


# Noms propis de «Veus de CIVICAi» (17.10.2026, decisió d'en Rafael). Des del
# 18.10.2026 cada veu té un MP3 amb el seu nom i el de l'autor:
#   civicai-AAAA-MM-DD-<autor>.mp3          (opinió i entrevistes, tribuna-arxiu.js)
#   civicai-estudi-AAAA-MM-DD-<autor>.mp3   (estudis, estudis-arxiu.js)
# Així no xoquen ni amb la tribuna, ni amb l'estudi vigent, ni entre elles
# (p. ex. la columna d'en Sanromà i la peça d'un altre membre el mateix dijous).
# <autor> és el slug de l'autor amb el mateix algorisme que iacat_slug() (PHP) i
# IAPeces.slug() (JS). Les peces anteriors al 18.10.2026 conserven el nom antic
# (tribuna-/estudi-AAAA-MM-DD). tribuna.html, estudi.html i podcast.php fan
# servir la mateixa regla (CIVICAI_DES_DE).
CIVICAI_DES_DE = "2026-10-18"
CIVICAI_DIES = 14  # es fa (o es comprova) l'àudio de les veus d'aquests darrers dies

_SLUG_MAPA = str.maketrans({
    "à": "a", "á": "a", "â": "a", "ä": "a", "ã": "a", "å": "a",
    "è": "e", "é": "e", "ê": "e", "ë": "e",
    "ì": "i", "í": "i", "î": "i", "ï": "i",
    "ò": "o", "ó": "o", "ô": "o", "ö": "o", "õ": "o",
    "ù": "u", "ú": "u", "û": "u", "ü": "u",
    "ç": "c", "ñ": "n", "·": "", "ŀ": "l",
})


def sense_audio(peca: dict) -> bool:
    """Peça amb "audio": false (decisió d'en Rafael del 10.12.2026): l'autor ha
    demanat que es publiqui sense àudio. No se'n fa cap MP3 (ni amb «regenera»
    ni amb «refes_edicio») i les pàgines no hi posen cap lector."""
    return isinstance(peca, dict) and peca.get("audio") is False


def slug_text(text: str) -> str:
    """Còpia exacta d'iacat_slug() (inc/peces.php) i IAPeces.slug() (peces.js)."""
    t = str(text or "").lower().translate(_SLUG_MAPA)
    t = re.sub(r"[^a-z0-9]+", "-", t).strip("-")
    if len(t) > 80:
        tall = t[:81]
        guio = tall.rfind("-")
        t = (tall[:guio] if guio > 40 else t[:80]).rstrip("-")
    return t or "peca"


def nom_audio_civicai(peca: dict, estudi: bool) -> str:
    """Nom del MP3 (sense .mp3) d'una peça de «Veus de CIVICAi»."""
    return nom_audio_serie(peca, estudi, "veus-de-civicai")


# «Veus de l'administració» (11.11.2026). Des del 22.10.2026 les seves peces
# van directament a tribuna-arxiu.js o estudis-arxiu.js (mai a la tribuna ni a
# l'estudi vigents), però l'àudio només recollia les de CIVICAi: l'estudi de
# Iolanda M. Aguilar (10.11.2026) es va quedar amb «Àudio en preparació.».
# Ara tenen el mateix tracte que les veus de CIVICAi, amb prefix propi:
#   admin-AAAA-MM-DD-<autor>.mp3          (tribuna-arxiu.js)
#   admin-estudi-AAAA-MM-DD-<autor>.mp3   (estudis-arxiu.js)
# Les anteriors al 22.10.2026 (Flores, 07.10) van passar per l'estudi vigent i
# conserven el nom antic. La mateixa regla és a tribuna.html, estudi.html i
# podcast.php.
ADMIN_DES_DE = "2026-10-22"
CONVERSES_DES_DE = "2026-11-22"
SERIES_AMB_AUDIO_PROPI = {
    # serie: (prefix, data de tall, només els darrers CIVICAI_DIES dies?)
    "veus-de-civicai": ("civicai", CIVICAI_DES_DE, True),
    # Poques peces: es fan totes les que faltin des del tall (inclosa la
    # tribuna del 22.10.2026, que tampoc no en tenia).
    "veus-de-l-administracio": ("admin", ADMIN_DES_DE, False),
    # «Converses» (22.11.2026): les entrevistes de la tribuna, una al dia, a
    # tribuna-arxiu.js (conversa-AAAA-MM-DD-<autor>.mp3). Moltes peces: només les
    # dels darrers CIVICAI_DIES dies, com CIVICAi. tribuna.html i podcast.php, igual.
    "converses": ("conversa", CONVERSES_DES_DE, True),
}


def nom_audio_serie(peca: dict, estudi: bool, serie: str) -> str:
    """Nom del MP3 (sense .mp3) d'una peça d'una sèrie amb àudio propi."""
    iso = data_iso(str(peca.get("date", "")))
    if not iso:
        return ""
    prefix, des_de, _ = SERIES_AMB_AUDIO_PROPI[serie]
    if iso >= des_de:
        autor = slug_text(peca.get("author", ""))
        return f"{prefix + '-estudi' if estudi else prefix}-{iso}-{autor}"
    return f"{'estudi' if estudi else 'tribuna'}-{iso}"


def veus_civicai(path: Path, variable: str) -> list:
    """Totes les peces de «Veus de CIVICAi» d'un arxiu."""
    return peces_serie(path, variable, "veus-de-civicai")


def peces_serie(path: Path, variable: str, serie: str) -> list:
    """Totes les peces d'una sèrie d'un arxiu."""
    if not path.is_file():
        return []
    raw = path.read_text(encoding="utf-8")
    m = re.search(r"^window\." + re.escape(variable) + r"\s*=\s*", raw, re.M)
    if not m:
        return []
    try:
        llista = json.loads(raw[m.end():].strip().rstrip(";").strip())
    except json.JSONDecodeError:
        return []
    return [p for p in (llista if isinstance(llista, list) else [])
            if isinstance(p, dict) and p.get("serie") == serie]


def darrera_veu_empresa(path: Path = Path("public/empresa.js")) -> dict:
    """La peça més recent de «Veus d'empresa» (15.10.2026).

    empresa.js és una llista (window.IA_EMPRESA), sense peça vigent: se'n fa
    l'àudio de la més recent, amb el prefix «empresa» (empresa-AAAA-MM-DD.mp3),
    que és el que busca empresa.html. Prefix propi: no xoca mai amb la tribuna."""
    if not path.is_file():
        return {}
    raw = path.read_text(encoding="utf-8")
    m = re.search(r"^window\.IA_EMPRESA\s*=\s*", raw, re.M)
    if not m:
        return {}
    try:
        llista = json.loads(raw[m.end():].strip().rstrip(";").strip())
    except json.JSONDecodeError:
        return {}
    millor = {}
    for peca in llista if isinstance(llista, list) else []:
        if not isinstance(peca, dict):
            continue
        iso = data_iso(str(peca.get("date", "")))
        if iso and iso > data_iso(str(millor.get("date", ""))):
            millor = peca
    return millor


def data_iso(valor: str) -> str:
    """Normalitza DD.MM.AAAA o AAAA-MM-DD a AAAA-MM-DD. Retorna '' si no quadra."""
    valor = (valor or "").strip()
    m = re.match(r"^(\d{2})\.(\d{2})\.(\d{4})$", valor)
    if m:
        return f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
    if re.match(r"^\d{4}-\d{2}-\d{2}$", valor):
        return valor
    return ""


class TransportSSH:
    """Pujada per scp amb la clau de desplegament. Una sola llista inicial."""

    def __init__(self, host: str, user: str, port: str, clau: str, arrel: str):
        self._destdir = f"{arrel.rstrip('/')}/assets/audio"
        self._target = f"{user}@{host}"
        self._tmp = tempfile.TemporaryDirectory()
        clau_path = Path(self._tmp.name) / "clau"
        clau_path.write_text(clau.rstrip() + "\n", encoding="utf-8")
        clau_path.chmod(stat.S_IRUSR | stat.S_IWUSR)
        # known_hosts propi dins el directori temporal: aixi no depenem que
        # ~/.ssh existeixi al runner (desplega.yml el crea a ma; aqui no cal).
        opcions = ["-i", str(clau_path),
                   "-o", f"UserKnownHostsFile={self._tmp.name}/known_hosts",
                   "-o", "StrictHostKeyChecking=accept-new",
                   "-o", "ConnectTimeout=20", "-o", "BatchMode=yes"]
        self._ssh = ["ssh", *opcions, "-p", port, self._target]
        self._scp = ["scp", *opcions, "-P", port]
        self._existents = set()

    # 11.12.2026: el 10 i l'11.12 el port SSH de Hostinger
    # donava «Connection timed out» a estones (4 passades perdudes l'11.12).
    # Abans de donar la passada per perduda es torna a provar amb pauses.
    SSH_PAUSES = (30, 90)

    def prepara(self) -> bool:
        """Crea el directori remot si cal i llegeix la llista de MP3 existents."""
        ordre = f"mkdir -p '{self._destdir}' && ls -1 '{self._destdir}'"
        r = None
        for intent in range(len(self.SSH_PAUSES) + 1):
            if intent:
                pausa = self.SSH_PAUSES[intent - 1]
                print(f"SSH: es torna a provar d'aquí a {pausa} s (intent {intent + 1}/{len(self.SSH_PAUSES) + 1}).")
                time.sleep(pausa)
            try:
                r = subprocess.run(self._ssh + [ordre], capture_output=True, text=True, timeout=90)
            except subprocess.TimeoutExpired:
                print("SSH no disponible: temps esgotat obrint la connexio.")
                r = None
                continue
            if r.returncode == 0:
                break
            print(f"SSH no disponible (codi {r.returncode}):")
            for linia in (r.stderr or "").strip().splitlines()[-4:]:
                print(f"  ssh: {linia}")
        if r is None or r.returncode != 0:
            return False
        self._existents = {linia.strip() for linia in r.stdout.splitlines() if linia.strip()}
        print(f"SSH a punt: {len(self._existents)} MP3 ja al servidor.")
        return True

    def ja_existeix(self, slug: str) -> bool:
        return f"{slug}.mp3" in self._existents

    def puja(self, mp3: Path, slug: str) -> bool:
        try:
            r = subprocess.run(self._scp + [str(mp3), f"{self._target}:{self._destdir}/{slug}.mp3"],
                               timeout=240)
        except subprocess.TimeoutExpired:
            return False
        if r.returncode == 0:
            self._existents.add(f"{slug}.mp3")
            return True
        return False


def tria_transport():
    """SSH si està configurat i respon; si no, None.

    06.11.2026 (migració al pla Premium, srv1903): s'ha retirat el recurs FTP.
    Apuntava en dur a srv1589 (el servidor del pla Business) i, si l'SSH
    hagués fallat, hauria pujat els MP3 al servidor vell. Si l'SSH no respon,
    la passada horària (cron :26) ho reprèn sola.
    """
    clau = os.environ.get("SSH_PRIVATE_KEY", "").strip()
    host = os.environ.get("SSH_HOST", "").strip()
    user = os.environ.get("SSH_USER", "").strip()
    if not (clau and host and user):
        print("ERROR: falten SSH_PRIVATE_KEY, SSH_HOST o SSH_USER; no es pot pujar res.")
        return None
    ssh = TransportSSH(host, user, os.environ.get("SSH_PORT", "").strip() or "65002",
                       clau, os.environ.get("SSH_PATH", "").strip() or SSH_PATH_DEFECTE)
    if ssh.prepara():
        return ssh
    print("ERROR: SSH configurat però sense resposta; la passada horària ho reintentarà.")
    return None


def cerca_noticia(slug: str):
    """Busca una notícia per slug a l'edició d'avui i, si no hi és, a l'arxiu pla."""
    fonts = []
    if ARTICLES.is_file():
        fonts.append(json.loads(ARTICLES.read_text(encoding="utf-8")).get("items", []))
    if ARXIU_PLA.is_file():
        dades = json.loads(ARXIU_PLA.read_text(encoding="utf-8"))
        fonts.append(dades if isinstance(dades, list) else dades.get("items", []))
    for items in fonts:
        for item in items:
            if isinstance(item, dict) and (item.get("slug") or "").strip() == slug:
                return item
    return None


# Noms dels MP3 de les peces signades i de la Redacció (20.10.2026): també es poden
# refer amb l'entrada «regenera» del workflow, p. ex. «empresa-2026-10-20» quan
# es corregeix el text d'una peça ja publicada.
PATRO_AUDIO_PECA = r"(?:empresa|tribuna|estudi|analisi|quadern|reflexio|civicai|civicai-estudi|admin|admin-estudi|conversa)-\d{4}-\d{2}-\d{2}(?:-[a-z0-9-]+)?"


def peces_forcades() -> set:
    """Els MP3 de peces demanats a REGENERA: es tornen a fer encara que existeixin."""
    return {
        s.strip() for s in os.environ.get("REGENERA", "").split(",")
        if s.strip() and re.fullmatch(PATRO_AUDIO_PECA, s.strip())
    }


def regenera_forcats(transport, fets: int, errors: int):
    """Torna a sintetitzar les notícies de REGENERA encara que el MP3 ja existeixi."""
    demanats = [s.strip() for s in os.environ.get("REGENERA", "").split(",") if s.strip()]
    for slug in demanats:
        if not re.fullmatch(r"[a-z0-9-]+", slug):
            print(f"AVÍS: slug no vàlid a REGENERA: {slug!r}; s'ignora.")
            continue
        item = cerca_noticia(slug)
        if not item and re.fullmatch(PATRO_AUDIO_PECA, slug):
            # 20.10.2026: un MP3 de peça signada (empresa-, tribuna-, civicai-…) es
            # refà més avall, al bucle de les peces (vegeu peces_forcades()).
            print(f"{slug}: és l'àudio d'una peça; es refà al bucle de les peces.")
            continue
        if not item:
            print(f"ERROR: no s'ha trobat cap notícia amb l'slug {slug} per regenerar-ne l'àudio.")
            errors += 1
            continue
        text = "\n\n".join(
            part for part in (item.get("title", ""), item.get("excerpt", ""), item.get("body", ""))
            if part
        )
        print(f"Regeneració forçada de {slug}.mp3")
        resultat = sintetitza_i_puja(slug, text, transport)
        if resultat:
            fets += 1
        elif resultat is None:
            PENDENTS_SEGONA_VOLTA.append((slug, text, True))
        else:
            errors += 1
    return fets, errors


# (slug, text, es_noticia) de les peces que la Joana no ha pogut fer a la primera.
PENDENTS_SEGONA_VOLTA = []


def alterna(noticies: list, signades: list) -> list:
    """Intercala les dues llistes perquè cap de les dues no deixi l'altra sense torn."""
    cua = []
    for i in range(max(len(noticies), len(signades))):
        cua += noticies[i:i + 1] + signades[i:i + 1]
    return cua


def _trossos(text: str, maxim: int = GEMINI_MAX_CARACTERS) -> list:
    """Parteix el text en trossos de com a molt `maxim` caràcters, per paràgrafs."""
    trossos, actual = [], ""
    for par in (p.strip() for p in text.split("\n") if p.strip()):
        while len(par) > maxim:  # paràgraf enorme: es talla per l'últim punt possible
            tall = par.rfind(". ", 0, maxim)
            tall = tall + 1 if tall > 0 else maxim
            if actual:
                trossos.append(actual)
                actual = ""
            trossos.append(par[:tall].strip())
            par = par[tall:].strip()
        if actual and len(actual) + len(par) + 1 > maxim:
            trossos.append(actual)
            actual = par
        else:
            actual = f"{actual}\n{par}" if actual else par
    if actual:
        trossos.append(actual)
    return trossos


def _darrer_audio(node):
    """Busca a la resposta de Gemini el darrer bloc {"type": "audio", "data": ...}."""
    trobat = None
    if isinstance(node, dict):
        if node.get("type") == "audio" and node.get("data"):
            trobat = node["data"]
        for v in node.values():
            trobat = _darrer_audio(v) or trobat
    elif isinstance(node, list):
        for v in node:
            trobat = _darrer_audio(v) or trobat
    return trobat


class GeminiError(RuntimeError):
    def __init__(self, missatge: str, persistent: bool):
        super().__init__(missatge)
        self.persistent = persistent  # True: no val la pena tornar-ho a provar en aquesta passada


def _gemini_pcm(text: str, veu: str = GEMINI_VEU, model: str = GEMINI_MODEL,
                estil: str = GEMINI_ESTIL) -> tuple:
    """Una petició a Gemini. Retorna (frames PCM 16 bits, freqüència, canals)."""
    import base64
    import io
    import urllib.error
    import urllib.request
    import wave

    clau = os.environ.get("GEMINI_API_KEY", "").strip()
    if not clau:
        raise GeminiError("falta el secret GEMINI_API_KEY", persistent=True)
    cos = json.dumps({
        "model": model,
        "input": [{"type": "user_input", "content": [{
            "type": "text", "text": text,
            "annotations": [{"type": "speech_metadata", "style": estil}],
        }]}],
        "response_format": {"type": "audio"},
        "generation_config": {"speech_config": [{"voice": veu}]},
    }).encode()
    # Claus noves «AQ.» (des del maig del 2026) i antigues «AIza»: totes dues
    # van a x-goog-api-key; si Google la rebutja pel tipus, es prova com a Bearer.
    capcaleres = [{"x-goog-api-key": clau}, {"Authorization": f"Bearer {clau}"}]
    auth, resposta, reintents_429, reintents_xarxa = 0, None, 0, 0
    while resposta is None:
        req = urllib.request.Request(GEMINI_URL, data=cos,
                                     headers={"Content-Type": "application/json", **capcaleres[auth]})
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                resposta = json.loads(r.read())
        except urllib.error.HTTPError as exc:
            detall = exc.read().decode("utf-8", "replace")[:200].replace("\n", " ")
            if exc.code in (401, 403) and auth == 0:
                auth = 1  # prova la mateixa clau com a Bearer
                continue
            if exc.code in (401, 403):
                raise GeminiError(f"clau rebutjada (HTTP {exc.code}): {detall}", persistent=True)
            if exc.code == 429:
                # Quota per minut: es recupera esperant. Si torna a passar, és la diària.
                if reintents_429 >= 1:
                    raise GeminiError(f"quota esgotada (HTTP 429): {detall}", persistent=True)
                reintents_429 += 1
                time.sleep(60)
                continue
            if exc.code >= 500 and reintents_xarxa < 3:
                reintents_xarxa += 1
                time.sleep(10)
                continue
            raise GeminiError(f"HTTP {exc.code}: {detall}", persistent=exc.code >= 500)
        except (urllib.error.URLError, TimeoutError) as exc:
            if reintents_xarxa < 3:
                reintents_xarxa += 1
                time.sleep(10)
                continue
            raise GeminiError(f"sense connexió: {exc}", persistent=True)
    if resposta is None:
        raise GeminiError("sense resposta", persistent=True)
    dades = _darrer_audio(resposta)
    if not dades:
        raise GeminiError(f"resposta sense àudio: {str(resposta)[:200]}", persistent=False)
    bruts = base64.b64decode(dades)
    if bruts[:4] == b"RIFF":
        with wave.open(io.BytesIO(bruts), "rb") as w:
            return w.readframes(w.getnframes()), w.getframerate(), w.getnchannels()
    return bruts, 24000, 1  # PCM sense capçalera: 24 kHz, mono, 16 bits


def sintetitza_gemini_wav(text: str, desti: Path, veu: str = GEMINI_VEU,
                          model: str = GEMINI_MODEL, estil: str = GEMINI_ESTIL) -> None:
    """Text → WAV amb Gemini, partint els textos llargs. Llença GeminiError si falla."""
    import wave

    frames, freq, canals = [], 24000, 1
    for i, tros in enumerate(_trossos(text)):
        pcm, freq, canals = _gemini_pcm(tros, veu, model, estil)
        if i:
            frames.append(b"\x00" * (2 * canals * int(freq * 0.4)))  # pausa entre trossos
        frames.append(pcm)
    with wave.open(str(desti), "wb") as w:
        w.setnchannels(canals)
        w.setsampwidth(2)
        w.setframerate(freq)
        for f in frames:
            w.writeframes(f)


# La Joana a trossos (25.11.2026, decisió d'en Rafael). Des del 22.11.2026
# Microsoft falla a estones: «No audio was received» o la connexió es penja, i
# falla molt més amb els textos llargs. El 24.11.2026, amb la peça sencera en
# una sola petició (3 intents, pauses de 30 i 60 s), 15 de les 20 notícies van
# acabar a la Kore, que es paga. Ara:
#  1) el text es parteix en trossos curts (paràgrafs, i frases si cal) i cada
#     tros es demana a part, amb reintents propis; un tall només fa repetir
#     aquell tros, no tota la peça. Els MP3 dels trossos s'enganxen (edge-tts
#     ja ho fa així per dins: MP3 de 24 kHz mono, trames independents);
#  2) si la Joana no surt ni així, la peça s'AJORNA: no se'n fa cap MP3 i la
#     passada següent (després de cada lot i la passada horària) la torna a
#     provar amb la Joana. La Kore NOMÉS es fa servir si Microsoft tanca la
#     porta del tot (403, com del 12 al 23.10.2026) o si edge-tts no hi és.
#     KORE_SI_FALLA=1 torna al comportament antic (Kore a la primera fallada).
EDGE_MAX_CARACTERS = int(os.environ.get("EDGE_MAX_CARACTERS", "700"))
EDGE_TIMEOUT_TROS_S = 45          # un tros de 700 caràcters triga ~5-10 s
EDGE_PAUSES = (5, 15, 30, 60)     # pauses entre intents d'un mateix tros
# 17.12.2026 (decisió d'en Rafael): el 16.12 quatre peces es van encallar sempre
# al mateix tros en dues passades i van gastar tot el temps: la tribuna, la
# conversa i la reflexió no es van arribar a provar. Des d'ara, (1) un tros que
# falla dues vegades es parteix per la meitat, i així fins a trossos petits;
# (2) cada peça només pot fer perdre EDGE_SOSTRE_PECA_S per volta, i les que no
# surten tenen una segona volta al final; (3) notícies i peces signades s'alternen;
# (4) els trossos que ja han sortit es guarden i la segona volta els aprofita.
EDGE_INTENTS_ABANS_DE_PARTIR = 2
EDGE_MIN_CARACTERS_PARTIR = 160   # per sota d'això ja no es parteix: es reintenta
EDGE_SOSTRE_PECA_S = int(os.environ.get("EDGE_SOSTRE_PECA_S", "180"))
# El sostre creix amb la llargada: el 17.12 una peça d'11 trossos es va aturar a
# l'últim amb 180 s fixos, i es van perdre els 10 trossos ja fets.
EDGE_SOSTRE_PER_TROS_S = 45
_edge_memoria = {}                # text del tros -> MP3 ja sintetitzat
_edge_a_partir = set()            # trossos que ja han fallat sencers: es parteixen d'entrada
# Si en una passada s'han hagut de partir 3 trossos, el servei no admet
# peticions llargues: la resta de trossos grans es parteixen sense provar-los.
EDGE_PARTITS_PER_REDUIR = 3
EDGE_CARACTERS_REDUITS = 400
_peca_inici_perdut = 0.0
EDGE_SOSTRE_S = 25 * 60           # temps màxim perdut amb intents fallits per passada
# Temps total de la passada (25.11.2026). A la prova real del 25.11 cada tros va
# trigar ~30 s i cada notícia de 2 a 8 min: 20 notícies no caben en una passada.
# Passat aquest temps no es comença cap peça nova amb la Joana (s'ajornen i les
# fa la passada següent); la que està en curs s'acaba. El job té 55 min.
EDGE_TEMPS_PASSADA_S = int(os.environ.get("EDGE_TEMPS_PASSADA_S", str(30 * 60)))
_INICI_PASSADA = time.monotonic()
KORE_SI_FALLA = os.environ.get("KORE_SI_FALLA", "") == "1"
_edge_perdut = 0.0


class Ajornada(Exception):
    """La Joana no ha respost: la peça es torna a provar a la passada següent."""


def trossos_edge(text: str, maxim: int = EDGE_MAX_CARACTERS) -> list:
    """Parteix el text en trossos de com a molt `maxim` caràcters, per paràgrafs
    i, si un paràgraf és massa llarg, per frases (i, en últim cas, per espais)."""
    unitats = []
    for paragraf in re.split(r"\n\s*\n", text):
        paragraf = " ".join(paragraf.split())
        if not paragraf:
            continue
        if len(paragraf) <= maxim:
            unitats.append(paragraf)
            continue
        for frase in re.split(r"(?<=[.!?…;:»”])\s+", paragraf):
            while len(frase) > maxim:
                tall = frase.rfind(" ", 0, maxim)
                if tall <= 0:
                    tall = maxim
                unitats.append(frase[:tall].strip())
                frase = frase[tall:].strip()
            if frase:
                unitats.append(frase)
    trossos, actual = [], ""
    for u in unitats:
        if actual and len(actual) + 1 + len(u) > maxim:
            trossos.append(actual)
            actual = u
        else:
            actual = f"{actual}\n{u}" if actual else u
    if actual:
        trossos.append(actual)
    return trossos


def parteix_tros(text: str) -> list:
    """Parteix un tros en dues meitats, pel final de frase més proper al mig (o
    per una coma o un espai). Torna [text] si és massa curt per partir-lo."""
    text = text.strip()
    if len(text) < EDGE_MIN_CARACTERS_PARTIR:
        return [text]
    mig = len(text) / 2
    for patro in (r"(?<=[.!?…;:»”])\s+|\n", r"(?<=,)\s+", r"\s+"):
        talls = [m for m in re.finditer(patro, text)
                 if len(text) * 0.2 <= m.start() <= len(text) * 0.8]
        if talls:
            t = min(talls, key=lambda m: abs(m.start() - mig))
            return [text[:t.start()].strip(), text[t.end():].strip()]
    return [text]


def _edge_tros(text: str, desti: Path, slug: str, n, total: int) -> bool:
    """Un tros amb la Joana. Si falla dues vegades, es parteix per la meitat i
    cada meitat es prova per separat."""
    if text in _edge_memoria:
        desti.write_bytes(_edge_memoria[text])
        return True
    meitats = parteix_tros(text)
    intents = EDGE_INTENTS_ABANS_DE_PARTIR if len(meitats) == 2 else len(EDGE_PAUSES) + 1
    d_entrada = len(meitats) == 2 and (text in _edge_a_partir or (
        len(_edge_a_partir) >= EDGE_PARTITS_PER_REDUIR and len(text) > EDGE_CARACTERS_REDUITS))
    if not d_entrada:
        if _edge_intents(text, desti, slug, n, total, intents):
            _edge_memoria[text] = desti.read_bytes()
            return True
        if _EDGE_KO or len(meitats) != 2:
            return False
        _edge_a_partir.add(text)
    print(f"{slug}, tros {n}/{total}: es parteix ({len(text)} → {len(meitats[0])} + {len(meitats[1])} caràcters).")
    parts = []
    for lletra, meitat in zip("ab", meitats):
        sub = desti.with_name(f"{desti.stem}{lletra}.mp3")
        if not _edge_tros(meitat, sub, slug, f"{n}{lletra}", total):
            return False
        parts.append(sub.read_bytes())
    desti.write_bytes(b"".join(parts))
    return True


def _edge_intents(text: str, desti: Path, slug: str, n, total: int, intents: int) -> bool:
    """Un tros amb la Joana, amb reintents. True si ha deixat àudio a `desti`.
    Llança Ajornada si s'ha esgotat el temps de la passada."""
    global _EDGE_KO, _edge_perdut
    entrada = desti.with_suffix(".txt")
    entrada.write_text(text, encoding="utf-8")
    for intent in range(intents):
        if _edge_perdut - _peca_inici_perdut >= max(EDGE_SOSTRE_PECA_S, EDGE_SOSTRE_PER_TROS_S * total):
            raise Ajornada(f"el tros {n}/{total} ja ha fet perdre {int(_edge_perdut - _peca_inici_perdut)} s a la peça")
        if _edge_perdut >= EDGE_SOSTRE_S:
            raise Ajornada(f"la Joana ja ha fet perdre {int(_edge_perdut // 60)} min en aquesta passada")
        if intent:
            pausa = EDGE_PAUSES[intent - 1]
            time.sleep(pausa)  # el servei de Microsoft es recupera sol
            _edge_perdut += pausa
        desti.unlink(missing_ok=True)
        inici = time.monotonic()
        try:
            # timeout per intent: sense això, una síntesi penjada bloqueja la run
            # sencera fins al límit del workflow (va passar el 24.07.2026).
            resultat = subprocess.run(
                ["edge-tts", "--voice", EDGE_VEU, "-f", str(entrada), "--write-media", str(desti)],
                timeout=EDGE_TIMEOUT_TROS_S, capture_output=True, text=True,
            )
        except FileNotFoundError:
            print("AVÍS: edge-tts no està instal·lat; la passada es fa amb la Kore.")
            _EDGE_KO = True
            return False
        except subprocess.TimeoutExpired:
            _edge_perdut += time.monotonic() - inici
            print(f"AVÍS: edge-tts penjat amb {slug}, tros {n}/{total} (intent {intent + 1}/{intents}).")
            continue
        if resultat.returncode == 0 and desti.is_file() and desti.stat().st_size > 1000:
            return True
        _edge_perdut += time.monotonic() - inici
        darrera = (resultat.stderr or "").strip().splitlines()[-1:] or ["sense missatge"]
        print(f"AVÍS: edge-tts ha fallat amb {slug}, tros {n}/{total} "
              f"(intent {intent + 1}/{intents}): {darrera[0][:160]}")
        # 403 = Microsoft rebutja la connexió (com del 12 al 23.10.2026). Reintentar
        # no serveix: la resta de la passada va a la Kore.
        if "403" in (resultat.stderr or ""):
            print("AVÍS: Microsoft rebutja la Joana (403); la resta d'aquesta passada es farà amb la Kore.")
            _EDGE_KO = True
            return False
    return False


def _sintetitza_edge(fitxer_text: Path, mp3: Path, slug: str) -> bool:
    """Veu principal (la Joana, edge-tts), a trossos. True si ha deixat un MP3
    vàlid a `mp3`; False si cal passar al recanvi (403 o edge-tts absent).
    Llança Ajornada si la Joana no ha respost però s'ha de tornar a provar."""
    global _peca_inici_perdut
    _peca_inici_perdut = _edge_perdut
    trossos = trossos_edge(fitxer_text.read_text(encoding="utf-8"))
    if not trossos:
        return False
    if time.monotonic() - _INICI_PASSADA >= EDGE_TEMPS_PASSADA_S:
        raise Ajornada(f"la passada ja dura {int((time.monotonic() - _INICI_PASSADA) // 60)} min")
    parts = []
    for n, tros in enumerate(trossos, 1):
        desti = mp3.with_name(f"tros-{n:03d}.mp3")
        if not _edge_tros(tros, desti, slug, n, len(trossos)):
            if _EDGE_KO:
                return False
            raise Ajornada(f"el tros {n}/{len(trossos)} no ha sortit, ni partit")
        parts.append(desti.read_bytes())
    mp3.write_bytes(b"".join(parts))
    return mp3.stat().st_size > MIDA_MINIMA


def _sintetitza_gemini(fitxer_text: Path, mp3: Path, slug: str) -> bool:
    """Primer recanvi (Gemini Kore). True si ha deixat un MP3 vàlid a `mp3`."""
    global _GEMINI_KO
    wav = mp3.with_suffix(".gemini.wav")
    try:
        sintetitza_gemini_wav(fitxer_text.read_text(encoding="utf-8"), wav)
        wav_a_mp3(wav, mp3)
    except GeminiError as exc:
        print(f"AVÍS: Gemini ha fallat amb {slug}: {exc}")
        if exc.persistent:
            print("AVÍS: la resta d'aquesta passada es farà amb la veu de recanvi.")
            _GEMINI_KO = True
        return False
    except Exception as exc:
        print(f"AVÍS: error inesperat amb Gemini a {slug}: {exc}")
        return False
    return mp3.is_file() and mp3.stat().st_size > MIDA_MINIMA


def _sintetitza_piper(fitxer_text: Path, mp3: Path, slug: str) -> bool:
    """Veu local de recanvi (Piper, ca_ES-upc_ona-medium). True si ha deixat un MP3 vàlid."""
    model = PIPER_DIR / f"{PIPER_VOICE}.onnx"
    if not model.is_file():
        print(f"AVÍS: no hi ha la veu de recanvi {model}; {slug} es queda sense MP3.")
        return False
    wav = mp3.with_suffix(".wav")
    # Piper llegeix una frase per línia: un paràgraf per línia, sense línies buides.
    linies = [l.strip() for l in fitxer_text.read_text(encoding="utf-8").splitlines() if l.strip()]
    entrada = mp3.with_name("piper.txt")
    entrada.write_text("\n".join(linies) + "\n", encoding="utf-8")
    try:
        r1 = subprocess.run(
            [sys.executable, "-m", "piper", "-m", str(model), "-i", str(entrada),
             "-f", str(wav), "--sentence-silence", "0.35"],
            timeout=600, capture_output=True, text=True,
        )
        if r1.returncode != 0 or not wav.is_file():
            print(f"AVÍS: Piper ha fallat amb {slug}: {(r1.stderr or '').strip()[-200:]}")
            return False
    except subprocess.TimeoutExpired:
        print(f"AVÍS: la veu de recanvi s'ha penjat amb {slug}.")
        return False
    try:
        wav_a_mp3(wav, mp3)
    except Exception as exc:  # p. ex. lameenc no instal·lat
        print(f"AVÍS: no s'ha pogut passar a MP3 {slug}: {exc}")
        return False
    return mp3.is_file() and mp3.stat().st_size > MIDA_MINIMA


def wav_a_mp3(wav: Path, mp3: Path, kbps: int = 64) -> None:
    """WAV PCM 16 bits → MP3 mono amb lameenc (Python pur: el runner no porta ffmpeg)."""
    import array
    import wave

    import lameenc

    with wave.open(str(wav), "rb") as w:
        canals, amplada, freq = w.getnchannels(), w.getsampwidth(), w.getframerate()
        dades = w.readframes(w.getnframes())
    if amplada != 2:
        raise ValueError(f"WAV de {amplada * 8} bits; s'esperava 16")
    if canals == 2:  # mono, com els MP3 de sempre
        mostres = array.array("h", dades)
        dades = array.array("h", ((mostres[i] + mostres[i + 1]) // 2
                                  for i in range(0, len(mostres) - 1, 2))).tobytes()
        canals = 1
    enc = lameenc.Encoder()
    enc.set_bit_rate(kbps)
    enc.set_in_sample_rate(freq)
    enc.set_channels(canals)
    enc.set_quality(2)
    mp3.write_bytes(enc.encode(dades) + enc.flush())


def sintetitza_i_puja(slug: str, text: str, transport):
    """Sintetitza `text` i el puja a assets/audio/<slug>.mp3.

    Torna True si tot ha anat bé, False si hi ha hagut un error i None si la
    peça s'ha AJORNAT (la Joana no ha respost: es torna a provar a la passada
    següent, sense gastar Kore). Primer la Joana (edge-tts, a trossos). Només
    si Microsoft tanca la porta (403) o edge-tts no hi és, Gemini Kore; i si
    també falla, la veu catalana local de Piper.
    """
    with tempfile.TemporaryDirectory() as td:
        fitxer_text = Path(td) / "text.txt"
        mp3 = Path(td) / "audio.mp3"
        fitxer_text.write_text(text, encoding="utf-8")
        correcte = False
        veu = "Joana"
        if slug in KORE_PER:
            print(f"{slug}: excepció KORE_PER, es fa amb la Kore.")
        if not _EDGE_KO and slug not in KORE_PER:
            try:
                correcte = _sintetitza_edge(fitxer_text, mp3, slug)
            except Ajornada as motiu:
                if not KORE_SI_FALLA:
                    print(f"AJORNAT {slug}: {motiu}; es tornarà a provar amb la Joana (sense Kore).")
                    return None
                correcte = False
        if not correcte and not _GEMINI_KO:
            mp3.unlink(missing_ok=True)
            veu = "Gemini Kore"
            correcte = _sintetitza_gemini(fitxer_text, mp3, slug)
        if not correcte:
            mp3.unlink(missing_ok=True)
            veu = "Piper"
            correcte = _sintetitza_piper(fitxer_text, mp3, slug)
        if not correcte:
            print(f"ERROR sintetitzant {slug} (la peça conserva el lector del navegador)")
            return False
        if transport.puja(mp3, slug):
            print(f"OK {slug}.mp3 ({mp3.stat().st_size // 1024} KB, veu {veu})")
            return True
        print(f"ERROR pujant {slug}.mp3")
        return False


def main() -> int:
    # Sortida linia a linia: dins de GitHub Actions, sense aixo els print()
    # queden retinguts al buffer i el log no es pot seguir (ni diagnosticar
    # si el proces mor pel timeout del job).
    sys.stdout.reconfigure(line_buffering=True)
    transport = tria_transport()
    if transport is None:
        return 1
    fets = saltats = errors = ajornats = 0
    # REFES_EDICIO=1 (entrada «refes_edicio» del workflow, 12.10.2026): torna a
    # sintetitzar TOTES les peces de l'edició actual encara que ja tinguin MP3,
    # p. ex. després de canviar de veu. Només a mà: la passada horària no ho fa.
    refes = os.environ.get("REFES_EDICIO", "") == "1"
    if refes:
        print("Mode «refés l'edició»: es tornen a fer tots els MP3 de l'edició actual.")

    # 0) Regeneració forçada (19.09.2026). Quan es rectifica una notícia ja
    #    publicada, el seu MP3 continua llegint el text antic, perquè la passada
    #    normal salta els àudios que ja són al servidor. Llançant el workflow a
    #    mà amb l'entrada «regenera» (slugs separats per comes), aquestes
    #    notícies es tornen a sintetitzar i el MP3 se sobreescriu. Només actua
    #    amb aquesta entrada: la passada horària no hi entra mai, de manera
    #    que no pot entrar en bucle.
    fets, errors = regenera_forcats(transport, fets, errors)
    forcades = peces_forcades()
    ja_provades = {slug for slug, _, _ in PENDENTS_SEGONA_VOLTA}
    noticies, signades = [], []

    # 1) Les notícies de l'edició (comportament de sempre).
    if ARTICLES.is_file():
        items = json.loads(ARTICLES.read_text(encoding="utf-8")).get("items", [])
        for item in items:
            slug = (item.get("slug") or "").strip()
            if not slug:
                continue
            if slug in ja_provades:
                continue
            if not refes and transport.ja_existeix(slug):
                saltats += 1
                continue
            text = "\n\n".join(
                part for part in (item.get("title", ""), item.get("excerpt", ""), item.get("body", ""))
                if part
            )
            if not text.strip():
                continue
            noticies.append((slug, text, True))
    else:
        print(f"No s'ha trobat {ARTICLES}; cap notícia a sintetitzar.")

    # 2) Peces editorials fixes (anàlisi, tribuna, imatge del dia).
    #    Mai no fan fallar el workflow: si una peça falla, la pàgina conserva
    #    el lector de veu del navegador.
    peces = [(fitxer, prefix, camps, None, None) for fitxer, prefix, camps in PECES_EXTRES]
    # Veus de CIVICAi (opinió i entrevistes de tribuna-arxiu.js, i estudis
    # d'estudis-arxiu.js). Des del 18.10.2026 cada peça té el seu MP3
    # (nom_audio_civicai: civicai-AAAA-MM-DD-<autor>), i es fan totes les dels
    # darrers CIVICAI_DIES dies: dues veus el mateix dia ja no es trepitgen.
    # Abans d'aquella data només es feia la més recent, amb el nom antic
    # (tribuna-/estudi-AAAA-MM-DD), i se saltava si coincidia amb la vigent.
    limit = time.strftime("%Y-%m-%d", time.localtime(time.time() - CIVICAI_DIES * 86400))
    for fitxer, variable, camps, estudi, vigent in (
        (Path("public/tribuna-arxiu.js"), "IA_TRIBUNA_ARXIU", ("title", "excerpt", "body"), False, Path("public/tribuna.js")),
        (Path("public/estudis-arxiu.js"), "IA_ESTUDIS_ARXIU", ("title", "abstract", "body"), True, Path("public/estudis.js")),
    ):
        for serie, (_, des_de, nomes_recents) in SERIES_AMB_AUDIO_PROPI.items():
            for peca in peces_serie(fitxer, variable, serie):
                iso = data_iso(str(peca.get("date", "")))
                if iso >= des_de and (iso >= limit or not nomes_recents):
                    peces.append((fitxer, "", camps, peca, nom_audio_serie(peca, estudi, serie)))
        darrera = darrera_veu_civicai(fitxer, variable)
        iso = data_iso(str(darrera.get("date", "")))
        if darrera and iso and iso < CIVICAI_DES_DE:
            if iso == data_iso(str(llegeix_ia_js(vigent).get("date", ""))):
                print(f"AVÍS: la darrera veu de CIVICAi de {fitxer.name} (nom antic) té la mateixa data que la peça vigent; no se'n fa l'àudio.")
            else:
                peces.append((fitxer, "", camps, darrera, nom_audio_civicai(darrera, estudi)))
    empresa = darrera_veu_empresa()
    if empresa:
        peces.append((Path("public/empresa.js"), "empresa", ("title", "excerpt", "body"), empresa, None))
    for fitxer, prefix, camps, fixa, nom in peces:
        try:
            data = fixa if fixa is not None else llegeix_ia_js(fitxer)
            iso = data_iso(str(data.get("date", "")))
            if not data or not iso:
                continue
            slug = nom or f"{prefix}-{iso}"
            if sense_audio(data):
                print(f"Sense àudio per decisió de l'autor: {slug} (\"audio\": false).")
                continue
            if slug in forcades:
                print(f"Regeneració forçada de {slug}.mp3 (peça)")
            elif not refes and transport.ja_existeix(slug):
                saltats += 1
                continue
            text = "\n\n".join(
                camp_com_a_text(data.get(camp)) for camp in camps if camp_com_a_text(data.get(camp))
            )
            if not text:
                continue
            signades.append((slug, text, False))
        except Exception as exc:  # les peces extres mai no trenquen la resta
            print(f"AVÍS: error inesperat amb {fitxer}: {exc}")

    # 3) Primera volta, alternant notícies i peces signades, i segona volta amb
    #    les que s'han encallat (els trossos ja fets s'aprofiten).
    for volta in (1, 2):
        cua = alterna(noticies, signades) if volta == 1 else list(PENDENTS_SEGONA_VOLTA)
        if volta == 2:
            PENDENTS_SEGONA_VOLTA.clear()
            if cua:
                print(f"--- Segona volta: {len(cua)} peces ajornades.")
        for slug, text, es_noticia in cua:
            try:
                resultat = sintetitza_i_puja(slug, text, transport)
            except Exception as exc:
                if es_noticia:
                    raise
                print(f"AVÍS: error inesperat amb {slug}: {exc}")
                continue
            if resultat:
                fets += 1
            elif resultat is None:
                PENDENTS_SEGONA_VOLTA.append((slug, text, es_noticia))
            elif es_noticia:
                errors += 1
            else:
                print(f"AVÍS: no s'ha pogut generar l'àudio de {slug} (no bloqueja res).")
    ajornats = len(PENDENTS_SEGONA_VOLTA)

    print(f"---\nGenerats: {fets} · Ja existien: {saltats} · Ajornats (la Joana no ha respost): {ajornats} · Errors: {errors}")
    # Els ajornats no fan fallar el workflow: si fallés, GitHub deixa de llançar
    # la passada horària (vegeu PUBLICACIO_I_XARXES_DE_SEGURETAT) i no es
    # repescarien.
    # Si alguna pujada de NOTÍCIA ha fallat, marquem el workflow com a fallit
    # perquè es vegi i es pugui reexecutar.
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
