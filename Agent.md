# Poor Man's Suite Development Workflow

## Maintained Checkout and Branches

- `/home/harry/Projects/poor-mans-suite` is the canonical maintained checkout, the Chromium-loaded extension path, and the place where day-to-day editing happens. Edit there on `develop` or on a feature branch created from it, never in a separate worktree, so Chromium sees changes as soon as they are saved.
- `develop` is the active integration branch for ongoing Poor Man's Suite development.
- `main` is the publication branch and must represent the latest released extension. Do not commit routine development directly to `main`.
- `origin` points to `https://github.com/harryadel/poor-mans-suite` for maintained-project work.
- Create maintained-project feature branches from `develop`, then merge and push them directly onto `develop` once the work is done — do not open pull requests targeting `develop`.
- `/home/harry/Projects/rep-chrome` hosts the frozen `local-live` branch and the shared Git metadata for existing upstream PR worktrees. Do not use `local-live` for new Poor Man's Suite development or remove that checkout while those worktrees remain.

Keep the maintained checkout current with a fast-forward update:

```bash
git -C /home/harry/Projects/poor-mans-suite switch develop
git -C /home/harry/Projects/poor-mans-suite pull --ff-only origin develop
```

## Updating the Loaded Extension

Chromium reads the unpacked extension directly from `/home/harry/Projects/poor-mans-suite`; a GitHub push does not reload it, and Chrome never hot-reloads an extension. What you must do depends on which files changed:

- `panel.html`, `js/`, `css/`: close and reopen DevTools. The panel page is loaded fresh from disk each time DevTools opens, so no extension reload is needed.
- `background.js`, `manifest.json`, `devtools.html`, `devtools.js`: open `chrome://extensions`, click **Reload** on **Poor Man's Suite**, then close and reopen DevTools because reloading the extension removes its panel.
- `rules/`: nothing to do; these are web-accessible resources read on each fetch.

Do not load feature or upstream PR worktrees in Chromium. Keeping the loaded path fixed prevents branch switches and unfinished work from changing the daily extension unexpectedly.

## Upstream Remote and Still-Open PR Worktrees

- Retain the `upstream` remote for `https://github.com/repplus/rep-chrome`.
- Upstream contributions remain separate from Poor Man's Suite maintenance and must use dedicated worktrees based directly on `upstream/main`.
- Keep each current upstream PR branch and worktree until its PR is merged or explicitly closed:

| PR | Worktree | Branch |
| --- | --- | --- |
| #87 | `/home/harry/Projects/rep-chrome-pr-opencode-provider` | `feat/opencode-provider` |
| #88 | `/home/harry/Projects/rep-chrome-pr-bulk-replay-permission-preflight` | `feat/bulk-replay-permission-preflight` |
| #89 | `/home/harry/Projects/rep-chrome-pr-ai-chat-actions` | `feat/ai-chat-actions` |
| #90 | `/home/harry/Projects/rep-chrome-pr-bulk-response-markers` | `feat/bulk-response-markers` |
| #91 | `/home/harry/Projects/rep-chrome-pr-bulk-replay-config` | `fix/bulk-replay-config-persistence` |

- Do not merge Poor Man's Suite `develop`, `main`, or the frozen `local-live` branch into an upstream PR branch.

To start separate upstream work:

```bash
git -C /home/harry/Projects/poor-mans-suite fetch upstream
git -C /home/harry/Projects/poor-mans-suite worktree add ../rep-chrome-pr-<slug> -b feat/<slug> upstream/main
```

Perform implementation, tests, commits, pushes, and PR updates for upstream changes in the dedicated PR worktree. Before creating or updating an upstream PR, verify the complete diff against upstream:

```bash
git status --short --branch
git log --oneline upstream/main..HEAD
git diff --check upstream/main...HEAD
git diff --stat upstream/main...HEAD
```

Push the feature branch to the fork and target `repplus/rep-chrome:main`. Do not delete its branch or worktree while the upstream PR remains open.

## Identity and Licensing

- Use **Poor Man's Suite** for the product name and `poor-mans-suite` for machine-facing slugs and package names.
- Keep `LICENSE` as GPL-3.0-or-later and preserve `NOTICE` plus every file under `LICENSES/` in source and production packages.
- Keep rep+ and `repplus/rep-chrome` references only where upstream attribution or upstream contribution workflow requires them.
- Do not reintroduce legacy runtime identifiers or storage keys. This fork intentionally uses a fresh extension identity without migration from rep+ settings.

## Syncing Selected Upstream Changes

Fetch from `upstream` in the maintained checkout, review the incoming changes, and merge or cherry-pick them into a maintained-project feature branch created from `develop`. Do not assume all upstream branding or repository metadata should be copied into Poor Man's Suite.

## Publishing a Release

1. Ensure `develop` is clean, current, and fully tested.
2. Update release metadata on `develop`, including matching versions in `manifest.json`, `package.json`, and `package-lock.json`.
3. Merge `develop` into `main` through a reviewed release pull request.
4. Switch the maintained checkout to `main`, pull with `--ff-only`, and run `npm run build`.
5. Publish `poor-mans-suite-extension.zip` and create the corresponding GitHub release or tag from `main`.
6. Switch the maintained checkout back to `develop` before starting new work.

## Spec-Driven Features with OpenSpec

Every new feature or behavior change starts as an OpenSpec change under `openspec/changes/<change-name>/` before any implementation. Only trivial fixes with no user-visible behavior change (typos, copy tweaks, dependency bumps) may skip this.

- `openspec/specs/<capability>/spec.md` holds the current, authoritative behavior of each capability. Read the relevant spec before changing a feature.
- A change contains `proposal.md` (Why, What Changes, Capabilities, Impact), `tasks.md` (numbered checklist, ticked off as work lands), and `specs/<capability>/spec.md` deltas written as requirements with `#### Scenario:` blocks. Add `design.md` when the approach needs explanation. Follow the archived changes in `openspec/changes/archive/` as examples.
- Name the change directory with a verb-first slug such as `add-bulk-replay-continuation-guards`.
- Implement against the tasks, keep `tasks.md` current, and run `openspec validate <change-name> --strict` before opening a pull request.
- After the work merges, run `openspec archive <change-name> -y` so the deltas fold into `openspec/specs/` and the change moves to `openspec/changes/archive/`. Commit the archive with the feature.
- `openspec list` shows active changes; an empty list means the specs are the full baseline.
- `openspec/` is excluded from production archives by `scripts/package.js`; keep it that way.

## Keyboard Shortcuts

All panel shortcuts are declared in `js/ui/keymap.js` and dispatched by the registry in `js/core/shortcuts.js`. Do not add `keydown` listeners that match modifier combinations yourself.

- To add a shortcut, add an `id: { keys, description }` entry to `KEYMAP`, then attach behavior with `shortcuts.register(id, { target, when, run })`. `target` limits it to an element; omit it for a panel-wide shortcut.
- `Mod+Key` is for frequent actions in a focused editor. `Mod+Shift+Key` is for panel layout and navigation and should stay rare, because DevTools uses that space. Families of related actions go behind a leader key (`Mod+E`, then a key, for selection transforms; a letter encodes, Shift plus the letter decodes).
- `Mod` is `Cmd` on macOS and `Ctrl` elsewhere. A key combination has one meaning across the panel.
- Burp Suite is an inspiration, not a template: the panel runs inside DevTools, so keys such as `Ctrl+R`, `Ctrl+Shift+I`, and `Ctrl+Shift+U` are unavailable. `RESERVED_STROKES` in `js/core/shortcuts.js` lists what may not be bound and why; extend it when a new conflict is found.
- `tests/shortcuts.test.js` validates the keymap against these rules. Plain keys without `Mod` (Enter, Escape, arrows) inside one widget remain ordinary local listeners.

## Finishing Work

- Run relevant targeted tests before publishing a maintained or upstream PR.
- Run `npm test` before merging maintained-project changes into `develop`.
- Run `npm run package` only when a production archive is required. Release archives must be built from `main`.
- Review staged files and ensure unrelated local changes are not committed.
- Remove obsolete PR worktrees only after their branches are merged or explicitly confirmed as no longer needed.
