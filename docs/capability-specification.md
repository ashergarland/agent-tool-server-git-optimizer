# Git Optimizer capability specification

This is an observation of Git Optimizer at main revision
`fd917a0ae5fb11bf8eb24f6172930ae1da1be5c7` (package `0.1.0`, Platform runtime `0.5.1`),
not a claim about a published package or another consumer's pin. The repository maintainers own
these local rules. The [advisory Platform pilot](https://github.com/ashergarland/agent-tool-platform/blob/2f49714c158fc846895ea4081b7e2891c3c6b5e0/docs/documentation-driven-development.md)
defines lifecycle (`unassigned`, `proposed`, `supported`, `deprecated`, `retired`) separately from
evidence (`verified`, `partial`, `missing`); only the owner approves intent or lifecycle.
Tests and source are evidence, not approval. All rules below are **unassigned** and have
**partial** evidence; no behavior change is proposed.

## Coverage

| Local rule                                              | Observed public behavior                                                           | Representative evidence and gap                                                                                                                                                                                   |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [GIT-COMP-001](#git-comp-001--comparison)               | The sole tool compares two existing revisions and reports bounded change evidence. | [Integration](../tests/integration/git.test.ts), [parsers](../tests/unit/parsers.test.ts), [synthetic benchmark](../tests/integration/benchmark-pr-1842.test.ts); not all combinations or transports are covered. |
| [GIT-BOUND-001](#git-bound-001--boundary-and-isolation) | Local repository confinement, Git isolation and lifecycle scratch.                 | [Repository tests](../tests/unit/repository.test.ts), [scratch isolation](../tests/integration/scratch-isolation.test.ts); not proof for every filesystem or Git configuration.                                   |
| [GIT-RUN-001](#git-run-001--execution-and-readiness)    | Local stdio package, prerequisites, readiness and recovery.                        | [Platform conformance](../tests/conformance/platform.test.ts), [profile conformance](../tests/conformance/profile.test.ts); no live deployment is established.                                                    |

## GIT-COMP-001 — Comparison

The only public tool is `summarize_commit_diff`. Its governing
[input and output schemas](../src/tools/definitions.ts) are authoritative for shape and validation;
[Git service](../src/services/git.ts) defines the observed comparison. Inputs:

| Field            | Default                   | Boundary                                                                                                       |
| ---------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `repositoryPath` | `.`                       | Nonempty string, at most 4096 characters; one existing repository beneath an allowed root.                     |
| `baseRef`        | Target's first parent     | Optional nonempty commit-ish, at most 255 characters. A proven root target uses the empty tree with a warning. |
| `targetRef`      | `HEAD`                    | Nonempty commit-ish, at most 255 characters.                                                                   |
| `maxFiles`       | Configured server ceiling | Integer 1–5000; the configured ceiling also applies.                                                           |
| `whitespace`     | `preserve`                | `ignore-eol` ignores trailing end-of-line whitespace only.                                                     |

Both refs resolve to commits; changes run **base to target**, not the reverse, and rename detection
is disabled. The result gives `baseCommit` (an empty-tree object ID for a root comparison),
`targetCommit`, `summary`, `files`, `totalFiles`, `returnedFiles`, `ignoredFiles`,
`ignoredFileCount`, `truncated` and `warnings`. Each file gives its relative displayed `path`,
`change` (Added, Deleted or Modified), additions, deletions, binary flag, details and up to three
each of best-effort `symbols`, `configurationKeys` and `routes`. Binary counts are zero. Paths
may be escaped or shortened. Counts reflect Git's selected whitespace mode; signals are not
semantic proof, and a full patch or literal values are not returned.

Known lockfiles, `node_modules`, generated assets and configured extra noise are filtered.
`totalFiles` counts reviewable changes, not filtered changes; `ignoredFileCount` counts all
filtered changes even if the returned ignored list is bounded. Truncation limits the reviewable
file list; summary and signal extraction have separate limits and warnings. Default ceilings
include 200 files, 200 ignored paths, 1024 displayed path characters, 60000 summary characters
and a 2 MiB signal patch; see [configuration](../src/config/index.ts) and
[operating instructions](../README.md#configuration) for all limits and overrides. If patch
extraction is too large or fails, signals may be omitted with a warning; do not infer no change
from an absent file unless refs are correct and truncation, warnings and filtering permit it.

The comparison excludes staged and uncommitted changes, arbitrary file reads, full diffs and
repository mutations. It neither fetches missing history nor invokes other capabilities.
[Routing guidance](../src/tools/guidance.ts) offers hints; the downstream agent owns routing.

| Context / input                                          | Observable result                                                                                                                                                                                       | Evidence                                                                                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Synthetic PR fixture, explicit base and target           | Three changed files, including `src/config.ts` and `src/routes/health.ts`; configuration and route signals are present; unchanged `deploy/service.yaml` is absent, with no truncation or ignored files. | [Benchmark](../tests/integration/benchmark-pr-1842.test.ts), [fixture](../tests/fixtures/pr-1842.json); not a live PR or diagnosis. |
| A root commit with no `baseRef`                          | Empty-tree base and root-commit warning.                                                                                                                                                                | [Integration](../tests/integration/git.test.ts).                                                                                    |
| Missing or non-commit ref                                | `bad_request`; use a valid existing commit-ish in the admitted repository and retry. This tool cannot fetch it.                                                                                         | [Service](../src/services/git.ts), [integration](../tests/integration/git.test.ts).                                                 |
| `baseRef` begins with `-` or contains unsupported syntax | `bad_request`; provide a safe commit-ish, not Git options.                                                                                                                                              | [Integration](../tests/integration/git.test.ts).                                                                                    |

**Open decisions and gaps:** Owner approval of observed defaults, filtering and limits remains open.
The synthetic benchmark and parser tests do not establish agent selection, complete semantic
signals or live availability. Test evidence is not a product decision.

## GIT-BOUND-001 — Boundary and isolation

The [repository boundary](../README.md#repository-boundary) describes lexical and canonical
confinement, worktrees, bare repositories, submodules, alternate object databases and admission
limits. A rejected or unavailable path must be corrected or explicitly admitted by the operator;
do not bypass confinement. [Security guidance](../SECURITY.md) and
[Git isolation](../README.md#git-isolation) describe the fixed command and environment protections.
Repositories are not modified or owned by the lifecycle. Platform creates private application
scratch for Git home, config and temporary files and removes its owned scratch on close; read-only
refers to repositories, not an absence of temporary filesystem writes.

**Examples:** A repository and its Git metadata within admitted roots can be compared; an escape
or metadata outside the roots is rejected. The [scratch test](../tests/integration/scratch-isolation.test.ts)
checks isolation from ambient Git settings and removal of owned scratch while ambient directories
remain. The [boundary tests](../tests/unit/repository.test.ts) exercise rejection cases.
Platform owns consumed process, boundary and scratch mechanics; Git Optimizer owns Git-specific
policy. Owner approval and coverage across all host environments remain open.

## GIT-RUN-001 — Execution and readiness

The declared delivery is local npm package / MCP stdio, with Node.js 22 and Git 2.34 or newer;
see [run instructions](../README.md#run-the-capability),
[configuration](../README.md#configuration), [deployment profile](deployment-profiles.md),
and [server metadata](../server.json). The stdio entrypoint defaults the launch directory to an
allowed root only when roots are absent and local-path setting is not explicitly provided.
Production requires explicit roots and disallows local-path mode. No provider, credentials or
network listener are required by the declared profile.

[Readiness](../src/capability.ts) probes usable Git, readable configured roots and available
bounded Git capacity. An unavailable Git executable or unreadable roots requires correcting the
installation or root configuration; a saturated queue requires retrying after work drains or
adjusting bounded capacity. Timeouts, process/output limits and invalid configuration can also
prevent completion; narrow the comparison or correct configuration rather than assuming a
complete result. Rootless configuration is exercised as not ready in
[conformance tests](../tests/conformance/platform.test.ts).

**Discrepancy for owner review:** conformance tests exercise HTTP and MCP via the shared runtime,
but the declared profile and package entrypoint specify stdio only; those tests do not establish
an HTTP deployment or approved support. No live deployment is evidenced.

The locally validated [example registry pointer](../examples/central-registry-entry.json) is
checked with `server.json` and `package.json` by `npm run metadata:validate`; it is not a direct
submission to the separate [source catalog](https://github.com/ashergarland/agent-tool-server-registry/blob/6fa7d51c1b4186688255905ac7ad3f08c0f377fa/CONTRIBUTING.md).
That catalog owns a handwritten `catalog.json` and offline `npm run verify` in its own repository;
it requires neither per-server entries directories nor catalog generation. It is also distinct
from the Platform Capability Registry. Local validation does not establish catalog inclusion or
live availability.
