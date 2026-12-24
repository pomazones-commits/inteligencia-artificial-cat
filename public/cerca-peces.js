/* Cercador de peces de col·laboradors a /autors (24.12.2026).
   Busca al títol, l'autor, el càrrec, l'entradeta i el text sencer. Mateix criteri que
   l'hemeroteca (arxiu.html): sense accents, "frase entre cometes", hi han de ser tots els mots.
   L'índex (peces-cerca.php) només es baixa quan algú toca el cercador. Tot amb el DOM, mai innerHTML. */
(function () {
  var form = document.getElementById('peces-cerca');
  if (!form) return;
  var camp = document.getElementById('peces-q');
  var tema = document.getElementById('peces-tema');
  var neteja = document.getElementById('peces-neteja');
  var estat = document.getElementById('peces-estat');
  var llista = document.getElementById('peces-resultats');
  var signatures = document.getElementById('autors-bloc');
  var peces = null, carrega = null;
  form.hidden = false;

  // Caràcter a caràcter: la llargada no canvia i les posicions serveixen per subratllar.
  function net(s) {
    return Array.prototype.map.call(String(s || ''), function (c) {
      var a = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      if (a.length !== 1) a = c;
      if ('\u2018\u2019\u201b\u00b4`'.indexOf(a) > -1) return "'";
      if ('\u201c\u201d\u00ab\u00bb'.indexOf(a) > -1) return '"';
      return a === '\u2013' || a === '\u2014' ? '-' : a;
    }).join('');
  }
  // «intelligencia» ha de trobar «intel·ligència», i a l'inrevés.
  function termes(q) {
    var out = [], re = /"([^"]+)"|([^\s"]+)/g, m;
    q = net(q);
    while ((m = re.exec(q))) {
      var t = (m[1] || m[2]).trim();
      if (!t) continue;
      var v = [t];
      if (t.indexOf('ll') > -1) v.push(t.replace(/ll/g, 'l\u00b7l'));
      if (t.indexOf('l\u00b7l') > -1) v.push(t.replace(/l\u00b7l/g, 'll'));
      out.push(v);
    }
    return out;
  }
  function hiEs(text, v) { return v.some(function (t) { return text.indexOf(t) > -1; }); }
  function totsHiSon(text, ts) { return ts.every(function (v) { return hiEs(text, v); }); }

  function el(tag, classe, text) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (text) e.textContent = text;
    return e;
  }
  function marca(node, text, ts) {
    var n = net(text), pos = 0;
    while (pos < text.length) {
      var ini = -1, fi = 0;
      ts.forEach(function (v) { v.forEach(function (t) {
        var i = n.indexOf(t, pos);
        if (i > -1 && (ini < 0 || i < ini || (i === ini && i + t.length > fi))) { ini = i; fi = i + t.length; }
      }); });
      if (ini < 0) break;
      node.appendChild(document.createTextNode(text.slice(pos, ini)));
      node.appendChild(el('mark', '', text.slice(ini, fi)));
      pos = fi;
    }
    node.appendChild(document.createTextNode(text.slice(pos)));
    return node;
  }
  // Fragment del text al voltant del primer mot que no surt ni al títol ni a l'entradeta.
  function fragment(p, ts) {
    var v = ts.filter(function (x) { return !hiEs(p.nCap, x); })[0];
    if (!v) return '';
    var i = Math.min.apply(null, v.map(function (t) { var k = p.nCos.indexOf(t); return k < 0 ? Infinity : k; }));
    if (!isFinite(i)) return '';
    var a = Math.max(0, i - 90), b = Math.min(p.cos.length, i + 130);
    if (a) a = p.cos.indexOf(' ', a) + 1;
    if (b < p.cos.length) b = Math.max(p.cos.lastIndexOf(' ', b), i + v[0].length);
    if (a > i) a = i;
    return (a ? '… ' : '') + p.cos.slice(a, b).replace(/\s+/g, ' ') + (b < p.cos.length ? ' …' : '');
  }
  function data(iso) {
    var d = new Date(iso + 'T12:00:00');
    return isNaN(d) ? '' : d.toLocaleDateString('ca', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function baixa() {
    if (!carrega) {
      carrega = fetch('/peces-cerca.php').then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      }).then(function (d) {
        d.peces.forEach(function (p) {
          p.nQui = net(p.autor + ' ' + p.titol);
          p.nCap = p.nQui + ' ' + net(p.rol + ' ' + p.resum + ' ' + p.seccio);
          p.nCos = net(p.cos);
        });
        peces = d.peces;
      }).catch(function (e) { carrega = null; throw e; });
    }
    return carrega;
  }

  function fitxa(p, ts) {
    var li = el('li', 'peca-trobada' + (p.foto ? '' : ' peca-trobada--sense-foto'));
    if (p.foto) {
      var img = el('img');
      img.src = p.foto; img.alt = ''; img.loading = 'lazy';
      li.appendChild(img);
    }
    var cos = el('div');
    cos.appendChild(el('span', 'fitxa__meta', [p.seccio, data(p.iso)].filter(Boolean).join(' · ')));
    var h = el('h3'), a = el('a');
    a.href = p.cami;
    h.appendChild(marca(a, p.titol, ts));
    cos.appendChild(h);
    var qui = el('p', 'peca-trobada__qui');
    qui.appendChild(marca(el('strong'), p.autor, ts));
    if (p.rol) marca(qui, ' · ' + p.rol, ts);
    cos.appendChild(qui);
    var tros = fragment(p, ts);
    cos.appendChild(marca(el('p', tros ? 'peca-trobada__tros' : ''), tros || p.resum, ts));
    li.appendChild(cos);
    return li;
  }

  function pinta() {
    var q = camp.value.trim(), ts = termes(q), t = tema.value, actiu = ts.length > 0 || t !== '';
    neteja.hidden = !actiu;
    var u = new URL(location.href);
    if (q) u.searchParams.set('q', q); else u.searchParams.delete('q');
    if (t) u.searchParams.set('tema', t); else u.searchParams.delete('tema');
    history.replaceState(history.state, '', u);
    if (!actiu) {
      llista.textContent = ''; estat.textContent = '';
      llista.hidden = true; signatures.hidden = false;
      return;
    }
    if (!peces) {
      estat.textContent = 'Carregant les peces…';
      baixa().then(pinta, function () { estat.textContent = 'No s’han pogut carregar les peces. Torna-ho a provar d’aquí a un moment.'; });
      return;
    }
    // Primer les que ho porten a l'autor o el títol; després a l'entradeta; després al text.
    var grups = [[], [], []];
    peces.forEach(function (p) {
      if (t && p.tema !== t) return;
      if (totsHiSon(p.nQui, ts)) grups[0].push(p);
      else if (totsHiSon(p.nCap, ts)) grups[1].push(p);
      else if (totsHiSon(p.nCap + ' ' + p.nCos, ts)) grups[2].push(p);
    });
    var trobades = grups[0].concat(grups[1], grups[2]);
    estat.textContent = trobades.length
      ? trobades.length + (trobades.length === 1 ? ' peça trobada' : ' peces trobades')
      : 'Cap peça trobada. Prova-ho amb menys paraules o amb un altre tema.';
    llista.textContent = '';
    trobades.forEach(function (p) { llista.appendChild(fitxa(p, ts)); });
    llista.hidden = !trobades.length;
    signatures.hidden = true;
  }

  var espera;
  camp.addEventListener('focus', function () { baixa().catch(function () {}); });
  camp.addEventListener('input', function () { clearTimeout(espera); espera = setTimeout(pinta, 150); });
  tema.addEventListener('change', pinta);
  form.addEventListener('submit', function (e) { e.preventDefault(); clearTimeout(espera); pinta(); });
  neteja.addEventListener('click', function () { camp.value = ''; tema.value = ''; pinta(); camp.focus(); });

  var inici = new URLSearchParams(location.search);
  camp.value = inici.get('q') || '';
  tema.value = inici.get('tema') || '';
  if (tema.selectedIndex < 0) tema.value = '';
  if (camp.value || tema.value) pinta();
})();
