<?php
declare(strict_types=1);
// Proves de «Els models» (30.11.2026): php scripts/prova-models.php
// Comprova data/models.json i les regles de public/inc/models.php amb una hemeroteca
// inventada (no depèn de les notícies reals del dia).
require __DIR__ . '/../public/inc/models.php';

$errors = 0;
function ok(bool $cond, string $que): void
{
    global $errors;
    if (!$cond) { $errors++; fwrite(STDERR, "✗ $que\n"); } else { echo "✓ $que\n"; }
}

// --- 1. El fitxer de dades ---------------------------------------------------
$dades = iacat_models_dades();
$models = iacat_models();
ok(count($models) === count((array) ($dades['models'] ?? [])), 'cada model té un id vàlid (a-z, 0-9, guions) i únic');
$grups = array_column((array) ($dades['grups'] ?? []), 'id');
$obligatoris = ['nom', 'empresa', 'pais', 'grup', 'color', 'termes', 'referencia', 'resum', 'que_pot_fer', 'acces', 'catala', 'dades', 'web', 'fonts', 'comprovat'];
foreach ($models as $id => $m) {
    $falten = array_filter($obligatoris, static fn(string $c): bool => !isset($m[$c]) || $m[$c] === '' || $m[$c] === []);
    ok(!$falten, "$id: té tots els camps" . ($falten ? ' (falten: ' . implode(', ', $falten) . ')' : ''));
    ok(in_array($m['grup'] ?? '', $grups, true), "$id: el grup existeix");
    ok((bool) preg_match('/^#[0-9a-f]{6}$/i', (string) ($m['color'] ?? '')), "$id: color hexadecimal");
    ok((bool) preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($m['comprovat'] ?? '')), "$id: data de comprovació AAAA-MM-DD");
    foreach ((array) ($m['fonts'] ?? []) as $f) { ok(str_starts_with((string) ($f['url'] ?? ''), 'https://'), "$id: font amb https"); }
    ok(in_array($m['pesos_oberts'] ?? null, [true, false, 'en part'], true), "$id: pesos_oberts és true, false o «en part»");
}

// --- 2. Coincidències de termes ------------------------------------------------
$re = iacat_models_regex(['Qwen', 'Claude']);
ok((bool) preg_match($re, 'Alibaba presenta Qwen4-Max'), 'una xifra darrere del terme compta («Qwen4-Max»)');
ok(!preg_match($re, 'Qwenito no és cap model'), 'una lletra darrere del terme no compta');
ok(!preg_match($re, 'claude en minúscula'), 'distingeix majúscules');
ok((bool) preg_match($re, 'el model (Claude) respon'), 'entre parèntesis compta');

// --- 3. Banda de la portada amb una hemeroteca inventada -----------------------
$avui = new DateTimeImmutable('2026-11-30', new DateTimeZone('Europe/Madrid'));
$n = static fn(string $slug, string $titol, string $data, string $cat = 'MODELS'): array => ['slug' => $slug, 'titol' => $titol, 'resum' => '', 'categoria' => $cat, 'data' => $data];
$hem = [
    $n('a', 'Google presenta Gemini 4 Neon i Claude Opus 5.5 hi perd en tres proves', '2026-11-29'),
    $n('b', 'Anthropic estrena un mode nou de Claude per a fulls de càlcul', '2026-11-28', 'PRODUCTES'),
    $n('c', 'Una empresa demandada per fer servir models d’IA com Mistral sense permís', '2026-11-27', 'DRETS'),
    $n('d', 'Grok recomana més un partit que un altre, segons un estudi', '2026-11-26', 'POLÍTICA'),
    $n('e', 'DeepSeek treu un model nou', '2026-10-01'),
    $n('f', 'Un programa demana a Kimi, Claude o Gemini que calculin preus', '2026-11-25', 'SEGURETAT'),
];
$t = iacat_models_portada($hem, $avui);
$perId = array_column($t, null, 'id');
ok(isset($perId['gemini']) && $perId['gemini']['novetat']['url'] === '/article.php?slug=a', 'Gemini es queda la notícia més recent que l’anomena');
ok(isset($perId['claude']) && $perId['claude']['novetat']['url'] === '/article.php?slug=b', 'una notícia no surt en dues targetes: Claude passa a la següent');
ok(!isset($perId['mistral']), 'un model que només surt de passada al final del titular no hi entra');
ok(isset($perId['grok']), 'una notícia d’una altra categoria hi entra si l’anomena al començament i no n’anomena cap altre');
ok(!isset($perId['kimi']), 'una notícia d’una altra categoria que n’anomena diversos no hi entra');
ok(!isset($perId['deepseek']), 'les novetats de fa 30 dies o més no hi surten');
$dates = array_map(static fn(array $x): string => $x['novetat']['data'], $t);
$ordenades = $dates; rsort($ordenades);
ok($dates === $ordenades, 'les targetes van de la novetat més recent a la més antiga');
ok(iacat_models_fa(0) === 'avui' && iacat_models_fa(1) === 'ahir' && iacat_models_fa(5) === 'fa 5 dies', 'dates relatives');
ok(count(iacat_models_portada(array_merge($hem, $hem), $avui)) <= IACAT_MODELS_MAX_PORTADA, 'mai més de ' . IACAT_MODELS_MAX_PORTADA . ' targetes');

// --- 4. Exclusions -------------------------------------------------------------
$meta = $models['meta'] ?? [];
$hem2 = [$n('g', 'Llama.cpp arriba a la versió 1.0', '2026-11-29', 'PROGRAMARI'), $n('h', 'Meta treu Muse Ember', '2026-11-28')];
$llista = iacat_models_noticies($meta, false, 0, $hem2);
ok(count($llista) === 1 && $llista[0]['slug'] === 'h', '«Llama.cpp» no compta com a notícia de Meta');

echo $errors ? "\n$errors errors\n" : "\nTot correcte.\n";
exit($errors ? 1 : 0);
