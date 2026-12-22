#!/bin/sh
# StoryPilot autostash hook. Optional: with config git.autostashHook true, the dashboard copies this file to the repo's
# .git/hooks/post-checkout when there is no such hook yet, or when it is an older copy of this one.
#
# Start development stashes your uncommitted work as "storypilot-autostash [<branch>] ..." before it switches the project
# folder to a story's branch. When you check <branch> out again, this hook puts that work back. It only touches stashes
# with that name, and only restores into a folder with no other uncommitted tracked changes; otherwise it keeps the stash
# and says how to restore it. To remove it, delete .git/hooks/post-checkout.
[ "$3" = "1" ] || exit 0                                   # branch checkouts only, not file checkouts
branch=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || exit 0
ref=$(git stash list --format='%gd%x09%s' | grep -F "storypilot-autostash [$branch]" | head -n 1 | cut -f 1)
[ -n "$ref" ] || exit 0
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "StoryPilot: your earlier work on $branch is kept in $ref. This folder has other uncommitted changes, so it was not restored. Commit or stash them, then run: git stash pop $ref" >&2
  exit 0
fi
if git stash pop --quiet "$ref" >/dev/null 2>&1; then
  echo "StoryPilot: restored your earlier work on $branch (from $ref)." >&2
else
  echo "StoryPilot: could not restore $ref by itself; it is kept. Run: git stash pop $ref" >&2
fi
exit 0
