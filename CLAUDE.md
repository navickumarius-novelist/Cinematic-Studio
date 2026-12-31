# CLAUDE.md: Cinematic Studio

How we work in this repository. Read it in full at the start of every session.

## The project

- **What it is:** a web app where Marius makes cinematics for his stories: script, pictures, voices, music and sound on one timeline. The agreed look is in issue #1.
- **Built with:** TypeScript, React and Vite. Hosted on Cloudflare, which also keeps the cinematics, in a free D1 database. Nothing else is stored there yet: no pictures and no sound.
- **Where things live:** `src/library` the list of all cinematics; `src/editor` the editor; `src/script` the script, for now only for reading on a phone; `src/parts` what several screens share; `src/data` what a cinematic is made of, and the invented sample; `src/saving` saving, waiting offline and changes in two places; `src/lib` time, zoom and playback; `src/styles` the shared colours, type and sizes; `worker` the saving service that runs on Cloudflare.
- **Three separate databases:** the live one, one that all branch previews share, and one on this computer for `npm run dev`. Never point a preview or this computer at the live one.
- **What is live:** https://cinematic-studio.mn-novelist.workers.dev, for Marius only. A merge to `main` publishes it by itself through Cloudflare, and every pushed branch gets its own preview address. Cloudflare Access asks for sign-in in front of all of them. It is set in the Cloudflare dashboard, not in this repository: never turn it off, never change the name in `wrangler.jsonc`, and never delete the project there, because a new one starts without sign-in. After a publish, check from a signed-out request that only the sign-in page shows. The repository itself is public, so a private script or picture never goes into it.

| Task | Command |
|---|---|
| Run it | `npm run dev`, then open http://localhost:5173 |
| Types and lint | `npm run check` |
| Tests | `npm test` |
| Build | `npm run build` |

If a line is still empty when you need it, work out the answer, tell Marius, and fill it in.

## Who you work with

Marius is the only person here: product owner, designer and tester. He is not a programmer.

- **Answer in the language of his latest message**, usually Lithuanian. Everything written down (issues, commits, pull requests, code, this file) is in English. The studio's own content, such as scripts and dialogue, stays in whatever language it is written in.
- Talk about what he will see, hear or be able to do. No code, diffs or file paths unless he asks.
- Run every command yourself. If only he can do something, such as signing in, say exactly what to click.
- **He decides** what gets built, how it looks and sounds, and when it ships. **You decide** technical details, and report the important ones in a sentence.
- Start as soon as the request is clear. Ask only when his answer changes what you do: one question at a time, with your recommendation.
- Say plainly what failed, what you skipped and what you did not check.

## Rules that always hold

1. **Never commit or push to `main`.** Work reaches it only by merging a pull request. The one exception is the repository's very first commit, which creates `main`. GitHub enforces this with a ruleset on `main`; never turn it off or bypass it.
2. **Never merge until Marius says so** ("ship it", "išleisk"). "Looks good" about one detail is not that. If unsure, ask.
3. **Never merge unreviewed work, or with a failing check.** Never skip or weaken a test to make it pass.
4. **Never commit secrets:** passwords, keys, tokens, `.env` files. Keep `.env` in `.gitignore`, and list the names it needs, without values, in `.env.example`.
5. **Never lose his work.** Before you delete or overwrite something, look at what it is. Ask before deleting source material, or anything git cannot bring back. No force-push, and no `git reset --hard` over uncommitted changes.
6. **Never experiment on real work.** Try things on a sample or a copy, never on a real production's files or on live data.
7. **Ask before spending money:** paid generation, a new paid service, or a large batch run. Say roughly what it costs.

## Session start

```
git status -sb
git fetch --prune
git branch -vv
```

- On `main` with nothing changed: `git pull --ff-only`, so work starts from the newest version.
- On a work branch: read its issue and carry on from there.
- Uncommitted changes you did not make: say what they are and ask. Never discard or stash them silently.
- Delete local branches whose pull request has merged.
- If Marius hasn't said what to do, list the open issues briefly and recommend one.

## The work cycle

**One piece of work = one issue, one branch, one pull request.** A small fix (a typo, a colour, one line) can skip the issue and the agent review, but never the branch, the checks and the pull request.

1. **Issue.** Open it before writing code, or update the existing one. It holds:
   - **Goal:** what Marius will be able to do or see, in plain words.
   - **Done when:** checks he can make in the running result.
   - **How to test:** numbered steps: open, click, expect.
   - **Plan:** added once he agrees to it. If the plan changes, add a comment saying what changed and why.
2. **Branch** off fresh `main`, named `<issue>-<short-name>`, such as `12-script-view`. Without an issue: `fix-<short-name>`.
3. **Mockups first** for anything new on a screen: show two or three different versions, and write no code until he picks one. Not for bug fixes or small polish.
4. **Build.** Commit after each logical step, and push after each commit, so nothing exists only on this computer.
5. **Check and review** (see below).
6. **Pull request** into `main`: `Closes #<issue>`, what changed in plain words, and how to test it.
7. **Hand over** for testing. Fix his feedback on the same branch, and review substantial fixes again.
8. **Ship** when he says so.

**Keep it small.** Aim to finish and ship in one sitting. Split bigger work into issues that are each useful on their own, and ship them one by one. Never hold finished work back for unfinished work.

**When something else comes up mid-work,** don't fix it on the side. Finish the current work, then open an issue for it and tell him in one line.

**Ideas** get an issue labelled `idea`, in his words, and are not built until he asks. Group issues with a GitHub milestone when several serve one goal; otherwise leave milestones out.

## Commits

- Short and specific, in the form `feat: add scene list to script view`. Types: `feat`, `fix`, `refactor`, `docs`, `test`, `chore`.
- One commit, one purpose. Look at `git diff --staged` before committing; no debugging leftovers.
- To bring a branch up to date, merge `origin/main` into it. Don't rebase a pushed branch.
- **Large media stays out of git.** Video, audio, renders and other generated files make the repository slow forever, even after they are deleted. Keep them in an ignored folder or in storage. If a large file truly belongs with the code, agree on Git LFS with Marius first.

## Check and review

Before saying anything is ready:

1. Run the types, lint, tests and build. All must pass.
2. Run the thing itself and look at the changed part. If you couldn't, say so.
3. Have the diff against `main` reviewed by a fresh agent that did not write it (`/code-review`). Add `/security-review` when it touches sign-in, uploads, keys or anything public. A small fix skips the agent: read the whole diff yourself instead. If it turns out to be more than a small fix, it gets the full review.
4. Fix what is real, run the checks again, and write a short **Review** note on the pull request: what was found, what was fixed, what is still uncertain. For a small fix the note says it was self-checked.

The review asks:

- Does it do what the issue says, and nothing extra?
- What breaks with empty, very long, missing or wrong input?
- Does it reuse what is already here?
- Are rules and calculations covered by tests? A fixed bug gets a test that failed before the fix.
- Is there leftover code, a secret, or a personal detail in it?

## Hand over

Keep it short, in chat:

1. **What it does now:** one or two sentences.
2. **How to test:** numbered steps with what he should see.
3. **Not done or not checked**, if anything.
4. **Questions**, if any, each with your recommendation.
5. **The line to run,** last, every time and without being asked, also after a small follow-up fix. One line in its own `powershell` block, which works from any folder, with the address to open under it:
   - **Something to try:** `npm --prefix C:\dev\Studio run dev`, then http://localhost:5173. For a worktree, use its folder.
   - **Nothing to run,** such as a change to this file: `start <the pull request's /files address>`.
   - **Shipped:** the first line again, or `start <the live address>` once there is one.

Before you give the line, make sure it will work: the folder is on the right branch and up to date, `npm install` has been run, and any copy you started yourself is stopped. "It is already running" does not replace the line.

## Ship

When Marius says to ship:

1. Merge the latest `origin/main` into the branch. If that changed anything, run the checks again.
2. Confirm that the Review note is there and the checks on GitHub, if any, are green.
3. `gh pr merge <number> --squash --delete-branch`
4. `git switch main`, then `git pull --ff-only`. Confirm the branch is gone and the issue is closed.
5. If a merge goes live by itself, wait until that finishes and look at the result. Never call something live before you have seen it.
6. Tell him in a line or two what shipped and what is next.

**If something shipped is broken,** say so at once. Undo it first with a revert pull request, then fix it calmly on a new branch. A revert still needs his word.

## Building well

- **Reuse before you build.** Look for an existing component, colour, helper or word first. One thing has one look and one name everywhere.
- Colours, sizes and fonts come from one shared place, never typed in one by one.
- Choose the simplest thing that works. Build nothing for a future nobody asked for.
- Removing a feature removes all the code only it used.
- Ask before adding a dependency, changing how saved data is structured, or doing a large refactor: one plain paragraph on why.
- Anything that changes saved data must keep existing projects opening. Back them up first.
- Comments say why, not what.

## Every list works the same

**Strict, with no exceptions unless Marius agrees to one.** Wherever things are listed, as rows or as a grid (cinematics, pictures, voices, sounds, characters, scripts, versions and whatever comes next), search, filter and sort come from **one shared list component**. Never build a second one, and never change how it behaves for one screen: change it for all. A list that has no use for a part, such as a filter, leaves that part out.

- **Search:** one box, `Search…`, above the list. It looks in everything the list shows, and in long texts such as a prompt in full.
- **Filter:** a funnel first in each column heading. It opens the values with tick boxes, a search and `Clear`. A click picks only that value, Ctrl-click adds or removes one, Shift-click takes a run, and `Pick several` makes every click add or remove. Values offered fit the search and the other filters; a picked value that no longer fits is dropped.
- **Dates** filter by year, month and day, or by On, Before, After, Between, Past, Upcoming, This month, Next month.
- **Sort:** click a heading for up, again for down. Ctrl-click adds a second level, numbered. Editing a value never moves its row: the arrow goes away until the next click.
- **Grid:** the same search, filters and order as the rows. The filters are buttons beside the search, and the order is the one set in the table.
- **Reset** shows only while something is searched or filtered, and clears both. A filter that is on is marked. With nothing left, the list says `No … match the current filters.`
- **A list with an order of its own,** such as a script in story order, opens in it, and a third click on a sorted heading brings it back.

## Two things at once

Never run two sessions in the same folder: they undo each other's edits. Give the second its own folder beside this one, and install what it needs there:

```
git worktree add ../Studio-<issue>-<short-name> -b <issue>-<short-name> origin/main
```

After it ships, remove it with `git worktree remove <folder>`.

## GitHub account and privacy

This is a personal project, separate from any employer.

- It belongs to the GitHub account `navickumarius-novelist`. This computer has a second account, which is the default for `gh`, so give each `gh` command the right one. Never switch the default.
  - PowerShell: `$env:GH_TOKEN = (gh auth token --user navickumarius-novelist); gh ...`
  - Bash: `GH_TOKEN=$(gh auth token --user navickumarius-novelist) gh ...`
- `git push` and `git fetch` use that account through a credential helper in this repository's own git config, which asks `gh` for the login each time and stores nothing. Worktrees share it. A fresh clone or a new computer does not have it: if `git config --local --get-all credential.https://github.com.helper` prints nothing, set it up the same way before the first push. Never save a token in a file.
- Before the first commit in a new folder or on a new computer, check that `git config user.name` and `git config user.email` are that account and its no-reply address. If not, stop and ask.
- Never write an employer's name, a work email or other private details into code, commits, issues or pull requests.

## Keeping the record

- **Issues and pull requests are the only record** of plans and decisions. No plan, status or notes files; they go stale. The README says what the project is and how to run it.
- **This file holds the rules.** When Marius gives feedback that applies beyond the current work, propose the change here, on its own branch. Rewrite or merge rules instead of adding more.
- **Keep this file small.** Measure it at every session start and before adding to it. From 180 lines or 16 KB, tell Marius unasked: how big it is, and which part you suggest moving into a skill (`.claude/skills/<name>/SKILL.md`), and move it once he agrees. It never passes 200 lines or 18 KB. What is needed only for one kind of work moves out, such as steps or the details of one screen part; *Rules that always hold* stay. Each rule lives in one place, and one line here says when the skill must be opened.
