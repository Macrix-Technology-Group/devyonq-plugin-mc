/* mc-run: the runner of Mission Control on an OpenAI-compatible chat-completions endpoint.
 * The session loop, dispatch table, gate adapter seam, journal writer and message store live inside
 * the sanctioned-block fence below. The runner loads no module of the harness: every harness command
 * runs through the plugin's launcher client/mc17, as the skills run it, and the engine in DevyonQ
 * answers it. The client of this package computes the
 * hash of the block below with the two exports at the end of this file and sends it as the fact
 * runnerBlockHash with every `mc17 machinery`, so the machinery figures of a Mission run through mc-run
 * cover all of it. Requiring this file starts nothing. */
'use strict'

// [SANCTIONED-BLOCK BEGIN v1]

const HARNESS_VERSION = 'v1'

/* The block body pins the sha256 of every enforcement sibling, so the machinery figure
 * transitively covers the enforcement path. A change to a sibling changes its pin in the same
 * commit, and so moves the machinery figure. */
const SIBLING_PINS = {
  'harness/gate-adapter.js': '848eb5976b95d92e8163e6d5bb2f3f3ac8e4e317865badf6d60a5e46dc971f7e',
  'harness/canonq-surface.js': '4317c8e4eb99fa4753e6af3dac2d66bbb72061fda0042b83d9abfd59faacbce7',
  // The dropped list the Bash route refuses by, so an edit before a session refuses it.
  'COMMANDS.json': 'd0a6331ef3aae072454f7d603b980476464b1a810496fc57438082b90384db05'
}

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { spawnSync } = require('node:child_process')

const PKG_ROOT = path.resolve(__dirname, '..')

function sha256Of (text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex')
}
function sha256File (file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

/* The package's FILES.lock: one line `sha256 mode path` per other file of the package, which the build
 * writes. Answers [{ path, sha256 }] in the order of the file; a line of another shape stops the read,
 * naming the line, so a lock that cannot be read starts no session. */
const LOCK = 'FILES.lock'
function lockEntries (root) {
  const file = path.join(path.resolve(root), LOCK)
  let text
  try { text = fs.readFileSync(file, 'utf8') } catch (e) { throw new Error(LOCK + ' could not be read at ' + file + ' (' + (e.code || e.message) + '), so the package cannot be checked and the session does not start') }
  const out = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] === '' && i === lines.length - 1) continue
    const m = /^([0-9a-f]{64}) (100644|100755) (\S(?:.*\S)?)$/.exec(lines[i])
    if (!m) throw new Error(LOCK + ' line ' + (i + 1) + ' is not `sha256 mode path`: ' + JSON.stringify(lines[i].slice(0, 120)) + ', so the package cannot be checked and the session does not start')
    out.push({ path: m[3], sha256: m[1] })
  }
  return out
}

/* Session start: every file FILES.lock lists is hashed against its line, once per package root in a
 * process tree, and then the sibling pins are checked against the files beside us. A file that differs
 * from its line, or a sibling that differs from its pin, stops the session, naming the file and both
 * hashes. */
const VERIFIED = Symbol.for('mc-run.files-lock.verified')
function verifyStartup (root) {
  const abs = path.resolve(root)
  const memo = globalThis[VERIFIED] || (globalThis[VERIFIED] = new Map())
  let checked = memo.get(abs)
  if (checked === undefined) {
    const entries = lockEntries(abs)
    for (const f of entries) {
      let actual = 'ABSENT'
      try { actual = sha256File(path.join(abs, f.path)) } catch (_) { /* named below */ }
      if (actual !== f.sha256) {
        throw new Error('the package file ' + f.path + ' differs from its line in ' + LOCK + ' - ' + LOCK + ' sha256:' + f.sha256 + ', found ' + (actual === 'ABSENT' ? 'no file' : 'sha256:' + actual) + '; the session does not start')
      }
    }
    checked = entries.length
    memo.set(abs, checked)
  }
  for (const rel of Object.keys(SIBLING_PINS)) {
    let actual = 'ABSENT'
    try { actual = sha256File(path.join(abs, rel)) } catch (_) { /* named below */ }
    if (actual !== SIBLING_PINS[rel]) {
      throw new Error('enforcement sibling moved: ' + rel + ' - pinned sha256:' + SIBLING_PINS[rel] + ', found ' + (actual === 'ABSENT' ? 'no file' : 'sha256:' + actual) + '; the session does not start')
    }
  }
  return { files: checked, siblings: Object.keys(SIBLING_PINS).length }
}

/* The Python interpreter, resolved once at session start and journaled. */
function resolvePython () {
  for (const cand of [['py', ['-3', '--version']], ['python3', ['--version']], ['python', ['--version']]]) {
    const r = spawnSync(cand[0], cand[1], { encoding: 'utf8' })
    if (!r.error && r.status === 0) return cand[0] === 'py' ? 'py -3' : cand[0]
  }
  return null
}

/* The shell the Bash route starts, picked once per session.
 * On Windows the name bash can find the WSL launcher in the system folder, whose Linux has no node, so
 * every harness call fails while the session looks healthy. The runner takes the bash.exe of the Git for
 * Windows the bash.exe of the Git for Windows that the git on PATH names by its exec-path, then the two
 * machine-wide install folders, and never a shell under a drive's Windows folder, read through its real
 * path; elsewhere it takes bash. A shell that does not find node and cat is not taken. No variable names
 * the shell, because a variable could name one that runs another command than the reader judged. */
const GIT_BASH_FOLDERS = ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe']
function bashCandidates () {
  if (process.platform !== 'win32') return ['bash']
  const out = []
  const g = spawnSync('git', ['--exec-path'], { encoding: 'utf8', timeout: 30000 })
  const exec = !g.error && g.status === 0 ? String(g.stdout || '').trim() : ''
  // The install root is what stands before <mingw64|mingw32|clangarm64|usr>/<libexec|lib>/git-core at the end.
  const m = /^(.+)[\\/](?:mingw64|mingw32|clangarm64|usr)[\\/](?:libexec|lib)[\\/]git-core[\\/]?$/i.exec(exec)
  if (m) out.push(path.join(m[1], 'bin', 'bash.exe'), path.join(m[1], 'usr', 'bin', 'bash.exe'))
  for (const c of GIT_BASH_FOLDERS) out.push(c)
  return out.filter(function (c, i) { return out.indexOf(c) === i })
}
// A shell in the Windows folder, read through its real path, so a device prefix, a UNC spelling or a
// junction cannot dress the WSL launcher as another file.
function inWindowsFolder (c) {
  let real = c
  try { real = fs.realpathSync.native(c) } catch (e) { /* absent, named by the caller */ }
  const plain = String(real).replace(/^\\\\[?.]\\(UNC\\)?/i, '')
  return /^\\\\|^\/\//.test(plain) || /^[a-z]:[\\/]windows([\\/]|$)/i.test(path.resolve(plain)) || /globalroot|systemroot/i.test(plain)
}
function resolveBash (candidates) {
  const list = candidates || bashCandidates()
  const tried = []
  for (const c of list) {
    if (process.platform === 'win32') {
      if (typeof c !== 'string' || !path.isAbsolute(c) || /^\\\\/.test(c) || inWindowsFolder(c)) { tried.push(c + ' (refused: a bare name, a UNC or device path, or a shell in the Windows folder)'); continue }
      if (!fs.existsSync(c)) { tried.push(c + ' (absent)'); continue }
    }
    const r = spawnSync(c, ['--noprofile', '--norc', '-c', 'command -v node >/dev/null 2>&1 && command -v cat >/dev/null 2>&1 && echo bash-finds-node'], { encoding: 'utf8', timeout: 30000 })
    if (!r.error && r.status === 0 && /bash-finds-node/.test(String(r.stdout || ''))) return { path: c, tried: tried }
    tried.push(c + ' (' + (r.error ? r.error.message : 'it does not find node, exit ' + r.status) + ')')
  }
  return { path: null, tried: tried }
}
// A dispatcher built outside runSession picks its shell the same way, once per process.
let defaultBashPick
function defaultBash () {
  if (defaultBashPick === undefined) defaultBashPick = resolveBash()
  if (!defaultBashPick.path) throw new Error('no shell that finds node was found (' + defaultBashPick.tried.join('; ') + ')')
  return defaultBashPick.path
}

/* The session preamble carries exactly three notes. Note One names the session folder, where a skill's
 * record and edits files go, and the harness at the root, and says how a skill runs another skill; the
 * folders are known only when a session starts, so a function composes the text and no placeholder is
 * filled. The skill text is never edited. */
function preambleFor (sessionDir, root, python) {
  const fwd = function (x) { return x.split(String.fromCharCode(92)).join('/') }
  return [
    'mc-run session preamble (fixed).',
    'One: where a skill says to write a record or an edits file first, write it under the session folder, `' + fwd(path.resolve(sessionDir)) + '`. '
      // The launcher a skill names, and how a skill runs another skill here.
      + 'The command a skill calls `mc17` is the launcher `client/mc17` two levels above its skill folder, `' + fwd(path.join(path.resolve(root || PKG_ROOT), 'client', 'mc17')) + '`: run it from the Bash tool by that path, and every shell has CLAUDE_PLUGIN_ROOT set to `' + fwd(path.resolve(root || PKG_ROOT)) + '`. '
      + 'Where a skill says to run another skill, call the Agent tool with that skill\'s name as skill and what it needs as prompt. '
      // The file a skill says to write, written as data.
      + 'Where a skill says to write a file, such as an answer set, a record or an edits file, call the Write tool with its path and its whole content; it writes under the working folder and the session folder only, never inside this package, and a shell command is not the way to write one. '
      // Waves run by hand on this runner.
      + 'This runner runs every wave by hand: pass `--mode hand` to `mc17 wave draft`; it refuses `mc17 wave lock` over a fleet plan. '
      // The duties mc-plain-v17 gives the skill that calls it, which this session does not read.
      + 'Before you call the Agent tool with mc-plain-v17, write the Change Log row of the write into the draft and delete each line `mc17 lintdoc -f` names under history-prose; for a second pass, hand the child the earlier proof and the plan\'s id. '
      // One turn from a person per session.
      + 'This runner takes one turn from a person per session: where a skill stops to ask a person, end the session with the question as your last message, and the answer comes as the opening turn of the next session.',
    'Two: the Python interpreter is resolved once at session start, in the order py -3, python3, python, and journaled; where a gate refusal prints a recovery command naming python3, run it through the resolved interpreter.'
      // The interpreter this session picked, by name.
      + (python ? ' This session\'s interpreter is `' + python + '`; where a skill runs python3, run it through `' + python + '`.' : ''),
    'Three: the fixture of record lives in the Mission collection of the corpus the Manifest names, each fixture held by asset id and content hash; a local copy is a convenience and never the record.'
  ].join('\n')
}

/* A child that runs mc-plain-v17 is the separate context that
 * skill asks for, and a child may spawn no child of its own, so its opening turn says so, after the
 * prompt the parent wrote. */
/* The child a session of mc-adv-review-v17 spawns runs that
 * skill too, and is the independent agent of its Step 3; its opening turn says so, after the prompt the
 * parent wrote, and the dispatcher refuses its corpus writes. */
const REVIEW_CHILD_NOTE = 'You are the independent agent that Step 3 of mc-adv-review-v17 spawns, and you wrote none of the targets. Skip every other step of that skill: the session that spawned you publishes the REVIEW or VERIFICATION asset and appends its record. This runner refuses every shell text that names the harness with create, append, amend, rework, dispatch, publish or converge, with ledger --declare, or with readings in a write form, and the Agent tool. Read what the prompt hands you and follow its brief. End with your whole return as your last message. In review mode: your verdict in your own words, then a numbered work order, each item with its id, a severity (critical, high, medium or low), an owner (an authority\'s word where only a ruling closes it, the pen where an edit does) and its evidence by file and line or section. In verify mode: each command the brief names, with its output tail and your verdict; name as unrun any command you could not run, one this runner refused among them, and invent no figure.'
const REVIEWER_BARRED = ['create', 'append', 'amend', 'rework', 'dispatch', 'publish', 'converge']
// A wave token a command passes is never written to the journal.
// The flag takes its value after = or after any run of blanks, and a token this session saved is scrubbed
// wherever it stands.
function scrubWaveToken (text, saved) {
  let out = String(text).replace(/(MC17_WAVE_TOKEN=["']?|--token(?:=|\s+)["']?)[0-9a-f]{64}/gi, '$1<token>')
  for (const t of saved || []) out = out.split(t).join('<token>')
  return out
}

const PLAIN_CHILD_NOTE = 'You are the agent that Step 2 of mc-plain-v17 spawns, and you wrote none of the draft. Do not call the Agent tool: this runner refuses a spawn from a child session. Do the task of Step 2 yourself, under its brief, and write the rewrite to a file. The session that spawned you wrote the Change Log row of the write; before the check, delete from the draft and from your rewrite each history sentence your own list names. Then run the mc17 plain of Step 3 on the draft and your rewrite, adding --prior and --plan where the prompt names them; treat a CHANGED line as you treat exit 1, and on either make the one retry of Step 4 yourself. Finish with Step 5: the path of the rewrite, the path of the proof, and your list of the words you looked up, the words you doubted, and the decisions given without a why.'

/*  One SKILL.md of the package, byte-verbatim after the startup hash check.
 *
 *  THE NAME IS CONFINED TO ONE SEGMENT, because the Agent route passes the MODEL's own `skill`
 *  argument here. Unconfined, `path.join` walks out of the package, and a name such as
 *  '../../skills/mission-control/skills/mc-apr-arch' reads a skill the startup check never hashed,
 *  so a model could make a child session's whole system prompt any SKILL.md on the box. A skill
 *  name is a directory name. */
function loadSkill (root, name) {
  const one = String(name || '')
  if (!/^[a-z0-9][a-z0-9-]*$/.test(one)) {
    throw new Error('skill name refused: ' + JSON.stringify(one) + ' is not a single lower-case directory name, and a skill is loaded from the package\'s own skills alone')
  }
  const dir = path.join(root, 'skills')
  const p = path.join(dir, one, 'SKILL.md')
  if (path.resolve(p).indexOf(path.resolve(dir) + path.sep) !== 0) {
    throw new Error('skill name refused: ' + JSON.stringify(one) + ' resolves outside ' + dir)
  }
  return fs.readFileSync(p, 'utf8')
}

/* The writer-side redactor: no value equal to a secret reaches a journal line, a spool file or a tool result.
 * The secret VALUES are read once from the named variables and held here alone; the redactor
 * never learns a name it was not given and never writes one down. A short value is ignored, so a
 * variable holding "1" cannot blank every digit in the journal. */
function makeRedactor (names) {
  const secrets = []
  for (const n of (names || ['OPENROUTER_API_KEY'])) {
    const v = process.env[n]
    if (typeof v === 'string' && v.length >= 12) secrets.push({ name: n, value: v })
  }
  const redact = function (text) {
    let s = String(text)
    for (const sec of secrets) s = s.split(sec.value).join('[redacted:' + sec.name + ']')
    return s
  }
  // A structure is redacted by its serialization, so a secret nested at any depth is caught.
  redact.deep = function (value) {
    if (value === undefined) return value
    try { return JSON.parse(redact(JSON.stringify(value))) } catch (e) { return value }
  }
  redact.count = secrets.length
  return redact
}

/* The run journal, one line per tool call, written by the dispatcher BEFORE the result
 * returns. Harness subprocesses are flagged by argv path match on the package's mc17.js and
 * wlint.py; their full stdout is spooled content-addressed and uncapped. Every write passes the
 * redactor first, so the spool's content address is the address of the redacted bytes. Which
 * output is spooled is harnessCommand's answer, read by the Bash route. */
function makeJournal (sessionDir, redact, spawnId) {
  fs.mkdirSync(path.join(sessionDir, 'spool'), { recursive: true })
  const file = path.join(sessionDir, 'journal.jsonl')
  const clean = redact || function (t) { return String(t) }
  /*  The line number the contract declares. It is SEEDED FROM THE FILE and never from zero, because
   *  a child session journals into the PARENT's file: a per-object counter would restart at one and
   *  two lines in one file would answer to the same n. */
  /*  The counter is re-seeded whenever the FILE has grown since this writer last saw it, and not
   *  only at construction: a child seeds from the file and writes its lines, and the parent's
   *  in-memory counter is then stale, so the parent's next line would repeat a number the child
   *  used, and the join of a figure to its producing act reads that number. A statSync per line is
   *  the price, and the full re-count happens only where somebody else appended. */
  function countLines () {
    try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).length } catch (e) { return 0 }
  }
  function sizeNow () {
    try { return fs.statSync(file).size } catch (e) { return -1 }
  }
  let n = countLines()
  let seenSize = sizeNow()
  function spool (content) {
    const text = clean(String(content))
    const h = sha256Of(text)
    fs.writeFileSync(path.join(sessionDir, 'spool', h + '.txt'), text)
    return h
  }
  function line (entry) {
    /* A child session journals into the PARENT's journal under a spawn id, so
     * child-produced figures join through one journal and a reader can still tell whose line is
     * whose. The parent's own lines carry no spawn field at all, which is what makes the child's
     * visible without a second file to join. */
    const size = sizeNow()
    if (size !== seenSize) n = countLines()
    n += 1
    const e = Object.assign({ n: n, ts: new Date().toISOString() }, spawnId ? { spawn: spawnId } : {}, entry)
    fs.appendFileSync(file, clean(JSON.stringify(e)) + '\n')
    seenSize = sizeNow()
    return e
  }
  return { file, line, spool }
}

/*  The two derived halves of the contract's `harness` object. A line that names its spool by path and
 *  its figures by value lets the join resolve one figure to one producing act; without them it can only search every
 *  spool in the session and take the first text that matches.
 *
 *  Figures are READ from the harness output, so nothing here is asserted: a sha256 and a `record N`
 *  are the two shapes the contract's own example names. The text reaching these is the raw
 *  subprocess output and the journal writer redacts the composed line, so a secret standing in a
 *  figure position never reaches the file. */
function harnessFiguresIn (text) {
  const out = []
  const s = String(text || '')
  const found = (s.match(/sha256:[0-9a-f]{64}/g) || []).concat(s.match(/record\s+\d+/g) || [])
  for (const f of found) if (out.indexOf(f) < 0) out.push(f)
  return out
}

/*  The one reader of a shell command text. Every decision about a Bash call reads what this
 *  returns, so two readers of one text cannot disagree. It reads the text as
 *  bash would split it: simple commands at ; && || | & and line breaks outside quotes; words with single
 *  quotes, double quotes (a backslash escaping $ ` " \ and a line break only) and a bare backslash;
 *  leading NAME=value words skipped; and the string after `bash -c` or `sh -c` read the same way, one
 *  level deep. It runs nothing and expands nothing.
 *
 *  It returns { invocations, harness, appends, writes, runsVersion, runsIdentity, opaque, mixed, others },
 *  the one statement of the shape (GATES reads it from here); others counts the simple commands that are
 *  no harness invocation. Each invocation is { program, command, target,
 *  flags: { record, stage, edits, dry }, paths }, program one of mc17, wlint and mc-run; paths holds one
 *  { flag, value, unreadable } per --record, --stage, --edits, --body or --evidence value in text order, unreadable where the
 *  word holds an expansion this reader does not perform; --record=<v> and its kin are read like
 *  --record <v>. opaque says the text names a harness program
 *  where no invocation was read: inside $( ) or backquotes, behind eval or a variable used as the
 *  program, after an unbalanced quote, inside a longer word that is no path of its own, such as the
 *  code string of `node -e`, or where a harness path and a write command stand in a command whose
 *  program this reader could not resolve. mixed says the text runs another simple command beside a harness
 *  invocation. What it cannot see, a script the model wrote that runs the harness under another name,
 *  stays a residual risk. */
// The launcher client/mc17 (client/mc17.cmd) is the harness program a skill runs; the older spellings stay read, so a
// text that names one is judged as it was.
const HARNESS_NAME = /mc17\.js|mc17\.cmd|wlint\.py|mc-run|harness[\\/]mc17(?![\w.])|client[\\/]mc17(?![\w.])/i
const PATH_FLAGS = ['record', 'stage', 'edits', 'body', 'evidence', 'stage-run', 'runner-return', 'answers', 'pass']
// The flags whose value is a list in mc17's own reader.
const LIST_FLAGS = ['stage', 'stage-run', 'evidence']
/*  Whether one mc17 invocation writes to the corpus, and
 *  the long wait: an append that is no --draft, a create or an amend under --ledger, and a stage. */
function invocationWrites (inv) {
  if (inv.program !== 'mc17') return false
  const o = inv.opts || {}
  if (inv.command === 'append') return !o.draft
  if (inv.command === 'amend' || inv.command === 'rework') return true
  if (inv.command === 'readings') return !!(o.row || o.reconcile || o.rework) && !o.dry
  if (inv.command === 'create') return !!o.ledger && o.ledger !== true
  return false
}
function invocationWaitsLong (inv) {
  if (inv.program !== 'mc17') return false
  const o = inv.opts || {}
  if (inv.command === 'append') return !o.draft
  if (inv.command === 'create' || inv.command === 'amend') return !!o.ledger && o.ledger !== true
  return inv.command === 'stage'
}
// The commands the runner refuses by name, each with the reason it gives. None stands: mc17 converge runs through the
// client like every other command, and the client makes the model call of a decision point itself, with the key it reads
// from its key file at each call, so no key reaches this session.
const BY_NAME = {}

function shellWords (text) {
  // One pass over the text: a list of simple commands, each a list of words { value, raw, unreadable, subst }.
  const commands = []
  let words = []
  let w = null
  let quote = null
  let unbalanced = false
  const bodies = [] // here-document bodies, kept as text
  let pending = [] // here-documents whose body starts at the next line break
  let awaitDelim = null
  const s = String(text)
  const start = function () { if (!w) w = { value: '', raw: '', unreadable: false, subst: false } }
  const endWord = function () {
    if (!w) return
    // A brace form outside quotes expands at run time into words no reading of the text sees.
    if (/\{[^{}]*(,|\.\.)[^{}]*\}/.test(w.raw.replace(/'[^']*'|"[^"]*"/g, ''))) w.unreadable = true
    words.push(w)
    if (awaitDelim) { pending.push({ delim: w.value, strip: awaitDelim.strip }); awaitDelim = null }
    w = null
  }
  const endCommand = function () { endWord(); if (words.length) commands.push(words); words = [] }
  // A command substitution is read whole, parentheses counted, and kept as raw text of the word.
  const readSubst = function (i) {
    let depth = 0
    let j = i
    for (; j < s.length; j++) {
      if (s[j] === '(') depth++
      else if (s[j] === ')') { depth--; if (depth === 0) return j }
    }
    unbalanced = true
    return s.length - 1
  }
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quote === "'") {
      if (c === "'") quote = null
      else { w.value += c }
      w.raw += c
      continue
    }
    if (quote === '"') {
      if (c === '"') { quote = null; w.raw += c; continue }
      if (c === '\\' && i + 1 < s.length && '$`"\\\n'.indexOf(s[i + 1]) >= 0) {
        if (s[i + 1] !== '\n') w.value += s[i + 1]
        w.raw += c + s[i + 1]
        i++
        continue
      }
      if (c === '$' && s[i + 1] === '(') { const j = readSubst(i + 1); w.raw += s.slice(i, j + 1); w.subst = true; w.unreadable = true; i = j; continue }
      if (c === '`') { const j = s.indexOf('`', i + 1); const e = j < 0 ? s.length - 1 : j; if (j < 0) unbalanced = true; w.raw += s.slice(i, e + 1); w.subst = true; w.unreadable = true; i = e; continue }
      if (c === '$') w.unreadable = true
      w.value += c
      w.raw += c
      continue
    }
    // Outside quotes.
    if (c === '\\') {
      if (s[i + 1] === '\n') { i++; continue }
      start(); if (i + 1 < s.length) { w.value += s[i + 1]; w.raw += c + s[i + 1]; i++ } continue
    }
    if (c === "'" || c === '"') { start(); quote = c; w.raw += c; continue }
    if (c === '#' && !w) { while (i + 1 < s.length && s[i + 1] !== '\n') i++; continue }
    if (c === '\n') endWord() // the delimiter word ends here, so its body is known to start
    if (c === '\n' && pending.length) {
      endCommand()
      let j = i + 1
      for (const h of pending) {
        const from = j
        for (;;) {
          const e = s.indexOf('\n', j)
          const lineEnd = e < 0 ? s.length : e
          const line = s.slice(j, lineEnd).replace(/\r$/, '')
          if ((h.strip ? line.replace(/^\t+/, '') : line) === h.delim) { bodies.push(s.slice(from, j)); j = lineEnd + 1; break }
          if (e < 0) { bodies.push(s.slice(from)); j = s.length; unbalanced = true; break }
          j = e + 1
        }
      }
      pending = []
      i = j - 1
      continue
    }
    if (c === '\n' || c === ';') { endCommand(); continue }
    if (c === '<' && s[i + 1] === '<' && s[i + 2] !== '<') {
      endWord()
      const strip = s[i + 2] === '-'
      start(); w.value = w.raw = strip ? '<<-' : '<<'; endWord()
      awaitDelim = { strip: strip }
      i += strip ? 2 : 1
      continue
    }
    if (c === '&') {
      if (w && /[<>]$/.test(w.raw)) { w.value += c; w.raw += c; continue }
      if (s[i + 1] === '>') { start(); w.value += c; w.raw += c; continue }
      if (s[i + 1] === '&') i++
      endCommand()
      continue
    }
    if (c === '|') { if (s[i + 1] === '|' || s[i + 1] === '&') i++; endCommand(); continue }
    if (c === '(' || c === ')') { endCommand(); continue }
    if (c === ' ' || c === '\t' || c === '\r') { endWord(); continue }
    start()
    if (c === '$' && s[i + 1] === '(') { const j = readSubst(i + 1); w.raw += s.slice(i, j + 1); w.subst = true; w.unreadable = true; i = j; continue }
    if (c === '`') { const j = s.indexOf('`', i + 1); const e = j < 0 ? s.length - 1 : j; if (j < 0) unbalanced = true; w.raw += s.slice(i, e + 1); w.subst = true; w.unreadable = true; i = e; continue }
    if (c === '$' || c === '*' || c === '?' || c === '[' || (c === '~' && w.raw === '')) w.unreadable = true
    w.value += c
    w.raw += c
  }
  if (quote) unbalanced = true
  endCommand()
  if (pending.length) unbalanced = true
  return { commands, unbalanced, bodies }
}

function lastSegment (word) { const parts = String(word).split(/[\\/]/); return parts[parts.length - 1] }

/*  The words that run the command after them: a wrapper (env, command, exec, time, nohup, sudo, nice,
 *  stdbuf, timeout, xargs), a shell reserved word ({, !, if, while and kin), and a redirection; each is
 *  stepped over to the program it runs, with the options of a wrapper and the value an option takes.
 *  Node and Python options that take a separate value are stepped over to the script, so a harness
 *  command behind one of them is read as the harness command it is. */
const RESERVED = ['{', '}', '!', 'if', 'then', 'else', 'elif', 'fi', 'do', 'done', 'while', 'until', 'for', 'in', 'case', 'esac']
const WRAPPERS = {
  env: ['-u', '--unset', '-C', '--chdir', '-S', '--split-string'],
  command: [],
  exec: ['-a'],
  time: ['-f', '--format', '-o', '--output'],
  nohup: [],
  sudo: ['-u', '--user', '-g', '--group', '-h', '--host', '-p', '--prompt', '-C', '--close-from', '-D', '--chdir', '-r', '--role', '-t', '--type', '-T', '--command-timeout', '-U', '--other-user'],
  nice: ['-n', '--adjustment'],
  stdbuf: ['-i', '-o', '-e', '--input', '--output', '--error'],
  timeout: ['-k', '--kill-after', '-s', '--signal'],
  xargs: ['-a', '--arg-file', '-d', '--delimiter', '-E', '-e', '-I', '-i', '-L', '-l', '-n', '--max-args', '-P', '--max-procs', '-s', '--max-chars']
}
const NODE_VALUE_OPTIONS = ['-e', '--eval', '-p', '--print', '-r', '--require', '--import', '--loader', '--experimental-loader', '-C', '--conditions', '--input-type', '--env-file', '--title', '--inspect-port', '--secure-heap', '--stack-size', '--max-old-space-size']
const PYTHON_VALUE_OPTIONS = ['-c', '-m', '-W', '-X', '--check-hash-based-pycs']
const HARNESS_SEGMENTS = ['mc17.js', 'mc17', 'mc17.cmd', 'wlint.py', 'mc-run']

/* The index of the word that runs the command, past NAME=value words, redirections, reserved words and
 * wrappers with their options; -1 where none stands. */
function programIndex (words) {
  let k = 0
  for (;;) {
    if (k >= words.length) return -1
    const v = words[k].value
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[k].raw)) { k++; continue }
    if (/^\d*(>>?|<<?<?|&>>?|>&|<&|>\|)$/.test(words[k].raw)) { k += 2; continue } // an operator alone: its target follows
    if (/^\d*(>>?|<<?<?|&>>?|>&|<&|>\|)/.test(words[k].raw)) { k++; continue } // an operator joined to its target
    if (RESERVED.indexOf(v) >= 0) { k++; continue }
    const name = lastSegment(v).toLowerCase().replace(/\.exe$/, '')
    const wrap = WRAPPERS[name]
    if (wrap) {
      k++
      let durationTaken = name !== 'timeout'
      while (k < words.length) {
        const w = words[k].value
        if (w === '--') { k++; break }
        if (/^-/.test(w)) { k += wrap.indexOf(w) >= 0 ? 2 : 1; continue }
        if (name === 'env' && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) { k++; continue }
        if (!durationTaken) { durationTaken = true; k++; continue }
        break
      }
      continue
    }
    return k
  }
}

/* The index of the script after an interpreter, past its options and the values they take. */
function scriptIndex (words, at, valueOptions) {
  for (let k = at + 1; k < words.length; k++) {
    const w = words[k].value
    if (w === '--') return k + 1 < words.length ? k + 1 : -1
    if (/^-/.test(w)) { if (valueOptions.indexOf(w) >= 0) k++; continue }
    return k
  }
  return -1
}

/* ${CLAUDE_PLUGIN_ROOT} and $CLAUDE_PLUGIN_ROOT, written as the root the Bash route sets that variable to,
 * so a skill's path in Claude Code's words reads as the path the shell runs. The text is
 * expanded only where bash would expand every one of them the same way: a text that holds a single quote,
 * a backslash, a backquote, a comment mark, a here-document or a $'...' string is left as written, and
 * reads opaque, because there a quote or an escape can keep bash from expanding a name the reader would
 * expand (an apostrophe inside double quotes, and \$, each would make the reader judge
 * another file than mc17 read). A root that holds a space or a shell character is left unexpanded too. */
function expandRoot (text, root) {
  const r = String(root || '').split(String.fromCharCode(92)).join('/')
  if (!r || /[\s'"$`\\*?[\]{}()<>|&;!#~]/.test(r)) return text
  if (/['`#\\]|<<|\$'/.test(text)) return text
  return text.replace(/(?<!\$)\$(\{CLAUDE_PLUGIN_ROOT\}|CLAUDE_PLUGIN_ROOT(?![A-Za-z0-9_]))/g, function () { return r })
}

function harnessCommand (commandText, hopts) {
  const raw = String(commandText == null ? '' : commandText)
  const text = hopts && hopts.root ? expandRoot(raw, hopts.root) : raw
  const droppedList = (hopts && hopts.dropped) || []
  // rootLeft: the plugin-root variable stands in the text as written, because expandRoot left it.
  // writeVerbs: the corpus-write words a text that names a harness program carries, read or not.
  const out = { invocations: [], harness: false, appends: false, longWait: false, byName: [], writes: [], runsVersion: false, runsIdentity: false, opaque: false, mixed: false, others: 0, dropped: [], rootLeft: /\$\{?CLAUDE_PLUGIN_ROOT/i.test(text), writeVerbs: 0, indirect: false }
  // A carriage return or another control character is read one way here and another way by each host's
  // bash (Git Bash drops a carriage return, Linux bash keeps it inside a word), so a text that holds one
  // and names a harness program is one this reader cannot judge.
  if (/[\x00-\x08\x0b-\x1f\x7f]/.test(raw) && HARNESS_NAME.test(raw.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ''))) out.opaque = true
  let simple = 0
  const bodies = []
  const topWords = []
  // The program word of each command, the last segment, lower case, no .exe.
  const progWords = []
  const read = function (t, depth) {
    const parsed = shellWords(t)
    for (const b of parsed.bodies) bodies.push(b)
    // The words bash would run, comments and here-document bodies left out, are what the closing rule counts.
    if (depth === 0) for (const c of parsed.commands) for (const w of c) topWords.push(w.value)
    if (parsed.unbalanced && HARNESS_NAME.test(t)) out.opaque = true
    for (const cmd of parsed.commands) {
      if (cmd.every(function (w) { return RESERVED.indexOf(w.value) >= 0 })) continue
      // A word that names a harness program inside a substitution, or inside a longer word that is no
      // path of its own, hides an invocation this reader cannot read.
      for (const w of cmd) {
        if (!HARNESS_NAME.test(w.raw)) continue
        if (w.subst || /[()'";=`{}+,]/.test(w.value)) out.opaque = true
      }
      const pk = programIndex(cmd)
      if (pk < 0) {
        // An assignment-only command still runs (it can set what a later command reads), so it counts.
        if (cmd.some(function (w) { return /^[A-Za-z_][A-Za-z0-9_]*=/.test(w.raw) })) { simple += 1; out.others += 1 }
        continue
      }
      const words = cmd.slice(pk)
      const first = words[0]
      const firstSeg = lastSegment(first.value)
      if (/^(bash|sh|zsh|dash|ksh|mksh|busybox)(\.exe)?$/i.test(firstSeg)) {
        const ci = words.findIndex(function (x, idx) { return idx > 0 && /^-[A-Za-z]*c[A-Za-z]*$/.test(x.value) })
        if (ci > 0 && words[ci + 1]) {
          // A prefix or a wrapper in front of the inner shell runs first (BASH_ENV is sourced before the
          // string), so a harness invocation inside it is one this reader cannot judge alone.
          if (pk > 0 && HARNESS_NAME.test(words[ci + 1].value)) out.opaque = true
          if (depth === 0) { read(words[ci + 1].value, 1); continue }
          if (HARNESS_NAME.test(words[ci + 1].value)) out.opaque = true
        }
      }
      simple += 1
      // A command that builds the program it runs, read at its program word alone,
      // so an argument such as `.`, `bash` or `*.js` in a grep, a find or an ls builds nothing.
      const prog = firstSeg.toLowerCase().replace(/\.exe$/, '')
      progWords.push(prog)
      if (first.value === 'eval' || first.value === 'source' || first.value === '.' || /^\$/.test(first.raw) || first.subst) out.indirect = true
      // A shell given no script and no -c reads its commands from its input.
      if (/^(bash|sh|zsh|dash|ksh|mksh|busybox)$/.test(prog) && !words.slice(1).some(function (x) { return !/^-/.test(x.value) || /^-[A-Za-z]*c[A-Za-z]*$/.test(x.value) })) out.indirect = true
      if (first.value === 'eval' || /^\$/.test(first.raw) || first.subst) {
        if (words.some(function (x) { return HARNESS_NAME.test(x.raw) })) out.opaque = true
        out.others += 1
        continue
      }
      // The program's place: the script after node or python, else the first word itself.
      let pi = 0
      if (/^node(\.exe)?$/i.test(firstSeg)) pi = scriptIndex(words, 0, NODE_VALUE_OPTIONS)
      else if (/^(python3?|py)(\.exe)?$/i.test(firstSeg)) pi = scriptIndex(words, 0, PYTHON_VALUE_OPTIONS)
      const seg = pi < 0 ? null : lastSegment(words[pi].value).toLowerCase()
      // Node or python with no script runs code from an option or from its input,
      // and a script word holding a glob or a brace names a program the shell picks.
      if (/^(node|python3?|py)(\.exe)?$/i.test(firstSeg)) {
        if (pi < 0 && !words.slice(1).every(function (x) { return /^(-v|--version|-V|-h|--help|-3|-3\.\d+)$/.test(x.value) })) out.indirect = true
        if (pi >= 0 && /[*?[\]{}]/.test(words[pi].value)) out.indirect = true
      }
      const program = seg === 'mc17.js' || seg === 'mc17' || seg === 'mc17.cmd' ? 'mc17' : seg === 'wlint.py' ? 'wlint' : seg === 'mc-run' ? 'mc-run' : null
      // xargs adds arguments from its input, which no reading of the text can see.
      if (program && cmd.slice(0, pk).some(function (w) { return lastSegment(w.value).toLowerCase().replace(/\.exe$/, '') === 'xargs' })) out.opaque = true
      // The copy leaves orchestration-lint.js out: it reads a Workflow fleet script.
      if (seg === 'orchestration-lint.js' || seg === 'orchestration-lint') out.dropped.push('orchestration-lint.js')
      if (!program) {
        out.others += 1
        // A harness path standing in a command this reader could not resolve, with a write command
        // after it, is an invocation it cannot read: the safe answer is opaque.
        const hp = words.findIndex(function (x) { return HARNESS_SEGMENTS.indexOf(lastSegment(x.value).toLowerCase()) >= 0 })
        if (hp >= 0 && words.slice(hp + 1).some(function (x) { return x.value === 'append' || x.value === 'amend' })) out.opaque = true
        // A program word this reader cannot expand (a variable, a glob) with a write command after it is the same.
        const pw = words[pi < 0 ? 0 : pi]
        if (pw.unreadable && words.some(function (x) { return x.value === 'append' || x.value === 'amend' })) out.opaque = true
        continue
      }
      // An interpreter option before the script, a preload or a code string among them, or a NODE_ or
      // PYTHON environment prefix, can change what the harness runs, and no skill writes one: the
      // reading stands and the text is opaque. py -3 is the one lawful option.
      const options = words.slice(1, pi)
      if (pi > 0 && options.some(function (o) { return !(/^py(\.exe)?$/i.test(firstSeg) && o.value === '-3') })) out.opaque = true
      if (cmd.slice(0, pk).concat(words.slice(0, pi)).some(function (x) { return /^(NODE_|PYTHON)[A-Z_]*=/.test(x.value) })) out.opaque = true
      // Any NAME=value prefix or wrapper in front of a harness invocation: an assignment can set what the
      // shell or the interpreter reads, and a wrapper's option can move the working folder (env -C,
      // sudo -D) or add arguments; no skill writes one.
      if (cmd.slice(0, pk).some(function (x) { return /^[A-Za-z_][A-Za-z0-9_]*=/.test(x.raw) || WRAPPERS[lastSegment(x.value).toLowerCase().replace(/\.exe$/, '')] })) out.opaque = true
      const rest = words.slice(pi + 1)
      const inv = { program, command: null, target: null, flags: { record: null, stage: [], 'stage-run': [], evidence: [], edits: null, dry: false }, paths: [], opts: {} }
      let ri = 0
      if (rest[0] && !/^-/.test(rest[0].value)) { inv.command = rest[0].value; ri = 1 }
      // A command word this reader cannot expand may be any command, a write among them.
      if (rest[0] && rest[0].unreadable) out.opaque = true
      // So can any later word: mc17 keeps a flag's last value, and an expansion can add a second one.
      // A path flag's own value that expands is the path rule's, which GATES refuses by name.
      const pathFlag = new RegExp('^--(' + PATH_FLAGS.join('|') + ')(=|$)')
      if (program === 'mc17' && rest.some(function (x, k) { return k > 0 && x.unreadable && !pathFlag.test(x.value) && !pathFlag.test(rest[k - 1].value) })) out.opaque = true
      // The arguments are read as mc17's own parseArgs reads them: every
      // --flag takes the next word as its value unless that word opens with --, and --flag=value is the
      // same; --json, --print and --audit take none; -f and --file take the next word; the rest are
      // positional, the first of them the target. --dry is true where mc17 reads it as true.
      for (; ri < rest.length; ri++) {
        const a = rest[ri].value
        if (a === '--json' || a === '--print' || a === '--audit') { inv.opts[a.slice(2)] = true; continue }
        if (a === '-f' || a === '--file') {
          // The file create reads its body from is a path.
          if (rest[ri + 1]) { inv.opts.file = rest[ri + 1].value; inv.paths.push({ flag: 'file', value: rest[ri + 1].value, unreadable: rest[ri + 1].unreadable }) }
          ri++; continue
        }
        if (a.startsWith('--')) {
          const eq = a.indexOf('=')
          let k, v, word
          if (eq > 0) { k = a.slice(2, eq); v = a.slice(eq + 1); word = rest[ri] } else if (ri + 1 >= rest.length || rest[ri + 1].value.startsWith('--')) { k = a.slice(2); v = true } else { k = a.slice(2); word = rest[ri + 1]; v = word.value; ri++ }
          if (PATH_FLAGS.indexOf(k) >= 0 && v !== true) {
            if (LIST_FLAGS.indexOf(k) >= 0) inv.flags[k].push(v)
            else inv.flags[k] = v
            inv.paths.push({ flag: k, value: v, unreadable: word.unreadable })
          }
          // Every flag, kept as mc17 keeps it: the last value, a list for the list flags.
          if (LIST_FLAGS.indexOf(k) >= 0) { if (v !== true) (inv.opts[k] = inv.opts[k] || []).push(v) } else inv.opts[k] = v
          if (k === 'dry') inv.flags.dry = v === true || (typeof v === 'string' && v !== '')
          continue
        }
        if (program === 'mc17' && inv.target === null) inv.target = a
      }
      out.invocations.push(inv)
      if (invocationWrites(inv)) out.writes.push(inv)
      if (invocationWaitsLong(inv)) out.longWait = true
      if (program === 'mc17' && inv.command && BY_NAME[inv.command]) out.byName.push(inv.command)
      if (program === 'mc17' && inv.command === 'version') out.runsVersion = true
      // A command, or a command and its subcommand, that COMMANDS.json lists as dropped.
      if (program === 'mc17' && inv.command && inv.command !== 'version') {
        const two = inv.command + ' ' + (inv.target || '')
        if (droppedList.indexOf(two) >= 0) out.dropped.push(two)
        else if (droppedList.indexOf(inv.command) >= 0) out.dropped.push(inv.command)
      }
      if (program === 'mc-run' && inv.command === 'identity') out.runsIdentity = true
    }
  }
  read(text, 0)
  /* The rule that fails closed: a text that names a harness program and carries
   * more append or amend words than the writes read here runs a write this reader could not read, so it
   * is opaque, whatever form hid it; and a here-document whose body names a harness program is opaque,
   * because the body may be fed to a shell. The count reads the words bash would run, with their quotes
   * removed, so comments and here-document bodies are left out of it: a skill's comment that names an
   * amend, and a record file written by a here-document and sent in the same text, still read. */
  // Per command: the append, amend and rework words bash would run, against the
  // invocations of that command read here, so an append --draft does not make its own text opaque.
  if (topWords.some(function (v) { return HARNESS_NAME.test(v) })) {
    for (const verb of ['append', 'amend', 'rework']) {
      const word = new RegExp('(^|[^\\w./\\\\-])' + verb + '(?![\\w./\\\\-])', 'gi')
      const said = topWords.reduce(function (n, v) { return n + (v.match(word) || []).length }, 0)
      const read = out.invocations.filter(function (i) { return i.program === 'mc17' && i.command === verb }).length
      if (said > read) out.opaque = true
    }
  }
  // The reviewer child of mc-adv-review-v17 is refused a text that names a harness program and carries any
  // corpus-write word, in whatever form it runs it: a function, a variable, a second command.
  const VERB_WORD = /(^|[^\w./\\-])(create|append|amend|rework|dispatch|publish|converge|--row|--reconcile|--rework)(?![\w./\\-])/gi
  // Only where something in the text can run a program: a grep or a cat of the harness for those words
  // runs nothing, and a reviewer whose target is this harness reads it that way. A
  // launcher such as find -exec, xargs or timeout starts a program too, and find -exec is a form the
  // program-word reading alone would let through.
  const RUNNER_WORD = /^(node|python[0-9.]*|py|bash|sh|zsh|dash|ksh|mksh|busybox|eval|source|\.|xargs|env|exec|perl|ruby|pwsh|powershell|cmd|mc17|mc-run|find|parallel|nohup|sudo|doas|nice|ionice|time|timeout|command|builtin|watch|stdbuf|setsid|flock|strace|chroot|runuser|su|script|unbuffer)$/i
  const runs = out.invocations.length > 0 || progWords.some(function (w) { return RUNNER_WORD.test(w) })
  if (runs && topWords.concat(bodies).some(function (v) { return HARNESS_NAME.test(v) })) out.writeVerbs = topWords.reduce(function (n, v) { return n + (v.match(VERB_WORD) || []).length }, 0)
  // indirect: a text that builds the program it runs (eval, source, a shell fed its input, node -e, python -c,
  // a substitution or a glob as the program), set in the loop above at each program word; a reader needs
  // none of these, and the reviewer child is refused them.
  if (bodies.some(function (b) { return HARNESS_NAME.test(b) })) out.opaque = true
  out.appends = out.writes.some(function (i) { return i.command === 'append' })
  out.harness = out.invocations.length > 0 || /mc17\.js|wlint\.py/.test(text)
  out.mixed = out.invocations.length > 0 && simple > 1
  return out
}

/*  The Bash time limit in force, in seconds. A text that runs `mc17 append` and nothing but
 *  harness invocations gets at least the limit that covers the append's own five rounds; the model may
 *  lengthen it and cannot cut it. A text that runs any other command beside the append keeps the
 *  ordinary rule, so a `sleep` chained to an append borrows nothing. Every other text keeps the ordinary
 *  rule: the model's figure where it is a number above zero, else the default. */
/*  A stage runs the plan's integration command for up to 45 minutes; in a repository holding the plugin it runs
 *  three suites at base and three at tip, each up to 45 minutes, and the drill, up to 3 hours, and a baseline
 *  roster of up to five 45-minute runs per baseline case. The sum has no fixed
 *  bound, so the floor is 12 hours, which covers the integration command of a hand wave many times over; a stage that
 *  needs longer takes the model's figure, which the floor never cuts. */
const BASH_LIMIT = Object.freeze({ defaultS: 120, appendS: 1230, stageS: 43200 })
/*  The one figure the plugin's wave checks read from the runner beside the harness, at the value the fleet
 *  runner of Claude Code gives it, so the bar check of a lens fires on this runner. */
const PROMPT_TEXT_FLOOR = 40
/*  The process-wide hook `contained` installs while any harness function runs: process.exit throws the refusal the
 *  harness wrote last, and its stderr is held. The real functions are saved once, on the first call in, and put back
 *  on the last call out, so calls that overlap, one abandoned by the time limit and the next started, never put back
 *  a hook or the real function early. */
const CONTAIN = { depth: 0, exit: null, write: null, calls: new (require('node:async_hooks').AsyncLocalStorage)() }
// The text a call wrote, held per call, so a call that overlaps another reports its own refusal.
function containedSaid () { const c = CONTAIN.calls.getStore(); return c ? c.said : '' }
function containedEnter () {
  if (CONTAIN.depth++ > 0) return
  CONTAIN.exit = process.exit
  CONTAIN.write = process.stderr.write
  process.exit = function (code) {
    const said = containedSaid()
    const at = said.lastIndexOf('mc17: ')
    throw new Error((at >= 0 ? said.slice(at + 6) : said).trim() || 'the harness stopped with exit ' + code)
  }
  process.stderr.write = function (chunk) { const c = CONTAIN.calls.getStore(); if (c) c.said = (c.said + String(chunk)).slice(-20000); return true }
}
function containedLeave () {
  if (CONTAIN.depth === 0) return // released by the session's end
  if (--CONTAIN.depth > 0) return
  process.exit = CONTAIN.exit
  process.stderr.write = CONTAIN.write
}
/*  Runs a harness function under the hook, for at most `limitMs`. The hook stays until the call settles, whether or not
 *  the limit has abandoned it, and a rejection after the limit fired throws into nothing. */
/*  Puts back the real process.exit and stderr, whatever calls are outstanding, and returns the real exit: the session's
 *  own end, which a call the limit abandoned must not turn into a thrown refusal or a silent stderr. */
function releaseContained () {
  if (CONTAIN.depth > 0) { process.exit = CONTAIN.exit; process.stderr.write = CONTAIN.write; CONTAIN.depth = 0 }
  return process.exit
}
async function runContained (fn, limitMs) {
  containedEnter()
  const run = CONTAIN.calls.run({ said: '' }, function () { return Promise.resolve().then(fn) })
  run.then(containedLeave, containedLeave)
  let timer = null
  const limit = new Promise(function (resolve, reject) { timer = setTimeout(function () { reject(new Error('the harness function did not answer within ' + (limitMs / 1000) + ' seconds')) }, limitMs) })
  try { return await Promise.race([run, limit]) } finally { clearTimeout(timer) }
}
function bashLimitS (shell, asked) {
  const n = (typeof asked === 'number' || (typeof asked === 'string' && asked.trim() !== '')) ? Number(asked) : NaN
  if (shell && shell.longWait && shell.others === 0 && shell.invocations.every(function (i) { return i.program === 'mc17' })) {
    const floor = shell.invocations.some(function (i) { return i.command === 'stage' }) ? BASH_LIMIT.stageS : BASH_LIMIT.appendS
    return Number.isFinite(n) ? Math.max(floor, n) : floor
  }
  return Number.isFinite(n) && n > 0 ? n : BASH_LIMIT.defaultS
}

/*  The governed classes a write can declare. A body posted under one of these is claimed to BE a
 *  Mission Control artifact.
 *
 *  THE FIRST TWENTY MIRROR THE DOCUMENT GATE's list in hooks/lint-document.py, which decides whether
 *  the document gate lints a body at all; VF is among them, because the VF ledger is the asset every
 *  verification, approval and closure record is written into. The four after them are classes a
 *  Mission writes that the gate's list does not carry; a floor refusing an impossible body on more
 *  classes than the gate lints is safe, and the reverse is a hole. test/unit/governed-classes.test.js
 *  parses the gate's own tuple and fails where this list stops covering it.
 */
const GOVERNED_CLASSES = ['MANIFEST', 'SPEC', 'TP', 'IR', 'IP', 'ARCH', 'PL', 'APR', 'VF', 'SEC',
  'DAT', 'OPS', 'CMP', 'HANDOFF', 'MOR', 'WAVE-PLAN', 'PROD', 'RULINGS', 'REVIEW', 'VERIFICATION',
  'DEFECT', 'FRICTION-LOG', 'RESULTS', 'CONCEPT', 'SPECIALTY']

/*  The governed classes whose own template opens on NO level-one heading, read off
 *  harness/templates/: defect.md renders 290 characters and carries none. The heading rule
 *  skips these, because a rule that refuses what the renderer emits is not a floor. */
const NO_HEADING_CLASSES = ['DEFECT']

/*  AN ARTIFACT BODY IS PRODUCED BY THE HARNESS, AS A PROPERTY OF THE APPARATUS.
 *
 *  An artifact body is produced by the harness command the skill names and not hand-written by the
 *  model, and a model that can post whatever it likes into a governed asset is an apparatus that
 *  permits it, so the runner holds a floor under every governed write. The floor is below. */
/*  The body of a call, read from the arm THIS ROUTE's engine reads.
 *
 *  A route declares its body arm, so the runner never guesses: `content` for the two asset routes
 *  and `contentBase64` for the upload route the typed JSON assets are born through. The document
 *  gate reads the upload arm from `contentBase64` alone, so a body placed in any other field of an
 *  upload would be inspected by nothing, and the adapter would read that silence as an allow. */
function bodyOfCall (row, args) {
  const arm = row && row.bodyArm
  if (!arm || !args || typeof args[arm] !== 'string') return null
  if (arm !== 'contentBase64') return args[arm]
  try { return Buffer.from(args[arm], 'base64').toString('utf8') } catch (e) { return null }
}

/*  Whether a call CLAIMS to write a Mission Control artifact. The contentType facet is the model's
 *  own word and no route requires it, so a claim keyed on that alone is a claim a model can drop by
 *  omitting one optional field. The document gate reads the same question off the contentType OR
 *  the title's class prefix, and so does this. */
function declaresGoverned (args) {
  const declared = String((args && args.contentType) || '').toUpperCase()
  if (GOVERNED_CLASSES.indexOf(declared) >= 0) return true
  const named = String((args && (args.title || args.filename)) || '').toUpperCase()
  return GOVERNED_CLASSES.some(function (c) { return named.indexOf(c + '-') === 0 })
}

/*  THE FLOOR, keyed on the route and never on a tool-name regex.
 *
 *  A route that declares the document gate IS a governed write: that is the port's own definition,
 *  the one `wroteOf` uses. A floor keyed on the tool name would leave `upload_asset` with none, and
 *  one keyed on `args.contentType` alone would let a call that omits one optional field post a
 *  digest as a Manifest.
 *
 *  It is deliberately a floor and no more. It refuses the shapes that cannot be an artifact under any
 *  reading: a bare digest, a body shorter than any template renders, a body opening on no heading. It
 *  judges no content, which is `mc17 check` and the verify skills' work, and it proves no provenance:
 *  proving a body came from a render needs a receipt `mc17 render` does not emit, and
 *  that stays owed. Returns a reason where the write must be refused, and null where it may pass. */
function governedBodyFault (row, args) {
  if (!row || (row.gates || []).indexOf('document') < 0) return null
  if (!declaresGoverned(args)) return null
  /*  A patch reaches the floor too. Every string held under body,
   *  authorityWords or content at any depth of an operation, and an operation's string value whose path
   *  ends in one of the three, is tested alone against the digest rule; the other rules stay with the
   *  markdown arms. */
  if (args && args.patch !== undefined) {
    const KEYS = ['body', 'authorityWords', 'content']
    const digest = /^(sha256:)?[0-9a-f]{64}$/i
    const strings = []
    const walk = function (v, key) {
      if (typeof v === 'string') { if (KEYS.indexOf(key) >= 0) strings.push(v); return }
      if (Array.isArray(v)) { for (const x of v) walk(x, key); return }
      if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], k)
    }
    const moved = (Array.isArray(args.patch) ? args.patch : [args.patch]).find(function (op) { return op && (op.op === 'move' || op.op === 'copy' || op.from !== undefined) })
    if (moved) return 'the patch ' + moved.op + 's text from ' + JSON.stringify(moved.from) + ' into ' + JSON.stringify(moved.path) + ', which this check cannot read, and a governed asset takes no such operation'
    for (const op of (Array.isArray(args.patch) ? args.patch : [args.patch])) {
      // A path whose last named key is governed, with array indices after it, puts its value in that field.
      const field = /\/(body|authorityWords|content)((\/(\d+|-))*)$/.exec(String((op && op.path) || ''))
      walk(op && op.value, field ? field[1] : null)
    }
    const bare = strings.find(function (s) { return digest.test(s.trim()) })
    if (bare !== undefined) return 'a governed string of the patch is a bare 64-character hex digest and carries no text at all. A digest is what a render REPORTS about an artifact and is never the artifact'
    return null
  }
  const raw = bodyOfCall(row, args)
  if (raw === null) return null
  const body = raw.trim()

  /*  A DIGEST IS NEVER AN ARTIFACT OF ANY KIND, so this rule holds over every class and every
   *  format. */
  if (/^(sha256:)?[0-9a-f]{64}$/i.test(body)) {
    return 'the body is a bare 64-character hex digest and carries no document at all. A digest is what a render REPORTS about an artifact and is never the artifact'
  }

  /*  THE REMAINING RULES ARE SHAPED BY KIND, because a floor written for one kind false-refuses
   *  another:
   *
   *  A JSON asset is the VF ledger's format. It carries no heading and a first record is short, so
   *  the markdown rules would refuse a clean ledger. What can be asked of it is that it parse, which
   *  a body claiming to be a ledger and failing to parse cannot.
   *
   *  A DEFECT carries no level-one heading either: templates/defect.md renders 290 characters and
   *  opens on none, so the heading rule would refuse every lawful DEFECT record. The classes
   *  whose own template opens on no heading are named here and the rule skips them. */
  const jsonAsset = /\.json$/i.test(String((args && args.filename) || '')) || /^[[{]/.test(body)
  if (jsonAsset) {
    try { JSON.parse(body) } catch (e) {
      return 'the body is declared a JSON asset and does not parse as JSON: ' + e.message
    }
    return null
  }

  /*  The floor is deliberately LOW and uniform, at 200 characters, which sits below the smallest
   *  template this line renders (templates/defect.md at 290) so it cannot refuse a lawful body. A
   *  floor derived per class from that class's own template would be far higher for most of them,
   *  27,828 characters for a Manifest, and is the stronger form of this rule; it is not built here,
   *  and a body that is a fraction of its template still passes. Named so the next reader knows the
   *  weakness is chosen and not overlooked. */
  if (body.length < 200) {
    return 'the body is ' + body.length + ' characters, and no artifact this line renders is that short'
  }
  const declared = String((args && args.contentType) || '').toUpperCase()
  const named = String((args && (args.title || args.filename)) || '').toUpperCase()
  const headless = NO_HEADING_CLASSES.some(function (c) { return declared === c || named.indexOf(c + '-') === 0 })
  if (!headless && !/^#\s+\S/m.test(body)) {
    return 'the body carries no level-one heading, and every artifact this line renders opens on one except ' + NO_HEADING_CLASSES.join(', ')
  }
  return null
}

/*  THE ROOTS A BODY MAY BE READ FROM.
 *
 *  `contentFile` is a path the MODEL chose, so a bare read of it would publish any file on the
 *  operator's box, `../../../../../Windows/win.ini` or a credential file among them. A body is read
 *  from the working directory or the session directory and nowhere else.
 *
 *  The roots are worked out once, at the top session's start, and held here; a child session takes
 *  its parent's roots and works out none, and nothing
 *  read during a session carries them. A relative path resolves against the working directory held
 *  as `base`, never against the process's folder of the moment. The file is opened ONCE and judged on
 *  that open descriptor, so the bytes read are the bytes of the file judged; the gaps between check
 *  two and the open stay unrefused, a residual risk. Check one, the resolved
 *  path lies below a root, tested before anything on disk is touched; check two, the real path equals
 *  the root's real path joined with the relative part, which refuses a link anywhere below the root
 *  and accepts one above it; the open adds O_NOFOLLOW, and O_NONBLOCK so a FIFO cannot hold the open,
 *  where the host defines them; check three, the descriptor is a regular file with one link, so a
 *  hard link to an outside file is refused. */
function permittedRoots (cwd, sessionDir) {
  const out = []
  Object.defineProperty(out, 'base', { value: cwd ? path.resolve(cwd) : null, enumerable: false })
  for (const r of [cwd, sessionDir]) {
    if (!r) continue
    const given = path.resolve(r)
    let real
    try { real = fs.realpathSync(given) } catch (e) { continue }
    if (!out.some(function (x) { return x.given === given && x.real === real })) out.push(Object.freeze({ given: given, real: real }))
  }
  return Object.freeze(out)
}

function confinementError (code, message) {
  const e = new Error(message)
  e.confinement = code
  return e
}

function confinedOpen (p, roots) {
  const below = function (x, root) { return x === root || x.indexOf(root.endsWith(path.sep) ? root : root + path.sep) === 0 }
  const outside = function () { return confinementError('outside', 'the path lies outside the working directory and the session directory, the only roots a body is read from') }
  const base = roots.base // set by permittedRoots alone; a list built another way reads nothing
  if (!base) throw outside()
  const resolved = path.resolve(base, String(p))
  const under = roots.filter(function (r) { return below(resolved, r.given) || below(resolved, r.real) })
  if (!under.length) throw outside()
  const real = fs.realpathSync(resolved) // a missing file throws its own system error here
  let chosen = null
  for (const r of under) {
    for (const form of [r.given, r.real]) {
      if (below(resolved, form) && path.join(r.real, path.relative(form, resolved)) === real) { chosen = real; break }
    }
    if (chosen) break
  }
  if (!chosen) throw confinementError('link', 'the path reaches its file through a link below a permitted root, and a body is read only from a plain path')
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0)
  let fd
  try { fd = fs.openSync(chosen, flags) } catch (e) {
    if (e && (e.code === 'ELOOP' || e.code === 'EMLINK')) throw confinementError('link', 'the file was replaced by a link before it was opened, and nothing was read')
    throw e
  }
  try {
    const st = fs.fstatSync(fd, { bigint: true })
    if (!st.isFile()) throw confinementError('not-file', 'the path names something other than a regular file')
    if (st.nlink > 1n) throw confinementError('links', 'the file has more than one hard link, so another name for it may lie outside the permitted roots')
    return { real: chosen, bytes: fs.readFileSync(fd) }
  } finally { fs.closeSync(fd) }
}

/* The Write route writes one file as data, the way Claude Code's
 * Write tool does, so a model never has to put a file's content in a shell text, where a harness name in it
 * reads as a possible hidden write. The file lands below a permitted root and never inside this package; no
 * link stands anywhere on its path, and a file already there is replaced only where it is a plain file with
 * one name. The parent folders are made below the root where they are missing. */
const WRITE_LIMIT_BYTES = 5 * 1024 * 1024
// The runner's own files in a session folder, which the Write route never touches, so a model cannot
// rewrite its own record.
const SESSION_OWN = ['journal.jsonl', 'transcript.jsonl', 'requests.jsonl', 'responses.jsonl', 'gate-journal.log', 'heavy-journal.log', 'wave-token.txt', 'spool']
// On Windows a name with a colon after the drive (a data stream), a trailing dot or space, a character the
// file system refuses, or a device name names a different file than it reads as; none is a name a skill writes.
const WIN_BAD_SEGMENT = /[:<>"|?*\x00-\x1f]|[. ]$|^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i
function confinedWrite (p, content, roots, pkgRoot, sessionDir) {
  const win = process.platform === 'win32'
  const fold = function (x) { return win || process.platform === 'darwin' ? String(x).toLowerCase() : String(x) }
  const below = function (x, root) { const a = fold(x); const r = fold(root); return a === r || a.indexOf(r.endsWith(path.sep) ? r : r + path.sep) === 0 }
  const same = function (a, b) { return fold(a) === fold(b) }
  const nativeReal = function (x) { return fs.realpathSync.native(x) }
  const base = roots.base
  if (!base) throw confinementError('outside', 'this dispatcher holds no working folder, so it writes nothing')
  if (typeof content !== 'string') throw confinementError('content', 'the content is not a string')
  if (Buffer.byteLength(content, 'utf8') > WRITE_LIMIT_BYTES) throw confinementError('size', 'the content is larger than ' + WRITE_LIMIT_BYTES + ' bytes')
  if (win && /^[\\/]{2}/.test(String(p))) throw confinementError('outside', 'a UNC or device path names no file under the permitted roots')
  const resolved = path.resolve(base, String(p))
  const root = roots.find(function (r) { return below(resolved, r.given) || below(resolved, r.real) })
  if (!root || same(resolved, root.given) || same(resolved, root.real)) throw confinementError('outside', 'the path lies outside the working folder and the session folder, the only roots a file is written under')
  const form = below(resolved, root.given) ? root.given : root.real
  const segments = path.relative(form, resolved).split(path.sep).filter(Boolean)
  if (!segments.length || segments.some(function (s) { return s === '..' || (win && WIN_BAD_SEGMENT.test(s)) })) throw confinementError('name', 'a part of the path is a name this runner does not write: a data stream, a trailing dot or space, a device name or a character the file system refuses')
  // Each folder that exists on the way is checked first: it must be a plain folder whose real path is the
  // path walked, so a link, a junction, a short name or another spelling of a folder cannot steer the write.
  // Nothing is made until the whole path has passed every check.
  let cur = nativeReal(root.real)
  const dirs = segments.slice(0, -1)
  let made = 0
  for (; made < dirs.length; made++) {
    const next = path.join(cur, dirs[made])
    let st = null
    try { st = fs.lstatSync(next) } catch (e) { /* missing: this and the rest are made after the checks */ }
    if (!st) break
    if (st.isSymbolicLink() || !st.isDirectory()) throw confinementError('link', 'a part of the path is a link or no folder, and a file is written only on a plain path')
    if (nativeReal(next) !== next) throw confinementError('link', 'a part of the path names a folder by another spelling or through a link, and a file is written only on a plain path')
    cur = next
  }
  const missing = dirs.slice(made)
  const target = path.join.apply(path, [cur].concat(missing, [segments[segments.length - 1]]))
  // The package is read by its real path. The session folder stays writable where it lies below the
  // package's own .sessions folder, which is where the default puts it, and nowhere else in the package;
  // the runner's own files in the session folder are never written.
  const sessionReal = sessionDir ? (function () { try { return nativeReal(sessionDir) } catch (e) { return null } })() : null
  let pkgReal = null
  try { if (pkgRoot) pkgReal = nativeReal(pkgRoot) } catch (e) { /* no package to keep the write out of */ }
  const sessionsDir = pkgReal ? path.join(pkgReal, '.sessions') : null
  const sessionExempt = !!(sessionReal && sessionsDir && below(sessionReal, sessionsDir) && !same(sessionReal, sessionsDir) && below(target, sessionReal) && !same(target, sessionReal))
  if (pkgReal && below(target, pkgReal) && !sessionExempt) throw confinementError('package', 'the path lies inside this package, whose files the runner checks by hash, and nothing is written there')
  if (sessionReal && below(target, sessionReal)) {
    const first = path.relative(sessionReal, target).split(path.sep)[0]
    if (SESSION_OWN.some(function (n) { return same(n, first) })) throw confinementError('session', 'the path names one of the runner\'s own files in the session folder, which only the runner writes')
  }
  let st = null
  if (!missing.length) {
    try { st = fs.lstatSync(target) } catch (e) { /* a new file */ }
  }
  if (st && (st.isSymbolicLink() || !st.isFile())) throw confinementError('not-file', 'the path names a link or something other than a plain file, and nothing was written')
  if (st && st.nlink > 1) throw confinementError('links', 'the file has more than one hard link, so another name for it may lie outside the permitted roots')
  if (st && nativeReal(target) !== target) throw confinementError('link', 'the file is named by another spelling or through a link, and nothing was written')
  // Every check has passed: only now are the missing folders made, each one new and plain.
  for (const seg of missing) { cur = path.join(cur, seg); fs.mkdirSync(cur) }
  // Opened without truncating, checked on its handle and on where it stands, and only then emptied and
  // written, so a second name or a folder swapped for a link after the checks loses nothing.
  const fd = fs.openSync(target, fs.constants.O_WRONLY | fs.constants.O_CREAT | (fs.constants.O_NOFOLLOW || 0), 0o644)
  try {
    const hw = fs.fstatSync(fd)
    if (!hw.isFile() || hw.nlink !== 1) throw confinementError('links', 'the file changed into something other than a plain file with one name, and nothing was written')
    let here = null
    try { here = fs.lstatSync(target) } catch (e) { /* gone: refused below */ }
    if (nativeReal(path.dirname(target)) !== cur || !here || here.isSymbolicLink() || here.ino !== hw.ino || here.dev !== hw.dev) throw confinementError('link', 'a folder on the path changed while the file was opened, and nothing was written')
    fs.ftruncateSync(fd, 0)
    fs.writeSync(fd, content)
  } finally { fs.closeSync(fd) }
  return { path: target, bytes: Buffer.byteLength(content, 'utf8'), sha256: crypto.createHash('sha256').update(content, 'utf8').digest('hex') }
}

/* The session-directory contract for the message store: each append lands one line in
 * transcript.jsonl and each request body one line in requests.jsonl, so an operator reconstructs
 * a run from the session directory alone. The message and the body ride inside an envelope
 * carrying a sequence and a timestamp, because the two files are read joined and a bare object
 * offers nothing to join on; the wire object itself is nested whole and unaltered. Both writers
 * pass the redactor, on the same ground the journal and the spool do. */
function makeRunFiles (sessionDir, redact, spawnId, context) {
  const clean = redact || function (t) { return String(t) }
  const transcriptFile = path.join(sessionDir, 'transcript.jsonl')
  const requestsFile = path.join(sessionDir, 'requests.jsonl')
  const responsesFile = path.join(sessionDir, 'responses.jsonl')
  let messages = 0
  let requests = 0
  let responses = 0
  /* A child session writes into the parent's files, as it does into the journal, so its own
   * sequence would collide with the parent's. The spawn id is what separates the two streams, and
   * a reader takes a child's run by filtering on it. */
  const mark = spawnId ? { spawn: spawnId } : {}
  /* Each transcript row names the session's id and its working folder, as a row of Claude Code's record does, so a
   * reader of the record finds the session's mark of the chat lint and the folder the session ran in. */
  const where = {}
  if (context && context.sessionId) where.sessionId = context.sessionId
  if (context && context.cwd) where.cwd = context.cwd
  return {
    transcriptFile: transcriptFile,
    requestsFile: requestsFile,
    responsesFile: responsesFile,
    transcript (message) {
      messages += 1
      const e = Object.assign({ n: messages, at: new Date().toISOString() }, mark, where, { role: message && message.role, message: message })
      fs.appendFileSync(transcriptFile, clean(JSON.stringify(e)) + '\n')
      return messages
    },
    request (body, attempt) {
      requests += 1
      const e = Object.assign({ n: requests, at: new Date().toISOString() }, mark, { afterMessage: messages, attempt: attempt === undefined ? 1 : attempt, request: body })
      fs.appendFileSync(requestsFile, clean(JSON.stringify(e)) + '\n')
      return requests
    },
    /* Each response body as received, beside the request line it answers, so a reader can
     * check what the endpoint sent against what reached the next request. */
    response (text, attempt, forRequest, status) {
      responses += 1
      const e = Object.assign({ n: responses, at: new Date().toISOString() }, mark, { forRequest: forRequest, attempt: attempt === undefined ? 1 : attempt, status: status, response: String(text) })
      fs.appendFileSync(responsesFile, clean(JSON.stringify(e)) + '\n')
      return responses
    },
    counts () { return { messages: messages, requests: requests, responses: responses } }
  }
}

/* The refusal ledger. A body digest refused once is refused
 * on every route thereafter naming the earlier refusal; a configurable count of same-digest
 * refusals halts the session with a report. */
function makeRefusalLedger (haltAfter) {
  const seen = new Map()
  const limit = Number(haltAfter || process.env.MC_RUN_REFUSAL_HALT || 3)
  return {
    digest (body) { return sha256Of(String(body)) },
    priorRefusal (digest) { return seen.get(digest) || null },
    record (digest, reason) {
      const e = seen.get(digest) || { count: 0, reason }
      e.count += 1
      seen.set(digest, e)
      return { count: e.count, halt: e.count >= limit }
    }
  }
}

/* The message store. An assistant turn is stored as the parsed choices[0].message
 * object with every field kept, and the next request serializes from the store alone; every
 * tool_call_id receives a tool message before the next request, denials included. */
function makeMessageStore (runFiles) {
  const messages = []
  return {
    append (m) { messages.push(m); if (runFiles) runFiles.transcript(m); return m },
    /* `wire()` replays the full ordered array, the message store's published name for it. */
    wire () { return messages },

    pendingToolCalls () {
      const answered = new Set()
      for (const m of messages) if (m.role === 'tool' && m.tool_call_id) answered.add(m.tool_call_id)
      const last = [...messages].reverse().find(function (m) { return m.role === 'assistant' })
      if (!last || !Array.isArray(last.tool_calls)) return []
      return last.tool_calls.filter(function (c) { return !answered.has(c.id) })
    }
  }
}

/* The transport. One non-streaming POST per model turn; bounded retry on transport
 * statuses alone; a gate refusal is a completed call the transport never sees again. The
 * endpoint key lives here and in the named environment variable, and reaches no message
 * and no journal line. */
function makeTransport (profile, fetchImpl, runFiles) {
  const doFetch = fetchImpl || fetch
  /*  MERGED per key, and not taken whole, so a profile declaring `retry: {max: 5}`, the natural way
   *  to ask for more retries with the default statuses, keeps the default statuses. */
  const retry = Object.assign({ statuses: [429, 500, 502, 503], max: 3 }, profile.retry || {})
  return {
    async chat (messages, tools) {
      const key = process.env[profile.keyEnv]
      if (!key) throw new Error('endpoint key absent: the profile names environment variable ' + profile.keyEnv + ' and it is unset')
      const body = {
        model: profile.model,
        temperature: profile.temperature === undefined ? 0 : profile.temperature,
        messages: messages,
        tools: tools && tools.length ? tools : undefined
      }
      /*  The profile's own parameters and its pinned provider. A router that is sent no max_tokens
       *  fills one in from the model's context window and may route to a provider whose OUTPUT cap is
       *  lower, which refuses the request before the model sees it; a profile declares the cap in
       *  `params` and pins the provider in `provider`.
       *
       *  messages, model and tools are the transport's own and a profile cannot displace them. */
      for (const k of Object.keys(profile.params || {})) {
        if (k === 'messages' || k === 'model' || k === 'tools') continue
        body[k] = profile.params[k]
      }
      if (profile.provider) body.provider = profile.provider
      let attempt = 0
      for (;;) {
        attempt += 1
        /* One line per BODY SENT, and not per turn: a turn retried on a transport status sends up
         * to retry.max + 1 bodies, and each leaves its line in the session directory. */
        const reqN = runFiles ? runFiles.request(body, attempt) : null
        /*  The profile's declared timeout. Without a signal, an endpoint that accepted the connection
         *  and never answered would leave the await pending for ever: no retry fires on a response
         *  that never came, and no journal line follows. */
        const timeoutMs = 1000 * (Number(profile.timeoutS) > 0 ? Number(profile.timeoutS) : 180)
        const res = await doFetch(String(profile.baseUrl).replace(/\/$/, '') + '/chat/completions', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs)
        })
        // The body is read once, as text, and logged before it is parsed, so the log holds what was sent.
        const text = await res.text()
        if (runFiles) runFiles.response(text, attempt, reqN, res.status)
        if (res.ok) return JSON.parse(text)
        if (retry.statuses.indexOf(res.status) >= 0 && attempt <= retry.max) continue
        throw new Error('transport ' + res.status + ' from the endpoint after ' + attempt + ' attempt(s): ' + text.slice(0, 400))
      }
    }
  }
}

/* The client of the plugin, run as the skills run it. The runner
 * loads no module of the harness: each harness read it needs runs the launcher client/mc17 of the package, through
 * the session's own shell, on every system alike (under Git Bash the launcher hands on to Windows PowerShell). The
 * launcher builds the client's environment from nothing, so the shell's environment carries only what a shell needs:
 * no variable of a CanonQ credential and no endpoint key, in any letter case, reaches it. */
const CREDENTIAL_SHAPED = /^CANONQ_|OPENROUTER|OPENAI.*KEY|_API_KEY$|^BASH_ENV$|^ENV$/i
/* The variables the shell keeps, by name, an allowlist as the gate adapter's ENGINE_KEEP is: what a shell and the programs a
 * session runs through it need, the folders, the locale, the system's own names, the session bus and the ssh agent, git's
 * own of the gate adapter's ENGINE_KEEP, the plugin's MC17_ variables (the wave token among them), Node's options and the
 * log of the network spy mc-run's own tests hand every Node process. Any
 * other variable of the runner's environment, a token of another service whatever its name, stays out of the shell, and
 * a name of a credential's shape stays out even where it is kept. */
const SHELL_KEEP = /^(PATH|PATHEXT|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|HOME|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMDATA|ALLUSERSPROFILE|PUBLIC|PROGRAMFILES|PROGRAMFILES\(X86\)|PROGRAMW6432|COMMONPROGRAMFILES|COMMONPROGRAMFILES\(X86\)|COMMONPROGRAMW6432|OS|NUMBER_OF_PROCESSORS|PROCESSOR_[A-Z]+|COMPUTERNAME|USERDOMAIN|USERNAME|USER|LOGNAME|SHELL|TERM|COLORTERM|MSYSTEM|LANG|LANGUAGE|TZ|LC_[A-Z]+|SSH_AUTH_SOCK|XDG_[A-Z_]+|DBUS_SESSION_BUS_ADDRESS|DISPLAY|LD_LIBRARY_PATH|DYLD_LIBRARY_PATH|GIT_DIR|GIT_WORK_TREE|GIT_COMMON_DIR|GIT_CEILING_DIRECTORIES|GIT_DISCOVERY_ACROSS_FILESYSTEM|GIT_CONFIG_(GLOBAL|SYSTEM|NOSYSTEM|COUNT|KEY_\d+|VALUE_\d+)|MC17_[A-Z0-9_]+|NODE_OPTIONS|NET_SPY_LOG|CLAUDE_PLUGIN_ROOT)$/i
function clientEnv (keyEnvs) {
  const env = {}
  const barred = (keyEnvs || []).map(function (k) { return String(k).toUpperCase() })
  for (const k of Object.keys(process.env)) if (SHELL_KEEP.test(k) && !CREDENTIAL_SHAPED.test(k) && barred.indexOf(k.toUpperCase()) < 0) env[k] = process.env[k]
  return env
}
function launcherOf (root) {
  return path.join(path.resolve(root || PKG_ROOT), 'client', 'mc17').split(String.fromCharCode(92)).join('/')
}
/* Runs `client/mc17 <args>` and answers { exit, stdout, stderr }; the input is closed at once. */
function clientCall (root, bash, args, opts) {
  const o = opts || {}
  const launcher = launcherOf(root)
  if (!fs.existsSync(launcher)) return { exit: null, stdout: '', stderr: 'the package holds no client at ' + launcher }
  const r = spawnSync(bash || defaultBash(), ['--noprofile', '--norc', launcher].concat(args.map(String)), { encoding: 'utf8', env: clientEnv(o.keyEnvs), cwd: o.cwd || undefined, input: '', timeout: o.timeoutMs || 120000, windowsHide: true })
  if (r.error) return { exit: null, stdout: r.stdout || '', stderr: 'the client did not answer: ' + r.error.message }
  return { exit: r.status, stdout: r.stdout || '', stderr: r.stderr || '' }
}
/* The text a read of the client printed: the markdown where it printed a document's JSON, else the text itself. */
function readText (stdout) {
  const s = String(stdout || '').replace(/\r?\n$/, '')
  let v
  try { v = JSON.parse(s) } catch (e) { return s }
  if (typeof v === 'string') return v
  if (v && typeof v === 'object') {
    if (typeof v.markdown === 'string') return v.markdown
    if (typeof v.content === 'string') return v.content
    if (v.content && typeof v.content.markdown === 'string') return v.content.markdown
    if (typeof v.body === 'string') return v.body
  }
  return s
}

/* The readers of a plan the runner reads before it lets mc17 wave lock and mc17 stage run, carried from the source
 * release with no change to their logic (text.js: docLines, sectionBody, pipeRowCells, pipeDividerLine; waveplan.js:
 * waveSettingsRows, waveMode; lock.js: integrationRunLine), as the settings module read.js carries its text functions. */
function docLines (body) {
  return String(body).split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l))
}
function sectionBody (body, heading) {
  const lines = docLines(body)
  const start = lines.findIndex((l) => l === heading || (l.startsWith(heading) && l.slice(heading.length).trim() === ''))
  if (start < 0) return null
  let end = lines.length
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i].startsWith('## ')) { end = i; break }
  }
  return lines.slice(start + 1, end).join('\n')
}
function pipeRowCells (line) {
  const t = String(line).trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells = []
  let cur = ''
  for (let i = 0; i < t.length; i += 1) {
    const ch = t[i]
    if (ch === '\\' && t[i + 1] === '|') { cur += '|'; i += 1; continue }
    if (ch === '|') { cells.push(cur.trim()); cur = ''; continue }
    cur += ch
  }
  cells.push(cur.trim())
  return cells
}
function pipeDividerLine (line) {
  const t = String(line).trim()
  return /^\|[\s:|-]+\|$/.test(t) && t.indexOf('-') >= 0
}
const WAVE_SETTINGS_HEADING = '## Wave Settings'
const INTEGRATION_HEADING = '## Integration stage'
function waveSettingsRows (planBody) {
  const sec = sectionBody(String(planBody || ''), WAVE_SETTINGS_HEADING)
  if (sec === null) return { section: false, rows: [] }
  const rows = []
  const lines = docLines(sec)
  let fenced = false
  for (let i = 0; i < lines.length; i += 1) {
    const t = lines[i].trim()
    if (t.startsWith('```') || t.startsWith('~~~')) { fenced = !fenced; continue }
    if (fenced || !t.startsWith('|') || pipeDividerLine(t)) continue
    const cells = pipeRowCells(t).map((c) => String(c).trim())
    if (/^setting$/i.test(cells[0] || '') || !cells[0]) continue
    const bare = (c) => String(c === undefined ? '' : c).replace(/^`([^`]*)`$/, '$1').trim()
    rows.push({ name: bare(cells[0]), value: bare(cells[1]), source: bare(cells[2]), reason: bare(cells[3]), line: i + 1 })
  }
  return { section: true, rows }
}
function waveMode (planBody) {
  const row = waveSettingsRows(planBody).rows.find((r) => r.name === 'wave.mode')
  return row && row.value === 'hand' ? 'hand' : 'fleet'
}
function integrationRunLine (planBody) {
  const sec = sectionBody(String(planBody || ''), INTEGRATION_HEADING)
  if (sec === null) return null
  const line = docLines(sec).find((l) => /^Integration run:/.test(l.trim()))
  return line === undefined ? null : line.trim()
}
/* A plan held as an asset, read through the client: the read of kind section of its Wave Settings and of its
 * Integration stage, joined under their headings, so the two readers above read them as they read the whole plan. A
 * read the client answers with another exit than 0 throws, naming the section and the client's words. */
function readPlanThroughClient (root, bash, ref, keyEnvs) {
  const parts = []
  for (const heading of [WAVE_SETTINGS_HEADING, INTEGRATION_HEADING]) {
    const r = clientCall(root, bash, ['read', 'section', '--id', String(ref), '--heading', heading], { keyEnvs: keyEnvs })
    if (r.exit !== 0) throw new Error('the client answered the read of ' + heading + ' with ' + (r.exit === null ? 'no exit' : 'exit ' + r.exit) + ': ' + (String(r.stderr || r.stdout).trim().split('\n').pop() || 'no words'))
    const text = readText(r.stdout)
    parts.push(sectionBody(text, heading) === null ? heading + '\n' + text : text)
  }
  return parts.join('\n')
}

/* The dispatch table and the gate adapter seam. A route row declares its gates by name;
 * the gate adapter registers the gates, the corpus surface registers the corpus handlers. Until a
 * declared gate is registered, the route refuses dispatch naming the absent gate, so no governed
 * body reaches a wire ungated. First deny stops dispatch. A listener registered for the end of a
 * call, the end of a child session or the end of a reply hears each, and blocks nothing. */
/* What a call wrote, read from the answer, or null where nothing was written. The collection is
 * the one the CALLER named, because that is the declaration a later reader checks the landing
 * against; a store that files a document somewhere else then shows as a line whose asset stands
 * beside a collection that did not receive it. */
function wroteOf (row, args, result) {
  // A WRITE is a row that declares the document gate, which is what the architecture uses to mean
  // a governed corpus write; read off the answer's shape, every read carrying an id would read as a
  // write. The collection is read under the name
  // the shipped declaration requires first, then the accepted alias, so a model that obeys the
  // tool set it was handed does not produce a line naming no collection.
  if (!row || (row.gates || []).indexOf('document') < 0) return null
  if (!result || typeof result !== 'object') return null
  const up = result.uploaded && result.uploaded[0]
  const asset = result.assetId || (up && up.documentId) || result.id || null
  if (!asset) return null
  return { asset: asset, collectionRequested: (args && (args.targetSourceContainer || args.collectionId)) || null }
}

function makeDispatch (journal, refusals, redact, opts) {
  const table = new Map()
  /* The permitted roots: handed in by runSession, worked out once at its start; a dispatcher built with
   * no options works them out once here, from the working directory and the journal's folder. */
  const roots = (opts && opts.roots) || permittedRoots(process.cwd(), journal && journal.file ? path.dirname(journal.file) : null)
  function readConfined (p) { return confinedOpen(p, roots) }
  function writeConfined (p, content) { return confinedWrite(p, content, roots, (opts && opts.root) || PKG_ROOT, sessionDir) }
  /* The gate-file hashes the session started with, the harness composition a write is judged
   * through, and the title and type the store answered per asset. A dispatcher built without them
   * refuses what needs them, and runs everything else. */
  const guard = (opts && opts.guard) || null
  // The root the plugin-root variable names, and the dropped commands with reasons.
  const pluginRoot = (opts && opts.root) || null
  const dropped = (opts && opts.dropped) || []
  // The session's shell, whether this is the reviewer child
  // of mc-adv-review-v17, and the session folder a wave token is saved to.
  const bashPath = (opts && opts.bash) || null
  const reviewer = !!(opts && opts.reviewer)
  const sessionDir = (opts && opts.sessionDir) || (journal && journal.file ? path.dirname(journal.file) : null)
  // The wave tokens this dispatcher saved, scrubbed from every journal line after.
  const savedTokens = []
  // The session's id, shared by a session and its children; this session's spawn id where it is a child; the
  // variables the endpoint profiles name for their keys, which no shell this dispatcher starts holds.
  const sessionId = (opts && opts.sessionId) || null
  const agentId = (opts && opts.agentId) || null
  const keyEnvs = ((opts && opts.keyEnvs) || []).filter(function (k) { return typeof k === 'string' && k })
  // The readers of a plan, which the runner carries, and the read of a plan held as an asset, through the client.
  const compose = Object.assign({ waveMode: waveMode, integrationRunLine: integrationRunLine }, (opts && opts.compose) || {})
  const readPlan = (opts && opts.readPlan) || function (ref) { return readPlanThroughClient(pluginRoot || PKG_ROOT, bashPath, ref, keyEnvs) }
  /* The package's harness ends its own process where it refuses (mc17/corpus.js fail calls process.exit). A harness
   * function this dispatcher runs in its own process runs with process.exit turned into a thrown error and the
   * harness's stderr held, so a refusal of the harness refuses this call and never ends the session. */
  const CONTAINED_LIMIT_MS = 300 * 1000
  // The folder mc17 stage runs its line in where the call names no --repo: the top of the repository that holds the
  // harness, or this process's folder where none does, which the stage then refuses.
  const stageRepo = function () {
    try { return require('node:child_process').execFileSync('git', ['-C', path.join(pluginRoot || PKG_ROOT, 'harness'), 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() } catch (e) { return process.cwd() }
  }
  const contained = function (fn) { return runContained(fn, CONTAINED_LIMIT_MS) }
  const typeCache = new Map()
  // The store's read of one asset, through the get_document row of this table.
  async function readAsset (id) {
    const reader = [...table.entries()].find(function (e) { return /(^|__)get_document$/.test(e[0]) && e[1].handler })
    if (!reader) throw new Error('no get_document route stands to read the asset')
    return reader[1].handler({ documentId: id }, { journal: journal })
  }
  function typeOf (doc) {
    const t = doc && (doc.contentType || doc.type || (doc.facets && doc.facets.contentType && doc.facets.contentType.value))
    return typeof t === 'string' && t ? t : null
  }
  const gates = new Map()
  // A tool result is redacted before it becomes a message, which is the last place a
  // subprocess's stdout can carry a secret into the store and out to the endpoint.
  const clean = redact || function (t) { return String(t) }
  const cleanDeep = (redact && redact.deep) || function (v) { return v }
  // A row carries its declaration beside its gates: the argument shape the
  // model is handed comes from the table itself, so what `mc-run routes` prints and what the
  // session can call are one thing and cannot drift apart.
  /* `bodyArm` names the field THIS route's engine reads a body from, so the off-disk resolution
   * and the governed floor both read the route and never guess from the tool's name. */
  function route (name, spec) { table.set(name, { handler: spec.handler || null, gates: spec.gates || [], decl: spec.decl || null, bodyArm: spec.bodyArm || null, shell: spec.shell === true, timeLimit: spec.timeLimit || null, typeFrom: spec.typeFrom || null }) }
  function registerGate (name, adapterFn) { gates.set(name, adapterFn) }
  /* The ends a listener hears: 'call', once the handler of a call returns or throws; 'child', once a child
   * session of the Agent route ends; 'reply', after each final reply of a top session. A listener is heard
   * in the order it was registered, a listener that throws is journaled and passed over, and no end blocks
   * anything. */
  const listeners = { call: [], child: [], reply: [] }
  function onEnd (kind, fn) {
    if (!listeners[kind]) throw new Error('no end is called ' + JSON.stringify(kind) + '; the ends are ' + Object.keys(listeners).join(', '))
    listeners[kind].push(fn)
  }
  async function ended (kind, facts) {
    for (const fn of listeners[kind] || []) {
      try { await fn(facts) } catch (e) { journal.line({ outcome: 'end-listener-failed', end: kind, error: String((e && e.message) || e).slice(0, 300) }) }
    }
  }
  /* The start a listener hears once, when a top session starts: each listener answers text for the session's
   * context, heard in the order it was registered; a listener that throws is journaled and passed over. Answers
   * the texts joined. */
  const startListeners = []
  function onStart (fn) { startListeners.push(fn) }
  async function started (facts) {
    const texts = []
    for (const fn of startListeners) {
      try {
        const text = await fn(facts)
        if (typeof text === 'string' && text !== '') texts.push(text)
      } catch (e) { journal.line({ outcome: 'start-listener-failed', error: String((e && e.message) || e).slice(0, 300) }) }
    }
    return texts.join('')
  }
  /* The facts every hook of a call reads beside the call itself: the call's id, the session's id, and the
   * child's spawn id where this dispatcher serves a child session. */
  function callFacts (facts, callId) {
    const out = Object.assign({}, facts)
    if (callId) out.tool_use_id = callId
    if (sessionId) out.session_id = sessionId
    if (sessionDir) out.transcript_path = path.join(sessionDir, 'transcript.jsonl')
    if (agentId) out.agent_id = agentId
    return out
  }
  function registerHandler (name, handlerFn) {
    const row = table.get(name) || { handler: null, gates: [], decl: null }
    row.handler = handlerFn
    table.set(name, row)
  }
  function rows () {
    return [...table.entries()].map(function (e) {
      const r = { name: e[0], gates: e[1].gates, handler: e[1].handler ? 'registered' : 'absent', decl: e[1].decl, gatesRegistered: e[1].gates.map(function (g) { return gates.has(g) }) }
      if (e[1].shell) { r.recogniser = 'harnessCommand'; r.timeLimit = e[1].timeLimit }
      return r
    })
  }
  // The tool set a model is handed, composed from the table alone: one entry per route that
  // declares a shape, in the wire form an OpenAI-compatible endpoint reads.
  function toolSet () {
    return rows().filter(function (r) { return r.decl }).map(function (r) {
      const props = {}
      const shapes = r.decl.args || {}
      // A declaration is checked before it is composed, and a bad one is refused by name:
      // a shape that is not a shape string, or a required
      // argument the row declares no shape for, would otherwise ship a schema an endpoint
      // rejects with a 400 that names nothing.
      for (const k of Object.keys(shapes)) {
        if (typeof shapes[k] !== 'string') {
          throw new Error('route ' + r.name + ' declares a shape for "' + k + '" that is not a shape string: ' + JSON.stringify(shapes[k]))
        }
      }
      for (const req of (r.decl.required || [])) {
        if (!(req in shapes)) throw new Error('route ' + r.name + ' requires "' + req + '" and declares no shape for it')
      }
      for (const k of Object.keys(shapes)) {
        // A shape reads "<type>, <what it is>": the type word leads and the rest is the
        // description a model reads. A shape that is a bare type word carries no description.
        const cut = shapes[k].indexOf(',')
        const head = (cut < 0 ? shapes[k] : shapes[k].slice(0, cut)).trim()
        const tail = cut < 0 ? '' : shapes[k].slice(cut + 1).trim()
        // The FIRST WORD is the type, so "array of string" reads as an array and not as a
        // string, which is what a model needs in order to send the right JSON.
        const word = head.split(/\s+/)[0]
        const t = ['array', 'number', 'boolean', 'object'].indexOf(word) >= 0 ? word : 'string'
        props[k] = t === 'array' ? { type: t, items: {}, description: tail } : { type: t, description: tail }
      }
      return { type: 'function', function: { name: r.name, description: r.decl.description || '', parameters: { type: 'object', properties: props, required: r.decl.required || [] } } }
    })
  }
  async function dispatch (call) {
    // What the checks learn about a call rides on every journal line written for it after they learn it:
    // the type read from the store as typeRead, the harness-write check as harnessWrite and dry.
    const tag = {}
    const jl = function (e) { return journal.line(Object.assign({}, e, tag)) }
    // The id of the call, which its gates and its end read.
    const callId = typeof call.id === 'string' && call.id ? call.id : null
    const name = call.name
    let args = call.arguments
    const row = table.get(name)
    if (!row) {
      jl({ tool: name, outcome: 'unknown-tool', argsSha256: sha256Of(clean(JSON.stringify(call.arguments === undefined ? null : call.arguments))) })
      return { error: '[mc-run reason] no route stands for tool ' + name + ', and nothing was executed.' }
    }
    if (typeof args === 'string') {
      try { args = JSON.parse(args) } catch (e) {
        jl({ tool: name, outcome: 'malformed-call', argsSha256: sha256Of(clean(String(call.arguments))) })
        return { error: '[mc-run reason] the arguments of ' + name + ' do not parse as JSON, and nothing was executed: ' + e.message }
      }
    }
    /*  THE OFF-DISK ROUTE, WHICH THE SKILL PREFERS.
     *
     *  mc-cre-mission-v17 Step 6 states it plainly: `create_asset` takes the content inline, "so on
     *  that route the runner emits the whole artifact as its own output, some 24,000 characters of
     *  it, and every content hash and every approval binding afterwards is computed over what was
     *  typed". It names REST the preferred route because "the rendered file goes to it off disk, so
     *  the runner reproduces none of it", and names the inline route the fallback.
     *
     *  A call may name `contentFile`, a path the harness itself rendered, and the body is read
     *  off disk here. It is resolved BEFORE the args hash and before the gates, so the document gate
     *  lints the real body and the governed floor reads it: a path resolved after the gate would be
     *  a body nothing judged, which is a fail-open dressed as a feature. `bodyFrom` rides the
     *  journal line, so whether a run typed its artifact or rendered it is a fact the record carries. */
    /* The gate files are hashed again on every call to a row that
     * declares a gate, against the hashes the session started with; a file that moved or went stops
     * the session. The held hashes never come from a read made during the session. */
    if (guard && row.gates.length) {
      for (const rel of Object.keys(guard.expected)) {
        let actual = 'ABSENT'
        try { actual = sha256File(path.join(guard.root, rel)) } catch (e) { /* named below */ }
        if (actual !== guard.expected[rel]) {
          jl({ tool: name, outcome: 'guard-refused', argsSha256: sha256Of(clean(JSON.stringify(args === undefined ? null : args))), file: rel, expected: guard.expected[rel], actual: actual })
          return { error: '[mc-run reason] the gate file ' + rel + ' differs from the file the session started with (expected sha256:' + guard.expected[rel] + ', found ' + (actual === 'ABSENT' ? 'no file' : 'sha256:' + actual) + '), so no gated call runs and the session halts.', halt: 'guard' }
        }
      }
    }
    /* The one reading of a shell command text, handed to the handler and to every check after it.
     * A dropped command is refused before anything runs; the refusal ledger does not count it,
     * because that ledger counts refused bodies. */
    const shell = row.shell ? harnessCommand(args && args.command, { root: pluginRoot, dropped: dropped.map(function (d) { return d.entry }) }) : null
    // A dropped command, and the fleet's lint, which the package does not carry.
    if (shell && shell.dropped.length) {
      const e = shell.dropped[0]
      const d = dropped.find(function (x) { return x.entry === e })
      jl({ tool: name, outcome: 'dropped-command', argsSha256: sha256Of(clean(JSON.stringify(args === undefined ? null : args))), dropped: e })
      const why = e === 'orchestration-lint.js'
        ? 'orchestration-lint.js: the package does not carry it, because it reads a Workflow fleet script, which this runner neither writes nor runs'
        : 'mc17 ' + e + ': ' + (d ? d.reason : 'COMMANDS.json lists it as dropped')
      return { error: '[mc-run reason] this runner does not run ' + why + '. Nothing was run. Record this step as not applicable on this runner, with that reason, and go on.' }
    }
    /* The reviewer child of mc-adv-review-v17 reads and returns;
     * the session that spawned it publishes and records. Every corpus write and every mc17 create, append,
     * amend or dispatch it calls is refused, so one review never lands twice. */
    if (reviewer && ((!row.shell && (row.gates.indexOf('document') >= 0 || /(^|__)create_collection$/.test(name))) || (shell && (shell.opaque || shell.indirect || shell.writeVerbs > 0 || shell.invocations.some(function (i) { return i.program === 'mc17' && (REVIEWER_BARRED.indexOf(i.command) >= 0 || (i.command === 'ledger' && i.opts && i.opts.declare !== undefined)) }) || shell.writes.some(function (i) { return i.command === 'readings' }))))) {
      jl({ tool: name, outcome: 'reviewer-refused', argsSha256: sha256Of(clean(JSON.stringify(args === undefined ? null : args))) })
      // A text refused because it builds its program, or because the reader cannot
      // read it, is not a write; the reason says how to run the same read by name.
      const howToRead = row.shell && !shell.writeVerbs && !shell.writes.length && !shell.invocations.some(function (i) { return i.program === 'mc17' && REVIEWER_BARRED.indexOf(i.command) >= 0 })
      if (howToRead) {
        return { error: '[mc-run reason] this session is the independent agent that Step 3 of mc-adv-review-v17 spawns, and this runner reads a reviewer\'s shell text before it runs. This text builds the program it runs (eval, source, a shell fed its input, node -e, python -c, a substitution or a glob as the program) or cannot be read, so nothing was run. Run the same read by name: the program first, then its arguments, for example grep, find, ls, cat, git, or node with a script path.' }
      }
      return { error: '[mc-run reason] this session is the independent agent that Step 3 of mc-adv-review-v17 spawns, and the session that spawned it publishes the result and appends its record, so this runner refuses ' + (row.shell ? 'that shell text' : name) + ' here, and nothing was run or written. Return your result as your last message, as the brief asks, and name as unrun what you could not run.' }
    }
    /* A wave lock over a fleet plan is refused, and a stage's
     * Integration run: command is read by this same recogniser before the stage runs it. A plan this dispatcher
     * cannot read is refused, because its mode and its command are unknown. */
    if (shell && shell.byName.length) {
      jl({ tool: name, outcome: 'dropped-command', argsSha256: sha256Of(clean(JSON.stringify(args === undefined ? null : args))), dropped: shell.byName[0] })
      return { error: '[mc-run reason] this runner does not run mc17 ' + shell.byName[0] + ': ' + BY_NAME[shell.byName[0]] + '. Nothing was run. Record this step as not applicable on this runner, with that reason, and go on.' }
    }
    /* Every wave lock and every stage of the text is read, not only the first. A
     * plan reference names a file where a file of that name exists, as the harness reads it (lock.js readPlanArg,
     * stage.js readDoc), and an asset otherwise; a file is read through the confined open. */
    const planInvs = shell ? shell.invocations.filter(function (i) { return i.program === 'mc17' && ((i.command === 'wave' && i.target === 'lock') || i.command === 'stage') }) : []
    if (planInvs.length && (shell.invocations.length !== 1 || shell.others > 0 || shell.opaque || shell.indirect)) {
      jl({ tool: name, outcome: 'dropped-command', argsSha256: sha256Of(clean(JSON.stringify(args === undefined ? null : args))), dropped: 'wave lock or stage beside another command' })
      return { error: '[mc-run reason] this runner reads the plan of mc17 wave lock and mc17 stage before they run, and another command in the same text could change that plan or the folder after it is read. Run the lock or the stage alone, as the only command of its Bash call. Nothing was run.' }
    }
    for (const planInv of planInvs) {
      const isLock = planInv.command === 'wave'
      const ref = isLock ? planInv.opts.plan : planInv.opts.wave
      const refuseRun = function (why, dropName) {
        jl({ tool: name, outcome: 'dropped-command', argsSha256: sha256Of(clean(JSON.stringify(args === undefined ? null : args))), dropped: dropName })
        return { error: '[mc-run reason] ' + why + ' Nothing was run.' }
      }
      let planBody = null
      let why = null
      if (!ref || ref === true) why = 'the command names no ' + (isLock ? '--plan' : '--wave')
      else {
        try {
          let isFile = false
          try { isFile = fs.statSync(String(ref)).isFile() } catch (e) { /* no such file: an asset id */ }
          if (isFile) planBody = readConfined(String(ref)).bytes.toString('utf8')
          else if (/[\\/]|\.md$|\.json$/i.test(String(ref))) throw new Error('no file of that name exists')
          else planBody = readPlan(String(ref))
        } catch (e) { why = 'the plan ' + ref + ' was not read: ' + e.message }
      }
      if (why) return refuseRun('this runner reads the plan before it runs mc17 ' + (isLock ? 'wave lock' : 'stage') + ', and ' + why + ', so its ' + (isLock ? 'mode' : 'integration command') + ' is unknown.', isLock ? 'wave lock over a plan it cannot read' : 'stage over a plan it cannot read')
      if (isLock && compose.waveMode(planBody) !== 'hand') {
        return refuseRun('this runner runs every wave by hand, and the plan ' + ref + ' is a fleet plan, whose lock needs the fleet runner\'s helpers. Draft a hand plan with mc17 wave draft --mode hand; the new plan needs its own ruling before its lock.', 'wave lock over a fleet plan')
      }
      if (!isLock) {
        const line = compose.integrationRunLine(planBody)
        const span = line ? /`([^`]+)`/.exec(line) : null
        if (span) {
          const inner = harnessCommand(span[1], { root: pluginRoot, dropped: dropped.map(function (d) { return d.entry }) })
          // mc17 stage runs the line with spawnSync(..., { shell: true }), which is cmd.exe on Windows, and this
          // recogniser reads bash: cmd.exe drops a caret and expands %NAME%, so `mc^17` or `app%E%end` reads as no
          // harness call here and runs as one there. On Windows such a line is refused.
          const cmdForm = process.platform === 'win32' && /[\^%!]/.test(span[1])
          const fault = cmdForm ? 'it carries ^, % or !, which cmd.exe, the shell mc17 stage uses on Windows, reads as an escape or an expansion' : inner.writes.length ? 'it runs a harness write' : inner.dropped.length ? 'it runs a dropped command' : inner.byName.length ? 'it runs a command this runner refuses by name' : (inner.opaque || inner.indirect) ? 'it names a harness program in a form this runner cannot read' : inner.runsVersion ? 'it runs mc17 version' : null
          if (fault) return refuseRun('the Integration run: line of the plan ' + ref + ' reads ' + line + ', and ' + fault + ', which mc17 stage would run outside this runner\'s checks.', 'stage over an integration command it refuses')
          // The stage runs the line in a shell of its own, so the line meets the gates of this Bash row as a Bash call
          // of its own text would.
          // The heavy-run hook judges the stage's own call, as it does on Claude Code, and never the line inside it.
          for (const gateName of row.gates.filter(function (g) { return g !== 'heavy' })) {
            const adapter = gates.get(gateName)
            let v = null
            try { v = adapter ? await adapter({ tool_name: name, tool_input: { command: span[1] }, cwd: planInv.opts.repo && planInv.opts.repo !== true ? path.resolve(String(planInv.opts.repo)) : stageRepo() }) : { decision: 'deny', reason: 'the gate is not registered' } } catch (e) { v = { decision: 'deny', reason: 'the gate could not be consulted: ' + e.message } }
            if (v && v.decision === 'deny') return refuseRun('the Integration run: line of the plan ' + ref + ' reads ' + line + ', and the ' + gateName + ' gate refuses that command as a Bash call: ' + String(v.reason || 'denied').split('\n')[0] + '.', 'stage over an integration command it refuses')
          }
        }
      }
    }
    let bodyFrom = null
    const arm = row.bodyArm || null
    if (args && typeof args.contentFile === 'string' && args.contentFile) {
      const refuseBody = function (fault, message) {
        jl({ tool: name, outcome: 'body-refused', argsSha256: sha256Of(clean(JSON.stringify(args))), fault: fault })
        return { error: '[mc-run reason] ' + message }
      }
      if (!arm) {
        return refuseBody('contentFile on a route that carries no body',
          'this ' + name + ' call names contentFile and this route carries no body, so nothing was written.')
      }
      if (typeof args[arm] === 'string' && args[arm]) {
        return refuseBody('both ' + arm + ' and contentFile',
          'this ' + name + ' call names both ' + arm + ' and contentFile, and nothing was written. Name one: the body inline, or the path of a file the harness rendered.')
      }
      try {
        /* The body is written into the arm THIS ROUTE's engine reads, so the document gate reads the
         * bytes whichever route carries them. The upload route reads base64, so the bytes are encoded
         * here and the gate decodes them exactly as it does for an inline upload. */
        const raw = readConfined(args.contentFile).bytes
        args[arm] = arm === 'contentBase64' ? raw.toString('base64') : raw.toString('utf8')
        delete args.contentFile
        bodyFrom = 'file'
      } catch (e) {
        const FAULTS = {
          outside: 'contentFile outside the permitted roots',
          link: 'contentFile through a link below a permitted root',
          links: 'contentFile with more than one hard link',
          'not-file': 'contentFile not a regular file'
        }
        return refuseBody((e && FAULTS[e.confinement]) || 'contentFile unreadable',
          'contentFile was not read and nothing was written: ' + e.message)
      }
    } else if (args && arm && typeof args[arm] === 'string') {
      bodyFrom = 'inline'
    }
    /* A route whose row reads its type from the store has the
     * asset's title and type read before anything judges it, and the gates and the floor judge a copy
     * of the arguments carrying the store's title and type over any the model sent. The handler and
     * argsSha256 keep the model's own arguments. An asset whose type the store cannot tell is refused. */
    /* The shapes the gates cannot read, refused on a route that declares the document gate (the GATES
     * review): a title, type or filename that is no string makes the gate engine crash, and a crash is an
     * allow by the engines' own convention; a body arm that is no string, and a patch that is no array,
     * pass both the gate and the floor unread. */
    if (row.gates.indexOf('document') >= 0 && args && typeof args === 'object') {
      const odd = ['title', 'contentType', 'filename'].find(function (k) { return args[k] !== undefined && args[k] !== null && typeof args[k] !== 'string' }) ||
        (arm && args[arm] !== undefined && args[arm] !== null && typeof args[arm] !== 'string' ? arm : null) ||
        (args.patch !== undefined && !Array.isArray(args.patch) ? 'patch' : null)
      if (odd) {
        jl({ tool: name, outcome: 'body-refused', argsSha256: sha256Of(clean(JSON.stringify(args))), fault: 'unreadable shape: ' + odd })
        return { error: '[mc-run reason] the ' + odd + ' of this ' + name + ' call is not ' + (odd === 'patch' ? 'an array of operations' : 'a string') + ', so no gate can read it, and nothing was written.' }
      }
    }
    let judged = args
    if (row.typeFrom === 'store') {
      const id = args && (args.assetId || args.id)
      let read = id ? typeCache.get(id) : null
      let from = 'cache'
      if (!read) {
        from = 'store'
        let doc = null
        let why = id ? null : 'the call names no asset'
        if (!why) { try { doc = await readAsset(id) } catch (e) { why = 'the read failed: ' + e.message } }
        const title = doc && typeof doc.title === 'string' && doc.title ? doc.title : null
        const type = typeOf(doc)
        if (!why && !title && !type) why = 'the store answered no title and no type'
        if (why) {
          tag.typeRead = { refused: 'unknown type', why: why }
          jl({ tool: name, outcome: 'body-refused', argsSha256: sha256Of(clean(JSON.stringify(args === undefined ? null : args))), fault: 'unknown type' })
          return { error: '[mc-run reason] the type of the asset ' + String(id) + ' is unknown (' + why + '), so this ' + name + ' call cannot be judged, and nothing was written.' }
        }
        read = { title: title, contentType: type }
        typeCache.set(id, read)
      }
      tag.typeRead = { title: read.title, contentType: read.contentType, from: from }
      judged = Object.assign({}, args, { title: read.title, contentType: read.contentType })
    }
    const body = JSON.stringify({ name: name, args: args })
    const digest = refusals.digest(body)
    // The line shape: every
    // dispatched line carries the canonical-args hash, REDACTED first so no secret enters the
    // figure, and a corpus write records what it wrote beside the collection the caller asked
    // for. Without these a reader of the journal cannot tell one call's arguments from another's,
    // and a write that landed in a collection nobody named leaves no trace in the run's own record.
    const argsSha256 = sha256Of(clean(JSON.stringify(args === undefined ? null : args)))
    const prior = refusals.priorRefusal(digest)
    if (prior) {
      const r = refusals.record(digest, prior.reason)
      jl({ tool: name, outcome: 'gate-refused', argsSha256: argsSha256, repeat: r.count })
      if (r.halt) {
        jl({ outcome: 'halted', reason: 'same-digest refusals reached the halt count' })
        return { error: '[mc-run reason] this body was refused before and the halt count is reached; the session halts.', halt: true }
      }
      return { error: '[mc-run reason] this body was refused before, and the refusal stands: ' + prior.reason }
    }
    /* Before the spawn, each corpus write of the harness the reading names is checked for a shape this runner can
     * judge: a text the reader marks opaque, a text that runs another command beside the write, a path it cannot read
     * as written. The write itself is composed in the engine: mc17 amend applies its edits there, mc17 create renders
     * there, mc17 append --stage composes the record there and mc17 rework its rows, and the engine runs the writing
     * lint over the body before it writes. The document
     * gate of this Bash row reads the same text after this check and sends the file the write names to mc17 lintdoc,
     * so the runner composes nothing in its own process. */
    if (shell && (shell.writes.length || shell.opaque)) {
      const refuse = function (reason, inv, advice) {
        tag.harnessWrite = { command: inv ? inv.command : null, target: inv ? inv.target : null, reason: reason }
        jl({ tool: name, outcome: 'body-refused', argsSha256: argsSha256, fault: 'harness write: ' + reason })
        return { error: '[mc-run reason] the runner\'s harness-write check refused this Bash call before anything ran, and nothing was written: ' + reason + '. ' + (advice || 'Write a record or edits file in one call, and send it with mc17 alone in the next.') }
      }
      if (shell.writes.some(function (i) { return i.flags.dry })) tag.dry = true
      // The plugin-root variable left as written is the likely
      // cause, and the full path is the remedy, so the refusal says that and not only "write a file".
      if (shell.opaque && shell.rootLeft) {
        return refuse('the text holds ${CLAUDE_PLUGIN_ROOT} in a form this runner does not expand, so it cannot read which harness command runs', null,
          'Write the launcher path in full, in double quotes, "' + launcherOf(pluginRoot || PKG_ROOT) + '", in place of the variable, and send the call again.')
      }
      if (shell.opaque) return refuse('the text names a harness program in a form this runner cannot read, and it may hold a write')
      if (shell.mixed) return refuse('the text runs another command beside the harness write, so a file it reads could change after it was judged')
      const judgedWrites = []
      for (const inv of shell.writes) {
        // On Windows a POSIX absolute path names one file to Node and another to the shell.
        const posix = process.platform === 'win32' ? inv.paths.find(function (x) { return /^\//.test(x.value) }) : null
        if (posix) return refuse('the path ' + posix.value + ' names one file to this runner and another to the shell on this host; name it relative to the working folder', inv)
        const bad = inv.paths.find(function (x) { return x.unreadable })
        if (bad) return refuse('the path ' + bad.value + ' holds an expansion this runner does not perform', inv)
        if (!inv.target && inv.command !== 'create') return refuse('the ' + inv.command + ' names no asset', inv)
        // Each file the write names is read through the confined open, so a file outside the permitted roots, or one
        // reached through a link, is refused here as it is on every other route.
        for (const p of inv.paths) {
          if (inv.command === 'append' && (p.flag === 'stage' || p.flag === 'stage-run')) continue
          try { readConfined(String(p.value)) } catch (e) { return refuse('the file ' + p.value + ' was not read: ' + (e && e.confinement ? 'contentFile rule ' + e.confinement + ', ' : '') + e.message, inv) }
        }
        judgedWrites.push({ command: inv.command, target: inv.target, dry: inv.flags.dry, composedBy: 'engine' })
      }
      tag.harnessWrite = { judged: judgedWrites }
    }
    /*  Every gate this call passed, with its verdict and the exit the engine took, in the order the
     *  row declares them, so a reader of a clean run can tell a call a gate inspected and allowed from
     *  a call no gate saw. */
    const gatesSeen = []
    for (const gateName of row.gates) {
      const adapter = gates.get(gateName)
      if (!adapter) {
        jl({ tool: name, outcome: 'gate-refused', argsSha256: argsSha256, gate: gateName, unregistered: true, gates: gatesSeen })
        return { error: '[mc-run reason] the ' + gateName + ' gate this route declares is not registered, and nothing was written.' }
      }
      /*  AN ADAPTER THAT THROWS IS A REFUSAL, and never the end of the session: an exception that
       *  escaped dispatch would end the turn loop with no journal line for the call, no verdict and no
       *  halt record. A gate that could not be CONSULTED is not a gate that allowed. The engines' own
       *  fail-open convention covers an engine that ran and crashed, which the adapter reports as an
       *  allow with a note; this is the apparatus itself being broken, and the write is refused.
       */
      let verdict
      try {
        verdict = await adapter(callFacts({ tool_name: name, tool_input: judged, cwd: process.cwd() }, callId))
      } catch (e) {
        gatesSeen.push({ gate: gateName, verdict: 'deny', exitPath: null, note: 'the gate could not be consulted' })
        refusals.record(digest, 'the ' + gateName + ' gate could not be consulted: ' + e.message)
        jl({ tool: name, outcome: 'gate-refused', argsSha256: argsSha256, gate: gateName, gates: gatesSeen, adapterThrew: String(e && e.message) })
        return { error: '[mc-run reason] the ' + gateName + ' gate could not be consulted, so nothing was written: ' + e.message }
      }
      gatesSeen.push({
        gate: gateName,
        verdict: (verdict && verdict.decision) || 'allow',
        exitPath: (verdict && verdict.exitPath) || null,
        note: (verdict && verdict.note) || null
      })
      if (verdict && verdict.decision === 'deny') {
        refusals.record(digest, verdict.reason || 'denied by ' + gateName)
        jl({ tool: name, outcome: 'gate-refused', argsSha256: argsSha256, gate: gateName, gates: gatesSeen })
        // The branch gate's refusal of a spawn names runStage and a sanctioned block,
        // which this runner has neither of; the line it can take is the wave token in the prompt.
        const spawnNote = name === 'Agent' && gateName === 'branch'
          ? '\n[mc-run] This runner has no runStage and no sanctioned block. To spawn this agent on a locked branch, add a line to the prompt that reads WAVE TOKEN: MC17_WAVE_TOKEN=<token>, with the wave token from the session that ran mc17 wave lock (the last line of its wave-token.txt, or what the operator gives you); otherwise leave the locked branch and its worktree out of the prompt.'
          : ''
        return { error: '[mc-run reason] the ' + gateName + ' gate refused this ' + name + ' call, and nothing was written.\n' + (verdict.reason || '') + spawnNote }
      }
    }
    /*  The governed-body floor, after the gates and before the handler, so a refusal here is
     *  journaled beside a gate refusal and reaches the model as one. */
    const bodyFault = governedBodyFault(row, judged)
    if (bodyFault) {
      refusals.record(digest, bodyFault)
      jl({ tool: name, outcome: 'body-refused', argsSha256: argsSha256, gates: gatesSeen,
        declaredType: String((judged && judged.contentType) || ''), fault: bodyFault })
      return { error: '[mc-run reason] the runner\'s governed-body check refused this call: this ' + name + ' call declares a governed artifact and its body is not one, and nothing was written.\n' +
        bodyFault + '.\nRender the artifact with the harness command the skill names and post what it rendered, whole.' }
    }
    if (!row.handler) {
      jl({ tool: name, outcome: 'unknown-tool', argsSha256: argsSha256, declaredOnly: true, gates: gatesSeen })
      return { error: '[mc-run reason] the route for ' + name + ' declares its gates and no handler is registered yet, and nothing was executed.' }
    }
    try {
      /*  The handler is given a context it writes back into, so the spool address reaches the
       *  JOURNAL without ever reaching the model through the tool result. */
      // The shell a Bash call runs, named once, so the handler runs it and the journal names it.
      const ctx = { journal: journal, harnessCommand: shell, cwd: roots.base || undefined, root: pluginRoot, bash: row.shell ? (bashPath || defaultBash()) : bashPath, keyEnvs: keyEnvs }
      let result
      try {
        result = await row.handler(args, ctx)
      } catch (e) {
        // The end of a call that failed is still its end, heard with the failure as its text; an Agent call whose child
        // session threw is heard with the child's spawn id beside the failure, so the start it was admitted under ends.
        const failure = String((e && e.message) || e)
        const response = name === 'Agent' && e && typeof e.spawn === 'string' ? { agentId: e.spawn, error: failure } : failure
        await ended('call', callFacts({ tool_name: name, tool_input: judged, cwd: process.cwd(), tool_response: response }, callId))
        throw e
      }
      await ended('call', callFacts({ tool_name: name, tool_input: judged, cwd: process.cwd(), tool_response: result === undefined ? null : result }, callId))
      /* Mc17 wave lock prints its token once and says to put it
       * into a fleet script, which this runner does not write. The token goes to a file in the session
       * folder, and the tool result says where and what takes it. The journal names the file, never the token.
       * Only a text that runs the lock alone, and whose output holds one token line, is read; the file
       * gains a line per lock, so a later lock never overwrites an earlier token, and a link in its place
       * is never followed. */
      const lockAlone = shell && !shell.opaque && !shell.mixed && shell.others === 0 && shell.invocations.length === 1 &&
        shell.invocations[0].program === 'mc17' && shell.invocations[0].command === 'wave' && shell.invocations[0].target === 'lock' &&
        // With a lock beside another command refused before it runs, --json is the one form of a lock
        // that saves no token and still runs, so it is read here by its flag.
        !(shell.invocations[0].opts && shell.invocations[0].opts.json !== undefined)
      if (lockAlone && sessionDir && result && result.exit === 0) {
        const tokenLines = String(result.output || '').split('\n').filter(function (l) { return /^TOKEN\s*:/.test(l) })
        const t = tokenLines.length === 1 ? /^TOKEN\s*:\s*([0-9a-f]{64})\s*$/.exec(tokenLines[0]) : null
        const file = path.join(sessionDir, 'wave-token.txt')
        let st = null
        try { st = fs.lstatSync(file) } catch (e) { /* absent: the first lock of the session */ }
        let saved = false
        if (t && (!st || (st.isFile() && st.nlink === 1))) {
          // One open, checked on its own handle: never through a link, never into a file with a second name.
          const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | (fs.constants.O_NOFOLLOW || 0), 0o600)
          try {
            const h = fs.fstatSync(fd)
            if (h.isFile() && h.nlink === 1) { fs.writeSync(fd, t[1] + '\n'); saved = true }
          } finally { fs.closeSync(fd) }
        }
        if (saved) {
          savedTokens.push(t[1])
          ctx.waveToken = 'wave-token.txt'
          result.output = String(result.output) + '\n[mc-run] This runner writes no wave script, so the token above was saved, as the last line, to ' + file.split(String.fromCharCode(92)).join('/') + '. A commit on the locked branch takes it as MC17_WAVE_TOKEN=<token> before git, and mc17 wave unlock takes it as --token <token>.'
        } else if (t) {
          result.output = String(result.output) + '\n[mc-run] The token above was not saved: ' + file.split(String.fromCharCode(92)).join('/') + ' is a link, a folder or a file with a second name. Keep the token from this output.'
        }
      } else if (shell && result && result.exit === 0 && shell.invocations.some(function (i) { return i.program === 'mc17' && i.command === 'wave' && i.target === 'lock' })) {
        // A lock run beside another command, or with --json, saves nothing, and says so.
        result.output = String(result.output) + '\n[mc-run] This runner saves a wave token only for mc17 wave lock run alone and without --json, so none was saved here. Keep the token from this output.'
      }
      /*  `harness` is the contract's object where a harness program ran and null where none did.
       *  The spool the handler recorded is the proof one ran: the Bash route spools only what
       *  harnessCommand reads as harness, so its presence and the object stand or fall together. */
      const spooled = ctx.lastSpool || (result && result.spool)
      const extra = {}
      if (ctx.timeoutS !== undefined) extra.timeoutS = ctx.timeoutS
      if (ctx.waveToken) extra.waveToken = ctx.waveToken
      if (ctx.fileWrite) extra.fileWrite = ctx.fileWrite
      jl(Object.assign({ tool: name, outcome: 'executed', argsSha256: argsSha256,
        gates: gatesSeen,
        bodyFrom: bodyFrom,
        harness: spooled
          ? { kind: shell && shell.invocations.length ? shell.invocations[0].program : null, argv: [ctx.bash || 'bash', '--noprofile', '--norc', '-c', scrubWaveToken(String((args && args.command) || ''), savedTokens)],
              exit: result.exit === undefined ? null : result.exit,
              spool: 'spool/' + spooled + '.txt', figures: harnessFiguresIn(result.output) }
          : null,
        wrote: wroteOf(row, args, result) }, extra))
      return { result: cleanDeep(result) }
    } catch (e) {
      // A write the route refused is journaled as refused, with the rule that refused it.
      if (e && e.confinement && name === 'Write') {
        jl({ tool: name, outcome: 'write-refused', argsSha256: argsSha256, confinement: e.confinement })
        return { error: clean('[mc-run reason] the Write route refused this file, and nothing was written: ' + e.message) }
      }
      if (e && e.corpus) {
        jl({ tool: name, outcome: 'corpus-refused', argsSha256: argsSha256, status: e.status })
        return { error: clean('[mc-run corpus] ' + e.body) }
      }
      jl({ tool: name, outcome: 'executed', argsSha256: argsSha256, failed: true })
      return { error: clean('[mc-run reason] ' + name + ' failed: ' + e.message) }
    }
  }
  return { route, registerGate, registerHandler, onEnd, ended, onStart, started, rows, toolSet, dispatch, table, readConfined, writeConfined }
}

/* The built-in rows: the shell route, whose handler is the runner's own, the Write route and the Agent
 * route. The Agent route spawns one child session, and a child spawns none. Each row names the gates the
 * hook configuration of Claude Code places on its tool: the secret gate, the document gate, the branch gate and
 * the heavy-run hook on Bash, the branch gate and the heavy-run hook on Agent, and the secret gate on Write. */
function defaultRoutes (dispatchObj, depth, spawn) {
  dispatchObj.route('Bash', {
    gates: ['secret', 'document', 'branch', 'heavy'],
    shell: true,
    timeLimit: BASH_LIMIT,
    decl: { description: 'Run a shell command. Corpus-write commands pass the document gate and git acts on a locked branch pass the branch gate.', args: { command: 'string, the command line', timeoutS: 'number, seconds, default 120; for mc17 append, and mc17 create or amend with --ledger, the runner takes the larger of this and 1230; for mc17 stage, the larger of this and 43200' }, required: ['command'] },
    handler: function (args, ctx) {
      // The command is read once, by dispatch; a caller that hands no reading gets one made here.
      const shell = (ctx && ctx.harnessCommand) || harnessCommand(args.command)
      const limitS = bashLimitS(shell, args.timeoutS)
      if (ctx) ctx.timeoutS = limitS
      // The endpoint key lives in transport memory and its named variable alone, so no
      // child of this session inherits it: the variable each profile names for its key goes, in
      // whatever case the host spells it, and so does every name of a key's shape and every variable of a CanonQ
      // credential. The harness runs through the launcher client/mc17, which signs in to DevyonQ from the
      // credential store and reads no variable of the shell.
      const childEnv = clientEnv((ctx && ctx.keyEnvs) || [])
      // A skill's ${CLAUDE_PLUGIN_ROOT} names this runner's root, as the recogniser read it.
      for (const k of Object.keys(childEnv)) if (k.toUpperCase() === 'CLAUDE_PLUGIN_ROOT') delete childEnv[k]
      childEnv.CLAUDE_PLUGIN_ROOT = (ctx && ctx.root) || PKG_ROOT
      // No login profile and no rc file runs first, and the shell starts in the session's working folder,
      // so the file a check judged by its path is the file the command reads.
      // The shell the session picked, never the bare name.
      const r = spawnSync((ctx && ctx.bash) || defaultBash(), ['--noprofile', '--norc', '-c', String(args.command || '')], { encoding: 'utf8', env: childEnv, cwd: (ctx && ctx.cwd) || undefined, timeout: 1000 * limitS })
      const out = (r.stdout || '') + (r.stderr || '')
      /*  THE SPOOL REFERENCE IS FOR THE RECORD AND NEVER FOR THE MODEL.
       *
       *  An unlabelled digest in the tool result of a command that has just rendered an artifact is a
       *  trap: a model handed one may post the DIGEST as the artifact's body. The model has no use for
       *  the spool address, which names a file the model cannot read, and the journal carries it under
       *  `harness.spool` for the join of a figure to the act that produced it. So it is kept out of the
       *  answer the model sees. */
      const spooled = shell.harness ? ctx.journal.spool(out) : null
      if (spooled) ctx.lastSpool = spooled
      return { exit: r.status === null ? 1 : r.status, output: out.slice(0, 30000) }
    }
  })
  // The nested session. One child, and a child spawns none: the depth bound is enforced
  // here at dispatch and not left to the child to respect. The child inherits the parent's
  // dispatch table, its gates, its endpoint profile and its session directory, and journals into
  // the parent's journal under a spawn id, so a run and everything it spawned join through one
  // journal. The check of FILES.lock runs once per package root in a process tree.
  //
  // The declaration is what makes `mc-adv-review-v17` and `mc-plain-v17` runnable in this package:
  // each skill's act is spawning an independent context.
  // One file written as data, under the permitted roots.
  dispatchObj.route('Write', {
    gates: ['secret'],
    decl: {
      description: 'Write one file with the given content, creating it or replacing it. Use it for any file a skill says to write first: an answer set, a record, an edits file, a draft. The path is relative to the working folder or absolute; the file lands under the working folder or the session folder, never inside this package.',
      args: { file_path: 'string, the path of the file', content: 'string, the whole content of the file' },
      required: ['file_path', 'content']
    },
    handler: function (args, ctx) {
      if (!args || typeof args.file_path !== 'string' || !args.file_path) throw new Error('the Write route needs a file_path')
      if (typeof args.content !== 'string') throw new Error('the Write route needs the content as a string')
      const w = dispatchObj.writeConfined(args.file_path, args.content)
      if (ctx) ctx.fileWrite = { path: w.path.split(String.fromCharCode(92)).join('/'), bytes: w.bytes, sha256: w.sha256 }
      return { written: w.path.split(String.fromCharCode(92)).join('/'), bytes: w.bytes }
    }
  })
  dispatchObj.route('Agent', {
    gates: ['branch', 'heavy'],
    decl: {
      description: 'Spawn one child session that runs a skill of the package in a context of its own, and return what it concluded. A child spawns no further child. The child shares this session directory and journals under its own spawn id.',
      args: {
        prompt: 'string, the opening turn handed to the child',
        skill: 'string, the skill of the package the child runs; defaults to the skill this session is running',
        maxTurns: 'number, the child\'s turn budget, default 40'
      },
      required: ['prompt']
    },
    handler: async function (args, ctx) {
      if ((depth || 0) >= 1) throw new Error('a child session spawns no further child, and this session is already a child')
      if (!spawn) throw new Error('this dispatch table was built with no spawn, so the Agent route has nothing to call (the caller passes it)')
      if (!args || !String(args.prompt || '').trim()) throw new Error('the Agent route needs a prompt, which is the child\'s opening turn')
      return spawn({ prompt: String(args.prompt), skill: args.skill, maxTurns: args.maxTurns }, ctx)
    }
  })
}

/* The gate files the guard watches, and their hashes as FILES.lock lists them, read once at session
 * start: the hook configuration, every gate it places, the heavy-run table, the CanonQ tool list, the chat rules and the
 * launcher of the client the gates call, in its four files (client/lib/launch.ps1 is the Windows half client/mc17.cmd
 * starts). A lock that lists none of one stops the session. */
// The launcher and the hooks' client module join them, since every gate calls the client through them, and the CanonQ tool
// list the document gate reads and the chat rules the chat lint reads take the place of the writing lint.
const GUARD_SET = ['hooks/hooks.json', 'hooks/lint-document.py', 'hooks/lint-branch.py', 'hooks/lint-chat.py', 'hooks/lint-heavy.py', 'hooks/lint-secret.py', 'hooks/heavy-runs.json', 'hooks/canonq-tools.json', 'hooks/mc17_client.py', 'check/chat-rules.py', 'client/mc17', 'client/mc17.cmd', 'client/mc17.js', 'client/lib/launch.ps1']
function guardFrom (root) {
  const files = lockEntries(root)
  const expected = {}
  for (const rel of GUARD_SET) {
    const f = files.find(function (x) { return x.path === rel })
    if (!f) throw new Error(LOCK + ' lists no hash for ' + rel + ', so the guard of the gate files cannot be held and the session does not start')
    expected[rel] = f.sha256
  }
  return Object.freeze({ root: path.resolve(root), expected: Object.freeze(expected) })
}

/* The session loop. finish_reason length, or a context overflow, halts with a report. */
async function runSession (opts) {
  const root = opts.root || PKG_ROOT
  /* Resolved here, so a trailing separator or a trailing '.' cannot make the link check below
   * follow a session folder that is itself a link. */
  const sessionDir = path.resolve(opts.sessionDir)
  fs.mkdirSync(sessionDir, { recursive: true })
  /* A session folder that is itself a link would make whatever it points at a root, so the session
   * stops here before any turn. A link above it
   * stays lawful, as check two accepts one. */
  if (fs.lstatSync(sessionDir).isSymbolicLink()) throw new Error('the session folder ' + sessionDir + ' is a link, and a body is read only from a plain folder; the session did not start')
  const redact = opts.redact || makeRedactor([opts.profile && opts.profile.keyEnv].filter(Boolean))
  const journal = makeJournal(sessionDir, redact, opts.spawnId)
  // The session's id, which a child takes from its parent.
  const sessionId = opts.sessionId || crypto.randomUUID()
  const runFiles = makeRunFiles(sessionDir, redact, opts.spawnId, { sessionId: sessionId, cwd: process.cwd() })
  const startup = verifyStartup(root)
  const python = resolvePython()
  // The shell, picked once by the top session and taken by each child.
  // A child takes its parent's pick; a shell a top-level caller hands in passes the same rule.
  const shellPick = (opts.depth || 0) >= 1 && opts.bash ? { path: opts.bash, tried: [] }
    : opts.bash === null ? { path: null, tried: [] }
      : resolveBash(opts.bash !== undefined ? [opts.bash] : undefined)
  journal.line({ outcome: 'session-start', files: startup.files, siblings: startup.siblings, python: python, bash: shellPick.path, redacting: redact.count, depth: opts.depth || 0 })
  if (!shellPick.path) {
    journal.line({ outcome: 'halted', reason: 'no shell that finds node', tried: shellPick.tried })
    throw new Error('no shell that finds node was found (' + (shellPick.tried.join('; ') || 'none was handed') + '), so the Bash route could run no harness command; the session did not start')
  }
  const refusals = makeRefusalLedger(opts.refusalHalt)
  const roots = opts.roots || permittedRoots(process.cwd(), sessionDir)
  /* The expected hashes of the gate files, read from FILES.lock once, right after the startup
   * check, and held; a child session takes its parent's. The runner loads no module of the harness: the readers of a
   * plan are its own, and a plan held as an asset is read through the client. */
  const guard = opts.guard || guardFrom(root)
  const composition = opts.composition || { compose: { waveMode: waveMode, integrationRunLine: integrationRunLine }, readPlan: null }
  // The dropped commands and their reasons, read once from the runner's own COMMANDS.json.
  // A list that cannot be read would let every dropped command run again, so the session stops.
  // The file is pinned among the siblings, read once by the top session, and handed to each child, so a
  // model that rewrites it during a session changes nothing a child reads.
  let droppedCommands = opts.droppedCommands || null
  if (!droppedCommands) {
    try { droppedCommands = JSON.parse(fs.readFileSync(path.join(path.resolve(root), 'COMMANDS.json'), 'utf8')).dropped } catch (e) { droppedCommands = null }
  }
  if (!Array.isArray(droppedCommands) || !droppedCommands.length || droppedCommands.some(function (d) { return !d || typeof d.entry !== 'string' || typeof d.reason !== 'string' })) {
    journal.line({ outcome: 'halted', reason: 'COMMANDS.json gives no readable dropped list' })
    throw new Error('COMMANDS.json at ' + path.resolve(root) + ' gives no readable dropped list, so the runner could not refuse a dropped command; the session did not start')
  }
  // The variables the profiles name for their keys.
  const keyEnvs = [opts.profile && opts.profile.keyEnv].concat(opts.keyEnvs || []).filter(function (k) { return typeof k === 'string' && k })
  const dispatchObj = makeDispatch(journal, refusals, redact, { roots: roots, guard: guard, compose: composition.compose, readPlan: composition.readPlan || null, root: path.resolve(root), dropped: droppedCommands, bash: shellPick.path, reviewer: (opts.depth || 0) >= 1 && opts.reviewer === true, sessionDir: sessionDir, sessionId: sessionId, agentId: opts.spawnId || null, keyEnvs: keyEnvs })

  /* The spawn, closed over this session's own wiring so a child inherits it and cannot be
   * handed a different one. The child takes this session's root, profile, session directory and
   * wire, gets its own spawn id and its own refusal ledger, and runs at depth + 1, which the
   * route reads to refuse a grandchild. The child's own journal and transcript lines land in this
   * session's files under that id, so one journal carries the whole tree.
   *
   * The child's conclusion comes back as its last assistant turn, because that is what the
   * spawning skill asked for and what the parent's model can act on; the spawn id rides beside it
   * so the parent can be pointed at the child's own lines rather than being told to trust the
   * summary. */
  let spawned = 0
  async function spawnChild (ask) {
    spawned += 1
    const spawnId = (opts.spawnId ? opts.spawnId + '.' : '') + 's' + spawned
    const childSkill = ask.skill || opts.skill
    // A session of mc-adv-review-v17 spawns its reviewer, which runs that skill too.
    const asReviewer = opts.skill === 'mc-adv-review-v17' && childSkill === 'mc-adv-review-v17'
    journal.line({ outcome: 'spawn-start', spawnChild: spawnId, skill: childSkill, reviewer: asReviewer })
    let child
    try {
      child = await runSession(Object.assign({}, opts, {
        depth: (opts.depth || 0) + 1,
        sessionId: sessionId,
        spawnId: spawnId,
        skill: childSkill,
        // The skill the child runs, as given or as the parent's, decides the paragraph.
        userTurn: String(ask.prompt || '') + (childSkill === 'mc-plain-v17' ? '\n\n' + PLAIN_CHILD_NOTE : asReviewer ? '\n\n' + REVIEW_CHILD_NOTE : ''),
        reviewer: asReviewer,
        bash: shellPick.path,
        maxTurns: ask.maxTurns || 40,
        redact: redact,
        roots: roots,
        guard: guard,
        composition: composition,
        droppedCommands: droppedCommands
      }))
    } catch (e) {
      // The child's spawn id rides on its failure, so the Agent call that started it is heard ending under that id; a
      // failure that came up from a deeper child carries this child's id from here on.
      if (e && typeof e === 'object') e.spawn = spawnId
      throw e
    } finally {
      // The end of the child session, heard under its spawn id whether it ended with a reply, at a halt or on an error.
      await dispatchObj.ended('child', { agent_id: spawnId, agent_type: childSkill, session_id: sessionId, transcript_path: runFiles.transcriptFile, cwd: process.cwd() })
    }
    const assistants = child.messages.filter(function (m) { return m.role === 'assistant' })
    const last = assistants[assistants.length - 1]
    const outcome = child.done ? 'done' : 'halted:' + child.halted
    journal.line({ outcome: 'spawn-end', spawnChild: spawnId, childOutcome: outcome, assistantTurns: assistants.length })
    return {
      spawn: spawnId,
      outcome: outcome,
      assistantTurns: assistants.length,
      conclusion: last ? String(last.content || '') : null
    }
  }

  defaultRoutes(dispatchObj, opts.depth, spawnChild)
  // The wire takes the session's shell and the key variables, so the corpus surface and the gate adapter run the client
  // as this runner does.
  if (opts.wire) opts.wire(dispatchObj, journal, { bash: shellPick.path, keyEnvs: keyEnvs })
  // The tool set the model is handed comes from the wired table itself unless the caller names
  // one, so what `mc-run routes` prints and what the session may call are one thing.
  const tools = opts.tools || dispatchObj.toolSet()
  journal.line({ outcome: 'tool-set', count: tools.length, names: tools.map(function (t) { return t.function.name }) })
  const store = makeMessageStore(runFiles)
  store.append({ role: 'system', content: preambleFor(sessionDir, root, python) + '\n\n' + loadSkill(root, opts.skill) })
  // A top session's start, heard once before the first call to the endpoint: the settings entries of the hook file
  // run, and their text joins the context after the preamble. A child session of the Agent route runs none.
  if (!((opts.depth || 0) >= 1)) {
    const settings = await dispatchObj.started({ session_id: sessionId, transcript_path: runFiles.transcriptFile, cwd: process.cwd(), source: 'startup', keyEnvs: keyEnvs })
    if (settings) store.append({ role: 'system', content: settings })
  }
  if (opts.userTurn) store.append({ role: 'user', content: opts.userTurn })
  const transport = makeTransport(opts.profile, opts.fetchImpl, runFiles)
  for (let turn = 0; turn < (opts.maxTurns || 40); turn++) {
    const reply = await transport.chat(store.wire(), tools)
    const choice = reply.choices && reply.choices[0]
    if (!choice) throw new Error('the endpoint answered with no choices')
    store.append(choice.message)
    if (choice.finish_reason === 'length') {
      journal.line({ outcome: 'halted', reason: 'finish_reason length' })
      return { halted: 'length', messages: store.wire() }
    }
    const pending = store.pendingToolCalls()
    if (pending.length === 0) {
      // A final reply asks for no tool call. After the final reply of a top session the reply is heard,
      // from the last row of the session's transcript, as Claude Code's Stop hook hears it; the end of a
      // child session is heard by its parent under the child's spawn id.
      if (!(opts.depth >= 1)) await dispatchObj.ended('reply', { session_id: sessionId, transcript_path: runFiles.transcriptFile, cwd: process.cwd(), stop_hook_active: false })
      return { done: true, messages: store.wire() }
    }
    for (const call of pending) {
      const answer = await dispatchObj.dispatch({ id: call.id, name: call.function.name, arguments: call.function.arguments })
      store.append({ role: 'tool', tool_call_id: call.id, content: answer.error ? answer.error : JSON.stringify(answer.result) })
      if (answer.halt === 'guard') {
        journal.line({ outcome: 'halted', reason: 'a gate file moved during the session' })
        return { halted: 'guard', messages: store.wire() }
      }
      if (answer.halt) return { halted: 'refusals', messages: store.wire() }
    }
  }
  journal.line({ outcome: 'halted', reason: 'turn budget' })
  return { halted: 'turns', messages: store.wire() }
}

// [SANCTIONED-BLOCK END v1]

const FENCE_BEGIN = '[SANCTIONED-BLOCK BEGIN v1]'
const FENCE_END = '[SANCTIONED-BLOCK END v1]'

/** Fence content normalized for hashing: whitespace and comments carry no weight, code does. */
function normalizeBlock (text) {
  return String(text).split(/\r?\n/)
    .map(function (l) { return l.trim() })
    .filter(function (l) { return l !== '' && l.slice(0, 2) !== '//' })
    .join('\n')
}

/** The canonical block and its hash, read out of this file (the shape the Claude-line runner exports). */
function sanctionedBlock () {
  const self = fs.readFileSync(__filename, 'utf8')
  const a = self.indexOf(FENCE_BEGIN)
  const b = self.indexOf(FENCE_END)
  if (a < 0 || b < 0) throw new Error('the runner lost its own fence markers')
  const begin = self.lastIndexOf('//', a)
  const endLine = self.indexOf('\n', b)
  const text = self.slice(begin, endLine < 0 ? self.length : endLine + 1)
  return { text: text, hash: sha256Of(normalizeBlock(text)), version: HARNESS_VERSION }
}

module.exports = {
  clientCall,
  clientEnv,
  SHELL_KEEP,
  launcherOf,
  readText,
  readPlanThroughClient,
  waveMode,
  integrationRunLine,
  sectionBody,
  defaultBash,
  expandRoot,
  PLAIN_CHILD_NOTE,
  REVIEW_CHILD_NOTE,
  REVIEWER_BARRED,
  bashCandidates,
  resolveBash,
  HARNESS_VERSION,
  SIBLING_PINS,
  FENCE_BEGIN,
  FENCE_END,
  sanctionedBlock,
  normalizeBlock,
  sha256Of,
  verifyStartup,
  resolvePython,
  preambleFor,
  harnessCommand,
  bashLimitS,
  invocationWrites,
  BY_NAME,
  PROMPT_TEXT_FLOOR,
  runContained,
  releaseContained,
  guardFrom,
  GUARD_SET,
  governedBodyFault,
  BASH_LIMIT,
  loadSkill,
  makeRedactor,
  wroteOf,
  makeJournal,
  makeRunFiles,
  makeRefusalLedger,
  makeMessageStore,
  makeTransport,
  makeDispatch,
  defaultRoutes,
  runSession,
  confinedOpen,
  confinedWrite,
  permittedRoots
}

if (require.main === module) {
  console.log('mc-run runner ' + HARNESS_VERSION + '; started through bin/mc-run, never directly. Requiring this file starts nothing.')
}
