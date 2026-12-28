<?php
declare(strict_types=1);

$base = 'https://inteligencia-artificial.cat';
function e(string $value): string { return htmlspecialchars($value, ENT_QUOTES, 'UTF-8'); }
// *cursiva* (12.11.2026): el redactor marca els estrangerismes i els títols d'obres amb
// asteriscs («unitats de text (*tokens*)», «*Nature*»), igual que a les peces de peca.php.
// Fins avui la pàgina de notícia els mostrava tal qual. Sobre HTML ja escapat → <em>;
// on no hi pot haver HTML (meta, JSON-LD) es treuen. Mateixa regla que peca.php.
function art_cursiva(string $html): string { return (string) preg_replace('/\*{1,2}(?=\S)([^*\n]*?\S)\*{1,2}/u', '<em>$1</em>', $html); }
function art_sense_asteriscs(string $text): string { return (string) preg_replace('/\*{1,2}(?=\S)([^*\n]*?\S)\*{1,2}/u', '$1', $text); }
function absolute_asset(string $path, string $base): string {
    if ($path === '') { return ''; }
    if (preg_match('#^https?://#i', $path)) { return $path; }
    return $base . '/' . ltrim((string) preg_replace('#^\./#', '', $path), '/');
}
function utf8_upper(string $value): string { return function_exists('mb_strtoupper') ? mb_strtoupper($value, 'UTF-8') : strtoupper($value); }

$articlesFile = __DIR__ . '/data/articles.json';
$edition = is_file($articlesFile) ? json_decode((string) file_get_contents($articlesFile), true) : ['items' => []];
$archiveFile = __DIR__ . '/data/archive.json';
$flatArchive = is_file($archiveFile) ? json_decode((string) file_get_contents($archiveFile), true) : [];
$allItems = array_merge((array) ($edition['items'] ?? []), is_array($flatArchive) ? $flatArchive : []);

$slug = preg_replace('/[^a-z0-9-]/', '', strtolower((string) ($_GET['slug'] ?? '')));
$article = null;
$publishedIso = '';
foreach ((array) ($edition['items'] ?? []) as $item) {
    if (($item['slug'] ?? '') === $slug) { $article = $item; break; }
}
if ($article) { $publishedIso = substr((string) ($edition['updatedAt'] ?? ''), 0, 10); }

if (!$article && $slug !== '') {
    $arxiuFile = __DIR__ . '/data/arxiu.json';
    $arxiu = is_file($arxiuFile) ? json_decode((string) file_get_contents($arxiuFile), true) : ['editions' => []];
    foreach ((array) ($arxiu['editions'] ?? []) as $archiveEdition) {
        foreach ((array) ($archiveEdition['items'] ?? []) as $item) {
            if (($item['slug'] ?? '') !== $slug) { continue; }
            $article = $item;
            if (preg_match('/^(\d{2})\.(\d{2})\.(\d{4})$/', (string) ($archiveEdition['date'] ?? ''), $parts)) {
                $publishedIso = $parts[3] . '-' . $parts[2] . '-' . $parts[1];
            }
            break 2;
        }
    }
}

// Tercer recurs (07.08.2026): l'arxiu pla de data/archive.json, que guarda cada
// notícia publicada (fins a 1.000). A diferència d'arxiu.json, que només recull
// el que hi havia a l'edició en canviar de dia, aquest també conserva les que
// cauen del sostre de 20 notícies abans que el dia canviï. Sense aquest recurs,
// un dia amb cinc lots deixa 5 articles amb la pàgina en 404 per sempre — i
// encara llistats a les pàgines de tema, que sí que llegeixen aquest fitxer.
// Va passar per primera vegada el 07.08.2026, amb el lot rescatat de l'avaria
// de GitHub Actions del 06.08.
if (!$article && $slug !== '' && is_array($flatArchive)) {
    foreach ($flatArchive as $item) {
        if (!is_array($item) || ($item['slug'] ?? '') !== $slug) { continue; }
        $article = $item;
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($item['editionDate'] ?? ''))) {
            $publishedIso = (string) $item['editionDate'];
        }
        break;
    }
}

// Quart recurs (15.10.2026): les notícies que només surten al «Radar català»
// (seccio "radar") no són ni al feed ni a l'hemeroteca. El Content Hub les
// guarda a data/radar-arxiu.json perquè també tinguin pàgina pròpia i els
// correus als protagonistes hi puguin enllaçar directament.
if (!$article && $slug !== '') {
    $radarArxiuFile = __DIR__ . '/data/radar-arxiu.json';
    $radarArxiu = is_file($radarArxiuFile) ? json_decode((string) file_get_contents($radarArxiuFile), true) : [];
    foreach ((array) $radarArxiu as $item) {
        if (!is_array($item) || ($item['slug'] ?? '') !== $slug) { continue; }
        $article = $item;
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($item['editionDate'] ?? ''))) {
            $publishedIso = (string) $item['editionDate'];
        }
        break;
    }
}

$found = $article !== null;
if (!$article) {
    http_response_code(404);
    $article = ['title' => 'Article no trobat', 'excerpt' => 'Aquesta història ja no està disponible.', 'category' => 'ARXIU', 'body' => 'Torna a l’edició per descobrir les últimes històries.'];
}

$canonical = $base . '/article.php?slug=' . rawurlencode($slug);
$desc = art_sense_asteriscs(trim((string) ($article['excerpt'] ?? '')));
$imgAbs = absolute_asset((string) ($article['image'] ?? ''), $base);
// Fotografia real amb llicència o il·lustració generada amb IA (27.09.2026).
// El crèdit només el posa automation/scripts/fotos-llicencia.py; tota la resta
// d'imatges de notícia són il·lustracions i així s'han de declarar.
$imgCredit = trim((string) ($article['imageCredit'] ?? ''));
$imgLicense = trim((string) ($article['imageLicense'] ?? ''));
$imgCreditUrl = (string) ($article['imageSourceUrl'] ?? '');
if (!preg_match('#^https?://#i', $imgCreditUrl)) { $imgCreditUrl = ''; }
$isPhoto = $imgCredit !== '';
$imgAlt = ($isPhoto ? 'Fotografia: ' : 'Il·lustració generada amb IA: ') . (string) $article['title'];
$audioFile = __DIR__ . '/assets/audio/' . $slug . '.mp3';
$audioUrl = ($slug !== '' && is_file($audioFile)) ? './assets/audio/' . $slug . '.mp3?v=' . (string) filemtime($audioFile) : '';
$category = utf8_upper((string) ($article['category'] ?? 'ACTUALITAT'));

// Enllaços del projecte (24.10.2026, primer cas: BOIBOT). Camp opcional
// "enllacos": [{"text": "boibot.es", "url": "https://www.boibot.es/"}]. Només
// adreces https. La primera aparició del text dins del cos es converteix en
// enllaç i, a més, surten a la targeta lateral «Web del projecte».
$enllacos = [];
foreach ((array) ($article['enllacos'] ?? []) as $enllac) {
    if (!is_array($enllac)) { continue; }
    $enllacText = trim((string) ($enllac['text'] ?? ''));
    $enllacUrl = trim((string) ($enllac['url'] ?? ''));
    if ($enllacText === '' || !preg_match('#^https://[^\s"<>]+$#i', $enllacUrl)) { continue; }
    $enllacos[] = ['text' => $enllacText, 'url' => $enllacUrl, 'fet' => false];
}
function iacat_paragraf_amb_enllacos(string $paragraph, array &$enllacos): string {
    $html = e($paragraph);
    foreach ($enllacos as &$enllac) {
        if ($enllac['fet']) { continue; }
        $needle = e($enllac['text']);
        $pos = strpos($html, $needle);
        if ($pos === false) { continue; }
        $a = '<a href="' . e($enllac['url']) . '" target="_blank" rel="noopener noreferrer">' . $needle . '</a>';
        $html = substr_replace($html, $a, $pos, strlen($needle));
        $enllac['fet'] = true;
    }
    unset($enllac);
    return $html;
}

$publishedLabel = '';
if ($publishedIso !== '' && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $publishedIso, $dateParts)) {
    $months = [1 => 'gener', 2 => 'febrer', 3 => 'març', 4 => 'abril', 5 => 'maig', 6 => 'juny', 7 => 'juliol', 8 => 'agost', 9 => 'setembre', 10 => 'octubre', 11 => 'novembre', 12 => 'desembre'];
    // Apostrofació: en català és «d'abril», «d'agost» i «d'octubre», no «de abril».
    // Fins al 07.08.2026 totes les pàgines d'article d'aquests tres mesos sortien
    // amb la preposició mal escrita.
    $mes = $months[(int) $dateParts[2]];
    $preposicio = in_array($mes, ['abril', 'agost', 'octubre'], true) ? "d'" : 'de ';
    $publishedLabel = (int) $dateParts[3] . ' ' . $preposicio . $mes . ' de ' . $dateParts[1];
}

// Els camps d'autoria són opcionals. L'automatització actual no els necessita;
// quan arribi una col·laboració humana, l'article la podrà mostrar sense alterar
// els contractes existents.
$humanAuthorName = trim((string) ($article['authorName'] ?? ''));
$isHumanAuthor = $humanAuthorName !== '';
$authorName = $isHumanAuthor ? $humanAuthorName : 'Redacció IA.cat';
$authorRole = $isHumanAuthor ? trim((string) ($article['authorRole'] ?? 'Col·laboració')) : 'Actualitat';
$authorUrl = $isHumanAuthor ? trim((string) ($article['authorUrl'] ?? '')) : './redaccio.html';
$authorImage = $isHumanAuthor ? trim((string) ($article['authorImage'] ?? '')) : '';

// Eix temàtic (20.10.2026): substitueix l'antic mapa categoria → tema.
require_once __DIR__ . '/inc/eixos.php';
$topicSlug = iacat_eix($article);
$eixEtiqueta = iacat_eix_etiqueta($topicSlug);
$topicName = $eixEtiqueta['nom'] !== '' ? $eixEtiqueta['nom'] : $category;

// Lectures relacionades estrictes: mateixa categoria i mai farciment aleatori.
$related = [];
$seenRelated = [];
foreach ($allItems as $candidate) {
    $candidateSlug = (string) ($candidate['slug'] ?? '');
    if ($candidateSlug === '' || $candidateSlug === $slug || isset($seenRelated[$candidateSlug])) { continue; }
    if (utf8_upper((string) ($candidate['category'] ?? '')) !== $category && iacat_eix($candidate) !== $topicSlug) { continue; }
    $seenRelated[$candidateSlug] = true;
    $related[] = $candidate;
    if (count($related) === 3) { break; }
}

$sourceUrl = (string) ($article['sourceUrl'] ?? $article['url'] ?? '');
// Notícies de centres de dades del territori (03.10.2026): enllaç al mapa.
require_once __DIR__ . '/inc/centres-dades.php';
$esCentresDades = iacat_cd_es_noticia($article);
$sourceName = (string) ($article['sourceName'] ?? 'Font original');

// Vídeo associat (prova pilot des del 06.10.2026). El Content Hub només hi deixa
// arribar vídeos comprovats a YouTube (automation/scripts/videos.mjs).
$video = is_array($article['video'] ?? null) ? $article['video'] : null;
$videoId = $video ? (string) ($video['id'] ?? '') : '';
if (!preg_match('/^[A-Za-z0-9_-]{11}$/', $videoId)) { $video = null; $videoId = ''; }
// 09.10.2026: vídeos que arriben TARD (una peça de 3Cat, la gravació d'un
// congrés) i que la sessió editorial ha lligat a aquesta notícia després de
// publicar-la. Viuen a data/videos.json (workflow videos.yml), no a la notícia.
if ($videoId === '' && $slug !== '' && is_file(__DIR__ . '/data/videos.json')) {
    $videosRecollits = json_decode((string) file_get_contents(__DIR__ . '/data/videos.json'), true);
    foreach ((array) ($videosRecollits['videos'] ?? []) as $recollit) {
        if (!is_array($recollit) || ($recollit['noticia'] ?? '') !== $slug) { continue; }
        if (!preg_match('/^[A-Za-z0-9_-]{11}$/', (string) ($recollit['id'] ?? ''))) { continue; }
        $canalRecollit = (string) ($recollit['canalId'] ?? '');
        $video = [
            'id' => (string) $recollit['id'],
            'titol' => (string) ($recollit['titol'] ?? ''),
            'canal' => (string) ($recollit['canal'] ?? ''),
            // 13.12.2026: els vídeos de qualsevol canal (cerca) porten canalUrl propi.
            'canalUrl' => preg_match('#^https://(www\.)?youtube\.com/#', (string) ($recollit['canalUrl'] ?? '')) ? (string) $recollit['canalUrl']
                : (preg_match('/^UC[A-Za-z0-9_-]{22}$/', $canalRecollit) ? 'https://www.youtube.com/channel/' . $canalRecollit : ''),
            'resum' => (string) ($recollit['resum'] ?? ''),
            'idioma' => (string) ($recollit['idioma'] ?? 'en'),
        ];
        $videoId = $video['id'];
        break;
    }
}
// Miniatura al nostre servidor si la recollida l'ha baixada (no demana res a Google).
$videoMiniatura = ($videoId !== '' && is_file(__DIR__ . '/assets/videos/' . $videoId . '.jpg'))
    ? './assets/videos/' . $videoId . '.jpg'
    : ($videoId !== '' ? 'https://i.ytimg.com/vi/' . $videoId . '/hqdefault.jpg' : '');
$videoTitol = $video ? trim((string) ($video['titol'] ?? '')) : '';
$videoCanal = $video ? trim((string) ($video['canal'] ?? '')) : '';
$videoCanalUrl = $video ? (string) ($video['canalUrl'] ?? '') : '';
if (!preg_match('#^https://(www\.)?youtube\.com/#', $videoCanalUrl)) { $videoCanalUrl = ''; }
$videoResum = $video ? trim((string) ($video['resum'] ?? '')) : '';
$videoIdioma = $video ? strtolower(trim((string) ($video['idioma'] ?? 'en'))) : '';
$idiomes = ['ca' => 'català', 'en' => 'anglès', 'es' => 'castellà', 'fr' => 'francès', 'de' => 'alemany', 'it' => 'italià', 'pt' => 'portuguès', 'zh' => 'xinès', 'ja' => 'japonès', 'ko' => 'coreà'];
$videoIdiomaNom = $idiomes[$videoIdioma] ?? '';
$jsonld = null;
if ($found) {
    $authorSchema = $isHumanAuthor
        ? ['@type' => 'Person', 'name' => $authorName]
        : ['@type' => 'Organization', 'name' => 'Redacció IA.cat', 'url' => $base . '/redaccio.html'];
    if ($isHumanAuthor && $authorUrl !== '') { $authorSchema['url'] = absolute_asset($authorUrl, $base); }
    if ($isHumanAuthor && $authorImage !== '') { $authorSchema['image'] = absolute_asset($authorImage, $base); }
    $articleSchema = [
        '@type' => 'NewsArticle', '@id' => $canonical . '#article', 'headline' => (string) $article['title'],
        'description' => $desc, 'inLanguage' => 'ca', 'mainEntityOfPage' => $canonical,
        'articleSection' => $category, 'isAccessibleForFree' => true, 'author' => $authorSchema,
        'publisher' => ['@type' => 'NewsMediaOrganization', 'name' => 'intel·ligènciaartificial.cat', 'url' => $base, 'publishingPrinciples' => $base . '/redaccio.html'],
    ];
    if ($imgAbs !== '') { $articleSchema['image'] = [$imgAbs]; }
    if ($publishedIso !== '') { $articleSchema['datePublished'] = $publishedIso; $articleSchema['dateModified'] = $publishedIso; }
    $jsonld = ['@context' => 'https://schema.org', '@graph' => [$articleSchema, [
        '@type' => 'BreadcrumbList', 'itemListElement' => array_values(array_filter([
            ['@type' => 'ListItem', 'position' => 1, 'name' => 'Portada', 'item' => $base . '/'],
            $topicSlug !== '' ? ['@type' => 'ListItem', 'position' => 2, 'name' => $topicName, 'item' => $base . '/tema/' . $topicSlug] : null,
            ['@type' => 'ListItem', 'position' => $topicSlug !== '' ? 3 : 2, 'name' => (string) $article['title'], 'item' => $canonical],
        ])),
    ]]];
}
$shareUrl = rawurlencode($canonical);
$shareText = rawurlencode((string) $article['title']);
?>
<!doctype html>
<html lang="ca">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#f6f7fb">
  <title><?= e((string) $article['title']) ?> — intel·ligènciaartificial.cat</title>
  <?php if ($found): ?>
  <meta name="description" content="<?= e($desc) ?>"><link rel="canonical" href="<?= e($canonical) ?>">
  <meta property="og:type" content="article"><meta property="og:site_name" content="intel·ligènciaartificial.cat"><meta property="og:locale" content="ca_ES">
  <meta property="og:title" content="<?= e((string) $article['title']) ?>"><meta property="og:description" content="<?= e($desc) ?>"><meta property="og:url" content="<?= e($canonical) ?>">
  <meta property="article:author" content="<?= e($authorName) ?>"><meta property="article:section" content="<?= e($category) ?>">
  <?php if ($publishedIso !== ''): ?><meta property="article:published_time" content="<?= e($publishedIso) ?>"><?php endif; ?>
  <?php if ($imgAbs !== ''): ?><meta property="og:image" content="<?= e($imgAbs) ?>"><meta property="og:image:alt" content="<?= e($imgAlt) ?>"><meta name="twitter:card" content="summary_large_image"><?php else: ?><meta property="og:image" content="https://inteligencia-artificial.cat/assets/og-portada.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="intel·ligènciaartificial.cat — el briefing diari de la intel·ligència artificial en català"><meta name="twitter:card" content="summary_large_image"><?php endif; ?>
  <meta name="robots" content="max-image-preview:large">
  <script type="application/ld+json"><?= json_encode($jsonld, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?></script>
  <?php else: ?><meta name="robots" content="noindex"><?php endif; ?>
  <link rel="preload" href="/assets/fonts/onest-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/assets/fonts/newsreader-latin-opsz-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/fonts.css?v=2026112601">
  <link rel="stylesheet" href="./editorial.css?v=2026112602"><link rel="stylesheet" href="./eixos.css?v=2026110301"><script defer src="./shared.js?v=2026120601"></script>
  <?php if ($videoId !== ''): ?><link rel="stylesheet" href="./video.css?v=2026100601a"><script defer src="./video.js?v=2026121305a"></script><?php endif; ?>
  <style>.tts-player{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.tts-player button,.tts-speed select{font-family:inherit}.tts-player button{padding:9px 13px;border:1px solid #dfe3eb;background:#fff;color:#233a82;cursor:pointer}.tts-player [hidden]{display:none}.tts-player audio{width:100%;max-width:430px}.tts-note,.tts-speed{font-size:11px;color:#5d6472}.article-hero-figure{margin:0}.article-hero-caption{margin:8px 0 0;font-size:12px;line-height:1.4;color:#5d6472;text-align:right}.article-hero-caption a{color:inherit;text-decoration:underline;text-underline-offset:2px}</style>
  <script defer src="/comptador.js?v=2026110501"></script><script defer src="/tipografia.js?v=2026112602"></script>
</head>
<body class="editorial-body">
  <header class="editorial-topbar"><div class="editorial-shell editorial-topbar__inner"><a class="editorial-brand" href="./" aria-label="intel·ligènciaartificial.cat, inici"><span class="editorial-brand__mark">ia</span><span class="editorial-brand__name"><strong>intel·ligència</strong><span>artificial.cat</span></span></a><nav class="editorial-nav" aria-label="Navegació principal"><a href="./#ultima-hora">Última hora</a><a href="./tribuna.html">Tribuna</a><a href="./autors">Qui hi escriu</a><a href="./seccions">Seccions</a><a href="./#catalunya">Radar català</a><a href="./dossiers.html">Dossiers</a><a href="./arxiu.html">Arxiu</a><a href="./analisi.html">Anàlisi</a><a href="/models">Models</a></nav><a class="editorial-back" href="./">← Portada</a></div></header>

  <main class="editorial-shell editorial-main">
    <nav class="editorial-breadcrumb" aria-label="Fil d’Ariadna"><a href="./">Portada</a><?php if ($topicSlug !== ''): ?><span>/</span><a href="./tema/<?= e($topicSlug) ?>"><?= e($topicName) ?></a><?php endif; ?></nav>
    <header class="article-header">
      <div><?php if ($eixEtiqueta['url'] !== ''): ?><a class="eix-etiqueta" href=".<?= e($eixEtiqueta['url']) ?>">Secció · <?= e($eixEtiqueta['nom']) ?></a><?php endif; ?><p class="editorial-kicker"><?= e($category) ?> · <?= e((string) ($article['read'] ?? '5 MIN')) ?></p><?php $titolH1 = (string) $article['title']; $esActualitzacio = (bool) preg_match('/^\s*ACTUALITZACI[ÓO]\s*:\s*/u', $titolH1); if ($esActualitzacio) { $titolH1 = (string) preg_replace('/^\s*ACTUALITZACI[ÓO]\s*:\s*/u', '', $titolH1); } ?><h1><?php if ($esActualitzacio): ?><span class="etiq-actualitzacio etiq-actualitzacio--sola">Actualització</span><?php endif; ?><?= str_replace('l·l', 'l<span class="ela">·</span>l', e($titolH1)) ?></h1><p class="editorial-lede"><?= art_cursiva(e((string) $article['excerpt'])) ?></p></div>
      <div class="article-byline-clean">
        <?php if ($authorImage !== ''): ?><img src="<?= e($authorImage) ?>" width="128" height="128" alt="Fotografia de <?= e($authorName) ?>"><?php endif; ?>
        <p>Per <strong><?= e($authorName) ?></strong></p><span><?= e($authorRole) ?></span>
        <?php if ($publishedLabel !== ''): ?><time datetime="<?= e($publishedIso) ?>"><?= e($publishedLabel) ?></time><?php endif; ?>
        <?php if ($authorUrl !== ''): ?><a rel="author" href="<?= e($authorUrl) ?>"><?= $isHumanAuthor ? 'Perfil de l’autoria' : 'Com treballem' ?> →</a><?php endif; ?>
      </div>
    </header>

    <?php if (!empty($article['image'])): ?><figure class="article-hero-figure"><img class="article-hero-image" src="<?= e((string) $article['image']) ?>" alt="<?= e($imgAlt) ?>"><figcaption class="article-hero-caption"><?php if ($isPhoto): ?>Foto: <?php if ($imgCreditUrl !== ''): ?><a href="<?= e($imgCreditUrl) ?>" target="_blank" rel="noopener noreferrer"><?= e($imgCredit) ?></a><?php else: ?><?= e($imgCredit) ?><?php endif; ?><?php if ($imgLicense !== ''): ?> · <?= e($imgLicense) ?><?php endif; ?><?php else: ?>Il·lustració generada amb IA<?php endif; ?></figcaption></figure><?php endif; ?>

    <div class="article-layout">
      <article>
        <?php if ($audioUrl): ?><div class="tts-player"><strong>Escolta:</strong><audio id="tts-audio" controls preload="none" src="<?= e($audioUrl) ?>">El teu navegador no pot reproduir l’àudio.</audio><label class="tts-speed">Velocitat <select id="tts-speed" aria-label="Velocitat de reproducció"><option value="1" selected>1×</option><option value="1.25">1,25×</option><option value="1.5">1,5×</option><option value="1.75">1,75×</option><option value="2">2×</option></select></label></div><?php else: ?><div class="tts-player"><strong>Escolta:</strong><span class="tts-note">Àudio en preparació.</span></div><?php endif; ?>
        <div class="article-body-clean"><?php foreach (preg_split('/\n\n+/', (string) ($article['body'] ?? '')) as $paragraph): ?><p><?= art_cursiva(iacat_paragraf_amb_enllacos((string) $paragraph, $enllacos)) ?></p><?php endforeach; ?></div>
        <?php if ($videoId !== ''): ?><section class="iac-video" aria-labelledby="video-title"><h2 id="video-title">El vídeo</h2><div class="iac-video__frame"><button type="button" class="iac-video__play" data-video-id="<?= e($videoId) ?>" data-video-lang="<?= e($videoIdioma) ?>" data-video-title="<?= e($videoTitol !== '' ? $videoTitol : 'Vídeo de YouTube') ?>" aria-label="Reprodueix el vídeo<?= $videoTitol !== '' ? ': ' . e($videoTitol) : '' ?>"><img src="<?= e($videoMiniatura) ?>" alt="" loading="lazy" width="480" height="360"><span class="iac-video__icon" aria-hidden="true"></span></button></div><p class="iac-video__meta"><?php if ($videoTitol !== ''): ?><strong><?= e($videoTitol) ?></strong> · <?php endif; ?><?php if ($videoCanal !== ''): ?><?php if ($videoCanalUrl !== ''): ?><a href="<?= e($videoCanalUrl) ?>" target="_blank" rel="noopener noreferrer"><?= e($videoCanal) ?></a><?php else: ?><?= e($videoCanal) ?><?php endif; ?> · <?php endif; ?><a href="https://www.youtube.com/watch?v=<?= e($videoId) ?>" target="_blank" rel="noopener noreferrer">YouTube ↗</a></p><?php if ($videoResum !== ''): ?><p class="iac-video__resum"><?= e($videoResum) ?></p><?php endif; ?><p class="iac-video__nota"><?php if ($videoIdioma !== 'ca'): ?><?= $videoIdiomaNom !== '' ? 'Vídeo en ' . e($videoIdiomaNom) . '.' : 'Vídeo en una altra llengua.' ?> Surt amb els subtítols originals, si en té: YouTube no ofereix la traducció automàtica al català als vídeos incrustats. <?php endif; ?>El reproductor de YouTube (youtube-nocookie.com) es carrega quan el vídeo apareix a la pantalla.</p></section><?php endif; ?>
        <!-- 04.11.2026: el butlletí just en acabar el text, no al final de la pàgina. -->
    <section class="subscribe-panel" aria-labelledby="article-newsletter-title"><div><p class="editorial-kicker">Butlletí de dissabte</p><h2 id="article-newsletter-title">La setmana d’IA, en cinc minuts.</h2></div><form class="js-subscribe-form" action="./api.php?action=subscribe" method="post"><label class="sr-only" for="article-email">El teu correu electrònic</label><input id="article-email" name="email" type="email" placeholder="el.teu@correu.cat" required><button type="submit">Vull rebre’l →</button><p class="js-form-message" role="status"></p></form></section>
      </article>
      <aside class="article-sidebar">
        <?php if ($enllacos): ?><section class="article-sidecard"><h2>Web del projecte</h2><p><?php foreach ($enllacos as $i => $enllac): ?><?= $i > 0 ? '<br>' : '' ?><a href="<?= e($enllac['url']) ?>" target="_blank" rel="noopener noreferrer"><?= e($enllac['text']) ?> ↗</a><?php endforeach; ?></p></section><?php endif; ?>
        <?php if ($sourceUrl !== ''): ?><section class="article-sidecard"><h2>Font original</h2><p>Consulta la informació de partida i contrasta’n els detalls.</p><p style="margin-top:12px"><a href="<?= e($sourceUrl) ?>" target="_blank" rel="noreferrer"><?= e($sourceName) ?> ↗</a><?php if (!empty($article['sourceDate'])): ?><br><?= e((string) $article['sourceDate']) ?><?php endif; ?></p></section><?php endif; ?>
        <?php if ($esCentresDades): ?><section class="article-sidecard"><h2>Centres de dades</h2><p>Tots els projectes dels territoris de parla catalana: on són, en quin estat, qui els promou i què se’n discuteix.</p><p style="margin-top:12px"><a href="/centres-de-dades">Mapa i fitxes →</a></p></section><?php endif; ?>
        <section class="article-sidecard"><h2>Comparteix</h2><div class="article-share-clean"><a href="https://www.linkedin.com/sharing/share-offsite/?url=<?= $shareUrl ?>" target="_blank" rel="noopener noreferrer">LinkedIn</a><a href="https://wa.me/?text=<?= $shareText ?>%20<?= $shareUrl ?>" target="_blank" rel="noopener noreferrer">WhatsApp</a><a href="mailto:?subject=<?= $shareText ?>&amp;body=<?= $shareUrl ?>">Correu</a><button type="button" data-copy-url="<?= e($canonical) ?>">Copia</button></div></section>
        <?php if (!$isHumanAuthor): ?><section class="article-sidecard"><h2>Sobre aquesta peça</h2><p>Informació elaborada a partir de les fonts citades i publicada dins del briefing diari d’IA.cat. <a href="./redaccio.html">Consulta el mètode editorial →</a></p></section><?php endif; ?>
      </aside>
    </div>

    <?php if ($related): ?><section class="article-related" aria-labelledby="related-title"><header class="article-related__head"><div><p class="editorial-kicker">Mateixa secció</p><h2 id="related-title">Més context</h2></div><?php if ($topicSlug !== ''): ?><a href="./tema/<?= e($topicSlug) ?>">Veure tota la secció →</a><?php endif; ?></header><div class="article-related__grid"><?php foreach ($related as $item): ?><article><p class="topic-meta"><?= e((string) ($item['category'] ?? 'ACTUALITAT')) ?> · <?= e((string) ($item['read'] ?? '4 MIN')) ?></p><h3><a href="./article.php?slug=<?= rawurlencode((string) $item['slug']) ?>"><?= e((string) $item['title']) ?></a></h3><p><?= art_cursiva(e((string) ($item['excerpt'] ?? ''))) ?></p></article><?php endforeach; ?></div></section><?php endif; ?>

  </main>

  <footer class="editorial-footer"><div class="editorial-shell editorial-footer__inner"><div><a class="editorial-brand" href="./"><span class="editorial-brand__mark">ia</span><span class="editorial-brand__name"><strong>intel·ligència</strong><span>artificial.cat</span></span></a><p>Actualitat, context i recursos sobre intel·ligència artificial en català.</p></div><nav><a href="./redaccio.html">Sobre IA.cat</a><a href="./eines.html">Guies</a><a href="./dossiers.html">Dossiers</a><a href="./arxiu.html">Arxiu</a></nav></div></footer>

<script>(()=>{const a=document.getElementById('tts-audio'),s=document.getElementById('tts-speed');if(!a||!s)return;const apply=()=>{a.playbackRate=parseFloat(s.value)||1};apply();a.addEventListener('play',apply);s.addEventListener('change',apply)})();</script>
</body>
</html>
