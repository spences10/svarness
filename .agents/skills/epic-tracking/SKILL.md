---
name: epic-tracking
# prettier-ignore
description: Use when creating, progressing or reconciling a svarness GitHub epic, its sub-issues or dependent milestones.
---

# Track verified outcomes

1. Confirm the repository, objective and scope. Search open and closed
   issues and PRs for existing work. Check the code before treating an
   older report as a current gap. Reuse evidence and existing issues.
2. For a requested epic, group work by outcome. Give each child a
   specific problem, source references, acceptance criteria and a
   verification method. Use native GitHub sub-issues and link them in
   the parent checklist. For follow-on decisions, use a blocked-by
   relationship instead of making the milestone depend on itself.
3. Read the current parent, child, comments, related PRs and checks
   before continuing. After a timeout, query the server before
   retrying a write. Preserve unrelated checklist entries and
   comments.
4. Check off only verified criteria. Link the tested revision, run or
   public artefact and state what remains untested. Keep private
   inputs out of public evidence. Use
   [subagent-prs](../subagent-prs/SKILL.md) for delegated work. A
   local change or merged PR may still need a deployment, live release
   or independent pilot.
5. When updating progress, reconcile the manual checklist with native
   child states and closure reasons. Distinguish completed work from
   deferred, duplicate or not-planned items. Re-read GitHub after the
   update. Report completed versus total and the next unblocked action
   or decision. Do not derive totals from a past conversation.
