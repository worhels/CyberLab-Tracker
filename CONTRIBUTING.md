# Contributing

## Development Flow

1. Choose `frontend` for UI work or `backend` for API and database work.
2. Sync your branch with `main` before starting a change.
3. Keep commits scoped and run the relevant checks.
4. Open a pull request into `main` and wait for CI to pass.
5. Keep both working branches after the merge.

See the [branch workflow](docs/BRANCHING.md) for cross-stack changes and sync instructions.

## Optional Temporary Branches

- `feature/<scope>` for product features
- `fix/<scope>` for bug fixes
- `chore/<scope>` for tooling, docs, and repository maintenance

Use short lowercase names with hyphens, for example `feature/task-filters`.

## Commit Style

Use imperative, specific commit messages:

```text
filter completed crisis tasks
add project CI workflow
document branch strategy
```

Avoid vague messages such as `updates`, `fix`, or `misc`.

## Checks

Backend:

```powershell
cd backend
python -m pip install -r requirements-dev.txt
ruff check .
pyright
pytest
python -m compileall app scripts alembic
```

Frontend:

```powershell
cd frontend
npm ci
npm test
npm run typecheck
npm run lint
npm run build
```

Local app smoke test:

```powershell
.\scripts\dev.ps1
```

## Pull Requests

Every pull request should include:

- what changed
- why it changed
- how it was validated
- screenshots or recordings when UI behavior changes

Use a short conventional title such as `fix(auth): enforce bcrypt limits` or
`feat(calendar): group tasks by local date`. The description must include
Summary, Changed files, Why, How to test, and Risks.

Do not commit local logs, generated build output, personal `.env` files, or editor
state.

## Security Work

Use `SECURITY.md`, `docs/SECURITY_MODEL.md`, and `docs/THREAT_MODEL.md` when
changing authentication, authorization, CORS, Docker secrets, or ownership
checks. Security-related pull requests should explain the risk being reduced and
the validation used.
