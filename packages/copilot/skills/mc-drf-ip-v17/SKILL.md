---
name: mc-drf-ip-v17
description: "Draft one Implementation Plan of a CANONQ-NATIVE v1.7 Mission with AI, for the authority the plan's Blast Radius names to review and approve. Reads the stored document and the parent ARCH, drafts every section that still holds the template's placeholder from the person's description, the authority's decision sections included, leaves every section a person wrote as it stands, marks the status line as drafted by an AI agent, runs the plain-language pass and sends the whole body with mc17 amend --body. Records no approval and never sends a text as a named person's. Runs in Claude Code, in GitHub Copilot CLI and as a DevyonQ Worker step. Triggers on \"draft ip v17\", \"mc-drf-ip-v17\". Argument: the document's asset id or title, then the description in the person's own words."
---

# mc-drf-ip-v17

Read this file to the end before acting. The mechanics are single commands of `mc17`, the launcher `client/mc17` two levels above this skill's folder (`client/mc17.cmd` from PowerShell or cmd), and this file holds the order and the rules a draft keeps. **Where a command will not run, name the figure it owed and stop.**

## Parameters

- **?** - display the block below and stop.
- **document** - the asset id or the exact title of one Implementation Plan, `IP-{SCOPE}-{seq}`.
- **description** - what the person wants the document to say, in their own words.

```
mc-drf-ip-v17 v0.1.0 (MC 1.7 - CanonQ-native)
Parameters: ?  |  document (asset id or title)  |  description (the person's own words)
Mechanical half: mc17 (version, read document, fields ip, lintdoc, amend --body).
Siblings: mc-vf-ip-v17 verifies the draft; mc-apr-ip-v17 approves it.
```

## What this skill is for

The creation skills leave every section an authority decides as the template's placeholder, by rule. This skill drafts those sections, so the authority reviews a whole document in place of writing one. **The draft is the authority's to approve**: the approval act records the authority's own words, and this skill records none. The status line says on its face that an AI agent drafted the document, and it says so until the authority's approval.

## Step 0 - Which copy, which Mission, which document

`mc17 version` first. Resolve `MANIFEST-{SCOPE}-001` and the document by exact title, limit 50, the hit equal to the wanted title character for character. Pin gate: a v1.7 Mission proceeds, any other stops with no write.

Where the prompt names asset ids, read by id: read each document the prompt names by its asset id, and resolve no title for it.

**Where the person gave no description, ask for one before anything else**, in one line: what should this document say? On a DevyonQ Worker step, ask it with the step's ask command, which carries the question to the person's Inbox, and stop; the step resumes with the answer.

## Step 1 - Read what the draft rests on

```bash
mc17 read document --id {document_asset_id} > {scratch}/doc.json
mc17 fields ip {document_asset_id}
```

Keep the stored body, `content.markdown` of `doc.json`, as the draft's base file in the scratch folder. **Every section `fields` reports holding the placeholder is a section this skill drafts. Every other section stands word for word**, because a person wrote it or the template ships it. Read the parent ARCH, whose module roster and constraints the plan works within, the root SPEC, the Test Plan, and the repository the plan changes, each by `mc17 read document --id`.

**The verification this draft will meet**: the parent ARCH carries a PASS verification and a PASS approval in the ledger, since `mc-vf-ip-v17` returns BLOCKED without both. Where that state does not hold yet, say so in the report: the draft is still written and sent, and the verification waits for it.

## Step 2 - Draft

Write the drafted body to a file beside the base file. Fill each placeholder section from the description and the documents of Step 1, as well as the material allows, the sections an authority decides included. Keep every heading, every guidance blockquote, the Reader line and the AO line as the base file holds them.

**The rules this class keeps:**

- **The Module is one value from the Manifest's Modules roster**, the one the change lands in.
- **Each design decision that says what existing code does shows its proof beside it**: a `file.ext:123` citation, or a fenced command with what it printed. Read the repository the plan names to find it; a claim with no proof fails `mc-vf-ip-v17` row 8.
- **The Cross-IP Assumptions table takes exactly `merges after the sibling` or `no ordering`** in its Ordering claim column; a plan citing no sibling deletes the placeholder row and writes `None.` beneath the table.
- **The Radius claimed line takes exactly one of `module-confined`, `cross-module` or `customer-facing`**, the radius the change actually has.
- **The Test Cases section cites by identifier every Test Plan case the plan proves** (`TC-n`), so no case of the Test Plan stays without an owner.
- **What Stays Refused names each change to what a checker, a gate or a verb reports**, or reads `None: this plan changes no reader's output.` with the reason.

**The status line** reads `**Status:** Draft. Drafted by an AI agent for {the authority}'s review. No authority has ruled on it.`, the authority named as the Reader line names it.

**The Change Log row.** Add one row: the draft cell `the AI draft`, the CanonQ version `mc17 versions {document_asset_id}` prints plus one, the what-changed cell naming the drafted sections by their headings, and the ledger-records cell `none`. Each cell holds names alone, at most six words to an item and no change word.

**Never invent a fact the description and the documents do not give.** Where a section needs a decision the material does not settle, write the most defensible choice with its reason beside it, and name it in the report as a choice the authority reviews.

## Step 3 - Check the draft

```bash
mc17 fields ip -f {draft.md}
mc17 lintdoc -f {draft.md}
```

`fields` reports no section holding the placeholder, and the lint reports no violation. Repair each hit in the draft and run both again.

## Step 4 - The plain-language pass, then the send

Run the skill `mc-plain-v17` over the draft: it starts its rewriting agent in a separate context and hands back the rewrite and its proof. The agent gets the whole body. **Name to it, by heading, every section a person wrote, and tell it to leave each one as it stands**, so the pass rewrites only the sections this skill drafted. Before the send, compare each of those sections in the rewrite with the stored body; a section that differs is restored from the stored body and the check `mc17 plain` runs again. Run the pass on every draft, also where an earlier pass of the document is on record. Then send the rewrite whole:

```bash
mc17 amend {document_asset_id} --body {rewrite.md} --class artifact --expect-binding moved --jargon --plain {proof.json} --manifest {manifest_asset_id} --ledger {ledger_asset_id}
```

Run the same `amend` with `--dry` first; a hit it names is repaired in the rewrite. **Never send it under a person's name**: the amend flag that names who wrote a text records it as theirs, and this text is an AI agent's. **Record no approval.**

**The verification owed.** Where `mc17 amend` printed `VERIFICATION OWED NOW: {skill}` as its last line, run that skill over the document before this skill reports: here that skill is mc-vf-ip-v17.

## Step 5 - Report

The document's asset id and the version the send created; each section drafted; each choice the authority reviews, with its reason; the verification's verdict and record, or what it waits on. Next: the authority reads the draft and approves it with mc-apr-ip-v17, by the authority the Blast Radius names.

**One `mc17` command per shell call.** Run the launcher with its command and flags and nothing else on the line: no `;`, `&&` or pipe joining it to another command, a change of folder, `Set-Location`, in a call of its own, and no variable holding the launcher's path. Where `Get-Command mc17` finds the launcher on the PATH, call it as `mc17`; otherwise call it by its full path, without quotes and without `&` where the path holds no space. A redirection of its output into a file, `> fields.txt`, belongs to the command. Copilot asks the person to approve each shell call it cannot match to one program, and a chained line, a launcher in a variable or a path behind `&` is such a call every time. Write every file with the file tool, never with `Out-File`, `Set-Content` or `Tee-Object`.
