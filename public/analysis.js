window.IA_ANALYSIS = {
  "title": "Els models d'IA ja són un botí, i els laboratoris no saben ben bé com guardar-los",
  "excerpt": "El robatori de codi de Gemini per Nadal, l'intrús que va entrar a Mistral i la destil·lació de Claude per entrenar Grok tanquen l'any amb una evidència: el que val milers de milions també és el que més costa de protegir.",
  "body": [
    "Mentre mig món celebrava Nadal, algú va entrar en un entorn de proves de Google al núvol i va copiar codi de dues versions dels seus models, Gemini 4 Hydrogen i Gemini 4 Carbon. L'empresa ho va explicar el 29 de desembre en una nota dels seus responsables de seguretat: l'atacant va aprofitar un punt feble relacionat amb la credencial d'un empleat, els dies 24 i 25, abans que li tallessin l'accés. Google assegura que no hi ha indicis que s'hagin tocat els models ni que s'hagi vist cap dada de clients o d'entrenament. Però és la primera vegada que un dels grans laboratoris reconeix en públic que li han pres una part del seu producte més valuós.",
    "El gest més revelador no va ser la nota, sinó el que va venir després. Alphabet, la matriu de Google, va comunicar l'incident al regulador borsari dels Estats Units com a «material», és a dir, prou important per pesar en les decisions dels inversors, i segons el Financial Times l'FBI l'investiga. Els serveis funcionen amb normalitat i no s'han perdut dades d'usuaris. El que preocupa és un altre actiu: el model mateix. Ningú no ha aclarit encara si l'intrús es va endur també els paràmetres, els milers de milions de números que fan funcionar el sistema i que permetrien reproduir-lo sense les salvaguardes que hi posa l'empresa. Amb el codi sol, segons una font del mateix diari, seria difícil.",
    "No és un cas aïllat. La francesa Mistral, que ven la sobirania tecnològica europea com el seu gran argument, va confirmar el 27 de desembre que al novembre un intrús havia entrat en alguns dels espais de treball on els seus agents programen amb el codi dels clients. Diu que ho va contenir en poques hores, però els afectats no en van rebre l'avís fins a la vigília de Nadal, uns cinquanta dies després. I Dario Amodei, conseller delegat d'Anthropic, va explicar que la seva empresa també havia patit intents d'intrusió aquells dies, que no van prosperar, i va admetre que entre resistir un atac i caure-hi hi pot haver «molta sort». Ha promès fer de la seguretat la prioritat de l'empresa el 2027.",
    "El robatori no sempre necessita forçar cap porta. Segons una investigació de The New York Times, enginyers de SpaceX, que ha absorbit xAI, van fer servir durant més d'un any les respostes de Claude per entrenar Grok, una pràctica que s'anomena destil·lació i que les condicions d'ús d'Anthropic prohibeixen. Un dels projectes volia reunir un milió d'exemples de programació i es va aturar quan en tenia uns 100.000. Elon Musk no ho ha negat: diu que va ser una part «microscòpica» de les dades. Les dues empreses són, a més, socis: Anthropic s'ha compromès a pagar a SpaceX fins a 120.500 milions de dòlars per capacitat de càlcul. La frontera entre client, rival i lladre s'ha fet molt prima.",
    "Tot plegat canvia la manera de llegir la cursa de la IA. Durant anys, el debat geopolític s'ha centrat en qui fa els models més potents i qui controla els xips. Si un model es pot copiar o destil·lar, però, l'avantatge de ser el primer dura el que triga un rival a endur-se'l. El mateix Amodei ho reconeix: l'avantatge de les democràcies no val res si els models es poden robar. I hi ha una segona derivada, més incòmoda: un model potent sense els límits de seguretat que hi posa el seu fabricant és exactament el que més temen les agències de ciberseguretat. A Barcelona mateix, la Guàrdia Civil va detenir el 29 de desembre el presumpte autor del ciberatac a la DGT, que segons els investigadors va fer servir una eina d'IA per automatitzar la intrusió.",
    "La regulació comença a arribar-hi, però de manera desigual. Des d'avui, 1 de gener, la llei RAISE de Nova York obliga els grans desenvolupadors a publicar un pla de seguretat i a avisar dels incidents greus en 72 hores, amb multes de fins a 3 milions de dòlars, i hi compta també els models que les empreses només fan servir per dins. Califòrnia ja demanava avisar en quinze dies. Els crítics hi veuen sobretot un exercici d'autodeclaració: tot el que sabem d'aquests incidents ho expliquen les mateixes empreses, quan volen i amb el detall que volen. Mistral va trigar cinquanta dies; Google encara no ha dit què s'han endut.",
    "Per a Europa i per a Catalunya, la lliçó és doble. D'una banda, els governs i les empreses que confien les seves dades i el seu codi a assistents i agents de programació han de preguntar als proveïdors com protegeixen els entorns on treballen i en quant de temps avisen si algú hi entra, i no donar-ho per fet. De l'altra, qualsevol projecte públic de models propis o de grans infraestructures de càlcul, com les gigafactories d'IA que es disputen els estats europeus, ha de pressupostar la seguretat des del primer dia, no com un afegit. El 2026 s'acaba amb una evidència: el que més val en la IA és també el que més costa de guardar."
  ],
  "sources": [
    {
      "name": "Google — nota dels responsables de seguretat sobre l'accés no autoritzat a un entorn de proves (29.12.2026)",
      "url": "https://blog.google/innovation-and-ai/technology/safety-security/unauthorized-exfiltration-testing-environment/"
    },
    {
      "name": "The Decoder — Alphabet qualifica de material el robatori de codi de Gemini (a partir del Financial Times)",
      "url": "https://the-decoder.com/alphabet-calls-the-gemini-code-theft-material-but-wont-say-whether-model-weights-were-stolen-too/"
    },
    {
      "name": "AFP (Boursorama) — Incident de seguretat a Mistral al novembre",
      "url": "https://www.boursorama.com/bourse/actualites/incident-de-securite-en-novembre-chez-mistral-qui-a-depuis-renforce-sa-plateforme-3cb48d08aac7649e670414318c8bbe56"
    },
    {
      "name": "The Decoder — Amodei diu que Anthropic ha resistit els atacs i fa de la seguretat la seva prioritat",
      "url": "https://the-decoder.com/anthropic-fends-off-hackers-as-ceo-dario-amodei-pledges-to-make-security-its-top-priority"
    },
    {
      "name": "The New York Times (via AOL) — SpaceX va fer servir Claude per entrenar Grok",
      "url": "https://www.aol.com/articles/elon-musks-spacex-tesla-lost-171818000.html"
    },
    {
      "name": "AFP (Tech Xplore) — Musk minimitza l'ús de Claude per entrenar Grok",
      "url": "https://techxplore.com/news/2026-12-musk-downplays-anthropic-ai-grok.html"
    },
    {
      "name": "The Next Web — La llei RAISE de Nova York entra en vigor",
      "url": "https://thenextweb.com/news/new-york-ai-safety-law-raise-act-starts"
    },
    {
      "name": "Segre (EFE) — Detingut a Barcelona l'autor del ciberatac a la DGT",
      "url": "https://www.segre.com/ca/societat/261230/detingut-barcelona-l-autor-ciberatac-dgt-amb-ia_1442066.html"
    }
  ],
  "date": "01.01.2027"
};
