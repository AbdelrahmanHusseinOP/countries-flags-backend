# Countries GraphQL API

A schema-first GraphQL API for countries, continents and languages, backed by Neo4j 5. It replaces the public `countries.trevorblades.com` API for the [countries-flags](https://github.com/AbdelrahmanHusseinOP/countries-flags) Angular app and powers the [countries-flags-cms](https://github.com/AbdelrahmanHusseinOP/countries-flags-cms).

- Apollo Server 6 on Node.js with strict TypeScript
- Hand-written resolvers and Cypher with the official `neo4j-driver` (no `@neo4j/graphql`)
- DataLoader batching, so nested fields never cause N+1 queries
- GraphQL Code Generator for typed resolvers (server) and typed documents (clients)
- Mutations protected by an API key, each in a single write transaction

See [docs/design.md](docs/design.md) for the model choices, nullability decisions and how N+1 is avoided.

## Graph model

```mermaid
flowchart LR
  Country["Country: code, name, native, capital, emoji, phone, currency"]
  Continent["Continent: code, name"]
  Language["Language: code, name"]
  Country -->|IN_CONTINENT| Continent
  Country -->|SPEAKS| Language
```

- Uniqueness constraints on `Country.code`, `Continent.code` and `Language.code`
- An index on `Country.name`

## Requirements

- Node.js 22.18 or newer
- [Neo4j Desktop](https://neo4j.com/download/) with a Neo4j 5 or newer instance (the calendar-versioned 2025.x/2026.x releases work too)

## 1. Start Neo4j (Neo4j Desktop)

1. Install and open Neo4j Desktop.
2. Create a local instance (Neo4j 5.x or a newer 2025.x/2026.x version), choose a password, and start it. It listens on `neo4j://localhost:7687`.
3. Open the instance in **Neo4j Browser** (or the Query tool) and create the two databases:

   ```cypher
   CREATE DATABASE countries;
   CREATE DATABASE countriestest;
   ```

   `countries` is for development. `countriestest` is wiped by the integration tests, so never point the app at it. Neo4j Desktop includes a developer licence, which is what allows several databases in one instance.

## 2. Configure

```bash
npm install
cp .env.example .env            # set NEO4J_PASSWORD and a long random API_KEY
cp .env.test.example .env.test  # same password, NEO4J_DATABASE=countriestest
```

| Variable                                    | Purpose                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------ |
| `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD` | Connection to the Neo4j instance                                         |
| `NEO4J_DATABASE`                            | `countries` for development, `countriestest` for tests                   |
| `PORT`                                      | HTTP port (default 4000)                                                 |
| `CORS_ORIGIN`                               | Comma-separated browser origins allowed to call the API                  |
| `API_KEY`                                   | Required in the `x-api-key` header for mutations (16+ characters)        |
| `MAX_COUNTRIES`                             | Upper bound on the number of countries one query returns (default 300)   |
| `MAX_QUERY_DEPTH`                           | Maximum query depth (default 7)                                          |
| `NODE_ENV`                                  | Introspection and Apollo Sandbox are enabled unless this is `production` |

`.env` and `.env.test` are gitignored. Never commit real passwords or keys.

## 3. Seed

```bash
npm run seed
```

Creates the constraints and index, validates the dataset, then loads 7 continents, 185 languages and 252 countries in one transaction. It uses `MERGE`, so running it again updates values in place and never duplicates anything. Countries created through the API are kept.

## 4. Run

```bash
npm run dev
```

- GraphQL endpoint and Apollo Sandbox: http://localhost:4000/graphql
- Health check (verifies Neo4j connectivity): http://localhost:4000/health

Each request logs its operation name, duration and the number of Cypher statements it sent:

```json
{
  "operationName": "GetCountries",
  "durationMs": 41,
  "cypherQueries": 3,
  "errors": 0,
  "msg": "graphql"
}
```

Set `LOG_LEVEL=debug` to also log every Cypher statement.

### Mutations

Send the API key in the `x-api-key` header. Queries stay public.

```bash
curl http://localhost:4000/graphql \
  -H 'content-type: application/json' \
  -H "x-api-key: $API_KEY" \
  -d '{"query":"mutation { updateCountry(code: \"DE\", input: { capital: \"Berlin\" }) { code capital } }"}'
```

| Case                                                     | Error code                                                      |
| -------------------------------------------------------- | --------------------------------------------------------------- |
| Missing or wrong API key                                 | `UNAUTHENTICATED`                                               |
| Invalid input (format, length, null on a required field) | `BAD_USER_INPUT`, with `extensions.fields` listing each problem |
| Unknown continent or language                            | `BAD_USER_INPUT` (the transaction is rolled back)               |
| Country code already exists                              | `CONFLICT`                                                      |
| Unknown country code on update or delete                 | `NOT_FOUND`                                                     |
| Anything else (for example a database error)             | `INTERNAL_SERVER_ERROR`, with a generic message                 |

`updateCountry` semantics: an **omitted** field is left unchanged; an explicit **`null`** clears `capital` or `currency` and is rejected for required fields. `languageCodes`, when sent, replaces the whole set.

## Codegen

```bash
npm run codegen        # regenerate src/generated/graphql.ts from src/schema/schema.graphql
npm run codegen:check  # regenerate, then fail if the committed file changed
```

`src/schema/schema.graphql` is the source of truth. Generated files are **committed** in this repository and both Angular apps, and CI fails on drift. Committing them keeps the apps buildable without the backend checked out, and makes schema changes visible in code review.

## Tests, lint and build

```bash
npm run test:unit         # validation, mapping, config, error masking, schema and codegen up to date
npm run test:integration  # real Neo4j: the countriestest database, wiped and re-seeded before each test
npm test                  # both
npm run lint && npm run format && npm run build
```

The integration harness refuses to run unless `NEO4J_DATABASE` contains `test`, so it cannot wipe the development database.

## Data source and licence

Country data comes from [countries-list](https://github.com/annexare/Countries) v3 (MIT licence, © Annexare Studio), the dataset the public `countries.trevorblades.com` API is built from.

- It contains all 250 countries that API returned, plus Ascension Island (AC) and Tristan da Cunha (TA).
- It is a newer release, so about 35 values differ from the old public API. For example, Bulgaria's currency is now `EUR`, Czechia is no longer "Czech Republic", and Russia is in Asia.
- `phone` and `currency` are stored as comma-separated strings (`1809,1829,1849`, `USD,USN`), the same format the public API used.
