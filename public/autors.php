<?php
declare(strict_types=1);
// ---------------------------------------------------------------------------
// «Qui hi escriu» (24.09.2026): /autors (totes les signatures) i /autor/<slug>
// (fitxa d'una persona amb totes les seves peces). No té dades pròpies: surt
// sol de «La tribuna» i «Estudis» (tribuna.js, tribuna-arxiu.js, estudis.js,
// estudis-arxiu.js i, des del 15.10.2026, empresa.js de «Veus d'empresa»). Quan es publica una peça nova, la fitxa s'actualitza sola.
// ---------------------------------------------------------------------------
require __DIR__ . '/inc/plantilla.php';
require_once __DIR__ . '/inc/eixos.php';

// /autors-tribuna (28.12.2026, petició d'en Rafael): només qui ha passat per «La tribuna».
// Hi compten els convidats (articles, estudis, «Converses» i «Veus de l'ACIA») i, d'abans del
// 22.10.2026, també les veus de CIVICAi i de l'administració, que aleshores hi sortien.
$nomesTribuna = isset($_GET['tribuna']);
$esDeLaTribuna = static fn(array $p): bool => in_array($p['tipus'], ['tribuna', 'estudis'], true)
    && (in_array((string) ($p['item']['serie'] ?? ''), ['', 'converses', 'veus-de-l-acia'], true)
        || ($p['dataIso'] !== '' && $p['dataIso'] < '2026-10-22'));

$autors = [];
foreach (['tribuna', 'estudis', 'empresa'] as $tipus) {
    foreach (iacat_peces($tipus) as $peca) {
        if ($peca['autor'] === '') { continue; }
        if ($nomesTribuna && !$esDeLaTribuna($peca)) { continue; }
        $clau = iacat_slug($peca['autor']);
        if (!isset($autors[$clau])) {
            $autors[$clau] = ['nom' => $peca['autor'], 'rol' => '', 'org' => '', 'orgUrl' => '', 'foto' => '', 'fotoAlt' => '', 'peces' => [], 'darrera' => ''];
        }
        $a = &$autors[$clau];
        $a['peces'][] = $peca;
        if ($peca['dataIso'] >= $a['darrera']) {
            $a['darrera'] = $peca['dataIso'];
            if (!empty($peca['item']['role'])) {
                $a['rol'] = (string) $peca['item']['role'];
                $a['org'] = (string) ($peca['item']['org'] ?? '');
                $a['orgUrl'] = (string) ($peca['item']['orgUrl'] ?? '');
            }
        }
        if ($a['foto'] === '' && !empty($peca['item']['photo'])) {
            $a['foto'] = '/' . ltrim((string) preg_replace('#^\./#', '', (string) $peca['item']['photo']), '/');
            $a['fotoAlt'] = (string) ($peca['item']['photoAlt'] ?? ('Retrat de ' . $peca['autor']));
        }
        unset($a);
    }
}
foreach ($autors as &$a) {
    usort($a['peces'], static fn(array $x, array $y): int => strcmp($y['dataIso'], $x['dataIso']));
}
unset($a);
// Primer qui ha publicat més recentment.
uasort($autors, static fn(array $x, array $y): int => strcmp($y['darrera'], $x['darrera']));

$retrat = static function (array $a, string $classe = ''): string {
    if ($a['foto'] !== '') {
        return '<img src="' . iacat_e($a['foto']) . '" alt="' . iacat_e($a['fotoAlt']) . '" loading="lazy"' . ($classe ? ' class="' . $classe . '"' : '') . '>';
    }
    $inicials = '';
    foreach (preg_split('/\s+/', $a['nom']) ?: [] as $mot) {
        if ($mot !== '' && preg_match('/^\p{Lu}/u', $mot)) { $inicials .= mb_substr($mot, 0, 1); }
    }
    return '<span class="autor-inicials" aria-hidden="true">' . iacat_e(mb_substr($inicials, 0, 2)) . '</span>';
};

$nom = preg_replace('/[^a-z0-9-]/', '', strtolower((string) ($_GET['nom'] ?? '')));

// --- Fitxa d'una persona -----------------------------------------------------
if ($nom !== '') {
    $a = $autors[$nom] ?? null;
    if (!$a) {
        http_response_code(404);
        iacat_capcalera(['titol' => 'Autor no trobat', 'descripcio' => 'Aquesta fitxa no existeix.', 'cami' => '/autors', 'robots' => 'noindex', 'molla' => 'No trobat', 'mollaPare' => ['Qui hi escriu', '/autors']]);
        echo '<p class="editorial-kicker">ERROR 404</p><h1 class="editorial-display">No hi ha cap fitxa amb aquest nom.</h1><p class="editorial-lede">Consulta <a href="/autors">totes les signatures</a>.</p>';
        iacat_peu();
        exit;
    }
    $cami = '/autor/' . $nom;
    $n = count($a['peces']);
    $desc = $a['nom'] . ($a['rol'] !== '' ? ' (' . $a['rol'] . ')' : '') . ' signa ' . $n . ($n === 1 ? ' peça' : ' peces') . ' a intel·ligènciaartificial.cat.';
    $persona = ['@type' => 'Person', 'name' => $a['nom'], 'url' => IACAT_BASE . $cami];
    if ($a['rol'] !== '') { $persona['jobTitle'] = $a['rol']; }
    $afiliacio = iacat_afiliacio(['org' => $a['org'], 'orgUrl' => $a['orgUrl']]);
    if ($afiliacio) { $persona['affiliation'] = $afiliacio; }
    if ($a['foto'] !== '') { $persona['image'] = IACAT_BASE . $a['foto']; }
    iacat_capcalera([
        'titol' => $a['nom'], 'descripcio' => $desc, 'cami' => $cami, 'tipusOg' => 'profile',
        'molla' => $a['nom'], 'mollaPare' => ['Qui hi escriu', '/autors'],
        'jsonld' => ['@context' => 'https://schema.org', '@type' => 'ProfilePage', 'url' => IACAT_BASE . $cami, 'inLanguage' => 'ca', 'mainEntity' => $persona],
    ]);
    ?>
    <header class="autor-cap">
      <?= $retrat($a) ?>
      <div><p class="editorial-kicker">Signatura convidada · <?= $n ?> <?= $n === 1 ? 'peça' : 'peces' ?></p><h1><?= iacat_e($a['nom']) ?></h1><?php if ($a['rol'] !== ''): ?><p><?= iacat_rol_html($a['rol'], $a['org'], $a['orgUrl']) ?></p><?php endif; ?></div>
    </header>
    <section class="seccio-bloc" aria-labelledby="peces-titol">
      <h2 id="peces-titol">Les seves peces</h2>
      <ul class="peces-llista">
        <?php foreach ($a['peces'] as $p): ?>
        <li><span class="fitxa__meta"><?= iacat_e($p['seccio']) ?><br><?= iacat_e(iacat_data_llarga($p['dataIso'])) ?></span><div><h3><a href="<?= iacat_e(parse_url($p['url'], PHP_URL_PATH) ?: $p['url']) ?>"><?= iacat_e($p['titol']) ?></a></h3><p><?= iacat_e($p['resum']) ?></p></div></li>
        <?php endforeach; ?>
      </ul>
      <p class="seccio-nota">Les opinions de les peces signades són de l’autoria. <a href="/escriu.html">Vols escriure a IA.cat? →</a></p>
    </section>
    <?php
    iacat_peu();
    exit;
}

// --- Els autors de La tribuna -------------------------------------------------
if ($nomesTribuna) {
    $llistaLd = [];
    foreach ($autors as $clau => $a) {
        $llistaLd[] = ['@type' => 'ListItem', 'position' => count($llistaLd) + 1, 'url' => IACAT_BASE . '/autor/' . $clau, 'name' => $a['nom']];
    }
    $descTribuna = 'Totes les persones que han escrit o han estat entrevistades a «La tribuna» d’intel·ligènciaartificial.cat.';
    iacat_capcalera([
        'titol' => 'Els autors de La tribuna', 'descripcio' => $descTribuna, 'cami' => '/autors-tribuna',
        'molla' => 'Autors', 'mollaPare' => ['La tribuna', '/arxiu-tribuna.html'],
        'jsonld' => ['@context' => 'https://schema.org', '@type' => 'CollectionPage', 'name' => 'Els autors de La tribuna', 'url' => IACAT_BASE . '/autors-tribuna', 'inLanguage' => 'ca',
            'mainEntity' => ['@type' => 'ItemList', 'numberOfItems' => count($llistaLd), 'itemListElement' => $llistaLd]],
    ]);
    ?>
    <header class="seccio-hero">
      <div><p class="editorial-kicker">La tribuna</p><h1 class="editorial-display">Els autors de <em>La tribuna.</em></h1>
      <p class="editorial-lede">Totes les persones que hi han publicat un article, un estudi o una entrevista.</p></div>
      <aside><strong>Vols escriure-hi?</strong>Busquem veus de la recerca, l’empresa, l’educació i el territori. <a href="/escriu.html">Mira com fer-ho →</a></aside>
    </header>
    <section class="seccio-bloc" aria-labelledby="autors-titol">
      <h2 id="autors-titol"><?= count($autors) ?> signatures</h2>
      <p class="seccio-intro">Primer, qui hi ha publicat més recentment. <a href="/arxiu-tribuna.html">Totes les tribunes</a> · <a href="/autors">Tothom qui escriu al web, amb cercador</a></p>
      <ul class="seccio-grid">
        <?php foreach ($autors as $clau => $a): $ultima = $a['peces'][0]; ?>
        <li class="fitxa autor-fitxa">
          <?= $retrat($a) ?>
          <div>
            <h3><a href="/autor/<?= iacat_e($clau) ?>"><?= iacat_e($a['nom']) ?></a></h3>
            <?php if ($a['rol'] !== ''): ?><p><?= iacat_rol_html($a['rol'], $a['org'], $a['orgUrl']) ?></p><?php endif; ?>
            <p style="margin-top:10px"><a href="<?= iacat_e(parse_url($ultima['url'], PHP_URL_PATH) ?: $ultima['url']) ?>"><?= iacat_e($ultima['titol']) ?></a></p>
            <p class="fitxa__meta" style="margin-top:10px"><?= iacat_e(iacat_data_llarga($ultima['dataIso'])) ?></p>
          </div>
        </li>
        <?php endforeach; ?>
      </ul>
    </section>
    <?php
    iacat_peu();
    exit;
}

// --- Totes les signatures ----------------------------------------------------
$llistaLd = [];
$i = 0;
foreach ($autors as $clau => $a) {
    $llistaLd[] = ['@type' => 'ListItem', 'position' => ++$i, 'url' => IACAT_BASE . '/autor/' . $clau, 'name' => $a['nom']];
}
iacat_capcalera([
    'titol' => 'Qui hi escriu',
    'descripcio' => 'Les persones que signen «La tribuna» i «Estudis» a intel·ligènciaartificial.cat, amb totes les seves peces.',
    'cami' => '/autors',
    'css' => ['/cerca-peces.css?v=2026122401'],
    'jsonld' => ['@context' => 'https://schema.org', '@type' => 'CollectionPage', 'name' => 'Qui hi escriu', 'url' => IACAT_BASE . '/autors', 'inLanguage' => 'ca',
        'mainEntity' => ['@type' => 'ItemList', 'numberOfItems' => count($llistaLd), 'itemListElement' => $llistaLd]],
]);
?>
    <header class="seccio-hero">
      <div><p class="editorial-kicker">Signatures</p><h1 class="editorial-display">Qui hi <em>escriu.</em></h1>
      <p class="editorial-lede">L’actualitat diària la prepara la Redacció IA.cat amb un procés automàtic supervisat. «La tribuna» i «Estudis» són l’excepció: textos escrits i signats per persones que coneixen la IA de prop.</p></div>
      <aside><strong>Vols escriure-hi?</strong>Busquem veus de la recerca, l’empresa, l’educació i el territori. <a href="/escriu.html">Mira com fer-ho →</a></aside>
    </header>
    <?php $totalPeces = array_sum(array_map(static fn(array $a): int => count($a['peces']), $autors)); ?>
    <form class="peces-cerca" id="peces-cerca" role="search" action="/autors" method="get" hidden>
      <div class="peces-cerca__fila">
        <div><label for="peces-q">Cerca entre les <?= $totalPeces ?> peces signades</label><input id="peces-q" name="q" type="search" placeholder="Un autor, una entitat o un tema" autocomplete="off" spellcheck="false" enterkeyhint="search"></div>
        <div><label for="peces-tema">Secció</label><select id="peces-tema" name="tema"><option value="">Totes</option><?php foreach (iacat_eixos() as $clau => $eix): if ($clau === 'novetats-models-i-productes') { continue; } ?><option value="<?= iacat_e((string) $clau) ?>"><?= iacat_e((string) $eix['short']) ?></option><?php endforeach; ?></select></div>
      </div>
      <div class="peces-cerca__peu"><p id="peces-estat" role="status" aria-live="polite"></p><button type="button" id="peces-neteja" hidden>Neteja la cerca</button></div>
    </form>
    <ul class="peces-trobades" id="peces-resultats" aria-label="Peces trobades" hidden></ul>
    <section class="seccio-bloc" id="autors-bloc" aria-labelledby="autors-titol">
      <h2 id="autors-titol"><?= count($autors) ?> <?= count($autors) === 1 ? 'signatura' : 'signatures' ?></h2>
      <p class="seccio-intro">Ordenades per la peça més recent. Cada fitxa recull tot el que la persona ha publicat al web. <a href="/autors-tribuna">Només els autors de La tribuna →</a></p>
      <ul class="seccio-grid">
        <?php foreach ($autors as $clau => $a): $n = count($a['peces']); $ultima = $a['peces'][0]; ?>
        <li class="fitxa autor-fitxa">
          <?= $retrat($a) ?>
          <div>
            <h3><a href="/autor/<?= iacat_e($clau) ?>"><?= iacat_e($a['nom']) ?></a></h3>
            <?php if ($a['rol'] !== ''): ?><p><?= iacat_rol_html($a['rol'], $a['org'], $a['orgUrl']) ?></p><?php endif; ?>
            <p class="fitxa__meta" style="margin-top:10px"><?= $n ?> <?= $n === 1 ? 'peça' : 'peces' ?> · última: <?= iacat_e(iacat_data_llarga($ultima['dataIso'])) ?></p>
          </div>
        </li>
        <?php endforeach; ?>
      </ul>
      <p class="seccio-nota">Les notícies, la reflexió del dia, l’anàlisi setmanal i el Quadern IA es publiquen amb la signatura <strong>Redacció IA.cat</strong>. Com es fan: <a href="/redaccio.html">Sobre IA.cat</a>.</p>
    </section>
    <script defer src="/cerca-peces.js?v=2026122401"></script>
<?php
iacat_peu();
