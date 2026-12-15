# Lab pack dependency and impact explorer

Opt-in Node.js 22+ reference example. AI-assisted. It reads the same YAML the DEP CLI deploys from and answers two questions before a pack is changed or deployed: what depends on a given schema, field group, class or identity namespace, and which manifest entries point at keys that no catalog defines. It makes no Adobe API calls, needs no credentials and does not change CLI behavior. HydraDB indexing is optional.

## Input

`pack.mjs` loads one pack of one vertical, in the formats described in [industry/README.md](../../industry/README.md):

| File | Read as |
|---|---|
| `lab-packs/<pack>/deploy.yaml` | `Pack` with `DEPLOYS` and `LOADS` links |
| `standard/schemas.yaml` | `Namespace`, `Class`, `FieldGroup`, `Schema`; `USES_CLASS`, `USES_FIELD_GROUP`, `EXTENDS`, `REFERENCES` (relationship descriptors), `USES_NAMESPACE` |
| `standard/audiences.yaml` | `Audience`, `MergePolicy` |
| `standard/data-load.yaml` | `DataLoad` with `LOADS_INTO` |
| `relational/schemas.yaml` | `RelationalSchema`; `REFERENCES` (foreign keys) |
| `relational/data-load.yaml` | `RelationalLoad` with `LOADS_INTO` |

The graph holds the whole vertical catalog, so `impacted` can include schemas the chosen pack does not deploy. Out-of-the-box XDM classes and field groups, and standard namespaces such as `Email`, are not nodes. Audience expressions are not parsed, so audiences have no links to schemas.

## Run

From the repository root, after `npm ci`:

```sh
node --test examples/hydradb-marketing/graph.test.mjs
node examples/hydradb-marketing/cli.mjs telecom ajo-foundations Schema:plan-lookup
```

The second command lists, under `impacted`, the schemas with a relationship descriptor to `plan-lookup`, the data loads into them, and the pack; under `dependsOn`, its field group and namespace; and under `missing`, any dangling reference. The tests check exact results on a small pack they write to a temporary directory, and check every pack under `industry/` only for unresolved references.

## Optional live validation

Create a dedicated disposable HydraDB graph; consult https://github.com/hydra-db/hydradb/blob/main/USING-HYDRADB.md. Use a single writer. Set environment variables `HYDRADB_URL`, `HYDRADB_GRAPH`, `HYDRADB_CELL`, `HYDRADB_NAMESPACE`, `HYDRADB_TOKEN`, and `HYDRADB_DISPOSABLE=yes`. Run:

```sh
node examples/hydradb-marketing/cli.mjs telecom ajo-foundations Schema:plan-lookup --live
node examples/hydradb-marketing/cli.mjs telecom ajo-foundations Schema:plan-lookup --live
```

The live mode preflights IDs, uses documented parameterized batch writes, propagates bookmarks, verifies actual adjacency against the loaded pack, then computes bounded evidence reports from the returned graph. Snapshot IDs change when graph content changes; old snapshots are retained, not reconciled or deleted. Use a dedicated test instance and remove its disposable data after validation. No rollback across requests, no concurrent writers, no server-side ACL integration, no production guarantees. Client timeouts do not cancel server execution.

The same round trip is available as a test, skipped unless those variables are set:

```sh
HYDRADB_URL=http://127.0.0.1:8443 HYDRADB_GRAPH=default HYDRADB_CELL=cell-0 \
HYDRADB_NAMESPACE=default HYDRADB_TOKEN=local-development-token-32-bytes \
HYDRADB_DISPOSABLE=yes node --test examples/hydradb-marketing/graph.test.mjs
```

Those values match the single-node `docker run` recipe in the [HydraDB README](https://github.com/hydra-db/hydradb#readme). Live mode and this test passed against `ghcr.io/hydra-db/hydradb` v0.6.0 with its default Cypher engine (`GRAPH_CYPHER_ENGINE=experimental`), on a fresh store: the `telecom` `ajo-foundations` pack (70 records, 119 links) indexed, a repeated run returned the same snapshot, the live report equalled the offline one, and a wrong token was rejected. A deployed TLS endpoint and multi-node clusters have not been validated.

## Compatibility and licensing

- HydraDB is not needed for the report: offline mode is the default and gives the same result. Live mode only shows that the graph can be stored in and read back from HydraDB.
- HydraDB is pre-1.0 and its formats change between releases: stores written by 0.5.0 cannot be opened by 0.6.0. The indexed graph is rebuilt from the repository files on each run, so nothing here needs to survive an upgrade.
- HydraDB is under the [Elastic License 2.0](https://github.com/hydra-db/hydradb/blob/main/LICENSE), which restricts offering it as a hosted service. This example does not bundle or redistribute HydraDB; it calls the HTTP API of an instance you run, and that license is yours to review.

## Follow-up

Confirm maintainer interest and preferred location; link audiences to the schemas their expressions read; offer the missing-reference check as a pre-flight step in the CLI menus; validate against a deployed HydraDB endpoint and measure performance on larger verticals.
