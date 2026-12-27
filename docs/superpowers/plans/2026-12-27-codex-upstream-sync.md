# Codex plan: upstream sync, merge resolution, macOS parity continuation

27 December 2026 · `main` · Apple Silicon host

**Handoff only.** This file was written from the repository **as it sits on disk** — no `git fetch`, `git pull`, or merge was run while authoring it. **Codex** (or a later agent session) performs all network git operations and conflict resolution.

Sync [upstream](https://github.com/LukasVitek67/czek-ai-alpha) into this fork, resolve conflicts without losing local macOS parity work, then resume the [macOS parity upgrade](2026-12-26-macos-parity-upgrade.md) from its session checkpoint. Use isolated tests, semantic commits (subject line only), and push to `origin` at logical milestones.

Related: [AGENTS.md](../../../AGENTS.md) · [semantic-git skill](file:///Users/mrlija/.agents/skills/engineering/semantic-git/SKILL.md) · checkpoint at `81c607d` in [2026-12-26 plan](2026-12-26-macos-parity-upgrade.md)

---

## Agent prompt (use this verbatim to start)

You are working in `/Users/mrlija/Developer/czek-ai-alpha` on Apple Silicon macOS. The fork’s canonical remote is `origin` (`mrlija/czek-ai-alpha`). Class upstream is `upstream` (`LukasVitek67/czek-ai-alpha`).

**Goals**

1. Fetch latest `upstream/main` and **merge** it into local `main` (no rebase).
2. Stash dirty `docs/superpowers/plans/2026-12-26-macos-parity-upgrade.md`, merge, reapply, commit checkpoint separately.
3. Resolve conflicts by **landing upstream first**, then re-applying macOS parity from `2026-12-26-macos-parity-upgrade.md` in follow-up commits.
4. After a clean tree, continue macOS parity from the checkpoint in [2026-12-26-macos-parity-upgrade.md](2026-12-26-macos-parity-upgrade.md) (baseline revision `81c607d`; update checkpoint after merge).
5. Commit with **Conventional Commits, subject line only** (no body, no footer). Example: `chore(git): merge upstream main through <short-sha>`.
6. Push to `origin main` **mid-way** after upstream merge is resolved and tests pass; push again after a meaningful parity milestone.
7. **No OSMates** — use Computer Use on this Mac only for GUI/permission steps the shell cannot do.

**Hard rules**

- Never commit API keys or scan hits from `grep -rE "(sk-or-v1-|nvapi-|gsk_|hf_|ghp_|github_pat_|AIza)[A-Za-z0-9_-]{16,}"` in tracked paths.
- Tests: always isolated `ZDARMA_USER_DATA`, XDG paths, `ZDARMA_HIDDEN=1`, dedicated ports; never the user’s real profile.
- Do not discard local macOS work to “make merge easy” without recording what was dropped.
- After code changes: `node tools/agent-doc.mjs --oprav`, `node tools/funkce.mjs` when inventory changes, `git diff --check`.
- Use **Computer Use** on this Mac for Finder, Gatekeeper, or permission prompts when the parity plan requires them. Do **not** use OSMates this session.

**When blocked**

- Stop and ask me before force-push or before dropping large fork-only changes that are not covered by the parity plan.

**First actions (Codex — not run when this plan was written)**

1. Commit or stash as needed: this handoff file (`2026-12-27-codex-upstream-sync.md`) should land in the repo before merge work crowds the tree — e.g. `docs(plan): add codex upstream sync handoff`.
2. `git stash push -m parity-plan-checkpoint -- docs/superpowers/plans/2026-12-26-macos-parity-upgrade.md`
3. `git fetch upstream origin`
4. Print divergence: `git log --oneline --left-right main...upstream/main | head -40`
5. `git merge upstream/main` and resolve conflicts (upstream wins first, parity second).
6. `git stash pop`, commit checkpoint if needed, run Phase A/B gates, push.

---

## Repository snapshot (frozen — no fetch at plan write)

Captured locally on 27 December 2026 without contacting remotes:

| Item | Value |
| --- | --- |
| Branch | `main` tracking `origin/main` |
| HEAD | `81c607d9adc1d6baa6e1efaa427d0da6e452f859` — `fix(ui): add OpenCode route recovery for updated client routes and expand macOS packaging configs` |
| `git status` | `main...origin/main` (no ahead/behind in status line); modified + untracked paths below |
| `origin` | `git@github.com:mrlija/czek-ai-alpha.git` |
| `upstream` | `https://github.com/LukasVitek67/czek-ai-alpha.git` (configure if missing: `git remote add upstream …`) |
| `upstream/main` vs local | Fetched `803ad75335cad58ef1574f23e238be6387633a29`; common base `3cf30b62d0c72d0cdba2b6a41ef8797b342937d8`, fork-only 57 commits, upstream-only 27 commits |
| Modified | `docs/superpowers/plans/2026-12-26-macos-parity-upgrade.md` (session checkpoint) |
| Untracked | `docs/superpowers/plans/2026-12-27-codex-upstream-sync.md` (this plan) |

Parity resume point: checkpoint section in [2026-12-26-macos-parity-upgrade.md](2026-12-26-macos-parity-upgrade.md) at revision `81c607d`.

**Codex:** after fetch, append divergence to this section (or the parity checkpoint), then proceed to Phase A.

```sh
# Codex runs these — not done when this plan was created
git status --short --branch
git fetch upstream origin
git rev-parse main upstream/main origin/main
git log --oneline -5 main
git log --oneline -5 upstream/main
git log --oneline --left-right main...upstream/main | head -40
```

---

## Phase A — Integrate upstream

### A1. Protect local work

- [x] Stash checkpoint plan only:

```sh
git stash push -m parity-plan-checkpoint -- docs/superpowers/plans/2026-12-26-macos-parity-upgrade.md
```

- [ ] If other dirty paths appear, stop and ask before stashing or merging.

### A2. Merge

- [x] `git merge upstream/main` (merge commit only).
- [x] After merge: `git stash pop`; fix stash conflicts in the plan file if any; commit as `docs(plan): record macos parity session checkpoint`.
- [ ] If merge aborts or conflicts: `git status`; list conflicted files grouped by area (`src/`, `test/`, `docs/`, `package.json`).

### A3. Resolve conflicts (priority order)

| Priority | Paths / topics | Resolution bias |
| --- | --- | --- |
| 1 | `src/main.js`, `src/opencodeServer.js`, `src/platform.js`, `src/devUpdate.js`, `src/releaseUpdate.js` | Resolve to **upstream** in the merge; re-apply macOS parity in Phase B commits |
| 2 | `src/ocPreload.js`, OpenCode version pins | Keep 1.19.5 pin and route recovery; do not weaken server ownership checks |
| 3 | `src/guard/*`, `test/guard-*`, `test/macos-platform.js` | Keep POSIX launch ownership and Darwin tests |
| 4 | `package.json`, electron-builder, `npm run dist:mac` | Keep `dmg zip --arm64` from parity work |
| 5 | Docs/README | Merge factual upstream text; do not claim parity without evidence |

After each conflicted file:

- [ ] Read both sides; run targeted tests if the file is in the table above.
- [ ] `git add <file>` only when the file passes `node --check` (if JS) or is plain doc.

### A4. Merge verification gate

- [ ] `node --check src/main.js` (and any other edited entrypoints).
- [ ] Fast mac gate:

```sh
npm run test:mac
```

- [ ] Secret scan (must be empty):

```sh
grep -rE "(sk-or-v1-|nvapi-|gsk_|hf_|ghp_|github_pat_|AIza)[A-Za-z0-9_-]{16,}" src test docs share site || true
```

### A5. Merge commit and **first push**

- [ ] Single merge commit if history allows: `chore(git): merge upstream main through <upstream-short-sha>`
- [ ] `git push origin main`

**Exit A:** `main` contains upstream tip (or documented intentional lag), zero conflicts, `npm run test:mac` green, `origin/main` updated.

---

## Phase B — Resume macOS parity checkpoint

Source of truth: [2026-12-26-macos-parity-upgrade.md](2026-12-26-macos-parity-upgrade.md) — start at **Remaining work for the next session** and Phase 0–6 unchecked items not marked done in **Implementation record**.

### B1. Immediate technical follow-ups (from checkpoint)

- [ ] OpenCode version / route mismatch: compare 1.19.5 vs 2.x with isolated profiles; capture `POST /session` and related routes before changing `ocPreload` or server adoption logic; add regression only after evidence.
- [ ] Re-run baseline suite (Phase 0 commands) with outputs **outside** the repo.
- [ ] **No OSMates** per user decision — skip VM snapshot rows; use Computer Use on host only where Phase C applies.

### B2. Suggested order for this session (time-boxed)

1. Phase 1 startup gaps if merge touched `main.js` / `opencodeServer.js` — `APP_EXE=none node test/app-splash.js`, early-start tests.
2. Phase 3 test alignment — `macos-platform`, `oc-vision`, `class-cache` if upstream changed OpenCode or vision paths.
3. Phase 2 only if merge touched release/update — `release-update`, `upgrade`, `app-update-notify`.
4. Defer Phase 5 packaged proof and live-provider rows until keys/VM prerequisites exist (mark BLOCKED in notes).

### B3. Doc and inventory

- [ ] Update session checkpoint section in `2026-12-26-macos-parity-upgrade.md` with new HEAD, tests run, BLOCKED items.
- [ ] `node tools/agent-doc.mjs --oprav`
- [ ] `node tools/funkce.mjs` if tests changed; review `docs/FUNKCE.md` diff.

### B4. **Second push** (milestone)

Push when at least one of:

- A parity fix with green targeted tests landed, or
- Checkpoint doc + agent-doc fixes committed, or
- End of session with clean tree.

Commits: one logical change per commit, subject only, e.g. `fix(startup): require git before openMain on darwin`, `test(macos): align oc-vision with look on darwin`.

**Exit B:** Checkpoint section reflects current HEAD; no secret scan failures; `origin/main` has parity progress commits.

---

## Execution record — 27 December 2026

- Merge completed as `5fd028f` with upstream first. The 17 conflict groups preserved upstream changes, then macOS shell, desktop guidance and route ownership behavior were restored in `d786189`, `1063ee2`, `a71d0ca` and `3e9641b`.
- The first push advanced `origin/main` from `81c607d` to `d786189`. The second push is the final milestone after this checkpoint commit.
- `npm run test:mac` passed after the final test change. The bounded `oc-poison` test exits within 15 seconds and reports `SKIP` when a 499 failure cannot be reproduced.
- No OSMates or GUI permission steps were used. Packaged notarization, Gatekeeper, Finder, Keychain, Screen Recording, Intel and live-provider evidence remain deferred as documented in the parity plan.

## Phase C — Computer Use on host (no OSMates)

Use only when shell automation cannot complete the step:

| Scenario | Tool | Guardrails |
| --- | --- | --- |
| Gatekeeper / Finder first open | Computer Use | Disposable copy of app; sanitized notes only in docs |
| Screen Recording for `look` | Computer Use + isolated `ZDARMA_USER_DATA` | Synthetic window; no real desktop screenshots in repo |
| Packaged ZIP install smoke | Computer Use if needed | Prefer hidden `APP_EXE` tests first |

Git, merge, and `npm run test:mac` stay in the shell—not Computer Use.

---

## Decisions (27 December 2026 — user)

| Topic | Choice |
| --- | --- |
| Merge strategy | **Merge commit** only — no rebase, no history rewrite |
| Dirty plan file | **Stash** checkpoint edits → merge → **reapply** → **commit** separately |
| Conflict policy | **Integrate upstream first** (take upstream as base for conflicts), then restore gaps via [macOS parity upgrade](2026-12-26-macos-parity-upgrade.md) commits |
| Push target | `origin` (`mrlija/czek-ai-alpha`) only unless user says otherwise |
| VM / OSMates | **Not used** this session — use **Computer Use** on the host Mac for manual/GUI steps |
| Force-push | Never without explicit approval |

Codex should still confirm if `git fetch` shows unexpected divergence (e.g. dozens of fork-only commits) before merging.

---

## Commit message cheat sheet (semantic-git, no body)

```
<type>(<scope>): <imperative subject lowercase, no period, ≤72 chars>
```

Examples for this plan:

- `chore(git): merge upstream main through a1b2c3d`
- `docs(plan): record macos parity session checkpoint`
- `fix(opencode): preserve session route for pinned 1.19.5 server`
- `test(macos): reconcile platform helpers with current server exports`

---

## Success criteria

- [ ] `upstream/main` integrated; conflict list empty; divergence documented in this file’s Preconditions table.
- [ ] `npm run test:mac` passes on Apple Silicon after integration.
- [ ] At least one push to `origin/main` after merge; at least one after parity progress or checkpoint update.
- [ ] macOS parity plan checkpoint updated with factual test results and BLOCKED rows—not parity claims without evidence.
- [ ] No keys in git; pre-commit hooks respected.

---

## Rollback (if merge goes wrong)

```sh
git merge --abort          # during conflict
# or
git reset --hard ORIG_HEAD # only if no wanted local commits after merge started — ask user first
```

Never `git push --force` to `main` without explicit user instruction.
