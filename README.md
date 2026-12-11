# DevCards – monorepo

React-frontend og Node.js/Express-backend med 278 flashcards med danske forklaringer, brugeroprettelse, login og private forklaringer. Det oprindelige frontend-projekt i `../../Frontends/javascript-flashcards` er ikke ændret.

## Netlify + Turso

Projektet understøtter nu Netlify Functions med en ekstern Turso-database, mens lokal SQLite-drift bevares. Følg **[Netlify-vejledningen](docs/netlify.md)** for oprettelse af database, engangsopsætning og deployment fra GitHub. Credentials skal gemmes privat, og der er endnu ikke publiceret et Netlify-site.

## Railway (alternativ)

Projektet er klargjort til én Railway-service med Docker og et permanent SQLite-volume. Se [deployment-vejledningen](docs/railway.md) for GitHub, miljøvariabler, domæne, dataoverførsel og backups. Der er endnu ikke oprettet eller publiceret en Railway-service.

## Start lokalt

Kræver **Node.js 24+** og npm. SQLite følger med Node.js; ingen separat databaseserver er nødvendig.

```sh
cd /Users/heinzk/Sites/AI/Monorepos/javascript-flashcards
npm install
npm run dev
```

- Frontend: http://localhost:5173
- Backend: http://localhost:3001/api/cards

Vite videresender `/api` til backend, så browseren bruger én origin og cookie-baseret login. Port 5173 skal være ledig (stop eventuelt den gamle frontend først).

## Brug

1. Øv med tilfældige kort uden login, eller klik **Ny her? Opret en konto**.
2. Opret dig med e-mail og en adgangskode på 10–128 tegn. Du bliver automatisk logget ind.
3. Skriv dit eget bud og klik **Gem min forklaring**.
4. Se den faglige forklaring med **Vis forklaring**.
5. Dit gemte svar hentes igen, når du vender tilbage til kortet, også efter logout eller servergenstart.

Forklaringer er private for den pågældende konto og bedømmes ikke automatisk. Kladder bevares ved kort- og emneskift, men ikke ved login/logout eller genindlæsning. Browseren advarer ved forsøg på at forlade siden med ændrede kladder. Gem før logout. Tom tekst kan gemmes for at rydde en tidligere forklaring.

## Struktur

```text
apps/
  web/                 React + Vite
    src/api.js         HTTP-klient; ingen flashcard-data i frontend
  api/                 Express + node:sqlite lokalt / libSQL i Turso
    data/flashcards.json  Oprindelige 36 kort til engangsimport
    data/flashcards-expanded.json  110 historiske kort til engangsopdatering
    data/requested-terms.json  Det aktuelle udvalg med præcis case og id-koblinger
    data/requested-content-*.json  Nye danske forklaringer og kodeeksempler
    src/migrations.js  Importerer kort til SQLite én gang
    src/app.js         API, autentifikation og database
    src/app.test.js    Integrationstest med separat, midlertidig database
    storage/           Automatisk oprettet lokal SQLite-database (git-ignoreret)
netlify/functions/     Serverless API-entrypoint
netlify.toml           Build, API-redirects og sikkerhedsheadere
```

Flashcards ligger i SQLite-tabellen `cards` med kolonnerne `id`, `category`, `term`, `explanation` og `example`. API'et læser direkte fra databasen ved hver request. Rediger kortene med eksempelvis DB Browser for SQLite eller DBeaver, og genindlæs frontenden for at hente ændringerne.

Migration `001-import-cards` importerer de 36 oprindelige kort fra `apps/api/data/flashcards.json`. Migration `002-expand-cards` tilføjer 110 kort fra `apps/api/data/flashcards-expanded.json` til både eksisterende og nye databaser. Der er 10 nye kort i hvert af emnerne: Grundlæggende JS, Betingelser, Operatorer, Iteration, Datatyper, Promises, TypeScript, API og HTTP-services, React, Hooks og React Router. Router-eksemplerne følger React Router 7 og forudsætter en router-context; korte eksempler kan udelade imports og omgivende komponenter.

Importen sker i en transaktion. Tabellen `migrations` registrerer hver import, så eksisterende ændringer og slettede kort ikke overskrives eller gendannes ved genstart. JSON-filerne er kun migrationsdata, ikke den aktive datakilde; redigering i dem påvirker ikke allerede gennemførte migrationer. Nye udvidelser skal have en ny migration med nye, stabile kort-ID'er.

Brug unikke, stabile kort-ID'er. Elevernes eksisterende forklaringer bevares under importen. Ændr ikke eksisterende kort-ID'er, da forklaringerne refererer til dem. Sletning af et kort sletter ikke elevsvar automatisk; de bevares, men vises ikke på et kort, der ikke længere findes. Der er endnu ikke et administrationspanel eller skrive-API til kort.

Eksempel i en SQLite-klient:

```sql
SELECT * FROM cards;
UPDATE cards SET explanation = 'En opdateret forklaring' WHERE id = 'js-5';
INSERT INTO cards (id, category, term, explanation, example)
VALUES ('custom-1', 'Javascript', 'My new term', 'En forklaring til det nye kort.', 'const example = 1;');
```

Ved lokal drift gemmes flashcards, brugere, sessioner og forklaringer i `apps/api/storage/flashcards.sqlite`. På Netlify gemmes de i Turso. Data overlever genstart. Tag backup af databasen; stop serveren før en simpel filkopi, eller brug SQLite-backupværktøjer, som håndterer WAL korrekt. Testene bruger ikke denne database.

## Termer og kategorier

Det aktuelle udvalg har **278 unikke termer** fra den ønskede ordliste. Case og tegn bevares præcis, blandt andet `Component`, `Spread Operator`, `useState()`, `JSON.parse()`, `browserRouter` og `for…of`. Det gentagne `push` optræder én gang; `HTTP method` og `http method` er to forskellige titler. Titlerne er labels: hvor en titel ikke er gyldig kode, forklarer kortet den korrekte brug, eksempelvis at `document.cookie` er en egenskab og ikke et funktionskald.

Kategorierne er **Javascript, React, API, Git og Typescript**. UI, CSS og design ligger under React; projektarbejde under Git; databasebegreber under API. Det gør hele listen tilgængelig inden for de fem valgte filtre.

Migration `005-requested-terms` erstatter kortudvalget én gang. 93 tilsvarende begreber bevarer deres gamle ID, og 185 nye får stabile ID'er. De 53 udgåede kort flyttes til `archived_cards`; ingen elevsvar slettes. Arkiverede kort vises ikke i kortbunken, men deres metadata og tidligere elevsvar findes stadig i databasen. Eventuelle ekstra kort uden for ordlisten arkiveres også. Tag backup før migrationen.

`requested-terms.json` beskriver det aktuelle udvalg. `requested-catalog.js` samler nye tekster og genbruger relevante tidligere forklaringer og eksempler. Historiske migrationer og JSON-filer bevares for at kunne opgradere gamle databaser; migration 005 erstatter den tidligere regel om lowercase-titler. Senere manuelle ændringer overskrives ikke ved genstart.

## Danske forklaringer med LIX 20

Alle 278 aktuelle kort har danske forklaringer med LIX 20 ved afrunding. Nye tekster ligger i `requested-content-*.json`, og genbrugte tekster kommer fra `explanations-da-lix20.json`. Den historiske migration `004-danish-explanations-lix20` opdaterede de oprindelige 146 kort; migration 005 samler det nye udvalg. Elevernes egne svar ændres ikke.

Alle tekster måles til **LIX 20 ved afrunding** med `apps/api/src/readability.js`: antal ord pr. sætning plus procentdelen af ord med mere end seks bogstaver. Danske bogstaver tælles med, tal tæller som ord, og bindestregsord tæller som ét ord. Punktum inde i et navn som Node.js afslutter ikke en sætning. Andre målere kan tælle kodeord anderledes. LIX måler tekstens form, ikke hvor svært selve fagbegrebet er.

`npm test` kontrollerer LIX, dækning og præcis case for alle 278 aktuelle kort og at migrationen bevarer andre data. På Turso anvendes migrationer eksplicit med `npm run db:turso:setup`; lokalt sker det ved opstart. Tag backup af kortene før nye redaktionelle migrationer, da de bevidst erstatter tidligere forklaringer.

## Prisma Studio

Åbn databasen grafisk fra monorepoets rod:

```sh
npm run db:studio
```

Studio åbner på **http://localhost:5555**. Her kan du se og redigere `cards`, `archived_cards`, `users`, `explanations`, `sessions` og `migrations`. Rediger normalt kun kortenes indhold; ændr ikke password-hashes, kort-ID'er eller migrationsregistreringer manuelt. Tag backup før større ændringer. Genindlæs flashcard-siden efter redigering af kort.

Prisma Studio bruger `apps/api/prisma.config.ts` og læser den lokale SQLite-database direkte, ikke Turso. Backend bruger `node:sqlite` lokalt og `@libsql/client` mod Turso; der er ikke tilføjet Prisma Client eller Prisma Migrate. Kør backend én gang først, hvis databasen endnu ikke findes.

Bruger du en alternativ database, skal både backend og Studio startes med samme absolutte `DATABASE_PATH`:

```sh
DATABASE_PATH=/absolut/sti/flashcards.sqlite npm run db:studio
```

Studio er et udviklingsværktøj med direkte skriveadgang, ikke et adgangsbeskyttet adminpanel. Brug det kun lokalt, eksponér ikke port 5555 offentligt, og stop det med Ctrl+C efter brug.

Prisma er fastlagt til den stabile 7.10-patchserie frem for den aktuelle 8.0-release candidate. Rodens `overrides` opdaterer Prismas transitive `effect`-afhængighed til 3.22.1 for at rette en kendt ReDoS-sårbarhed. `npm audit` rapporterer ingen kendte sårbarheder ved opsætningen. Revurdér dette override ved senere Prisma-opgraderinger.

## Scripts

```sh
npm run dev      # Begge apps samtidigt
npm run lint
npm run db:studio # Åbn lokal SQLite i Prisma Studio (port 5555)
npm run db:turso:setup # Opret/migrér Turso med credentials fra rodens .env
npm test         # Auth, brugerisolering, validering, CSRF, logout og persistens
npm run build    # Byg frontend
npm start        # Backend serverer også den byggede frontend på port 3001
```

Efter `npm run build && npm start` åbnes http://localhost:3001. `vite preview` er ikke nødvendigt til denne opsætning.

## API

| Metode | Rute | Funktion |
| --- | --- | --- |
| GET | `/api/health` | Database-healthcheck |
| GET | `/api/cards` | Alle faglige kort |
| GET | `/api/auth/me` | Aktuel bruger eller null |
| POST | `/api/auth/register` | Opret konto: `{ email, password }` |
| POST | `/api/auth/login` | Log ind: `{ email, password }` |
| POST | `/api/auth/logout` | Log ud: `{}` |
| GET | `/api/explanations` | Indlogget brugers forklaringer |
| PUT | `/api/explanations/:cardId` | Gem eller opdater: `{ text }` |

Skrivende requests kræver `Content-Type: application/json` og `X-Devcards-Request: 1`. Frontenden sender disse automatisk. Bruger-ID hentes altid fra serversessionen, aldrig fra request-body.

## Sikkerhed og hosting

- Adgangskoder hashes med scrypt og individuelle, tilfældige salts.
- Tilfældige sessionstokens sendes i HttpOnly/SameSite=Lax-cookies. Kun deres SHA-256-hashes gemmes i databasen. Sessioner udløber efter syv dage og slettes ved logout.
- Login og oprettelse er rate-begrænset med en delt `rate_limits`-tabel, så grænsen overlever function cold starts; SQL bruger bundne parametre.
- API'et tillader ikke CORS. Krav om JSON og en custom header beskytter skrivende routes mod cross-origin formularrequests.
- Egne forklaringer vises som tekst, ikke HTML.
- Skrifttyper hentes fra Google Fonts med systemskrifter som fallback.

Serveren lytter lokalt på loopback og i produktion på `0.0.0.0`; `HOST` kan overstyre dette. Til offentlig hosting: brug en HTTPS reverse proxy, en persistent disk til SQLite, backups og `COOKIE_SECURE=true`. Eksempel på miljøvariabler (sættes i shell eller hos din host; `.env` indlæses ikke automatisk):

```sh
COOKIE_SECURE=true PORT=3001 DATABASE_PATH=/absolut/sti/flashcards.sqlite npm start
```

Sæt ikke `COOKIE_SECURE=true` ved almindelig lokal HTTP. `TRUST_PROXY_HOPS` konfigurerer Express med et antal betroede proxy-hop (standard 0). Sæt kun værdien, hvis du kender proxy-topologien; se Railway-vejledningen. Uden proxy-tillid kan brugere bag en proxy dele dens rate-limit.

`npm run db:backup -- /absolut/sti/backup.sqlite` opretter en konsistent SQLite-backup uden at overskrive eksisterende filer. Backups og restore skal stadig planlægges separat.

Løsningen har ikke e-mailbekræftelse, glemt-adgangskode-flow eller kontoadministration. Tilføj disse funktioner og en passende privatlivspolitik før bred offentlig brug med elevdata.
