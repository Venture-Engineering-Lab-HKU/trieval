# Trieval monorepo architecture

## Product boundaries

Trieval contains two products with a shared evaluation vocabulary but different
operating models.

- The web application is a hosted, multi-user system backed by Supabase.
- The desktop application is a local-first experiment runner backed by SQLite.

They share contracts and fixtures, not databases, authentication, job runners,
or deployment lifecycles.

## Dependency direction

```text
apps/web -----------+
                    +--> packages/evaluation-contracts
apps/desktop -------+

apps/web ----------------> services/ocr
apps/web ----------------> infra/supabase

research/studies --------> packages/evaluation-contracts
research/studies --------> data manifests and local data roots
```

Dependencies must not point from packages into apps, from the desktop app into
web APIs, or from production apps into study output folders.

## Shared-contract strategy

The existing web and desktop evaluation-profile models are conceptually aligned
but structurally different. The web persists relational profile, rubric, prompt,
and judge records. The desktop persists self-contained immutable profile
snapshots.

`packages/evaluation-contracts` will therefore define a versioned portable
format. Each app owns an adapter between that format and its internal model.
Existing representations remain authoritative until round-trip fixtures pass in
both languages.

## Data strategy

Git tracks source code, schemas, manifests, safe fixtures, curated aggregate
evidence, and deliberately published reports. Large source documents and
generated run trees remain local or in an approved encrypted store. Study code
uses repository-relative `data/raw`, `data/interim`, and `data/processed` roots;
the legacy A5/A8 corpus can be supplied with `TRIEVAL_A5_A8_WORKSPACE`.

The experiment catalog is a control surface as well as documentation: it records
activity type and status so a proxy, smoke test, partial run, or invalidated
archive cannot silently become a production finding.
