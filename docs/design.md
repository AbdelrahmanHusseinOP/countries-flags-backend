# Design note

## Graph model

```
(:Country   {code, name, native, capital, emoji, phone, currency})
(:Continent {code, name})
(:Language  {code, name})

(Country)-[:IN_CONTINENT]->(Continent)
(Country)-[:SPEAKS]->(Language)
```

- **Continents and languages are nodes** because they are shared. Many countries point at the same node, so a rename happens in one place, and "countries on this continent" or "countries speaking this language" is a one-hop traversal.
- **Currency and phone stay properties**, not nodes. Nothing in the API navigates by currency or calling code, and the clients display them as stored. A `Currency` node is listed as a stretch goal; it would be worth adding together with a `Currency.countries` field.
- **No `BORDERS` relationship.** The dataset has no border data, and borders must never be derived (for example from the continent).
- **Constraints:** unique `code` on all three labels. The country constraint is also how `createCountry` detects a duplicate code: the insert fails with `ConstraintValidationFailed`, which becomes a `CONFLICT` error. That is race-free, unlike a "check, then insert".
- **Index on `Country.name`.** Ordering by name uses it. The `CONTAINS` search with `toLower` cannot use a range index, but with ~250 countries a scan is cheap. A full-text index is the upgrade path (stretch goal).

### Schema additions

The schema is a superset of the task SDL with one addition: `Query.languages`. The CMS needs the list of languages to pick from when creating or editing a country, and `Language` otherwise has no entry point.

## Nullability

| Field                     | Nullable      | Why                                                                                                             |
| ------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------- |
| `capital`                 | yes           | Antarctica, Bouvet Island, Heard Island, Macau and the US Minor Outlying Islands have none.                     |
| `currency`                | yes           | Antarctica has none.                                                                                            |
| `phone`                   | no            | Every country in the dataset has one. Antarctica's is `672`. Import and `createCountry` reject a missing phone. |
| `native`, `emoji`, `name` | no            | Present for every country.                                                                                      |
| `languages`               | non-null list | Can be empty: Antarctica speaks no language in the dataset.                                                     |
| `country(code)`           | yes           | `null` means "no such country". It is a normal answer, not an error.                                            |

An empty string is never stored: `capital: ""` and `currency: ""` are normalised to `null` on import and on write, so "no capital" has exactly one representation.

## `updateCountry`: omitted vs null

GraphQL distinguishes a field that is absent from the input from one sent as `null`:

- **Omitted:** the value is left unchanged.
- **`null` on `capital` or `currency`:** the property is removed, and the field reads as `null`.
- **`null` on a required field** (`name`, `native`, `emoji`, `phone`, `continentCode`, `languageCodes`): rejected with `BAD_USER_INPUT`. To keep the value, omit the field.
- **`languageCodes`:** when provided, replaces the whole set.

## Avoiding N+1

Resolvers for nested fields (`Country.continent`, `Country.languages`, `Continent.countries`, `Language.countries`) never query Neo4j directly. They call a **DataLoader** created per request. While one level of the query resolves, each loader collects every key it was asked for and fetches them all with one `UNWIND $codes ...` statement.

Every statement goes through `Database` (`src/db/database.ts`), which counts them per request. The count is logged with each operation and asserted in tests:

| Query                                                      | Cypher statements                          |
| ---------------------------------------------------------- | ------------------------------------------ |
| `countries { name }`                                       | 1                                          |
| `countries { name continent { name } languages { name } }` | 3: the list, all continents, all languages |
| `continents { countries { name } }`                        | 2                                          |

Without loaders, the second query would send 1 + 252 + 252 = 505 statements.

Alternative considered: a single Cypher query with map projections (`c {.*, continent: [(c)-->(ct) | ct {.*}][0]}`). It is one statement, but it always fetches the nested data even when the client did not ask for it, and each resolver would need to know the shape of the query above it. DataLoader keeps each resolver independent, and the number of statements stays bounded by the query depth, not the number of rows.

## Transactions and safety

- Each mutation runs in **one write transaction** (`session.executeWrite`). Relationship targets are checked inside it, after the country node is created or updated. If a continent or language is missing, the resolver throws and the whole transaction rolls back, so no partial data remains. Tests cover this.
- All Cypher uses parameters. No value is ever concatenated into a statement.
- Inputs are validated before the database is touched: code and phone formats, length limits, and null handling.
- Query depth is limited (`MAX_QUERY_DEPTH`), `countries` is capped (`MAX_COUNTRIES`), and JSON bodies are limited to 100 kB.
- Errors: client errors (`BAD_USER_INPUT`, `NOT_FOUND`, `CONFLICT`, `UNAUTHENTICATED`) are returned as is. Anything else is logged with its cause and returned as a generic `INTERNAL_SERVER_ERROR`, so no stack trace or Cypher leaks.
- The API key is compared in constant time, never stored in the context (only a boolean is), and redacted from logs.
- One driver per process. Sessions are always closed in `finally`. SIGINT and SIGTERM stop Apollo (draining in-flight requests) and then close the driver.

## Generated code

Generated files are committed in all three repositories, and CI runs codegen followed by `git diff --exit-code`.

- **Why commit them:** the Angular apps build without the backend checked out, schema changes show up in code review, and CI catches drift in both directions.
- **Server:** `typescript` and `typescript-resolvers`, with `mappers` mapping `Country`, `Continent` and `Language` to the Neo4j record shapes in `src/db/records.ts`. Resolvers receive records, not GraphQL objects, and the compiler checks every resolver.
- **Clients:** `client-preset` produces typed documents from the same SDL.
