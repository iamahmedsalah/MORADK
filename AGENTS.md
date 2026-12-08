# MORADK

Read [.agents/AGENTS.md](.agents/AGENTS.md) for project conventions and skills.

Update [the backend sprint and phase checklist](docs/backend-sprints.md) when implementing or verifying roadmap work. Record verification evidence, leave open items unchecked, and update the next sprint when the current scope is complete.

After source changes, verify `pnpm check`. After API contract changes, confirm regeneration with `pnpm generate:api` or check that the development watcher ran it successfully. Run the PostgreSQL integration suite against a fresh disposable database for changes that affect queries, authorization or transactions.

When `graphify-out/graph.json` exists and Graphify is available, start source navigation with a focused `graphify query '<question>'`. Read the relevant source to verify the result and use `rg` if the graph misses a file. After each set of changes to code or SQL contracts, run `pnpm graphify:update` and verify the refresh before reporting the work complete. During continuous editing, `pnpm graphify:watch` refreshes the local index automatically on saves. To build a missing index locally, run `graphify extract . --code-only` with `GRAPHIFY_BACKEND=none`.
