<?php
declare(strict_types=1);
// ---------------------------------------------------------------------------
// Adreça fixa de cada peça editorial (24.09.2026).
//
//   /tribuna/<id>   /estudis/<id>   /analisi/<id>   /quadern/<id>   /reflexio/<AAAA-MM-DD>
//
// (regles de reescriptura a .htaccess → peca.php?tipus=…&id=…)
//
// No duplica cap plantilla: serveix la MATEIXA pàgina de sempre (tribuna.html,
// estudi.html…) amb tres retocs fets al servidor:
//   1. <base href="/">, perquè les rutes relatives («./tribuna.js») funcionin
//      des de /tribuna/<id>;
//   2. títol, descripció, Open Graph, canònica i JSON-LD de la peça concreta
//      (WhatsApp, LinkedIn o X no executen JavaScript: sense això la vista
//      prèvia deia «La tribuna · …» per a totes les peces);
//   3. window.IA_PECA = {tipus, idx}, que la pàgina fa servir en lloc de ?arxiu=N.
// Les adreces antigues (tribuna.html?arxiu=N) continuen funcionant.
// ---------------------------------------------------------------------------

require __DIR__ . '/inc/peces.php';

$seccions = iacat_seccions();
$tipus = (string) ($_GET['tipus'] ?? '');
$id = preg_replace('/[^a-z0-9-]/', '', strtolower((string) ($_GET['id'] ?? '')));
$seccio = $seccions[$tipus] ?? null;
$peca = $seccio ? iacat_troba($tipus, (string) $id) : null;

header('Content-Type: text/html; charset=utf-8');

if (!$seccio || !$peca) {
    http_response_code(404);
    $destiNom = $seccio ? $seccio['nom'] : 'la portada';
    $desti = $seccio ? '/' . $seccio['arxiuHtml'] : '/';
    echo '<!doctype html><html lang="ca"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<meta name="robots" content="noindex"><title>Peça no trobada · intel·ligència artificial.cat</title>'
        . '<link rel="stylesheet" href="/fonts.css?v=2026112601"><link rel="stylesheet" href="/editorial.css?v=2026112602"></head>'
        . '<body class="editorial-body"><main class="editorial-shell editorial-main"><p class="editorial-kicker">ERROR 404</p>'
        . '<h1>Aquesta peça no hi és.</h1><p class="editorial-lede">Potser s’ha retirat o l’adreça no és correcta. '
        . 'Pots buscar-la a <a href="' . iacat_e($desti) . '">' . iacat_e($destiNom) . '</a>.</p></main></body></html>';
    exit;
}

$fitxer = __DIR__ . '/' . $seccio['html'];
$html = is_file($fitxer) ? (string) file_get_contents($fitxer) : '';
if ($html === '') { http_response_code(500); exit; }

$item = $peca['item'];
// Vídeo relacionat (13.12.2026): si la peça no porta camp «video», el que la sessió
// editorial li ha lligat a data/videos.json (workflow videos.yml, camp "peca" = "<tipus>/<id>").
if (empty($item['video']) && is_file(__DIR__ . '/data/videos.json')) {
    $videosRecollits = json_decode((string) file_get_contents(__DIR__ . '/data/videos.json'), true);
    foreach ((array) ($videosRecollits['videos'] ?? []) as $recollit) {
        if (!is_array($recollit) || ($recollit['peca'] ?? '') !== $tipus . '/' . $peca['id']) { continue; }
        $vid = (string) ($recollit['id'] ?? '');
        if (!preg_match('/^[A-Za-z0-9_-]{11}$/', $vid)) { continue; }
        $canalId = (string) ($recollit['canalId'] ?? '');
        $canalUrl = (string) ($recollit['canalUrl'] ?? '');
        $item['video'] = [
            'id' => $vid,
            'titol' => (string) ($recollit['titol'] ?? ''),
            'canal' => (string) ($recollit['canal'] ?? ''),
            'canalUrl' => preg_match('#^https://(www\.)?youtube\.com/#', $canalUrl) ? $canalUrl
                : (preg_match('/^UC[A-Za-z0-9_-]{22}$/', $canalId) ? 'https://www.youtube.com/channel/' . $canalId : ''),
            'idioma' => (string) ($recollit['idioma'] ?? 'en'),
            'resum' => (string) ($recollit['resum'] ?? ''),
            'miniatura' => is_file(__DIR__ . '/assets/videos/' . $vid . '.jpg') ? '/assets/videos/' . $vid . '.jpg' : '',
        ];
        break;
    }
}
$titolPagina = $peca['titol'] . ' · intel·ligència artificial.cat';
$descripcio = trim(preg_replace('/\s+/', ' ', (string) preg_replace('/\*{1,2}(?=\S)([^*\n]*?\S)\*{1,2}/u', '$1', (string) $peca['resum'])) ?? ''); // sense asteriscs de cursiva (22.11.2026)
if ($descripcio === '') { $descripcio = $seccio['nom'] . ' a intel·ligènciaartificial.cat.'; }
if (function_exists('mb_strlen') && mb_strlen($descripcio) > 300) { $descripcio = rtrim(mb_substr($descripcio, 0, 297)) . '…'; }
$url = $peca['url'];

// JSON-LD de la peça.
$autor = $peca['autor'] !== ''
    ? ['@type' => 'Person', 'name' => $peca['autor']] + (!empty($item['role']) ? ['jobTitle' => (string) $item['role']] : [])
    : ['@type' => 'Organization', 'name' => 'Redacció IA.cat', 'url' => IACAT_BASE . '/redaccio.html'];
if ($peca['autor'] !== '') { $autor['url'] = IACAT_BASE . '/autor/' . iacat_slug($peca['autor']); }
if ($peca['autor'] !== '' && ($afiliacio = iacat_afiliacio($item))) { $autor['affiliation'] = $afiliacio; }
$article = [
    '@type' => $tipus === 'estudis' ? 'ScholarlyArticle' : ($tipus === 'tribuna' ? 'OpinionNewsArticle' : 'Article'),
    'headline' => $peca['titol'],
    'description' => $descripcio,
    'url' => $url,
    'mainEntityOfPage' => $url,
    'inLanguage' => 'ca',
    'author' => $autor,
    'isPartOf' => ['@type' => 'CreativeWorkSeries', 'name' => $seccio['nom'], 'url' => IACAT_BASE . '/' . $seccio['arxiuHtml']],
    'publisher' => ['@type' => 'NewsMediaOrganization', 'name' => 'intel·ligènciaartificial.cat', 'url' => IACAT_BASE . '/'],
];
if ($peca['dataIso'] !== '') { $article['datePublished'] = $peca['dataIso']; }
if (!empty($item['photo']) && is_string($item['photo'])) {
    $article['image'] = IACAT_BASE . '/' . ltrim(preg_replace('#^\./#', '', $item['photo']) ?? '', '/');
}
if (!empty($item['keywords']) && is_array($item['keywords'])) { $article['keywords'] = implode(', ', array_map('strval', $item['keywords'])); }
$jsonld = [
    '@context' => 'https://schema.org',
    '@graph' => [
        $article,
        ['@type' => 'BreadcrumbList', 'itemListElement' => [
            ['@type' => 'ListItem', 'position' => 1, 'name' => 'Portada', 'item' => IACAT_BASE . '/'],
            ['@type' => 'ListItem', 'position' => 2, 'name' => $seccio['nom'], 'item' => IACAT_BASE . '/' . $seccio['arxiuHtml']],
            ['@type' => 'ListItem', 'position' => 3, 'name' => $peca['titol'], 'item' => $url],
        ]],
    ],
];
$jsonldText = json_encode($jsonld, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG);

$e = static fn(string $v): string => iacat_e($v);
$substitucions = [
    '/<title>.*?<\/title>/s' => '<title>' . $e($titolPagina) . '</title>',
    '/<meta name="description" content="[^"]*">/' => '<meta name="description" content="' . $e($descripcio) . '">',
    '/<link rel="canonical" href="[^"]*">/' => '<link rel="canonical" href="' . $e($url) . '">',
    '/<meta property="og:type" content="[^"]*">/' => '<meta property="og:type" content="article">',
    '/<meta property="og:title" content="[^"]*">/' => '<meta property="og:title" content="' . $e($peca['titol']) . '">',
    '/<meta property="og:description" content="[^"]*">/' => '<meta property="og:description" content="' . $e($descripcio) . '">',
    '/<meta property="og:url" content="[^"]*">/' => '<meta property="og:url" content="' . $e($url) . '">',
    '/<script type="application\/ld\+json">.*?<\/script>/s' => '<script type="application/ld+json">' . $jsonldText . '</script>',
];
foreach ($substitucions as $patro => $nou) {
    $html = (string) preg_replace_callback($patro, static fn() => $nou, $html, 1);
}

$extra = '';
if ($peca['dataIso'] !== '') { $extra .= '<meta property="article:published_time" content="' . $e($peca['dataIso']) . '">'; }
if ($peca['autor'] !== '') { $extra .= '<meta name="author" content="' . $e($peca['autor']) . '">'; }
// 18.10.2026 (Search Console, «URL duplicat marcat com a canònic per l'usuari, però
// no per Google»): la peça viatja sencera dins d'IA_PECA ('item'), i la pàgina la fa
// servir directament en lloc de buscar-la als fitxers de dades. Així el navegador
// (i Googlebot, que renderitza l'HTML i les dades en moments diferents) mostra
// sempre la peça que ha triat el servidor, mai la veïna.
$extra .= '<script>window.IA_PECA=' . json_encode(['tipus' => $tipus, 'id' => $peca['id'], 'idx' => $peca['idx'], 'url' => $url, 'item' => $item], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) . ';</script>';

// 18.10.2026: el títol, l'entradeta i el cos surten ja escrits a l'HTML del servidor.
// Abans tot el contingut el pintava el JavaScript i l'HTML de totes les peces d'una
// secció era idèntic: Google va acabar triant /reflexio/2026-08-26 com a canònica de
// /reflexio/2026-10-10. Ara cada adreça té el seu text encara que el JS no s'executi.
// El JS de la pàgina el torna a pintar igual (buida #cos abans d'escriure-hi).
$paragrafs = [];
foreach (preg_split('/\n\s*\n/', iacat_cos_text($item['body'] ?? '')) ?: [] as $bloc) {
    if ($figura = iacat_figura((string) $bloc)) {
        $paragrafs[] = '<figure class="estudi-figura"><img src="' . $e($figura[0]) . '" alt="' . $e($figura[1]) . '" loading="lazy">'
            . ($figura[1] !== '' ? '<figcaption>' . $e($figura[1]) . '</figcaption>' : '') . '</figure>';
        continue;
    }
    $bloc = trim((string) preg_replace('/^\s*(#{1,6}|[-*•]|\d+[.)])\s+/m', '', $bloc));
    // *cursiva* → <em> (05.11.2026), sobre el text ja escapat (l'escapament no toca els asteriscs).
    // «[text](https://…)» → enllaç (07.12.2026), també sobre el text ja escapat.
    if ($bloc !== '') {
        $cosHtml = (string) preg_replace('/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/u', '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>', $e($bloc));
        $paragrafs[] = '<p>' . nl2br((string) preg_replace('/\*{1,2}(?=\S)([^*\n]*?\S)\*{1,2}/u', '<em>$1</em>', $cosHtml), false) . '</p>';
    }
}
$preEscrit = [
    '/<h1 id="titol"><\/h1>/' => '<h1 id="titol">' . $e($peca['titol']) . '</h1>',
    '/<p class="editorial-lede" id="entradeta"><\/p>/' => '<p class="editorial-lede" id="entradeta">' . $e(trim((string) $peca['resum'])) . '</p>',
    '/<div class="article-body-clean" id="cos"><\/div>/' => '<div class="article-body-clean" id="cos">' . implode('', $paragrafs) . '</div>',
    '/<div id="contingut" hidden>/' => '<div id="contingut">',
    '/(<p class="editorial-kicker" id="estat")>/' => '$1 hidden>',
];
foreach ($preEscrit as $patro => $nou) {
    $html = (string) (strpos($nou, '$1') !== false
        ? preg_replace($patro, $nou, $html, 1)
        : preg_replace_callback($patro, static fn() => $nou, $html, 1));
}

// Secció temàtica (20.10.2026): etiqueta enllaçada damunt del títol (no la toca el JS de
// la pàgina, que només reescriu el contingut del <h1>). La reflexió del dia no en porta.
if ($tipus !== 'reflexio') {
    require_once __DIR__ . '/inc/eixos.php';
    $eix = iacat_eix_etiqueta(iacat_eix($item, $tipus . '/' . $peca['id']));
    if ($eix['url'] !== '') {
        $etiqueta = '<a class="eix-etiqueta" href="' . $e($eix['url']) . '">Secció · ' . $e($eix['nom']) . '</a>';
        $html = (string) preg_replace_callback('/<h1 id="titol">/', static fn() => $etiqueta . '<h1 id="titol">', $html, 1);
        $extra .= '<link rel="stylesheet" href="/eixos.css?v=2026110301">';
    }
}

$html = (string) preg_replace('/<head>/', "<head>\n  <base href=\"/\">", $html, 1);
$html = (string) preg_replace('/<\/head>/', '  ' . $extra . "\n</head>", $html, 1);

echo $html;
