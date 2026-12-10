# Deployment på Railway

Projektet er klargjort, men ingen Railway-service er oprettet eller publiceret automatisk.

## 1. GitHub

Opret et repository med monorepoets indhold. `package.json`, `Dockerfile` og `railway.json` skal ligge i repositoryets rod. Commit også `package-lock.json`. Upload aldrig `.env`, SQLite-filer eller backups; de indeholder private elevdata og er git-ignoreret.

## 2. Service og permanent volume

1. Opret et Railway-projekt fra dit GitHub-repository.
2. Brug repositoryets rod som service root, ikke `apps/web` eller `apps/api`.
3. Railway anvender `railway.json` og bygger `Dockerfile`. Lad manuelle build/start-overrides være tomme. Docker bygger React og starter Node-serveren direkte.
4. Tilføj et permanent **Volume** til servicen med mount path **`/data`**.
5. Sæt følgende servicevariabler:

```text
NODE_ENV=production
HOST=0.0.0.0
DATABASE_PATH=/data/flashcards.sqlite
COOKIE_SECURE=true
TRUST_PROXY_HOPS=1
```

Railway leverer `PORT`; serveren læser den automatisk. Volume og variabler skal være på plads før den deployment, der skal bruges af eleverne. En database uden for volume-mappen er ikke persistent.

`TRUST_PROXY_HOPS=1` forudsætter én betroet indgangsproxy, som Railway-edge foran appen. Det bruges til klient-IP og login-rate-limit. Kontrollér denne antagelse ved ændret netværksopsætning, og brug aldrig blindt `trust proxy=true`. Appen må ikke kunne nås gennem en ubeskyttet vej, der lader klienter forfalske proxy-headere.

Brug **én replica**. Databasen er en lokal SQLite-fil, ikke en distribueret database. Volume-deployments kan give en kort afbrydelse; denne opsætning lover ikke zero-downtime.

## 3. Domæne og kontrol

Deploy servicen og vælg **Generate Domain** i dens netværksindstillinger. Angiv den port, servicen faktisk bruger, hvis Railway beder om en target-port. Brug HTTPS-adressen.

Kontrollér:

- `/api/health` returnerer `{"status":"ok"}`. Railway bruger dette til deployment-healthcheck, ikke som fuld ekstern oppetidsovervågning.
- Forsiden viser 146 kort i en ny database og de fem kategorier.
- Opret en testkonto, gem en forklaring, log ud og ind igen.
- Genstart/redeploy servicen, og kontrollér, at forklaringen stadig findes.
- Test fra to forskellige brugerkonti, at private forklaringer er adskilt.

Ingen CORS-opsætning eller separat frontend-URL er nødvendig: Express serverer både frontend og API fra samme domæne. Prisma Studio indgår ikke i produktionscontaineren og skal ikke publiceres.

## 4. Eksisterende data

En ny database får automatisk kortene fra migrationerne. Lokale brugere, svar og manuelle Studio-rettelser følger ikke med.

Lav en konsistent lokal backup med:

```sh
npm run db:backup -- /absolut/privat/sti/flashcards.sqlite
```

Kommandoen bruger SQLite online backup og tager højde for WAL. Den nægter at overskrive en eksisterende fil. Backupfilen indeholder brugere, password-hashes, sessioner og private svar: behandl den som følsomme data.

Hvis data skal med til Railway, overføres backupfilen via en privat, kontrolleret proces til volumen. Stop alle app-processer, der bruger databasen, før den eksisterende database erstattes; gendan aldrig oven i en åben SQLite-database, og efterlad ikke gamle WAL/SHM-sidefiler sammen med en ny database. Tag først backup af Railway-databasen. Aftal den konkrete overførsel før eleverne tager sitet i brug. Denne opsætning flytter ikke automatisk elevdata.

## 5. Backups og restore

Aktivér Railways tilgængelige volume-backups og vælg en passende frekvens/retention. Det skal gøres i Railway; det er ikke aktiveret af repositoryet. Kontrollér de aktuelle muligheder og omkostninger på din plan.

Fra en shell **inde i den kørende container**, eksempelvis via Railways SSH-funktion, kan en ekstra SQLite-backup oprettes med:

```sh
npm run db:backup -- /data/backups/flashcards-$(date +%Y%m%d-%H%M%S).sqlite
```

En backup på samme volume beskytter ikke mod tab af hele volumen. Sørg også for private off-site backups, retention og regelmæssige restore-tests. Undgå ubegrænset ophobning af backupfiler. `railway run` kører lokalt med Railway-variabler og giver ikke i sig selv adgang til det eksterne volume.

## Lokal containertest (kræver Docker)

```sh
docker build -t devcards .
docker volume create devcards-test-data
docker run --rm --name devcards-test -p 3001:3001 \
  -e PORT=3001 \
  -e DATABASE_PATH=/data/flashcards.sqlite \
  -e COOKIE_SECURE=false \
  -v devcards-test-data:/data \
  devcards
```

Åbn http://localhost:3001. Stop containeren og kør samme kommando igen for at teste persistens. Brug kun `COOKIE_SECURE=false` til lokal HTTP, ikke den offentlige Railway-service.

## Før offentlig brug

Kontrollér aktuelle Railway-priser og budgetgrænser. Løsningen mangler stadig e-mailbekræftelse, glemt-adgangskode-flow, kontosletning og en privatlivspolitik. Tag stilling til disse før bred brug med elevdata.
