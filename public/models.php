<?php
declare(strict_types=1);
// ---------------------------------------------------------------------------
// Els models d'IA (30.11.2026, decisió d'en Rafael) — /models i /models/<id>
// Fitxes: data/models.json (MANUAL; cada fitxa porta la data «comprovat» i les fonts).
// Notícies: surten soles de l'hemeroteca (inc/models.php).
// Totes les fitxes tenen la mateixa estructura i el mateix to: dades verificables,
// sense rànquings. El web fa servir Claude (textos) i Gemini (imatges) i ho diu.
// ---------------------------------------------------------------------------
require __DIR__ . '/inc/plantilla.php';
require_once __DIR__ . '/inc/models.php';

$models = iacat_models();
$dades = iacat_models_dades();
$id = (string) ($_GET['model'] ?? '');

if ($id !== '' && !isset($models[$id])) {
    http_response_code(404);
    iacat_capcalera(['titol' => 'Model no trobat', 'descripcio' => 'Aquest model no és a la llista.', 'cami' => '/models', 'molla' => 'Model no trobat', 'mollaPare' => ['Els models', '/models'], 'robots' => 'noindex', 'css' => ['/models.css?v=2026113002']]);
    echo '<p class="seccio-nota">No tenim cap fitxa amb aquest nom. <a href="/models">Mira tots els models</a>.</p>';
    iacat_peu();
    exit;
}

$dataCurta = static fn(string $iso): string => $iso !== '' ? iacat_data_llarga($iso) : '';

// --- Fitxa d'un model --------------------------------------------------------
if ($id !== '') {
    $m = $models[$id];
    $noticies = iacat_models_noticies($m, true, 24);
    $titol = $m['nom'] . ': què és i què pot fer';
    $desc = (string) $m['resum'];
    iacat_capcalera([
        'titol' => $titol,
        'descripcio' => $desc,
        'cami' => '/models/' . $id,
        'molla' => (string) $m['nom'],
        'mollaPare' => ['Els models', '/models'],
        'css' => ['/models.css?v=2026113002'],
        'jsonld' => ['@context' => 'https://schema.org', '@type' => 'WebPage', 'name' => $titol, 'url' => IACAT_BASE . '/models/' . $id, 'inLanguage' => 'ca', 'dateModified' => (string) ($m['comprovat'] ?? ''),
            'about' => ['@type' => 'SoftwareApplication', 'name' => (string) $m['nom'], 'applicationCategory' => 'Intel·ligència artificial', 'url' => (string) ($m['web'] ?? ''), 'publisher' => ['@type' => 'Organization', 'name' => (string) ($m['empresa'] ?? '')]]],
    ]);
    ?>
    <header class="seccio-hero model-hero" style="--model-color: <?= iacat_e((string) ($m['color'] ?? '#3d63ff')) ?>">
      <div><p class="editorial-kicker"><?= iacat_e((string) $m['empresa']) ?> · <?= iacat_e((string) $m['pais']) ?></p><h1 class="editorial-display model-hero__nom"><?= iacat_models_logo_html($m, 64) ?><?= iacat_e((string) $m['nom']) ?></h1>
      <p class="editorial-lede"><?= iacat_e($desc) ?></p></div>
      <aside><strong>Model de referència</strong><?= iacat_e((string) $m['referencia']) ?><?php if (!empty($m['referencia_data'])): ?><br><span class="model-hero__data">des del <?= iacat_e($dataCurta((string) $m['referencia_data'])) ?></span><?php endif; ?></aside>
    </header>

    <section class="seccio-bloc" aria-labelledby="pot-titol">
      <h2 id="pot-titol">Què pot fer avui</h2>
      <ul class="model-pot">
<?php foreach ((array) ($m['que_pot_fer'] ?? []) as $cosa): ?>
        <li><?= iacat_e((string) $cosa) ?></li>
<?php endforeach; ?>
      </ul>
    </section>

    <section class="seccio-bloc" aria-labelledby="dades-titol">
      <h2 id="dades-titol">D’un cop d’ull</h2>
      <dl class="model-dades">
        <div><dt>Com s’hi accedeix</dt><dd><?= iacat_e((string) ($m['acces'] ?? '')) ?><?php if (!empty($m['web'])): ?> <a href="<?= iacat_e((string) $m['web']) ?>" target="_blank" rel="noopener">Web ↗</a><?php endif; ?></dd></div>
        <div><dt>Pesos oberts</dt><dd><?= iacat_e(iacat_models_pesos($m['pesos_oberts'] ?? null)) ?><span class="model-dades__ajut"> · Si són oberts, el model es pot descarregar i fer funcionar en un ordinador o servidor propi.</span></dd></div>
        <div><dt>En català</dt><dd><?= iacat_e((string) ($m['catala'] ?? '')) ?></dd></div>
        <div><dt>Dades i privacitat</dt><dd><?= iacat_e((string) ($m['dades'] ?? '')) ?></dd></div>
      </dl>
      <p class="model-fonts">Comprovat el <?= iacat_e($dataCurta((string) ($m['comprovat'] ?? ''))) ?>. Fonts:
<?php foreach ((array) ($m['fonts'] ?? []) as $i => $f): ?><?= $i ? ' · ' : '' ?><a href="<?= iacat_e((string) $f['url']) ?>" target="_blank" rel="noopener"><?= iacat_e((string) $f['nom']) ?></a><?php endforeach; ?></p>
    </section>

<?php if ($noticies): ?>
    <section class="seccio-bloc" aria-labelledby="noticies-titol">
      <h2 id="noticies-titol">Com ha anat evolucionant</h2>
      <p class="seccio-intro">Les notícies que n’hem publicat, de la més recent a la més antiga. S’actualitza sola amb cada edició.</p>
      <ul class="peces-llista">
<?php foreach ($noticies as $n): ?>
        <li><span class="fitxa__meta"><?= iacat_e($n['categoria']) ?><br><?= iacat_e(iacat_data_llarga($n['data'])) ?></span><div><h3><a href="/article.php?slug=<?= rawurlencode($n['slug']) ?>"><?= iacat_e($n['titol']) ?></a></h3><p><?= iacat_e($n['resum']) ?></p></div></li>
<?php endforeach; ?>
      </ul>
    </section>
<?php endif; ?>
    <p class="seccio-nota">Aquestes fitxes no són cap rànquing: totes tenen la mateixa estructura i diuen el que es pot comprovar. Hi has vist una dada vella o errònia? <a href="/correccions">Fes-nos-ho saber</a>. <a href="/models">← Tots els models</a></p>
<?php
    iacat_peu();
    exit;
}

// --- Pàgina de tots els models -------------------------------------------------
iacat_capcalera([
    'titol' => 'Els models d’IA: què fan Claude, ChatGPT, Gemini, Grok, DeepSeek, Qwen i els altres',
    'descripcio' => 'Fitxes dels principals models d’intel·ligència artificial dels Estats Units, Europa, la Xina i els fets aquí: què poden fer avui, com s’hi accedeix, si funcionen en català i com tracten les dades.',
    'cami' => '/models',
    'molla' => 'Els models',
    'css' => ['/models.css?v=2026113002'],
    'jsonld' => ['@context' => 'https://schema.org', '@type' => 'CollectionPage', 'name' => 'Els models d’IA', 'url' => IACAT_BASE . '/models', 'inLanguage' => 'ca', 'dateModified' => (string) ($dades['actualitzat'] ?? ''),
        'hasPart' => array_values(array_map(static fn(array $m): array => ['@type' => 'WebPage', 'name' => (string) $m['nom'], 'url' => IACAT_BASE . '/models/' . $m['id']], $models))],
]);
$portada = [];
foreach (iacat_models_portada() as $t) { $portada[$t['id']] = $t['novetat']; }
?>
    <header class="seccio-hero">
      <div><p class="editorial-kicker">Els models</p><h1 class="editorial-display">Què fa <em>cada IA.</em></h1>
      <p class="editorial-lede">Els models d’intel·ligència artificial milloren cada poques setmanes. Aquí hi ha què pot fer cadascun avui, com s’hi accedeix, si parla català i on van les dades. Les novetats s’hi afegeixen soles a partir de les notícies de cada dia.</p></div>
      <aside><strong>Com ho fem</strong>Totes les fitxes tenen la mateixa estructura, porten les fonts enllaçades i la data de l’última comprovació. No és cap rànquing. Transparència: aquest web fa servir Claude per redactar i Gemini per a les imatges. Última revisió: <?= iacat_e($dataCurta((string) ($dades['actualitzat'] ?? ''))) ?>.</aside>
    </header>

<?php foreach ((array) ($dades['grups'] ?? []) as $g):
    $delGrup = array_filter($models, static fn(array $m): bool => ($m['grup'] ?? '') === $g['id']);
    if (!$delGrup) { continue; } ?>
    <section class="seccio-bloc" aria-labelledby="grup-<?= iacat_e((string) $g['id']) ?>">
      <h2 id="grup-<?= iacat_e((string) $g['id']) ?>"><?= iacat_e((string) $g['nom']) ?></h2>
      <ul class="seccio-grid models-fitxes">
<?php foreach ($delGrup as $m): $nov = $portada[$m['id']] ?? null; ?>
        <li class="fitxa model-fitxa" style="--model-color: <?= iacat_e((string) ($m['color'] ?? '#3d63ff')) ?>"><span class="fitxa__meta"><?= iacat_e((string) $m['empresa']) ?> · <?= iacat_e((string) $m['pais']) ?></span><h3 class="model-fitxa__nom"><?= iacat_models_logo_html($m, 32) ?><a href="/models/<?= iacat_e((string) $m['id']) ?>"><?= iacat_e((string) $m['nom']) ?></a></h3><p class="model-fitxa__ref"><?= iacat_e((string) $m['referencia']) ?></p><p><?= iacat_e((string) $m['resum']) ?></p><?php if ($nov): ?><p class="model-fitxa__nov"><span>Novetat · <?= iacat_e($nov['fa']) ?></span> <a href="<?= iacat_e($nov['url']) ?>"><?= iacat_e($nov['titol']) ?></a></p><?php endif; ?><p class="fitxa__peu"><a href="/models/<?= iacat_e((string) $m['id']) ?>">Fitxa completa →</a></p></li>
<?php endforeach; ?>
      </ul>
    </section>
<?php endforeach; ?>

    <section class="seccio-bloc" aria-labelledby="taula-titol">
      <h2 id="taula-titol">D’un cop d’ull</h2>
      <p class="seccio-intro">«Pesos oberts» vol dir que el model es pot descarregar i fer funcionar en un ordinador o servidor propi, sense enviar les dades a l’empresa que l’ha fet.</p>
      <div class="models-taula-wrap">
        <table class="models-taula">
          <thead><tr><th scope="col">Model</th><th scope="col">Empresa</th><th scope="col">País</th><th scope="col">Model de referència</th><th scope="col">Pesos oberts</th><th scope="col">En català</th></tr></thead>
          <tbody>
<?php foreach ($models as $m): ?>
            <tr><th scope="row" class="models-taula__nom"><?= iacat_models_logo_html($m, 22) ?><a href="/models/<?= iacat_e((string) $m['id']) ?>"><?= iacat_e((string) $m['nom']) ?></a></th><td><?= iacat_e((string) $m['empresa']) ?></td><td><?= iacat_e((string) $m['pais']) ?></td><td><?= iacat_e((string) $m['referencia']) ?></td><td><?= iacat_e(iacat_models_pesos($m['pesos_oberts'] ?? null)) ?></td><td><?= iacat_e((string) $m['catala']) ?></td></tr>
<?php endforeach; ?>
          </tbody>
        </table>
      </div>
    </section>
    <p class="seccio-nota">Vols saber com funciona la IA en català i quines eines hi ha? Mira <a href="/llengua">La IA i el català</a>. Per entendre els termes, el <a href="/glossari">glossari</a>.</p>
<?php
iacat_peu();
