# Security policy

## Reporting a vulnerability

Please report security issues privately through GitHub:
**Security → Report a vulnerability** on this repository
(https://github.com/pdxlab/trustmodel-a2a-edge/security/advisories/new).

Do not open a public issue or pull request for a suspected vulnerability.

Include the affected version of `@trustmodel/a2a-edge` or
`@trustmodel/a2a-edge-init`, the steps to reproduce, and the impact you
expect. Do not include real API keys, customer data, or other secrets in
the report.

## Supported versions

Security fixes are released for the latest published version of
`@trustmodel/a2a-edge` and `@trustmodel/a2a-edge-init` on npm. Upgrade to
the latest version to receive them.

## Scope

In scope:
- The runtime library (`packages/a2a-edge/`) — agent-card serving,
  JSON-RPC task handling, HMAC webhook signing.
- The CLI scaffolder (`packages/a2a-edge-init/`) and its generated
  templates.
- The wire contract between this package and the TrustModel platform
  (header names, HMAC construction, replay-window semantics).

Out of scope:
- Vulnerabilities in the customer's own agent backend that this edge
  function simply forwards to.
- The upstream `@a2a-js/sdk` or Node runtime itself (report to those
  projects).

## Release integrity

Releases are published only from `v*` tags on `main`. Until the npm
publishing workflow lands, publish is manual from a maintainer's laptop
with 2FA on the npm account.
