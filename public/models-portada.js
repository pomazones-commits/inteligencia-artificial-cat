/* Banda «Què hi ha de nou als models» de la portada (30.11.2026, decisió d'en Rafael).
   Una targeta per model amb la seva novetat més recent de l'hemeroteca.
   Dades: /models-portada.php (regles a inc/models.php). Estils: models-portada.css
   (i, només al mòbil, mobil.css). Amagada si hi ha menys de 3 targetes. */
(function () {
  'use strict';
  var MINIM = 3;
  function el(tag, classe, text) {
    var n = document.createElement(tag);
    if (classe) n.className = classe;
    if (text) n.textContent = text;
    return n;
  }
  function pinta(dades) {
    var banda = document.getElementById('models');
    var graella = document.getElementById('models-graella');
    if (!banda || !graella || !dades || !Array.isArray(dades.models)) return;
    var models = dades.models.filter(function (m) { return m && m.nom && m.url && m.novetat && m.novetat.titol; });
    if (models.length < MINIM) return;
    graella.textContent = '';
    models.forEach(function (m) {
      var t = el('article', 'model-targeta');
      if (m.color) t.style.setProperty('--model-color', m.color);
      var cap = el('header', 'model-targeta__cap');
      var logo;
      if (m.logo) {
        logo = el('img', 'model-targeta__logo');
        logo.src = m.logo; logo.alt = ''; logo.width = 28; logo.height = 28; logo.loading = 'lazy';
      } else {
        logo = el('span', 'model-targeta__logo model-targeta__logo--inicial', m.nom.charAt(0));
        logo.setAttribute('aria-hidden', 'true');
      }
      cap.appendChild(logo);
      var nom = el('a', 'model-targeta__nom', m.nom);
      nom.href = m.url;
      cap.appendChild(nom);
      if (m.empresa) cap.appendChild(el('span', 'model-targeta__empresa', m.empresa));
      t.appendChild(cap);
      if (m.referencia) t.appendChild(el('p', 'model-targeta__ref', m.referencia));
      t.appendChild(el('p', 'model-targeta__quan', 'Novetat · ' + m.novetat.fa));
      var h3 = el('h3', 'model-targeta__titol');
      var a = el('a', '', m.novetat.titol);
      a.href = m.novetat.url;
      h3.appendChild(a);
      t.appendChild(h3);
      var fitxa = el('a', 'model-targeta__fitxa', 'Què pot fer →');
      fitxa.href = m.url;
      t.appendChild(fitxa);
      graella.appendChild(t);
    });
    banda.hidden = false;
  }
  function carrega() {
    fetch('/models-portada.php', { credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(pinta)
      .catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', carrega);
  else carrega();
})();
