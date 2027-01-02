# Phase 5A implementation report

Phase 5A adds an isolated PostgreSQL foundation to the FastAPI backend. The live Windows PostgreSQL 18.4 instance returned Alembic revision `20270101_0001` in both AgriSmart databases. All three dedicated logins authenticated over IPv4 loopback using SCRAM. The release checks below passed, and the changes are ready for review.

## Architecture

- FastAPI opens a SQLAlchemy engine during its lifespan when `DATABASE_URL` is configured. The synchronous psycopg pool opens connections on demand, checks their database and role, and disposes at shutdown. It allows two connections per process with zero overflow. Request-scoped sessions commit successful work and roll back failures. [Session infrastructure](../backend/database/session.py)
- `GET /health` remains the existing service check. `GET /health/database` returns HTTP 200 with `{"status":"ready"}` when the configured application connection finds `public.users`. It returns HTTP 503 for absent, invalid, unavailable, or uninitialized database configuration. A live FastAPI probe returned HTTP 200 from both routes. [Database readiness route](../backend/routers/database_health.py)
- Alembic runs under the corresponding database owner. Its online preflight checks the target, role, existing schema, and revision history. A transaction-level advisory lock serializes each database migration. [Alembic environment](../backend/migrations/env.py)
- The Expo and React/Vite clients continue using the existing FastAPI API. User registration, login, password hashing, and session issuance are outside this phase.

## Live database and schema

| Database | Owner and migration login | Application access | Live Alembic revision |
| --- | --- | --- | --- |
| `agrismart` | `agrismart_migrator` | `agrismart_app` | `20270101_0001` |
| `agrismart_test` | `agrismart_test_owner` | Test owner only among the three AgriSmart roles | `20270101_0001` |

Each owner owns its database's `public.users` and `public.alembic_version` tables. Live introspection verified all six required columns, the primary key, the unique email constraint, and both named check constraints. The migration defines the defaults and timezone behavior below. [Initial migration](../backend/migrations/versions/20270101_0001_create_users.py) [SQLAlchemy model](../backend/database/models.py)

| `public.users` column | Definition |
| --- | --- |
| `id` | UUID primary key with `gen_random_uuid()` as the server default |
| `email` | `VARCHAR(254)`, unique, nonempty, lowercase and trimmed, with no whitespace |
| `password_hash` | `TEXT` with a nonblank check |
| `is_active` | Boolean, defaults to true |
| `created_at` | Timestamp with time zone, defaults to the current transaction time |
| `updated_at` | Timestamp with time zone, same server default. SQLAlchemy supplies an update expression for model-driven updates. |

All columns are `NOT NULL`. There is no database trigger to maintain `updated_at` for writes issued outside SQLAlchemy. `public.alembic_version` records the applied revision independently in each database.

## Security and existing data

- The administrator recovery was performed locally. The operator reported restoring the original `pg_hba.conf` and verifying its backup hash. Independent verification required successful SCRAM authentication for all three dedicated logins.
- Live catalog checks confirmed that the three roles can log in and have neither elevated role flags nor explicit role memberships. The application role has `CONNECT` to `agrismart`, `USAGE` on `public`, and `SELECT`, `INSERT`, and `UPDATE` on `public.users`. The application role cannot create in `public`, create temporary tables, delete users, update the Alembic revision, or connect to `agrismart_test`. Each database owner has schema creation access in its own database.
- FastAPI, Alembic, and live tests use distinct credential variables in the ignored `backend/.env`. Target validation restricts the driver, loopback address, database, and role. The credential helper uses hidden prompts, URL-encodes the password, and preserves an ignored backup of the previous environment file. [Target validation](../backend/database/configuration.py) [Credential helper](../backend/scripts/configure_postgres.ps1)
- The original provisioning script returned `3` after the two databases had been created. The first error was unavailable, so the exact failing statement is unknown. The operator completed the scoped permission audit and repair. The independent checks verified final ownership, role capabilities, and application access without rerunning provisioning. [Permission audit and repair](../backend/scripts/check_postgres_permissions.sql)
- The cluster catalog still lists `fithit` and its four named verification databases. This verification opened no FitHit connection and applied no FitHit or cluster configuration changes. There is no pre-Phase 5A FitHit snapshot for a row-by-row comparison, so the evidence is database presence and the scope of the operations.
- `.vscode/` and `*.code-workspace` are ignored. Git excluded the actual backend and mobile environment files, the backend environment backup, local editor settings, and build outputs. A scan of tracked and non-ignored text files up to 4 MB found no current credential values or common token and private-key formats. Only the environment examples are intended for Git.

## Verification results

| Check | Result |
| --- | --- |
| Backend `python -m unittest discover` | 82 passed |
| PostgreSQL `python -m unittest -v postgres_integration` | 2 passed against the configured databases. Application authorization was checked through metadata. Test inserts and the duplicate-email check ran in `agrismart_test`, and the rollback was verified. |
| Alembic `current` for `app` and `test` | Both at `20270101_0001 (head)` |
| Mobile `npm test` | 93 passed |
| Mobile TypeScript `npm run typecheck` | Passed |
| Mobile ESLint `npm run lint` and repository-wide `eslint .` | Passed. The broader check caught an undeclared `Buffer` in a Node test. The test now imports it from `node:buffer`. |
| Web `node --test` | 3 passed |
| Web ESLint and Vite build | Both passed |
| Expo Doctor 1.21.9 | 20/20 with access to the Expo API. The restricted-network run could not complete two remote checks. |
| Expo Android export | Passed under Node 22.16.0. The ignored output `mobile/dist/phase5a-android` contains the Hermes bundle, 28 assets, and export metadata. Local dotenv loading was disabled for the export. |

The Android export verifies bundling. Device installation and end-to-end Android behavior were outside this verification run.

## Artifact integrity

SHA-256 was computed for all eight working-tree files and the corresponding blobs at `2bc9e739124f74c2142741061f6caa2a34820387`. The three binaries match byte for byte. For the five text files, replacing Windows CRLF with LF yields an exact byte match to the committed blob. Each digest is shown below so either representation can be verified independently.

| Artifact | Baseline SHA-256 | Windows working-tree SHA-256 |
| --- | --- | --- |
| `ml_models/crop_model.joblib` | `542bb6124f0aa40fad4c15d0a7d367d1066c19285f488746193bb7964d5b51a5` | Same |
| `ml_models/plant_disease_model.keras` | `22425277f3af18a0ba8a7245695fa7e5281c2eece50e1ddace46caa97bbca5b7` | Same |
| `ml_models/plant_disease_model_v2.keras` | `b0bae1886c8c662682d816fcb304fb14dd9261ad2261170ef2b6e58a79adf3cb` | Same |
| `ml_models/plant_disease_classes.txt` | `916d510df0d836b382c6daa553a2fde564f227f8d0d33989f8ce24520202de12` | `14c46d9d16b9d773d0183ae0b08c474947ba660d87f83760579b0ede139b2eba` |
| `datasets/Crop_recommendation.csv` | `808e1d84a544647f1ab2fdae04f434b1842692d6be09eee18a5c2d43eb78d77c` | `54a5a6e5408668e668667efc50de2fc867c1b875e0431b4f54dd331b0a109a4e` |
| `datasets/india_crop_yield_faostat.csv` | `4cffce69b44a75cc3642585d1419091f766dbc57e6debd6ce89f98c1ecf3d6f7` | `ffdcd587033323b3006b60307492794f9a25a7f5ec27c6549bb8f51143d5594c` |
| `datasets/PlantVillage/splits/color_train.txt` | `c43e0205b321d1c929116f5df1842348ac1e5c4861306e081416785d3c439dbd` | `c6a0b8594f40310cbdff8f1325979d0de39e6c4cfc24c6cbfa1522c2c54cc5dc` |
| `datasets/PlantVillage/splits/color_test.txt` | `7a7257dcb5f9456feae6ae81248d29c28f45dc4cd41a00c13a5c5c198c5f2f8b` | `7dbcd2ad10577180d7c6b880ac20e95ba19d065e409e4957a7adad833a1c455a` |

## Viva questions

1. **Why have three roles?** The application has only its runtime grants, migration authority stays with the application database owner, and integration tests authenticate as a separate database owner.
2. **Why have a separate test database if tests roll back?** The database boundary protects application data even if a test later commits or runs DDL. Rollback keeps individual tests repeatable within that boundary.
3. **When do SQLAlchemy and Alembic each run?** SQLAlchemy models and sessions handle application queries at runtime. Alembic applies explicit schema revisions under the database owner.
4. **Why normalize email in both Python and PostgreSQL?** The model normalizes ordinary assignments. Database constraints enforce the agreed representation and uniqueness for every writer, including direct SQL and concurrent requests.
5. **What does `alembic current` verify?** It reports the applied revision recorded in that database. Schema introspection and integration tests independently verify the expected objects and behavior.
6. **How were permissions verified?** The three real logins authenticated with SCRAM, catalog queries checked role and object privileges, and a live test verified the application’s allowed and denied capabilities.
7. **What does `ready` mean on `/health/database`?** The configured application role reached the expected database and found the `users` table. Migration state and grants are checked separately.
8. **Why do five artifact digests differ on Windows?** The working tree has CRLF line endings. Converting those line endings to LF reproduces the exact committed bytes for each text file.

**Publication scope**. Phase 5A was approved for publication from `feature/phase5a-postgresql-foundation` for review against `main`.
