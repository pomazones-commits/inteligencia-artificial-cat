<?php
declare(strict_types=1);
// ---------------------------------------------------------------------------
// Índex del cercador de peces de col·laboradors (24.12.2026). El llegeix
// cerca-peces.js a /autors, només quan algú fa servir el cercador. No té dades
// pròpies: surt sol de tribuna*.js, estudis*.js i empresa.js (inc/peces.php).
// ---------------------------------------------------------------------------
require __DIR__ . '/inc/eixos.php';
require_once __DIR__ . '/inc/peces.php';

$marca = '';
foreach (['tribuna.js', 'tribuna-arxiu.js', 'estudis.js', 'estudis-arxiu.js', 'empresa.js', 'series.js', 'data/topics.php', 'data/eixos-peces.json', 'inc/peces.php', 'inc/eixos.php', 'peces-cerca.php'] as $f) {
    $marca .= $f . (string) @filemtime(__DIR__ . '/' . $f) . (string) @filesize(__DIR__ . '/' . $f);
}
$etag = 'W/"' . md5($marca) . '"';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-cache');
header('X-Robots-Tag: noindex');
header('ETag: ' . $etag);
if (trim((string) ($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) { http_response_code(304); exit; }

$series = iacat_series();
$peces = [];
foreach (['tribuna', 'estudis', 'empresa'] as $tipus) {
    foreach (iacat_peces($tipus) as $p) {
        if ($p['autor'] === '') { continue; }
        $retrat = iacat_retrat_peca($p);
        $serie = (string) ($series[(string) ($p['item']['serie'] ?? '')]['nom'] ?? '');
        $peces[] = [
            'titol' => $p['titol'],
            'autor' => $p['autor'],
            'rol' => (string) ($p['item']['role'] ?? ''),
            'resum' => $p['resum'],
            'seccio' => $serie !== '' ? $serie : $p['seccio'],
            'tema' => iacat_eix($p['item'], $p['tipus'] . '/' . $p['id']),
            'iso' => $p['dataIso'],
            'cami' => (string) parse_url($p['url'], PHP_URL_PATH),
            'foto' => $retrat['src'] ?? '',
            'cos' => iacat_cos_text($p['item']['body'] ?? ''),
        ];
    }
}
usort($peces, static fn(array $a, array $b): int => strcmp($b['iso'], $a['iso']));
echo json_encode(['peces' => $peces], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
