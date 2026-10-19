# Local Git setup

On 2026-10-19, Git was initialized directly in `E:\Users\Fleetsync` on the `main` branch. The initial commit snapshots the existing project as the baseline for future changes. No GitHub remote is configured.

Environment secrets, dependencies, Flutter caches, native local settings, and build outputs are ignored. `.env.example` remains tracked as a setup template.

Run these commands from the project directory:

```powershell
git status
git diff
git diff --staged
git log --oneline
```

New edits can be reviewed against the initial commit. That snapshot does not reconstruct the historical changes made before Git was initialized. GitHub can be connected later without losing local history.
