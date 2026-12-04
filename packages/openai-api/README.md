# mc-run: Mission Control v1.7 on the OpenAI API

**Reader:** a developer who runs Mission Control v1.7 against the OpenAI API, or another endpoint that speaks the OpenAI chat-completions protocol. This page says what you need, how to run a skill, what the runner checks before and during a session, and what runs differently from Claude Code.

This is the OpenAI package of `devyonq-mc`. It carries the same skills, the same client `client/mc17` and the same Python hook gates as the Claude Code package, built from one source, and `mc-run`, the runner that drives a model through them. The harness itself runs in DevyonQ: every harness command a skill runs goes through the client to the harness gateway. A Mission belongs to one line, v1.6 or v1.7, for its lifetime, on whichever host you run it.

`mc-run` has no marketplace. It runs from a checkout of `Macrix-Technology-Group/devyonq-mc`, from the folder `packages/openai-api/`.

## What you need

- **Node 22 or later.** `package.json` lists no dependency, so there is nothing to install.
- **Python 3.8 or later**, reachable as `py -3`, `python3` or `python`. The hook gates are Python. The runner picks the interpreter once at the start of a session, in that order, starts it the way the gates start it and has the document gate deny a known CanonQ write. Where none answers, or the one found cannot run the gates, the session does not start, makes no endpoint call, and names the missing Python.
- **bash that finds `node`.** The model's shell commands run in bash. On Windows the runner takes the Git Bash of the Git for Windows on `PATH`, then `C:\Program Files\Git\bin\bash.exe` and `C:\Program Files (x86)\Git\bin\bash.exe`, and never a shell under the Windows folder, which starts WSL.
- **An endpoint key** in the environment variable the profile names, `OPENAI_API_KEY` for the profile `openai`.
- **A sign-in to DevyonQ**, made once with `packages/openai-api/client/mc17 login` in a terminal of your own, picking your tenant in the browser (or naming it with `--tenant <tenant>`). The client keeps it in your operating system's credential store and reads the corpus through DevyonQ with it; mc-run reads no CanonQ token and no variable for one.

Set the endpoint key as a variable of your user environment, never in a file a tool may read back. On Windows, from a terminal outside your editor, `setx OPENAI_API_KEY <your key>`, then open a new terminal; on Linux and macOS, export it from your shell's profile. The runner never prints it. It keeps the key out of every shell the model's commands run in, and replaces its value with a mark in every journal line, spool file, tool result, `transcript.jsonl`, `requests.jsonl` and `responses.jsonl` before they are written.

## Run a skill

```
cd devyonq-mc/packages/openai-api
node bin/mc-run run --skill mc-cre-mission-v17 --profile openai --turn-file brief.txt --session-dir ../../../runs/mission-1
```

| Flag | Meaning |
|---|---|
| `--skill <name>` | a folder under `skills/`, such as `mc-cre-mission-v17` |
| `--profile <name>` | a profile of the endpoints file |
| `--endpoints <file>` | the profiles, by default `endpoints.example.json` |
| `--turn <text>` or `--turn-file <file>` | the opening turn |
| `--session-dir <dir>` | where the session's files go, by default `.sessions/<skill>-<time>` in this folder |
| `--max-turns <n>` | the turn budget, by default 40 |
| `--allowed-tools <file>` | the tool allow-list the session is held to, below; with none, every tool of the table |
| `--max-tokens <n>` | the token cap, below; with none, no cap |

The profile `openai` reaches `https://api.openai.com/v1` with the key in `OPENAI_API_KEY`. The other profiles reach models through OpenRouter with the key in `OPENROUTER_API_KEY`. A profile names its `baseUrl`, `model`, `keyEnv`, and optionally `temperature`, `timeoutS`, `retry`, `params` and `provider`; copy `endpoints.example.json` and add your own.

**Your settings go to the endpoint you choose.** Where you keep your settings in CanonQ, with `mc-cre-settings-v17`, each session starts by reading them: your `MANDATE`, `ORDERS` and `SETUP` go as context to the endpoint the session's profile names, with every turn after them. Every profile reaches a service outside your machine, so pick the profile whose service you let read them. The settings hook reads them through the client, with your sign-in, as it does on Claude Code.

Two more commands read the package:

```
node bin/mc-run identity   # the package's name and version, then its FILES.lock
node bin/mc-run routes     # every tool the model is handed, with the gates that judge it
```

## The allow-list and the token cap

A caller that runs a session for someone else, such as the DevyonQ Worker, can hold it to an assignment with two
options, each read once at the start. A value that does not read starts no session and exits 2, and so does an option of
`run` outside its usage line or one written `--option=value`.

`--allowed-tools <file>` names a JSON file:

```
{ "tools": ["Agent"],
  "bash": { "programs": ["${CLAUDE_PLUGIN_ROOT}/client/mc17"], "ask": "<the ask command's line>",
            "readOnly": ["sed -n {n}p", "sed -n {n},{m}p", "wc -l"] },
  "readFolders": ["<absolute folder>"], "writeFolders": ["<absolute folder>"] }
```

A tool under `tools` runs as it runs with no allow-list: `Bash` there admits every shell line, `Write` every write
under the working folder and the session folder. So a file that names `Bash` under `tools` beside `bash` forms, or
`Write` beside `writeFolders`, does not read; nor does a file that names `Bash` under `tools` beside `readFolders` or
`writeFolders`, or `readFolders` with no reading form. Beyond the tools the file admits these four, and nothing else:

- a `Bash` line whose every command runs a listed launcher, joined by `&&`, `||` or `;`; the file names a launcher by its
  absolute path, or as `${CLAUDE_PLUGIN_ROOT}/client/mc17`, this package's own, and no other plugin-root form; the line
  names it by its absolute path or by the plugin-root form. On Windows write the path with forward slashes; a path
  written with backslashes reads only inside single quotes, since bash takes an unquoted backslash as an escape;
- a `Bash` line whose one command is a listed reading form, `sed -n` with a print script of digits alone and one file, or
  `wc -l` with no other option, each file inside a read folder; a `sed` script in any other form is refused, because `w`
  writes a file and GNU `sed` runs a command with `e`;
- the ask command in its one form: the ask line followed by `<<'DQ_ASK'`, one line of question, and `DQ_ASK`;
- a `Write` whose path stands inside a write folder.

A `Bash` line is read as one shell line: a redirection, a pipe, a command substitution, a here-document outside the ask
form, a glob, a subshell, a background job, or any variable expansion but the plugin-root form in the launcher's place is
refused. The plugin-root form unquoted is refused too where the package's folder holds a space or a glob character;
`"${CLAUDE_PLUGIN_ROOT}/client/mc17"` reads there. A program or a file operand that holds a `..` part is refused, since
the shell reads `..` after a link. A call the file does not admit is refused before any gate sees it: the model receives
the refusal as the tool's answer, `journal.jsonl` names the denial, and `transcript.jsonl` holds one line for it,
`{ "at", "spawn"?, "denial": { "tool", "reason", "toolCallId" } }`, which carries no argument of the call. `spawn` names
the child session that made the call. `tool` is the tool's name where the runner's table holds a row of it, and
`unknown-tool` for any other name; `toolCallId` holds at most 128 characters of the call's id; the reason is one of
`tool-not-allowed`, `shell-form`, `shell-program`, `read-form`, `read-folder` and `write-folder`. The line passes the
session's redactor, as every other line of the session folder does. A call the file admits
still meets every gate below, and a `Write` still lands under the working folder or the session folder alone. The model
is handed only the tools the file lets it call.

`--max-tokens <n>` halts the session once the token figures the endpoint reports, `total_tokens`, or else
`prompt_tokens` and `completion_tokens` added, reach `n` over the whole session, its child sessions included. No call of
the answer that reached the cap runs, no request is sent after it, and the run ends with exit 1 and the outcome
`halted:token-cap`. Only figures that are whole numbers of 0 or more count, and an endpoint that reports no figures is
never halted by the cap. The transport writes each request body to `requests.jsonl` before it sends it, so the last line
of `requests.jsonl`, of a session and of each child the cap stopped, can be a request that was never sent. For each such
request `responses.jsonl` holds one line, `{ "at", "spawn"?, "forRequest", "notSent": "token-cap" }`, whose `forRequest`
and `spawn` name that request line.

## What the runner checks

**Before the first turn.** `FILES.lock` lists every file of the package with its SHA-256. The session hashes each file against its line, and refuses to start, naming the file and both hashes, where one differs. It then checks the hashes the runner pins for the gate adapter, the corpus surface and `COMMANDS.json`. It holds the hashes of the hook configuration, the gates, the CanonQ tool list, the chat rules and the client's launcher, and stops at the next gated call where one changes during the session.

**Around each tool call.** The gates are the package's Python hook scripts, the ones Claude Code runs. The runner hands each the payload Claude Code would hand it, by the hook configuration `hooks/hooks.json`:

| Event | Gate | What it does |
|---|---|---|
| before a call of `Bash` or `Write` | the secret gate | refuses a call that reaches what the client keeps: its credential store, its folders, `mc17 login` and `mc17 trust` |
| before a call of `Bash` | the document gate | sends the file a harness write names to `mc17 lintdoc`, and refuses a write whose body breaks the writing rules or a CanonQ write tool |
| before a call of `Bash` or `Agent` | the branch gate | refuses a commit or merge on a locked Mission branch without the wave token |
| before a call of `Bash` or `Agent`, after it, and when a child session ends | the heavy-run hook | refuses the start of a heavy run in a wave run by hand that no decision of `mc17 converge evaluate --point heavy-run` names, and marks the ends it sees |
| after each final reply | the chat lint | reports each writing rule the reply breaks, once per session, and blocks nothing |
| once, when a top session starts | the settings hook | runs the nineteen settings entries together, each `client/mc17 settings --hook <part>` through the launcher, started from the package's root, and adds what they print to the context after the preamble, before the first call to the endpoint; a child session of the `Agent` tool runs none |

A refusal reaches the model with the gate's reason, and the session's `journal.jsonl` names the gate that judged each call. The chat lint's report is printed and journaled.

`mc17 create` and `mc17 amend` compose and lint the whole body in DevyonQ and refuse a text that fails, so the writing rules hold for a governed document in a shell outside any session too. The runner composes no write itself.

## What a session leaves behind

Everything lands in the session folder, and a session can be read back from it alone:

- `journal.jsonl`: one line per tool call, with a hash of its arguments, what it wrote, and every gate's answer, and one line per settings entry at the session's start, with its part, its exit and its time and no line of its text;
- `transcript.jsonl`: one line per message, the message whole under `message`, and under an allow-list one line per
  denied call, under `denial`;
- `requests.jsonl` and `responses.jsonl`: each request body sent and each response body received;
- `spool/`: the whole output of each harness command;
- `gate-journal.log` and `heavy-journal.log`: the gates' own journals, where a gate writes one;
- `wave-token.txt`: the token of an `mc17 wave lock` the session ran.

Set `MC17_GATE_JOURNAL` and `MC17_HEAVY_JOURNAL` to files of your own where you do not want the gates to write under `~/.mc17`.

## What runs differently from Claude Code

- **Tools.** The model is handed `Bash`, `Write`, `Agent` and the CanonQ read tools of `harness/canonq-surface.js`, each a read of the client: `get_document` is `mc17 read document`, `list_documents` is `mc17 read collection`, `search_documents` is `mc17 read search` and `list_collections` is `mc17 read collections`. Three of them, `semantic_search`, `search_by_facets` and `list_selected_documents`, answer a refusal that says why, since the client carries no read for them. The surface holds no write tool: a skill writes through an `mc17` command on the `Bash` tool.
- **The two agent skills.** `mc-adv-review-v17` and `mc-plain-v17` start a child session through the `Agent` tool. The child starts from the prompt the tool hands it, holds nothing of the author's conversation, writes its rows into the same session files under its spawn id, and may start no child of its own.
- **Waves run by hand.** The runner refuses `mc17 wave lock` over a fleet plan, so a wave plan is drafted with `mc17 wave draft --mode hand`. `mc17 wave script` writes a Claude Code `Workflow` script and is refused, as `COMMANDS.json` states. `mc17 lint` reads the fleet's lint, which this package does not carry, and refuses. With `mc17 machinery` the client sends the hash of `mc-run`'s runner block, read from `harness/orchestration-harness.js` of this package, and DevyonQ compares it with the hash on record.
- **`mc17 converge`** runs through the client, as on every host. At a decision point the client makes the one model call itself, with the key it reads from its own key file, so the key never reaches the session, its journal or the endpoint of its profile.
- **One turn from a person per session.** Where a skill stops to ask a person, the session ends with the question, and the answer is the opening turn of the next session.

## Where to read more

The skills and the method are the same on every host. The guide to them, `GUIDE.html`, ships in the Claude Code package and stands in the repository at `packages/claude-code/GUIDE.html`; this package does not carry it.
