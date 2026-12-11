# Netlify + Turso

Frontend ligger på Netlify, API'et kører i en Netlify Function, og kort, konti, sessioner, forklaringer og login-rate-limit gemmes i Turso. Ingen data skrives til Netlifys midlertidige filsystem.

Koden er klargjort, men du skal selv oprette konti, database og Netlify-site. Gratisniveauernes aktuelle kvoter, vilkår og eventuelle betalingskrav skal kontrolleres hos udbyderne.

## 1. Opret databasen i Turso

Opret en konto på https://turso.tech og en database, fx `flashcards`, gerne i en passende EU-region. Find databasens forbindelses-URL, og opret et database-token med læse-/skriveadgang.

Du skal bruge:

```text
TURSO_DATABASE_URL=libsql://din-database.turso.io
TURSO_AUTH_TOKEN=dit-private-token
```

Del aldrig tokenet i chat, GitHub eller frontend-kode. Brug ikke et `VITE_`-prefix: det ville kunne gøre hemmeligheden tilgængelig i browseren. Planlæg rotation inden tokenets eventuelle udløb.

## 2. Opret tabeller og de 278 kort

På din computer, med Node.js 24+:

```sh
cd /Users/heinzk/Sites/AI/Monorepos/javascript-flashcards
npm install
cp .env.example .env
```

Åbn `.env` i din editor, og erstat pladsholderne med URL og token. Filen er git-ignoreret. Kør så:

```sh
npm run db:turso:setup
```

Vent på beskeden `Turso is ready: 278 cards`. Kommandoen opretter tabeller og kører de eksisterende migrationer. Den kan køres igen uden at nulstille brugerdata eller overskrive allerede gennemførte migrationers kortrettelser.

**Migrationer kører ikke i Netlify-builds eller ved hver cold start.** Kør setup-kommandoen før første deployment og ved fremtidige databaseændringer. Det undgår, at preview-builds eller samtidige functions ændrer produktionsdatabasens struktur.

Eksisterende lokale brugere, elevsvar og Studio-rettelser overføres ikke automatisk. Brug en separat, kontrolleret dataoverførsel, hvis de skal bevares. Den lokale SQLite-database ændres ikke af setup-kommandoen.

## 3. Forbind GitHub til Netlify

1. Log ind på https://app.netlify.com med GitHub.
2. Vælg at importere et eksisterende GitHub-projekt.
3. Vælg **Webudvikler-TechCollege/flashcards**, branch **main**.
4. Brug repositoryets rod som base directory. Vælg ikke en enkelt workspace-mappe som projektrod.
5. Netlify læser `netlify.toml`:
   - Build: `npm run build`
   - Publish: `apps/web/dist`
   - Functions: `netlify/functions`
   - Node.js: 24
6. Tilføj `TURSO_DATABASE_URL` og `TURSO_AUTH_TOKEN` som Netlify-miljøvariabler til **Functions/runtime**, ikke som offentlige frontend-variabler. Vælg produktionskonteksten og markér tokenet som en hemmelighed, hvis UI'et tilbyder det.
7. Deploy, eller start en ny deployment efter at have tilføjet variablerne.

Du skal **ikke** sætte `DATABASE_PATH`, oprette et volume eller tilføje en startkommando på Netlify. Brug heller ikke `NODE_ENV=production` som build-override, hvis det får npm til at udelade build-værktøjer. Funktionen bruger altid Secure/HttpOnly/SameSite-cookies, og Netlify leverer HTTPS.

Deploy previews må ikke få adgang til produktionsdatabasens token. Brug en separat Turso-testdatabase og særskilte variabler, eller lad API'et være utilgængeligt i previews. En Netlify Function uden databasevariabler svarer 503 i stedet for at oprette en midlertidig lokal database.

## 4. Kontrollér sitet

Når deployment er færdig:

1. Åbn `https://DIT-SITE.netlify.app/api/health`; forvent `{"status":"ok"}`.
2. Åbn forsiden, og kontrollér kort og de fem kategorier.
3. Opret en konto, gem en forklaring, og log ud og ind igen.
4. Lav en ny deployment, og kontrollér, at den gemte forklaring stadig findes.
5. Kontrollér med en anden konto, at forklaringer ikke deles mellem brugere.

Frontend bruger fortsat relative `/api`-adresser. Netlify videresender dem til funktionen; der kræves ingen CORS-konfiguration. Login-rate-limit gemmes i databasen og overlever cold starts. Netlifys platform-header for klient-IP bruges i stedet for at stole på en vilkårlig `X-Forwarded-For`-header.

### Fejlfinding

- **503:** Kontrollér at begge Turso-variabler er tilgængelige for Functions, og redeploy efter ændringer.
- **500 / manglende tabel:** Kør `npm run db:turso:setup` mod samme database som Netlify bruger. Kontrollér Functions-loggen uden at offentliggøre hemmeligheder.
- **Forbindelsesfejl:** Kontrollér URL, token, udløb og udbydernes kvoter.
- **Login lykkes, men gemmes ikke:** Brug samme HTTPS-domæne til frontend og API, og tillad cookies.
- **429 ved login:** Vent til rate-limit-vinduet udløber (15 minutter).

## Lokal drift og databaseadministration

`npm run dev` fungerer fortsat med lokal SQLite og indlæser ikke automatisk rodens `.env`. `npm run db:studio` administrerer fortsat **den lokale SQLite-fil**, ikke Turso. Dermed påvirker lokale Studio-rettelser ikke det publicerede site.

Administrér Turso med udbyderens dashboard/SQL-værktøjer eller Turso CLI. Kortene ligger i `cards`. Bevar kort-ID'er og titlernes case fra den ønskede ordliste. Brug kategorierne Javascript, React, API, Git og Typescript. Udgåede kort findes i `archived_cards`; deres elevsvar er bevaret, men kortene vises ikke i bunken.

Hvis du bevidst vil køre den lokale backend mod Turso, kan du sætte Turso-variabler i shell eller starte backend fra roden med:

```sh
node --env-file=.env apps/api/src/server.js
```

Start da kun web-workspacet i en anden terminal: `npm run dev -w @devcards/web`. Dette bruger og ændrer den valgte eksterne database, så brug en testdatabase til udvikling.

`npm run db:backup` er kun til lokal SQLite. For Turso skal du vælge og teste en backup-/eksport-/restore-procedure hos udbyderen. Kontrollér backup-retention på din plan; gratis hosting er ikke en backupstrategi. Private elevdata kræver passende adgangskontrol, databehandleraftaler og en privatlivspolitik.

## Teststatus

Automatiske tests dækker lokal SQLite, den asynkrone libSQL-adapter mod en midlertidig lokal libSQL-database, Netlify-eventformat, cookies, login, brugerisolering, migrationer og persistens mellem nye function-instanser. En rigtig Turso-forbindelse og Netlify-deployment skal verificeres efter konto- og miljøopsætningen; de kræver dine credentials.
