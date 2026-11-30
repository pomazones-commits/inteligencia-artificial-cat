<?php
declare(strict_types=1);
// Dades de la banda «Què hi ha de nou als models» de la portada (30.11.2026, decisió
// d'en Rafael). La pinta models-portada.js. Només llegeix data/models.json i
// data/archive.json. Regles: inc/models.php (iacat_models_portada).
require_once __DIR__ . '/inc/models.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: public, max-age=600');

echo json_encode(['models' => iacat_models_portada(), 'total' => count(iacat_models())], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
