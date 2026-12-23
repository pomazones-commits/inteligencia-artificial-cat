# Vídeo diari

Resum en vídeo de les notícies del dia per al canal de YouTube «Intel·ligència Artificial».
El fa cada vespre una tasca programada de Claude: escriu el guió, genera el presentador i la
veu a HeyGen, i executa `video.py` al sandbox de HeyGen. No toca cap clau. Un cop
publicat, `automation/scripts/video-del-dia.mjs` el posa a la capçalera de la portada fins a l'edició de les 06.05.

- `video.py edicio.json`: munta `final.mp4`, `miniatura.png` i `revisio.jpg`, i escriu `informe.json`.
  **Si `ok` és `false`, el vídeo no s'ha de publicar.**
- `edicio-exemple.json`: format de l'edició (guió, imatges de `public/assets/`, xifres i miniatura).

Entrades al mateix directori: `pres.mp4` (obertura i comiat), `veu.mp4` (les notícies seguides),
`look.jpg` (retrat del dia) i `onest.woff2` (`public/assets/fonts/onest-latin-wght-normal.woff2`).
El text de l'edició ha de ser idèntic al que s'ha llegit, amb els números escrits en lletres.
