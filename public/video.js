/* Vídeos associats a les notícies (prova pilot des del 06.10.2026).
 *
 * La pàgina de l'article només mostra una miniatura amb un botó. El reproductor
 * de YouTube (pesat, i amb galetes de Google) no es carrega fins que el lector
 * hi fa clic: així no alenteix la pàgina al Quest ni a l'iPad i no hi ha cap
 * galeta abans que el lector decideixi mirar el vídeo. Es fa servir el domini
 * youtube-nocookie.com.
 *
 * Subtítols: el reproductor s'obre amb la interfície en català i els subtítols
 * activats (hl=ca, cc_lang_pref=ca, cc_load_policy=1). Si el vídeo té pista en
 * català, la tria; si no, intenta activar la traducció automàtica de YouTube
 * al català. Aquesta segona part no és documentada per Google: si no funciona,
 * el lector té la indicació escrita sota el vídeo per activar-la a mà.
 */
(() => {
  const PARAMS = 'autoplay=1&rel=0&playsinline=1&hl=ca&cc_lang_pref=ca&cc_load_policy=1';
  let apiPromise = null;

  function loadApi() {
    if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
    if (apiPromise) return apiPromise;
    apiPromise = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof previous === 'function') previous();
        resolve(window.YT);
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => reject(new Error('iframe_api'));
      document.head.appendChild(script);
      setTimeout(() => reject(new Error('timeout')), 5000);
    });
    return apiPromise;
  }

  // Demana els subtítols en català i diu si ara mateix ho són (pista pròpia en
  // català o traducció automàtica de YouTube al català).
  function catalanCaptions(player) {
    try {
      try { player.loadModule('captions'); } catch { /* ja carregat */ }
      const tracks = player.getOption('captions', 'tracklist') || [];
      if (!tracks.length) return false;
      if (esCatala(player)) return true;
      const own = tracks.find(track => (track.languageCode || '').toLowerCase().startsWith('ca'));
      if (own) {
        player.setOption('captions', 'track', { languageCode: own.languageCode });
      } else {
        // Traducció automàtica de YouTube a partir de la pista original (millor
        // la feta per persones que l'automàtica).
        const base = tracks.find(track => track.kind !== 'asr') || tracks[0];
        player.setOption('captions', 'track', {
          languageCode: base.languageCode,
          translationLanguage: { languageCode: 'ca', languageName: 'Català' }
        });
      }
      return esCatala(player);
    } catch {
      return false;
    }
  }

  function esCatala(player) {
    try {
      const actual = player.getOption('captions', 'track') || {};
      const tl = actual.translationLanguage && actual.translationLanguage.languageCode;
      return String(tl || actual.languageCode || '').toLowerCase().startsWith('ca');
    } catch {
      return false;
    }
  }

  // 13.12.2026 (vídeo d'OpenAI que sortia en anglès): YouTube carrega la seva
  // pista per defecte uns segons després d'arrencar i trepitjava la nostra tria.
  // Ara s'insisteix cada segon durant els primers 20 segons de reproducció i,
  // un cop en català, encara es vigila 8 segons més per si YouTube la canvia.
  // Després es deixa estar: si el lector tria una altra llengua, mana ell.
  function vigilaCatala(player) {
    if (player.__vigilaCatala) return;
    player.__vigilaCatala = true;
    let intents = 0;
    let confirmats = 0;
    const t = setInterval(() => {
      intents += 1;
      if (catalanCaptions(player)) confirmats += 1;
      if (confirmats >= 8 || intents >= 28) clearInterval(t);
    }, 1000);
  }

  function plainIframe(frame, id, title) {
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${PARAMS}`;
    iframe.title = title;
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.replaceChildren(iframe);
  }

  function play(button) {
    const frame = button.closest('.iac-video__frame');
    const id = button.dataset.videoId;
    const lang = button.dataset.videoLang || '';
    const title = button.dataset.videoTitle || 'Vídeo de YouTube';
    if (!frame || !/^[A-Za-z0-9_-]{11}$/.test(id || '')) return;
    frame.classList.add('is-loading');
    // Vídeo ja en català: no cal tocar els subtítols.
    if (lang === 'ca') { plainIframe(frame, id, title); return; }

    loadApi().then(YT => {
      const target = document.createElement('div');
      frame.replaceChildren(target);
      const player = new YT.Player(target, {
        host: 'https://www.youtube-nocookie.com',
        videoId: id,
        playerVars: {
          autoplay: 1, rel: 0, playsinline: 1, hl: 'ca', cc_lang_pref: 'ca', cc_load_policy: 1,
          origin: window.location.origin
        },
        events: {
          onReady: event => {
            const iframe = event.target.getIframe();
            iframe.title = title;
            try { event.target.playVideo(); } catch { /* el navegador pot demanar un segon toc */ }
          },
          // El mòdul de subtítols es carrega quan comença el vídeo.
          onApiChange: () => { catalanCaptions(player); },
          onStateChange: event => { if (event.data === 1) vigilaCatala(player); }
        }
      });
    }).catch(() => plainIframe(frame, id, title));
  }

  // Vídeo relacionat a una peça signada (13.12.2026): tribuna.html, estudi.html i
  // empresa.html el pinten sota el text amb el mateix format que article.php.
  // Tot amb el DOM, mai amb innerHTML. v = { id, titol, canal, canalUrl, idioma, resum, miniatura }.
  const IDIOMES = { ca: 'català', en: 'anglès', es: 'castellà', fr: 'francès', de: 'alemany', it: 'italià', pt: 'portuguès' };
  function pinta(contenidor, v, opcions = {}) {
    if (!contenidor || !v || !/^[A-Za-z0-9_-]{11}$/.test(String(v.id || ''))) return null;
    const titol = String(v.titol || '').trim();
    const idioma = String(v.idioma || 'en').toLowerCase();
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    const enllac = (href, text) => { const a = el('a', '', text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
    const sec = el('section', 'iac-video');
    sec.setAttribute('aria-labelledby', 'video-title');
    const h = el('h2', '', opcions.encapcalament || 'Vídeo relacionat');
    h.id = 'video-title';
    sec.appendChild(h);
    const frame = el('div', 'iac-video__frame');
    const boto = el('button', 'iac-video__play');
    boto.type = 'button';
    boto.dataset.videoId = v.id;
    boto.dataset.videoLang = idioma;
    boto.dataset.videoTitle = titol || 'Vídeo de YouTube';
    boto.setAttribute('aria-label', 'Reprodueix el vídeo' + (titol ? ': ' + titol : ''));
    const img = document.createElement('img');
    img.src = /^\/assets\/videos\/[A-Za-z0-9_-]{11}\.jpg$/.test(String(v.miniatura || '')) ? v.miniatura : `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`;
    img.alt = ''; img.loading = 'lazy'; img.width = 480; img.height = 360;
    const icona = el('span', 'iac-video__icon');
    icona.setAttribute('aria-hidden', 'true');
    boto.append(img, icona);
    frame.appendChild(boto);
    sec.appendChild(frame);
    const meta = el('p', 'iac-video__meta');
    if (titol) { meta.appendChild(el('strong', '', titol)); meta.appendChild(document.createTextNode(' · ')); }
    if (v.canal) {
      meta.appendChild(/^https:\/\/(www\.)?youtube\.com\//.test(String(v.canalUrl || '')) ? enllac(v.canalUrl, v.canal) : document.createTextNode(v.canal));
      meta.appendChild(document.createTextNode(' · '));
    }
    meta.appendChild(enllac(`https://www.youtube.com/watch?v=${v.id}`, 'YouTube ↗'));
    sec.appendChild(meta);
    if (v.resum) sec.appendChild(el('p', 'iac-video__resum', String(v.resum)));
    sec.appendChild(el('p', 'iac-video__nota', (idioma !== 'ca'
      ? (IDIOMES[idioma] ? `Vídeo en ${IDIOMES[idioma]}.` : 'Vídeo en una altra llengua.') +
        ' Els subtítols en català són la traducció automàtica de YouTube i poden trigar uns segons a sortir; si no hi surten: ⚙ Configuració › Subtítols › Traducció automàtica › Català. '
      : '') + 'El reproductor de YouTube només es carrega quan hi fas clic.'));
    contenidor.appendChild(sec);
    return sec;
  }
  window.IAVideo = { pinta };

  document.addEventListener('click', event => {
    const button = event.target.closest('.iac-video__play');
    if (!button) return;
    event.preventDefault();
    play(button);
  });
})();
