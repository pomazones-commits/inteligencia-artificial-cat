/* Vídeo del dia a la capçalera de la portada (23.12.2026, encàrrec d'en Rafael).
 *
 * Al costat d'«Intel·ligència artificial, al dia», el resum en vídeo ocupa el lloc de
 * la imatge del dia des que es publica al vespre fins que surt l'edició de l'endemà
 * (la de les 06.05). Les dades són a data/video-del-dia.json, que escriu
 * automation/scripts/video-del-dia.mjs. Si falta o ha caducat, es veu la imatge del dia.
 * El crida app.js. */
(() => {
  const madrid = ara => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(ara).map(x => [x.type, x.value]));
    return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
  };

  // Vigent: el mateix dia, o l'endemà mentre no hagi sortit l'edició nova. El límit de les
  // 07:00 és per si aquell matí el lot fallés: un vídeo d'ahir no s'ha de quedar tot el dia.
  function vigent(video, edicio, ara = new Date()) {
    if (!video || !/^[A-Za-z0-9_-]{11}$/.test(String(video.id || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(video.date || ''))) return false;
    if (edicio && edicio > video.date) return false;
    const { dia, hora } = madrid(ara);
    if (dia === video.date) return true;
    const endema = new Date(Date.parse(`${video.date}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
    return dia === endema && hora < (edicio ? '07:00' : '06:05');
  }

  function pinta(figura, video) {
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    const [any, mes, dia] = video.date.split('-');
    const titol = String(video.titol || 'El resum del dia en vídeo');
    const sec = el('section', 'video-dia');
    sec.id = 'video-dia';
    sec.setAttribute('aria-labelledby', 'video-dia-titol');
    const marc = el('div', 'video-dia__marc');
    marc.style.backgroundImage = `url("https://i.ytimg.com/vi/${video.id}/hqdefault.jpg")`;
    const iframe = document.createElement('iframe');
    iframe.title = titol;
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    // El reproductor és pesat: es demana quan la resta de la portada ja s'ha carregat.
    const carrega = () => { iframe.src = `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&playsinline=1&hl=ca`; };
    if (document.readyState === 'complete') carrega(); else window.addEventListener('load', carrega, { once: true });
    marc.append(iframe);
    const text = el('div', 'video-dia__text');
    // La data ja és a l'etiqueta: a la portada n'hi ha prou amb el ganxo del títol.
    const h = el('h2', '', titol.replace(/:\s*les notícies d['’]IA del .*$/i, ''));
    h.id = 'video-dia-titol';
    const peu = el('p', 'video-dia__peu');
    const yt = el('a', '', 'Mira\'l a YouTube ↗');
    yt.href = `https://www.youtube.com/watch?v=${video.id}`;
    yt.target = '_blank';
    yt.rel = 'noopener noreferrer';
    const imatge = el('a', '', 'La imatge del dia →');
    imatge.href = './imatge-del-dia.php';
    peu.append(yt, imatge);
    text.append(el('p', 'video-dia__data', `El dia en vídeo · ${dia}.${mes}.${any}`), h, peu, el('small', '', 'Presentador, veu i imatges generats amb IA'));
    sec.append(marc, text);
    figura.hidden = true;
    figura.after(sec);
  }

  window.IAVideoDia = { vigent, pinta };
})();
