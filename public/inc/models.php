<?php
declare(strict_types=1);
// ---------------------------------------------------------------------------
// Els models d'IA (30.11.2026, decisió d'en Rafael).
//
// Fitxes: data/models.json (MANUAL). Novetats: surten soles de l'hemeroteca
// (data/archive.json, que ja inclou l'edició d'avui) buscant els «termes» de
// cada model al TITULAR i, per a la llista de la fitxa, també els «termes_amplis»
// i l'entradeta. La comparació distingeix majúscules i va per mots sencers.
// Ho fan servir models.php (/models i /models/<id>) i models-portada.php (banda
// «Què hi ha de nou als models» de la portada).
// Proves: php scripts/prova-models.php
// ---------------------------------------------------------------------------

const IACAT_MODELS_DIES_PORTADA = 30;   // una targeta de la portada desapareix si la novetat és més vella
const IACAT_MODELS_MAX_PORTADA = 8;
// A la portada tenen preferència les notícies sobre què fan els models (categories del
// Content Hub). Si un model no en té cap, hi pot sortir una altra notícia que l'anomeni
// al començament del titular (els primers IACAT_MODELS_POSICIO caràcters) i no n'anomeni
// cap altre: així no hi entren titulars on el model només surt de passada («…empreses
// d'IA com Mistral», «demana a Claude, Kimi o Gemini…»).
const IACAT_MODELS_CATEGORIES = ['MODELS', 'PRODUCTES', 'PRODUCTE', 'AGENTS', 'PROGRAMARI', 'TECNOLOGIA', 'EINES', 'ROBÒTICA'];
const IACAT_MODELS_POSICIO = 45;

function iacat_models_dades(): array
{
    static $dades = null;
    if ($dades === null) {
        $ruta = dirname(__DIR__) . '/data/models.json';
        $json = is_file($ruta) ? json_decode((string) file_get_contents($ruta), true) : null;
        $dades = is_array($json) ? $json : ['models' => [], 'grups' => []];
    }
    return $dades;
}

/** @return array<string, array> models per id, en l'ordre del fitxer */
function iacat_models(): array
{
    $tots = [];
    foreach ((array) (iacat_models_dades()['models'] ?? []) as $m) {
        if (is_array($m) && preg_match('/^[a-z0-9-]+$/', (string) ($m['id'] ?? ''))) { $tots[$m['id']] = $m; }
    }
    return $tots;
}

/** Regex de mots sencers, sensible a majúscules; darrere del terme hi pot anar una xifra («Qwen4-Max», «Seed2.1») però no una lletra. null si no hi ha termes. */
function iacat_models_regex(array $termes): ?string
{
    $parts = [];
    foreach ($termes as $t) {
        $t = trim((string) $t);
        if ($t !== '') { $parts[] = preg_quote($t, '/'); }
    }
    return $parts ? '/(?<![\p{L}\p{N}])(?:' . implode('|', $parts) . ')(?!\p{L})/u' : null;
}

/** Les notícies de l'hemeroteca (archive.json), de la més recent a la més antiga. */
function iacat_models_hemeroteca(?string $fitxer = null): array
{
    static $cau = [];
    $ruta = $fitxer ?? dirname(__DIR__) . '/data/archive.json';
    if (isset($cau[$ruta])) { return $cau[$ruta]; }
    $json = is_file($ruta) ? json_decode((string) file_get_contents($ruta), true) : [];
    $items = [];
    $vistos = [];
    foreach (is_array($json) ? $json : [] as $item) {
        $slug = (string) ($item['slug'] ?? '');
        $iso = (string) ($item['editionDate'] ?? '');
        if ($slug === '' || isset($vistos[$slug]) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $iso)) { continue; }
        $vistos[$slug] = true;
        $items[] = [
            'slug' => $slug,
            'titol' => (string) ($item['title'] ?? ''),
            'resum' => (string) ($item['excerpt'] ?? ''),
            'categoria' => (string) ($item['category'] ?? ''),
            'data' => $iso,
        ];
    }
    // Ordre estable: per data, i dins del mateix dia, l'ordre del fitxer (el més nou primer).
    $ordre = array_keys($items);
    array_multisort(array_column($items, 'data'), SORT_DESC, $ordre, SORT_ASC, $items);
    return $cau[$ruta] = $items;
}

/**
 * Notícies d'un model.
 *  $amplis = false: només les que l'anomenen al titular (per a la portada).
 *  $amplis = true:  titular o entradeta, amb els termes amplis (l'empresa) inclosos.
 */
function iacat_models_noticies(array $model, bool $amplis, int $max = 0, ?array $hemeroteca = null): array
{
    $termes = (array) ($model['termes'] ?? []);
    if ($amplis) { $termes = array_merge($termes, (array) ($model['termes_amplis'] ?? [])); }
    $re = iacat_models_regex($termes);
    if ($re === null) { return []; }
    $exclou = array_values(array_filter(array_map('strval', (array) ($model['exclou'] ?? []))));
    $res = [];
    foreach ($hemeroteca ?? iacat_models_hemeroteca() as $n) {
        $text = $amplis ? $n['titol'] . ' ' . $n['resum'] : $n['titol'];
        if ($exclou) { $text = str_replace($exclou, ' ', $text); }
        if (preg_match($re, $text)) {
            $res[] = $n;
            if ($max > 0 && count($res) >= $max) { break; }
        }
    }
    return $res;
}

function iacat_models_dies(string $iso, ?DateTimeImmutable $avui = null): int
{
    $tz = new DateTimeZone('Europe/Madrid');
    $avui ??= new DateTimeImmutable('today', $tz);
    $dia = DateTimeImmutable::createFromFormat('!Y-m-d', $iso, $tz);
    return $dia ? (int) round(($avui->getTimestamp() - $dia->getTimestamp()) / 86400) : PHP_INT_MAX;
}

function iacat_models_fa(int $dies): string
{
    if ($dies <= 0) { return 'avui'; }
    if ($dies === 1) { return 'ahir'; }
    return 'fa ' . $dies . ' dies';
}

/**
 * Targetes de la banda de la portada: un model per targeta amb la seva novetat més
 * recent (notícia que l'anomena al titular, de menys de IACAT_MODELS_DIES_PORTADA dies).
 * Una mateixa notícia no surt mai en dues targetes: si dos models comparteixen el
 * titular, el segon passa a la seva notícia següent. Primer els models amb la
 * novetat més recent.
 */
function iacat_models_portada(?array $hemeroteca = null, ?DateTimeImmutable $avui = null): array
{
    $candidats = [];
    $regexs = [];
    foreach (iacat_models() as $id => $m) { $regexs[$id] = iacat_models_regex((array) ($m['termes'] ?? [])); }
    $nomesAquest = static function (string $titol, string $id) use ($regexs): bool {
        foreach ($regexs as $altre => $re) {
            if ($altre !== $id && $re && preg_match($re, $titol)) { return false; }
        }
        return true;
    };
    foreach (iacat_models() as $id => $m) {
        $re = $regexs[$id];
        $preferides = [];
        $altres = [];
        foreach (iacat_models_noticies($m, false, 0, $hemeroteca) as $n) {
            if (iacat_models_dies($n['data'], $avui) >= IACAT_MODELS_DIES_PORTADA) { continue; }
            if (in_array(mb_strtoupper($n['categoria'], 'UTF-8'), IACAT_MODELS_CATEGORIES, true)) { $preferides[] = $n; continue; }
            if ($re && preg_match($re, $n['titol'], $mm, PREG_OFFSET_CAPTURE) && mb_strlen(substr($n['titol'], 0, $mm[0][1]), 'UTF-8') < IACAT_MODELS_POSICIO
                && $nomesAquest($n['titol'], $id)) { $altres[] = $n; }
        }
        $llista = array_merge($preferides, $altres);
        if ($llista) { $candidats[$id] = $llista; }
    }
    // Repartiment: es recorren les notícies candidates, primer les de les categories
    // preferides i després les altres, i dins de cada grup de la més recent a la més
    // antiga; cada una va al model encara sense targeta que surt ABANS al titular (el
    // protagonista). Els altres models que l'anomenen passen a la seva notícia següent.
    $posicio = static function (string $titol, ?string $re): int {
        return ($re && preg_match($re, $titol, $mm, PREG_OFFSET_CAPTURE)) ? $mm[0][1] : PHP_INT_MAX;
    };
    $noticies = [];
    $quiLaTe = [];
    foreach ($candidats as $id => $llista) {
        foreach ($llista as $n) { $noticies[$n['slug']] = $n; $quiLaTe[$n['slug']][] = $id; }
    }
    $preferida = static fn(array $n): int => in_array(mb_strtoupper($n['categoria'], 'UTF-8'), IACAT_MODELS_CATEGORIES, true) ? 0 : 1;
    uasort($noticies, static fn(array $a, array $b): int => $preferida($a) <=> $preferida($b) ?: strcmp($b['data'], $a['data']));
    $models = iacat_models();
    $assignats = [];
    $targetes = [];
    foreach ($noticies as $slug => $n) {
        $lliures = array_values(array_filter($quiLaTe[$slug], static fn(string $id): bool => !isset($assignats[$id])));
        if (!$lliures) { continue; }
        usort($lliures, static fn(string $a, string $b): int => $posicio($n['titol'], $regexs[$a]) <=> $posicio($n['titol'], $regexs[$b]));
        $id = $lliures[0];
        $assignats[$id] = true;
        $m = $models[$id];
        $targetes[] = [
            'id' => $id,
            'nom' => (string) $m['nom'],
            'empresa' => (string) ($m['empresa'] ?? ''),
            'color' => (string) ($m['color'] ?? ''),
            'logo' => iacat_models_logo($id),
            'referencia' => (string) ($m['referencia'] ?? ''),
            'url' => '/models/' . $id,
            'novetat' => [
                'titol' => $n['titol'],
                'url' => '/article.php?slug=' . rawurlencode($slug),
                'data' => $n['data'],
                'fa' => iacat_models_fa(iacat_models_dies($n['data'], $avui)),
            ],
        ];
    }
    // Es tornen a ordenar per data de la novetat triada (pot haver canviat en desempatar).
    usort($targetes, static fn(array $a, array $b): int => strcmp($b['novetat']['data'], $a['novetat']['data']));
    return array_slice($targetes, 0, IACAT_MODELS_MAX_PORTADA);
}

/**
 * Logo d'un model: public/assets/models/<id>.svg, .png o .webp (el primer que hi sigui).
 * Si no n'hi ha cap, la portada i les fitxes mostren una inicial sobre el color del model.
 */
function iacat_models_logo(string $id): string
{
    foreach (['svg', 'png', 'webp'] as $ext) {
        if (is_file(dirname(__DIR__) . "/assets/models/$id.$ext")) { return "/assets/models/$id.$ext"; }
    }
    return '';
}

/** HTML del logo (o de la inicial de recanvi). $mida en píxels. */
function iacat_models_logo_html(array $m, int $mida): string
{
    $logo = iacat_models_logo((string) $m['id']);
    if ($logo !== '') {
        return '<img class="model-logo" src="' . iacat_e($logo) . '" alt="" width="' . $mida . '" height="' . $mida . '" loading="lazy">';
    }
    $inicial = mb_substr((string) $m['nom'], 0, 1, 'UTF-8');
    return '<span class="model-logo model-logo--inicial" style="width:' . $mida . 'px;height:' . $mida . 'px;font-size:' . round($mida * .5) . 'px;background:' . iacat_e((string) ($m['color'] ?? '#3d63ff')) . '" aria-hidden="true">' . iacat_e($inicial) . '</span>';
}

/** Pesos oberts → text per a les fitxes i la taula. */
function iacat_models_pesos($valor): string
{
    if ($valor === true) { return 'Sí'; }
    if ($valor === false) { return 'No'; }
    return $valor === 'en part' ? 'En part' : '—';
}
