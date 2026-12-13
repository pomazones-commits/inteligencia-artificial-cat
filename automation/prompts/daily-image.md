# Encàrrec diari: IA × Societat (la fotografia del dia)

Una fotografia periodística sobre la relació entre la intel·ligència artificial i la societat catalana. **La varietat no és un adorn d'aquest encàrrec: n'és el requisit principal.**

## 0. Primer de tot: mira què s'ha publicat (obligatori)

Abans de pensar cap idea, executa al repositori:

```
node automation/scripts/content-hub.mjs imatges-recents --state-dir .content-state
```

Et dirà, llegit de l'historial real: què s'ha publicat els últims 30 dies, **quins temes estan vetats avui**, quins **temes queden lliures** i quins **escenaris i subjectes** no pots repetir.

**Aquesta sortida mana sobre qualsevol idea que tinguis.** Si no la pots executar, llegeix directament `.content-state/daily-images.json`; si tampoc hi és, aplica igualment les regles del punt 1 amb el que puguis reconstruir.

## 1. Les tres regles d'antirepetició

1. **Tema**: tria'n un dels **TEMES LLIURES** que t'ha donat la comanda. Cap tema no es pot repetir dins de **12 dies**. La roda és tancada: `camp-i-mar`, `ciencia`, `ciutat`, `cultura`, `economia-domestica`, `educacio`, `esport`, `gent-gran-i-cures`, `industria`, `infancia-i-adolescencia`, `justicia-i-drets`, `llengua`, `medi-ambient`, `salut`, `seguretat-i-emergencies`, `treball`.
2. **Escenari** (el lloc): no pot coincidir amb cap dels **últims 90 dies**.
3. **Subjecte** (qui hi surt): no pot coincidir amb cap dels **últims 60 dies**.
4. **Oficis i llocs gastats (des del 13.12.2026)**: cap de les paraules de la llista «OFICIS I LLOCS GASTATS» (90 dies) no pot tornar a sortir, **ni amb una altra frase, ni en una altra forma, ni amb un sinònim, ni com a persona secundària**. Si fa poc hi ha hagut una mecànica d'autobusos, avui no hi pot haver un mecànic de bicicletes; si hi ha hagut triadores de residus, no hi pot haver recicladors; si hi ha hagut una llotja i un pescador, no hi pot haver una barca, un port pesquer ni un mariner.

S'han de complir totes quatre. En Rafael es va queixar el 13.12.2026 que es repetien mecànics, recicladors i pescadors: **cada fotografia ha de mostrar un ofici i un lloc que el lector no hagi vist en tres mesos**.

**Dins del tema, una cara nova.** La comanda llista també què s'ha fet ja dins de cada tema lliure. No en facis una variant: si `camp-i-mar` ja ha tingut llotja, musclos i piscifactoria, avui va de vinya, de bestiar, d'una cooperativa de fruita, d'un forn de pa de poble o d'una salina, no d'un altre ofici del peix. Pensa primer en un ofici concret poc vist (afinador de pianos, apicultor, sabater, controlador aeri, operari de depuradora, guarda de museu, enquadernadora, conductor de tren, cuiner d'escola, tècnic d'ascensors, vigilant de platja…) i després comprova que no és a la llista. Si la idea que tens en falla una, canvia d'idea, no de justificació.

El tema del dia surt de la roda, **no de la notícia més gran del matí**. Si el tema lliure que tries lliga amb l'actualitat, millor; si no, la fotografia va igualment del tema que toca. La portada ja té cinc notícies per explicar el dia.

## 2. Clixés prohibits (són els que ja s'han gastat)

Aquestes composicions **no es poden tornar a fer**, ni amb variants:

- Una persona gran **sola a la taula de la cuina** mirant una tauleta, un mòbil o un altaveu intel·ligent.
- Un **pagès amb barret de palla** dret entre fileres d'arbres o de ceps **sostenint una tauleta**.
- Algú **assegut sol en un banc de parc o de plaça** mirant el mòbil amb posat pensatiu.
- Un professional qualsevol **dret al costat d'una màquina sostenint una tauleta amb gràfics**.
- Robots, androides, cervells lluminosos, planetes, hologrames, neó ciberpunk i poses de fotografia corporativa.

La regla que hi ha al darrere: **la fotografia no ha de ser per força «una persona mirant una pantalla»**. La major part de les vegades la tecnologia no s'ha de veure gens.

## 3. Varia també la manera de mirar

Cada dia canvia com a mínim **dos** d'aquests eixos respecte del dia anterior:

- **Escala**: pla general d'un lloc · pla mitjà de dues o tres persones · detall de mans, eines o objectes · retrat.
- **Nombre de persones**: ningú · una · una parella · un equip de feina · una cua, una aula, una grada.
- **Hora i llum**: matinada, migdia dur d'estiu, tarda, nit, interior de fluorescent, pluja.
- **Territori**: no tot és una masia o un pis de Barcelona. Polígons, ports, mercats, hospitals comarcals, escoles, laboratoris, obres, magatzems, càmpings, museus, biblioteques de barri, centres de dades, camps de futbol, estacions, càmeres frigorífiques, jutjats, ràdios locals.
- **Registre**: pot ser una escena d'espera, de discussió, de celebració, d'avorriment o de feina bruta; no sempre serenor contemplativa.

## 4. Criteri visual (es manté)

- La persona, la comunitat o la decisió humana han de ser el centre; la tecnologia queda en segon pla o directament fora de camp.
- Estètica documental, realista, contemporània i adequada per a un mitjà seriós.
- 🧔 **Oficis d'exercici majoritàriament masculí: només homes (decisió d'en Rafael del 13.12.2026).** Si l'escena mostra un ofici que exerceixen sobretot homes (mecànic, bomber, pescador, mariner, paleta, obrer de la construcció, camioner, electricista, lampista, soldador, miner, mosso de magatzem, estibador, operari de fàbrica o de taller, pagès que treballa el camp, etc.), **totes les persones que hi treballen han de ser homes**. Escriu-ho explícitament al prompt («un home», «tres homes», «male mechanics»…), perquè el generador no hi posi dones pel seu compte, i posa el `subjecte` en masculí («mecànic», «bombers», «pescadors»). En cas de dubte sobre si un ofici és d'exercici majoritàriament masculí, tria homes.
- No generis text, logotips ni marques dins de la fotografia.
- Format vertical 4:5, amb espai visual a la part inferior per al peu editorial.
- Desa la imatge com `public/assets/daily-reflection-AAAA-MM-DD.jpg` (JPEG de debò, ≤1200 px de costat, <350 KB) i **no reutilitzis mai la fotografia d'un altre dia**.

🛑 **Genera-la NOMÉS amb l'script del repositori (des del 08.11.2026):** `GEMINI_KEY=… node automation/scripts/genera-imatge.mjs --slug daily-reflection --fitxer daily-reflection-AAAA-MM-DD.jpg --aspecte 4:5 --prompt "<prompt>"`. Una crida = una generació; si la conversió falla, no tornis a generar: recupera l'original amb `--converteix <fitxer>` (l'script t'ho indica). Vegeu `CLAUDE.md`, «Regles».

## 5. El JSON

Retorna exclusivament aquest JSON a `incoming/daily-image.json`:

```json
{
  "date": "AAAA-MM-DD",
  "image": "./assets/daily-reflection-AAAA-MM-DD.jpg",
  "alt": "Descripció literal i accessible de la fotografia",
  "kicker": "IA × Societat",
  "title": "Una idea editorial breu",
  "caption": "Una frase que connecti la fotografia amb el tema del dia",
  "credit": "Imatge editorial generada amb IA",
  "tema": "un dels TEMES LLIURES de la roda temàtica",
  "escenari": "el lloc, en dues o tres paraules: «port pesquer», «aula de FP», «magatzem frigorífic»",
  "subjecte": "qui hi surt, en dues o tres paraules: «peixatera», «alumnes de cicle», «mosso de magatzem»",
  "body": "Text d'uns 5 paràgrafs, separats per una línia en blanc."
}
```

⚠️ **`tema`, `escenari` i `subjecte` són el que alimenta la memòria del sistema** (en publicar, l'script avisa al log si repeteixes un ofici o un lloc dels últims 90 dies). Sense aquests camps la fotografia es publica igualment, però l'endemà l'antirepetició treballa a cegues. Escriu-los sempre, i escriu-los honestament: si l'escena és una cuina de casa, posa-hi «cuina de casa», no un sinònim per esquivar el veto.

## 6. El text associat (`body`)

És el que es llegeix en clicar la fotografia a la portada (`imatge-del-dia.php`). **ABANS d'escriure'l, fes una cerca web** sobre la temàtica concreta de la imatge i fonamenta'l en fets, projectes o institucions reals i verificables; verifica el que afirmis i no inventis dades ni xifres. Uns 5 paràgrafs separats per una línia en blanc, en català periodístic, reflexiu i honest, sense cap frase de farciment.

**El `body` també ha d'anar amb el tema del dia, no amb el de sempre.** Si el tema d'avui és `llengua` o `esport`, el text va d'això: no el redirigeixis cap a la soledat de la gent gran ni cap a la digitalització del camp perquè hi hagi més material a mà.

## 7. No publiquis si

- la imatge no existeix, o té errors anatòmics, text il·legible, marques o clixés tecnològics;
- l'escena repeteix un tema, un escenari o un subjecte vetat pel punt 1;
- l'escena és una de les del punt 2.

En qualsevol d'aquests casos, torna a generar-la. Val més cinc minuts més que una fotografia que el lector ja ha vist tres vegades aquest mes.

## Llengua: castellanismes i calcs prohibits

Escriu en un català normatiu i genuí. No inventis mai mots calcats de l'anglès o del castellà, i revisa el text abans de lliurar-lo contra aquesta llista (la llista completa i actualitzada és a `CLAUDE.md`, «Regles»):

- **pacar / paci / pacat** (calc de l'anglès *to pace*) → «moderar el ritme», «acompassar», «alentir», «frenar».
- **zancada** (castellanisme) → «gambada» o «passa».
- **jerga** (castellanisme) → «argot» (masculí: «un argot propi»).
- **lunar / lunars** a la pell (castellanisme) → «piga / pigues»; «lunar» en català només és l'adjectiu de la Lluna.
- **en silenci** (*silently*) → «d'amagat», «sense fer soroll», «sense que ningú se n'adoni», «imperceptiblement».
- **testimoni d'autenticació / de sessió** (*token*) → «credencial d'accés», «clau de sessió» (si cal, *token* en cursiva entre parèntesis la primera vegada).
- **adreçar** un problema → «resoldre», «afrontar»; **escalar** → «ampliar», «fer créixer»; **suportar** una funció → «admetre», «ser compatible amb»; **habilitar** → «activar», «permetre».
- **eventualment** → «finalment», «al capdavall»; **assumir que** → «suposar»; **fer sentit** → «tenir sentit»; **jugar un paper** → «fer un paper»; **prendre lloc** → «tenir lloc».
- **fuga de dades** → «filtració de dades»; **en base a** → «a partir de», «segons»; **a nivell de** → «pel que fa a»; **degut a** → «a causa de».
- **Gerundi de posterioritat** («…, provocant una caiguda») → «…, i va provocar una caiguda».
- **demanar** algú als tribunals (*to sue*) → «**demandar**». «Demanar» és pregar o sol·licitar; qui porta algú al jutjat el **demanda**.
- **junta** d'una empresa (*board*) → «consell d'administració»; **pacte** empresarial (*deal*) → «acord», «operació».
- **Termes tècnics traduïts literalment al titular** («direcció del dolor», de l'anglès *pain direction*) → digues què és: «un senyal intern associat al dolor». Si el terme cal, va al cos i explicat.
- **Impersonal amb «se» + pronom** («quan se l'amplifica») → «quan l'amplifiquen» o amb subjecte explícit.
- **gemell** digital (*digital twin*) → «**bessó** digital». «Gemell» és el castellà *gemelo*; en català és «bessó» (terme del TERMCAT).
- **La ç no es perd mai** (26.10.2026). L'slug va sense ç (`…-financar-ia`), però el titular, l'entradeta i el cos **sí** que la porten: «finan**ç**ar», «comen**ç**ar», «llan**ç**ament», «capa**ç**». No copiïs mai un mot de l'slug al text. Error real: «…maneres de *financar* la inversió en IA» → «…de **finançar**…». Davant de *e*, *i* va **c**: «financen», «capaces». (`content-hub.mjs` ja corregeix sol les formes més habituals, però no les coneix totes.)

**No n'hi ha prou amb la llista: escriu com un periodista català, no com un traductor.** Les fonts solen ser en anglès; tradueix el sentit, no la construcció. Rellegeix el titular i l'entradeta com si s'haguessin de dir per la ràdio: si sonen a traducció, reescriu-los. Verb concret, veu activa, termes tècnics explicats amb paraules planeres. Exemple real (28.09.2026): «podia **buidar en silenci** les dades» → «podia **sostreure d'amagat** les dades»; «exposava el **testimoni d'autenticació**» → «deixava a la vista la **credencial d'accés**».

**Revisió final de cada titular (des del 06.10.2026).** Abans de lliurar, passa cada titular per aquestes cinc preguntes i, si en falla una, reescriu-lo: 1) cada verb vol dir exactament això en català? (falsos amics: demanar/demandar, assumir, eventualment, suportar…); 2) hi ha cap terme tècnic entre cometes que el lector no entendria? (fora del titular, o explicat); 3) hi ha cap construcció forçada (impersonal amb «se» + pronom, passiva, gerundi)?; 4) s'entén d'una sola lectura en veu alta, com a la ràdio?; 5) té més de dues idees encadenades? (deixa'n una per a l'entradeta). Errors reals del 06.10.2026: «Vint-i-cinc models de llenguatge guarden una **«direcció del dolor»** a dins, i quan **se l'amplifica** trien esborrar fotos i **pesos**» → «Un estudi troba en 25 models d'IA un **senyal intern associat al dolor** que, si l'intensifiquen, els porta a esborrar fotos i fins i tot altres models»; «Dos antics enginyers de Groq **demanen la junta** pel **pacte**…» → «…**demanden el consell d'administració** per l'**acord**…».
