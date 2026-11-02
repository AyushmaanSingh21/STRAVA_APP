# Phase 4 parity artifacts (archived)

These scripts verified Node↔Go behavioral parity during `backend-migration-go`.
The Node backend source they referenced (backend/src/…) was removed after
parity passed. The goldens they produced are still committed at
`backend-go/internal/handlers/testdata/` and the Go golden tests
(`roast_parity_test.go`) still run against them — `go test ./internal/handlers/ -run TestParity`.

- `extract-node-roast.js` — evaluated the real Node controller to generate
  the goldens. Needs the old Node source restored to re-run
  (`git checkout <pre-cleanup-rev> -- backend/` brings it back).
- `parity-smoke.ps1` — booted Node :5000 + Go :5001 side-by-side and compared
  14 endpoint pairs. Final run: 14/14 PASS.
