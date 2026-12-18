window.IA_ANALYSIS = {
  "title": "La IA ha trobat esquerdes en el xifratge d'internet, i Europa no sap on són",
  "excerpt": "Dos laboratoris nord-americans han descobert amb els seus models febleses en la criptografia que protegeix bancs, administracions i navegadors. Washington en controla els detalls, Europa demana pressa sense saber què ha de reparar i el rellotge ja corre.",
  "body": [
    "Durant anys, la por que algú trenqués el xifratge d'internet tenia nom de màquina futura: l'ordinador quàntic. Aquesta setmana ha resultat que la primera sacsejada ha vingut d'un altre lloc. El 5 de desembre, OpenAI i Anthropic van admetre en una declaració conjunta que investigadors de totes dues empreses, mentre provaven models encara no publicats, havien trobat per separat febleses en part de la criptografia que fa servir la xarxa. No en les aplicacions, sinó en les matemàtiques de base: errors que, segons elles, «sempre hi han estat» i que ningú no havia vist fins que les màquines s'hi van posar.",
    "Convé separar el que se sap del que es diu. Les empreses asseguren que les troballes no afecten els nous estàndards postquàntics de l'agència nord-americana de normalització (NIST) i que no són una amenaça immediata. Segons The New York Times, citat per TechCrunch, la feblesa principal és en la criptografia de corba el·líptica: Anthropic la va trobar a l'octubre i OpenAI la va reproduir al novembre. Un altre resultat d'Anthropic, revisat a finals de novembre per un grup de criptògrafs independents, el CIRG, sí que és públic, però és de natura teòrica: un atac per a ordinadors quàntics que avui no existeixen, amb un cost que el grup qualifica de «galàctic». Les dues coses s'han barrejat als titulars, i no són la mateixa.",
    "El que ha canviat de debò és qui decideix. El 2 de desembre, l'NSA, l'agència de ciberseguretat CISA i l'Oficina del Director Nacional de Ciberseguretat van demanar accelerar el pas a la criptografia postquàntica arran de descobriments que unes empreses d'IA els havien comunicat. L'endemà s'hi van sumar Amazon, Anthropic, Apple, Cloudflare, Google, Microsoft, OpenAI i Oracle. Sam Altman ho va dir sense embuts: és una qüestió de seguretat nacional i serà el govern dels Estats Units qui en dirigirà la resposta. El 8 de desembre, Anthropic va anar més enllà i va prohibir fer servir Claude per buscar maneres de trencar els estàndards de xifratge d'ús general, també als experts en seguretat acreditats. És la primera vegada que un gran laboratori tanca tota una àrea de recerca a tothom.",
    "La primera conseqüència pràctica ja té data. El 3 de desembre, Google va anunciar que a partir del 15 de març del 2027 Chrome deixarà de confiar en les autoritats de certificació que signen amb claus de corba el·líptica del tipus P-256, una de les més esteses. Qui visiti un web que en depengui veurà un avís de seguretat a pantalla completa. Google no esmenta ni la IA ni l'NSA, però la coincidència de dates no és casual per a ningú del sector. Per a les empreses, els ajuntaments, les universitats i els comerços en línia d'aquí, el missatge és concret: en poc més de tres mesos cal saber quina cadena de certificats fa servir cada web i, si cal, canviar-la.",
    "Europa ho mira des de fora del despatx on es pren la decisió. El full de ruta comú dels estats de la UE, adoptat el juny del 2025, demana començar la transició a la criptografia postquàntica a finals d'aquest any i protegir les infraestructures crítiques abans del 2030. Segons Politico Europe, recollit per The Next Web, l'oficina federal alemanya de seguretat de la informació (BSI) diu que podria escurçar molt aquest termini i Estònia ja ha anunciat que accelerarà. Però el criptògraf Bart Preneel, de la KU Leuven, ha posat el dit a la nafra: és possible que Europa no arribi a veure mai els algorismes afectats. Haurà de reparar una casa sense que li diguin on és l'esquerda.",
    "Aquesta asimetria és la lliçó de la setmana. Fins ara, la debilitat d'un sistema de xifratge es discutia en articles, congressos i comitès oberts, i qualsevol país o empresa podia comprovar-ne l'abast. Ara el descobriment surt de models privats, el primer que se n'assabenta és un govern estranger i la difusió depèn de criteris de seguretat nacional. La declaració conjunta cita la criptògrafa Shafi Goldwasser, premi Turing, segons la qual frenar la recerca legítima no impedirà que d'altres facin descobriments semblants. Si té raó, el secret només compra temps, i el temps el tenen sobretot els qui ja ho saben. El mateix CIRG ha demanat als laboratoris que comparteixin el que troben amb la comunitat criptogràfica, fins i tot quan el resultat és negatiu.",
    "Per al ciutadà, no hi ha res a fer avui: ni canviar contrasenyes ni deixar de fer servir la banca en línia. La feina recau en navegadors, proveïdors de serveis, bancs i administracions. Però sí que hi ha una pregunta política que no es pot deixar a Washington: si la IA es converteix en l'eina més eficaç per trobar els punts febles de la infraestructura digital, qui té dret a saber-ho i quan. Europa té un pla de migració amb dates, però no té models capaços de fer aquesta recerca ni un canal garantit per rebre'n els resultats. Fins que no els tingui, anirà sempre un pas enrere en la seguretat de les seves pròpies comunicacions."
  ],
  "sources": [
    {
      "name": "OpenAI i Anthropic — Declaració conjunta sobre avenços recents en criptografia (5.12.2026)",
      "url": "https://openai.com/index/joint-statement-recent-advances-cryptography"
    },
    {
      "name": "Cryptography Incident Review Group — Comunicat 1 (30.11.2026)",
      "url": "https://cirg.org/statements/1/"
    },
    {
      "name": "The Record — NSA, CISA i ONCD demanen accelerar la criptografia postquàntica",
      "url": "https://therecord.media/cisa-oncd-nsa-cryptography-warnings-quantum-resistance-guidance"
    },
    {
      "name": "TechCrunch — Anthropic prohibeix fer servir Claude per buscar febleses en el xifratge d'ús general",
      "url": "https://techcrunch.com/2026/12/08/anthropic-bans-use-of-claude-to-research-vulnerabilities-in-widely-used-encryption/"
    },
    {
      "name": "Google — Keeping HTTPS connections safe in Chrome (3.12.2026)",
      "url": "https://blog.google/security/keeping-https-connections-safe-in-chrome/"
    },
    {
      "name": "Tech Xplore (AFP) — Altman diu que el govern dels EUA supervisarà la criptografia",
      "url": "https://techxplore.com/news/2026-12-openai-altman-oversee-cryptography.html"
    },
    {
      "name": "The Next Web — Alemanya i Estònia acceleren el canvi de xifratge",
      "url": "https://thenextweb.com/news/europe-encryption-germany-estonia-post-quantum-politico"
    },
    {
      "name": "Comissió Europea — Full de ruta coordinat per a la transició a la criptografia postquàntica",
      "url": "https://digital-strategy.ec.europa.eu/en/library/coordinated-implementation-roadmap-transition-post-quantum-cryptography"
    }
  ],
  "date": "11.12.2026"
};
