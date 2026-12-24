# Branching And Release Workflow

All three permanent branches contain the full project. Their names indicate
where to start work.

## Permanent Branches

### `main`

Stable branch. Code on `main` should be release-ready and represent the best
current version of the project.

Rules:

- merge through pull requests
- keep CI passing
- do not commit generated files or local logs
- use clear merge history

### `frontend` and `backend`

Use `frontend` for UI, styling and browser tests. Use `backend` for API,
database and server changes. Keep a change that requires both layers in
one PR so that the client and API ship together.

## Optional Temporary Branches

For independent work that needs isolation, branch from the latest `main`:

- `feature/<scope>` for product features
- `fix/<scope>` for bug fixes
- `chore/<scope>` for tooling, documentation, and cleanup

Examples:

```text
feature/task-filter-bar
fix/crisis-completed-filter
chore/repository-hygiene
```

## Pull Request Flow

1. Fetch the latest changes. Switch to the working branch and bring it up
   to date with its remote and `origin/main`. For example, with a clean worktree:

   ```powershell
   git fetch origin
   git switch frontend
   git merge --ff-only origin/frontend
   git merge origin/main
   ```

2. Make a focused change, run the relevant checks and push the branch.
3. Open a PR into `main`. Check that its diff contains only the intended work.
4. Once CI passes, merge with a merge commit to preserve shared history.
5. Keep `frontend` and `backend`. Delete temporary branches after merging.

## Dependency Updates

Update dependencies manually on the appropriate working branch. Dependabot
security updates can still open temporary PRs against `main`. Review those
promptly and remove their branches after merging.

## Commit Guidelines

Good:

```text
filter completed crisis tasks
add project CI workflow
document local startup flow
```

Avoid:

```text
update
fix
final
stuff
```

## Repository Hygiene

Do not commit:

- `.env` files
- local logs
- `node_modules`
- frontend `dist`
- Python caches
- editor state
- generated screenshots unless they are intentional documentation assets
