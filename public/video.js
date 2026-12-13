/* Vídeos associats a les notícies (prova pilot des del 06.10.2026).
 *
 * La pàgina de l'article mostra una miniatura amb un botó. El reproductor de
 * YouTube (pesat) no es carrega fins que el vídeo és a la pantalla (des del
 * 13.12.2026; abans, en fer-hi clic, i calia tocar-lo dues vegades): així no
 * alenteix la pàgina al Quest ni a l'iPad. Es fa servir el domini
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

  // 13.12.2026 (en Rafael: «s'ha d'apretar el reproductor 2 vegades»). Abans el
  // reproductor de YouTube es creava en fer clic a la miniatura, i com que l'API
  // es carrega de manera asíncrona, quan el vídeo era a punt el navegador ja no
  // ho comptava com a gest del lector (l'iPad i l'iPhone no deixen mai que un
  // iframe de YouTube arrenqui amb so sense un toc a dins): calia un segon toc al
  // botó de YouTube. Ara el reproductor es prepara, sense arrencar, quan el vídeo
  // entra a la pantalla, i queda amagat sota la miniatura fins que és a punt; el
  // primer toc del lector ja cau al botó de YouTube. Si el lector fa clic abans
  // que sigui a punt (o el navegador no té IntersectionObserver), es fa com
  // abans: es crea amb autoplay i es demana playVideo().
  const ALLOW = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';

  function plainIframe(frame, id, title, autoplay) {
    const iframe = document.createElement('iframe');
    const params = autoplay ? PARAMS : PARAMS.replace('autoplay=1&', '');
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${params}`;
    iframe.title = title;
    iframe.allow = ALLOW;
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    return iframe;
  }

  // Treu la miniatura i deixa el reproductor al davant.
  function mostra(frame) {
    frame.classList.remove('is-loading');
    const boto = frame.querySelector('.iac-video__play');
    if (boto) boto.remove();
  }

  function prepara(button, autoplay) {
    const frame = button.closest('.iac-video__frame');
    const id = button.dataset.videoId;
    const lang = button.dataset.videoLang || '';
    const title = button.dataset.videoTitle || 'Vídeo de YouTube';
    if (!frame || !/^[A-Za-z0-9_-]{11}$/.test(id || '')) return;
    if (frame.__iacVideo) return;
    const estat = frame.__iacVideo = { volReproduir: !!autoplay, player: null, aPunt: false };

    const senseApi = () => {
      if (estat.aPunt) return;
      frame.querySelectorAll(':scope > iframe, :scope > div:not(.iac-video__play)').forEach(n => n.remove());
      const iframe = plainIframe(frame, id, title, estat.volReproduir);
      frame.prepend(iframe);
      iframe.addEventListener('load', () => { estat.aPunt = true; mostra(frame); }, { once: true });
    };
    // Vídeo ja en català: no cal tocar els subtítols.
    if (lang === 'ca') { senseApi(); return; }

    loadApi().then(YT => {
      const target = document.createElement('div');
      frame.prepend(target);
      const player = estat.player = new YT.Player(target, {
        host: 'https://www.youtube-nocookie.com',
        videoId: id,
        playerVars: {
          autoplay: estat.volReproduir ? 1 : 0, rel: 0, playsinline: 1, hl: 'ca', cc_lang_pref: 'ca', cc_load_policy: 1,
          origin: window.location.origin
        },
        events: {
          onReady: event => {
            const iframe = event.target.getIframe();
            iframe.title = title;
            iframe.allow = ALLOW;
            estat.aPunt = true;
            mostra(frame);
            if (estat.volReproduir) {
              try { event.target.playVideo(); } catch { /* el navegador pot demanar un toc */ }
            }
          },
          // El mòdul de subtítols es carrega quan comença el vídeo.
          onApiChange: () => { catalanCaptions(player); },
          onStateChange: event => { if (event.data === 1) vigilaCatala(player); }
        }
      });
    }).catch(senseApi);
  }

  function play(button) {
    const frame = button.closest('.iac-video__frame');
    if (!frame) return;
    frame.classList.add('is-loading');
    const estat = frame.__iacVideo;
    if (!estat) { prepara(button, true); return; }
    estat.volReproduir = true;
    if (estat.aPunt) {
      mostra(frame);
      try { estat.player && estat.player.playVideo(); } catch { /* cal el toc al botó de YouTube */ }
    }
  }

  // Prepara el reproductor quan el vídeo entra a la pantalla. Només si hi és
  // mig segon: si el lector passa de llarg fent córrer la pàgina (a /videos n'hi
  // ha molts), no se'n carrega cap.
  const vigilats = new WeakSet();
  const observador = 'IntersectionObserver' in window ? new IntersectionObserver(entrades => {
    entrades.forEach(entrada => {
      const frame = entrada.target;
      if (entrada.isIntersecting) {
        frame.__iacEspera = setTimeout(() => {
          observador.unobserve(frame);
          const boto = frame.querySelector('.iac-video__play');
          if (boto) prepara(boto, false);
        }, 500);
      } else {
        clearTimeout(frame.__iacEspera);
      }
    });
  }, { rootMargin: '100px 0px' }) : null;

  function vigila(arrel) {
    if (!observador) return;
    (arrel || document).querySelectorAll('.iac-video__frame').forEach(frame => {
      if (vigilats.has(frame) || !frame.querySelector('.iac-video__play')) return;
      vigilats.add(frame);
      observador.observe(frame);
    });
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
        ' Per veure els subtítols en català: ⚙ Configuració › Subtítols › Traducció automàtica › Català (YouTube no deixa que el web els hi posi sol). '
      : '') + 'El reproductor de YouTube (youtube-nocookie.com) es carrega quan el vídeo apareix a la pantalla.'));
    contenidor.appendChild(sec);
    vigila(sec);
    return sec;
  }
  window.IAVideo = { pinta };

  document.addEventListener('click', event => {
    const button = event.target.closest('.iac-video__play');
    if (!button) return;
    event.preventDefault();
    play(button);
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => vigila());
  else vigila();
})();
