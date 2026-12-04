/* mc-run: the gate adapter.
 * This is an enforcement sibling: the runner's sanctioned block pins its sha256, so a tampered adapter
 * moves the machinery figure. It holds the verdict logic of NO gate: the gates are the package's Python
 * hook scripts, the ones Claude Code runs, each run as a subprocess on the payload Claude Code hands it.
 * The adapter composes that payload for each event the runner offers, runs the gate the package's
 * hooks/hooks.json places there, and reads its answer:
 *
 *   PreToolUse    before a call of a row that declares a gate: the secret gate, the document gate, the branch
 *                 gate and the heavy-run hook, each a gate the row names; a deny refuses the call with the
 *                 gate's reason;
 *   PostToolUse   after the call's handler returns or throws, for each entry whose matcher names the tool:
 *                 the heavy-run hook marks the end of a start it admitted under the call's id;
 *   SubagentStop  when a child session of the Agent row ends: the heavy-run hook marks the end of the
 *                 child under its spawn id;
 *   Stop          after each final reply of a top session: the chat lint reads the reply from the last row
 *                 of the session's transcript, and its report is printed and journaled;
 *   SessionStart  once when a top session starts, before its first call to the endpoint: the settings hook,
 *                 each entry a part of the person's settings, through the plugin's launcher client/mc17, which
 *                 the client answers from the plugin's own settings modules, reading through DevyonQ; the text
 *                 the entries print goes to the runner, which adds it to the session's context.
 *
 * Only a PreToolUse answer can refuse anything; every other event blocks nothing. */
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { spawn, spawnSync } = require('node:child_process')

function sha256File (p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')
}

/* The events the runner offers, and the gate kind each PreToolUse script stands for on a route. */
const EVENTS = ['PreToolUse', 'PostToolUse', 'SubagentStop', 'Stop', 'SessionStart']
// The secret gate, lint-secret.py, refuses a call that reaches what the client keeps.
const KINDS = { 'lint-secret.py': 'secret', 'lint-document.py': 'document', 'lint-branch.py': 'branch', 'lint-heavy.py': 'heavy' }

/* The paths FILES.lock lists, one line `sha256 mode path` each. A lock that cannot be read places no gate. */
function lockedPaths (root) {
  let text
  try { text = fs.readFileSync(path.join(root, 'FILES.lock'), 'utf8') } catch (e) {
    throw new Error('FILES.lock cannot be read at ' + path.join(root, 'FILES.lock') + ', so no gate can be placed and the session does not start: ' + (e.code || e.message))
  }
  const out = new Set()
  for (const line of text.split('\n')) {
    const m = /^[0-9a-f]{64} (?:100644|100755) (\S(?:.*\S)?)$/.exec(line)
    if (m) out.add(m[1])
  }
  return out
}

/* Read the package's hooks/hooks.json ONCE at session start for the events, the matchers, the order and
 * the time limit of each gate, never a constant, and refuse what cannot be placed. Every hook of every
 * entry is read, in file order, as { event, matcher, script, timeoutS }, or at SessionStart as { event,
 * matcher, launcher, part, timeoutS }. A gate's command takes one of two forms: the launcher,
 * "<root>/hooks/mc17-gate" <gate>, which names <gate>.py, or a literal <name>.py; the script must stand in
 * FILES.lock and on disk. A SessionStart command takes a third form alone, the plugin's launcher of the client,
 * "${CLAUDE_PLUGIN_ROOT}/client/mc17" settings --hook <part>, started through the session's shell as a skill
 * starts it, with no bare node; the launcher must stand in FILES.lock and on disk,
 * and that form stands at no other event. The time limit must be a
 * number of seconds from 1 to 600. A missing or unparsable file, an entry with no hook, a command in no form
 * its event takes, an absent script or launcher, a missing time limit and an event the runner does not offer
 * each throw, naming hooks/hooks.json, and for an entry its event, its matcher and its command. */
const LAUNCHER = /^"?(?:\$\{CLAUDE_PLUGIN_ROOT\}|[^"\s]*)[\\/]hooks[\\/]mc17-gate"?\s+([a-z][a-z-]*)$/
const SETTINGS = /^"?(?:\$\{CLAUDE_PLUGIN_ROOT\}|[^"\s]*)[\\/]client[\\/]mc17"?\s+settings\s+--hook\s+((?:ORDERS|MANDATE|SETUP|MISSIONS):[1-9][0-9]?\/[1-9][0-9]?|head)$/
const SETTINGS_LAUNCHER = 'client/mc17'
const LITERAL = /^(?:"?[^"\s]*(?:python3?|py)(?:\.exe)?"?(?:\s+-3)?\s+)?"?(?:\$\{CLAUDE_PLUGIN_ROOT\}|[^"\s]*)[\\/]hooks[\\/]([a-z][a-z-]*\.py)"?$/
function readGateConfig (root) {
  const where = 'hooks/hooks.json'
  let hj
  try {
    hj = JSON.parse(fs.readFileSync(path.join(root, 'hooks', 'hooks.json'), 'utf8'))
  } catch (e) {
    throw new Error(where + ' cannot be read as JSON, so no gate can be placed and the session does not start: ' + e.message)
  }
  if (!hj || typeof hj.hooks !== 'object' || hj.hooks === null) throw new Error(where + ' carries no hooks object, so no gate can be placed')
  const listed = lockedPaths(root)
  const out = []
  for (const event of Object.keys(hj.hooks)) {
    if (EVENTS.indexOf(event) < 0) throw new Error(where + ' declares the event ' + JSON.stringify(event) + ', which this runner does not offer; the runner offers ' + EVENTS.join(', '))
    for (const entry of hj.hooks[event] || []) {
      const name = function (h) { return where + ' ' + event + ' entry ' + JSON.stringify(entry && entry.matcher) + ' command ' + JSON.stringify(h && h.command) }
      if (!entry || !Array.isArray(entry.hooks) || !entry.hooks.length) throw new Error(where + ' ' + event + ' entry ' + JSON.stringify(entry && entry.matcher) + ' carries no hook')
      if (entry.matcher !== undefined) {
        try { matcherOf(entry.matcher) } catch (e) { throw new Error(where + ' ' + event + ' entry ' + JSON.stringify(entry.matcher) + ': the matcher is no pattern: ' + e.message) }
      }
      for (const h of entry.hooks) {
        const cmd = String((h && h.command) || '').trim()
        const s = SETTINGS.exec(cmd)
        if (event === 'SessionStart' || s) {
          if (!s) throw new Error(name(h) + ': a SessionStart command takes the settings form alone, "${CLAUDE_PLUGIN_ROOT}/' + SETTINGS_LAUNCHER + '" settings --hook <part>')
          if (event !== 'SessionStart') throw new Error(name(h) + ': the settings launcher runs at SessionStart alone')
          if (!listed.has(SETTINGS_LAUNCHER) || !fs.existsSync(path.join(root, SETTINGS_LAUNCHER))) throw new Error(name(h) + ': the launcher ' + SETTINGS_LAUNCHER + ' does not stand in FILES.lock and on disk')
          if (!(typeof h.timeout === 'number' && h.timeout >= 1 && h.timeout <= 600)) throw new Error(name(h) + ': the hook declares no timeout between 1 and 600 seconds')
          out.push({ event: event, matcher: entry.matcher, launcher: SETTINGS_LAUNCHER, part: s[1], timeoutS: h.timeout })
          continue
        }
        const l = LAUNCHER.exec(cmd)
        const m = l ? null : LITERAL.exec(cmd)
        const script = l ? l[1] + '.py' : m ? m[1] : null
        if (!script) throw new Error(name(h) + ': the command is neither the launcher form nor a literal script')
        if (!listed.has('hooks/' + script) || !fs.existsSync(path.join(root, 'hooks', script))) throw new Error(name(h) + ': the script ' + script + ' does not stand in FILES.lock and on disk')
        if (!(typeof h.timeout === 'number' && h.timeout >= 1 && h.timeout <= 600)) throw new Error(name(h) + ': the hook declares no timeout between 1 and 600 seconds')
        out.push({ event: event, matcher: entry.matcher, script: script, timeoutS: h.timeout })
      }
    }
  }
  return out
}

/* A matcher read as Claude Code reads it: the whole tool name against the pattern. No matcher names every tool. */
function matcherOf (matcher) {
  if (matcher === undefined || matcher === null || matcher === '' || matcher === '*') return null
  return new RegExp('^(?:' + String(matcher) + ')$')
}
function matches (matcher, tool) {
  const re = matcherOf(matcher)
  return re === null || re.test(String(tool || ''))
}

/* The payload of one event, in the shape and with the field names of Claude Code's hook payload, so a gate
 * reads it as it reads Claude Code's: the session's id, its transcript, the working folder and the event's
 * name, and then by event the tool's name, its input and the call's id with the child's spawn id where a
 * child session makes the call (PreToolUse), the tool's response beside them (PostToolUse), the child's spawn
 * id and its skill (SubagentStop), and whether a stop hook keeps the turn going, which this runner never does
 * (SubagentStop, Stop). A field the facts do not give is left out. The response of an Agent call that
 * answers an object carries the child's spawn id under agentId, as Claude Code's response carries the agent's
 * id; a response that is text is handed over as text. */
function composePayload (event, facts) {
  const f = facts || {}
  const out = {}
  const put = function (k, v) { if (v !== undefined && v !== null) out[k] = v }
  put('session_id', f.session_id)
  put('transcript_path', f.transcript_path)
  put('cwd', f.cwd || process.cwd())
  out.hook_event_name = event
  if (event === 'PreToolUse' || event === 'PostToolUse') {
    out.tool_name = f.tool_name
    out.tool_input = f.tool_input || {}
    put('tool_use_id', f.tool_use_id)
    put('agent_id', f.agent_id)
    if (event === 'PostToolUse') out.tool_response = responseOf(f.tool_name, f.tool_response)
  } else if (event === 'SubagentStop') {
    put('agent_id', f.agent_id)
    put('agent_type', f.agent_type)
    out.stop_hook_active = false
  } else if (event === 'SessionStart') {
    out.source = f.source || 'startup'
  } else {
    out.stop_hook_active = false
  }
  return out
}
function responseOf (tool, response) {
  if (response === undefined || response === null) return null
  if (typeof response !== 'object') return String(response)
  if (tool === 'Agent' && typeof response.spawn === 'string' && response.agentId === undefined) return Object.assign({ agentId: response.spawn }, response)
  return response
}
/* The PreToolUse payload as text, for a call of { tool_name, tool_input, cwd, tool_use_id, session_id, agent_id }. */
function composeStdin (call) {
  return JSON.stringify(composePayload((call && call.hook_event_name) || 'PreToolUse', call))
}

/* The environment a gate runs in, an allowlist of the runner's, so the endpoint key and no credential reach a
 * gate. It holds, in whatever case the host spells them, the names a Python process needs to start (the
 * system, home, temp and locale variables, and the library path a Python built with shared libraries reads),
 * the names the branch gate's git reads, so the gate and the shell see one repository (GIT_DIR, GIT_WORK_TREE,
 * GIT_CEILING_DIRECTORIES, GIT_CONFIG_*, XDG_CONFIG_HOME), the wave token and override the branch gate reads,
 * and the converge store and the journal the heavy-run hook reads. The interpreter probe of makeGates starts
 * Python in this same environment, so an interpreter that runs only with more fails there. */
// GIT_CONFIG_VALUE_n and GIT_CONFIG_PARAMETERS stay out: a CI host carries header tokens there.
const ENGINE_KEEP = /^(PATH|PATHEXT|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|HOME|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMDATA|LANG|TZ|LC_[A-Z]+|LD_LIBRARY_PATH|DYLD_LIBRARY_PATH|GIT_DIR|GIT_WORK_TREE|GIT_COMMON_DIR|GIT_CEILING_DIRECTORIES|GIT_DISCOVERY_ACROSS_FILESYSTEM|GIT_CONFIG_(GLOBAL|SYSTEM|NOSYSTEM|COUNT|KEY_\d+)|XDG_CONFIG_HOME|MC17_WAVE_TOKEN|MC17_WAVE_OVERRIDE|MC17_NODE|MC17_CONVERGE_STORE|MC17_HEAVY_JOURNAL)$/
function engineEnv () {
  const env = {}
  for (const k of Object.keys(process.env)) if (ENGINE_KEEP.test(k.toUpperCase())) env[k] = process.env[k]
  return env
}

/* The environment the shell that starts the settings hook runs in: the gates' own, with no variable an endpoint
 * profile names for its key, in any letter case. The launcher builds the client's environment from nothing, and the
 * client reads the person's settings through DevyonQ with the sign-in it keeps in the credential store, so no
 * variable of a CanonQ credential and no credentials file is read. */
function settingsEnv (keyEnvs) {
  const env = engineEnv()
  const barred = (keyEnvs || []).map(function (k) { return String(k).toUpperCase() })
  for (const k of Object.keys(env)) if (barred.indexOf(k.toUpperCase()) >= 0) delete env[k]
  return env
}

/* Run the SessionStart entries of `config` together, each the launcher read from the package's root on the
 * SessionStart payload of the session, through the session's shell (opts.bash), in settingsEnv, within its time
 * limit; journal each entry's part, exit and time, and no line of its text. Answers the text the entries
 * printed, in the order of the file. */
async function runSettings (opts, config, facts) {
  const entries = config.filter(function (c) { return c.event === 'SessionStart' })
  if (!entries.length) return ''
  const stdin = JSON.stringify(composePayload('SessionStart', facts))
  const env = settingsEnv(facts && facts.keyEnvs)
  const texts = await Promise.all(entries.map(function (cfg) {
    return new Promise(function (resolve) {
      const started = Date.now()
      let out = ''
      let done = false
      const finish = function (exit) {
        if (done) return
        done = true
        if (opts.journal) opts.journal.line({ hook: path.basename(cfg.launcher), event: 'SessionStart', part: cfg.part, exit: exit, ms: Date.now() - started })
        resolve(out)
      }
      let child
      try {
        if (!opts.bash) return finish('none, since no shell was handed to start the launcher')
        child = spawn(opts.bash, ['--noprofile', '--norc', path.join(opts.root, cfg.launcher).split(String.fromCharCode(92)).join('/'), 'settings', '--hook', cfg.part], { cwd: opts.root, env: env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, timeout: 1000 * cfg.timeoutS })
      } catch (e) { return finish('none, since it could not start') }
      child.stdout.on('data', function (d) { out += d })
      child.on('error', function () { finish('none, since it could not start') })
      child.on('close', function (code, signal) { finish(code === null ? (signal || 'stopped') : code) })
      child.stdin.on('error', function () {})
      child.stdin.end(stdin)
    })
  }))
  return texts.join('')
}

/* Run one gate as a subprocess on the payload of its event, its own fail-open journaling landing beside the
 * session's journal through MC17_GATE_JOURNAL. The answer: at PreToolUse, permissionDecision "deny" is a deny
 * with its reason, and anything else is an allow, a carried systemMessage becoming the allow's note; at every
 * other event the systemMessage is the note and nothing is refused. A crash or a timeout is an allow with a
 * note, journaled, the gates' own convention. */
function runEngine (opts) {
  const event = opts.event || 'PreToolUse'
  const stdin = JSON.stringify(composePayload(event, opts.call))
  const env = engineEnv()
  // The document gate allows a governed write it could not judge where MC17_GATE_ALLOW_UNJUDGED is set, and no
  // run-time input may switch a check off.
  const SET = ['CLAUDE_PLUGIN_ROOT', 'MC17_GATE_JOURNAL', 'PYTHONUTF8', 'PYTHONIOENCODING']
  for (const k of Object.keys(env)) {
    const u = k.toUpperCase()
    if (u === 'MC17_GATE_ALLOW_UNJUDGED' || /^PY_PYTHON/.test(u) || SET.indexOf(u) >= 0) delete env[k]
  }
  Object.assign(env, {
    CLAUDE_PLUGIN_ROOT: opts.root,
    MC17_GATE_JOURNAL: opts.gateJournal,
    // The gates read their input as UTF-8 bytes, and Node writes the payload as UTF-8; the gates' own output is
    // read as UTF-8 too, so a reason that carries a character past ASCII reaches the session whole.
    PYTHONUTF8: '1',
    PYTHONIOENCODING: 'utf-8'
  })
  // The heavy-run hook's journal goes to the session folder where the operator named none.
  if (opts.heavyJournal && !Object.keys(env).some(function (k) { return k.toUpperCase() === 'MC17_HEAVY_JOURNAL' })) env.MC17_HEAVY_JOURNAL = opts.heavyJournal
  // Isolated: -I keeps the script's folder, the user site and the PYTHON variables off the path, so a module
  // planted beside the script is never imported; bytecode is read and written only in a fresh folder of this
  // call's own, so a forged cache file is never read; -X utf8 stands in for the PYTHONUTF8 that -I ignores.
  const cache = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'mc-run-pyc-'))
  let r
  try {
    const py = Array.isArray(opts.python) ? opts.python : String(opts.python).split(' ')
    r = spawnSync(py[0],
      py.slice(1).concat(['-I', '-S', '-X', 'utf8', '-X', 'pycache_prefix=' + cache, path.join(opts.root, 'hooks', opts.script)]),
      { input: stdin, env: env, encoding: 'utf8', timeout: 1000 * opts.timeoutS })
  } finally { try { fs.rmSync(cache, { recursive: true, force: true }) } catch (e) { /* a temp folder left behind holds nothing judged */ } }
  // The gates exit 0 on every real answer, allow and deny alike, so any non-zero or null exit, a spawn error
  // or a timeout is the gate failing to judge: an allow with a note, the gates' own fail-open convention.
  if (r.error || r.status === null || r.status !== 0) {
    const why = r.error ? r.error.message
      : r.status === null ? 'timed out after ' + opts.timeoutS + 's'
        : 'exited ' + r.status + ((r.stderr || '').trim() ? ': ' + String(r.stderr).trim().slice(0, 200) : '')
    return { decision: 'allow', crashed: true, reason: opts.script + ' did not complete (' + why + '); allowed with note' }
  }
  let out = null
  const lines = String(r.stdout || '').trim().split('\n').filter(Boolean)
  try { out = JSON.parse(lines.length ? lines[lines.length - 1] : '{}') } catch (e) {
    return { decision: 'allow', crashed: true, reason: opts.script + ' produced unparsable output; allowed with note' }
  }
  const hso = (out && out.hookSpecificOutput) || {}
  if (event === 'PreToolUse' && hso.permissionDecision === 'deny') {
    return { decision: 'deny', reason: hso.permissionDecisionReason || out.systemMessage || 'denied' }
  }
  return { decision: 'allow', note: (out && out.systemMessage) || null }
}

/* The TOCTOU pin. For a call naming a file, the gate hashes its bytes at judgment; the executor
 * re-hashes at execution and refuses on any change since judgment, naming both hashes. A judgment
 * carries the pin forward as a token the executor checks; no file lock is taken. */
function pinFile (filePath) {
  try { return { path: filePath, hash: sha256File(filePath) } } catch (_) { return { path: filePath, hash: 'ABSENT' } }
}
function toctouChanged (pin) {
  if (!pin) return null
  let now = 'ABSENT'
  try { now = sha256File(pin.path) } catch (_) { /* named below */ }
  if (now !== pin.hash) return { path: pin.path, judged: pin.hash, now: now }
  return null
}

/* The executable a resolved interpreter command runs, as a one-element argv; the command as given where
 * the interpreter cannot be asked. */
function interpreterOf (python) {
  // An absolute path that names a file is one argument, a space in it included.
  const whole = typeof python === 'string' && path.isAbsolute(python) && fs.existsSync(python)
  const py = whole ? [python] : String(python || '').split(' ').filter(Boolean)
  if (!py.length) return python
  const r = spawnSync(py[0], py.slice(1).concat(['-I', '-S', '-c', 'import sys; print(sys.executable)']), { encoding: 'utf8', timeout: 30000 })
  const exe = String(r.stdout || '').trim()
  return r.status === 0 && exe ? [exe] : python
}

/* Build the gates and the listeners of the ends, closing over the session's configuration. Each gate answers
 * the shape the dispatch reads, { decision: 'allow' | 'deny', reason?, note? }; the dispatch runs a route's
 * gates in the order the route declares and stops on the first deny. The PreToolUse entries give the document
 * gate, the branch gate and the heavy-run hook, each by its script; a hook file that places none of one stops
 * the session, since a row that declares it could not be judged. */
function makeGates (opts) {
  const config = readGateConfig(opts.root)
  // With no interpreter no gate can judge, and the plugin's launcher refuses every gated call on such a host;
  // the gates are not built, so no gated call runs.
  const refuseStart = function (why) {
    if (opts.journal) opts.journal.line({ outcome: 'halted', reason: why })
    throw new Error(why)
  }
  if (!opts.python || (Array.isArray(opts.python) ? !opts.python.length : !String(opts.python).trim())) {
    refuseStart('no Python 3 interpreter answered (py -3, python3 and python were tried), so the gates cannot judge a call; the plugin\'s launcher refuses every gated call on such a host, and this session does not start')
  }
  // The interpreter is read once, here, as the path of the executable itself, so a launcher setting changed
  // during the session (py.ini, PY_PYTHON, the registry) picks nothing the gates run.
  const python = interpreterOf(opts.python)
  // An interpreter that is named and cannot run the gates (no such file, Python 2, a Python too old for the
  // gates' options, one that needs a variable the gates are not handed) would read every gate run as a crash,
  // and a crash is an allow. It is started once here, the way the gates start it, in the gates' environment,
  // and must answer as Python 3.8 or later.
  const probe = Array.isArray(python) && python.length === 1 && String(python[0] || '').trim()
    ? spawnSync(python[0], ['-I', '-S', '-X', 'utf8', '-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 3)'], { env: engineEnv(), encoding: 'utf8', timeout: 30000 })
    : null
  if (!probe || probe.error || probe.status !== 0) {
    refuseStart('the interpreter ' + JSON.stringify(opts.python) + ' does not run the gate engines as Python 3.8 or later with their options (-I -S -X utf8) in their environment (' + (probe ? (probe.error ? probe.error.message : 'exit ' + probe.status) : 'it could not report its own path') + '), so the gates cannot judge a call, and this session does not start')
  }
  const pre = config.filter(function (c) { return c.event === 'PreToolUse' })
  const cfgOf = function (kind) { return pre.find(function (c) { return KINDS[c.script] === kind }) }
  const missing = ['secret', 'document', 'branch', 'heavy'].filter(function (k) { return !cfgOf(k) })
  if (missing.length) throw new Error('hooks/hooks.json places no ' + missing.map(function (k) { return Object.keys(KINDS).find(function (s) { return KINDS[s] === k }) }).join(', ') + ' at PreToolUse, so the gates this runner registers cannot be built')
  const docCfg = cfgOf('document')
  // The heavy-run hook journals beside the gate journal where the caller names no file of its own.
  const heavyJournal = opts.heavyJournal || (opts.gateJournal ? path.join(path.dirname(opts.gateJournal), 'heavy-journal.log') : null)
  const run = function (cfg, event, call) {
    return runEngine({ root: opts.root, python: python, gateJournal: opts.gateJournal, heavyJournal: heavyJournal, script: cfg.script, timeoutS: cfg.timeoutS, event: event, call: call })
  }
  // The self-check: the document gate itself judges a known barred body and must deny it without a crash, so
  // an interpreter that starts and cannot run the gates' own code is caught too. It runs when the gates are
  // built, and again after any gate crash: an interpreter broken during the session (a module renamed, the
  // environment it needs moved) turns each crash into a deny, as a gate that cannot be consulted is no gate
  // that allowed.
  const KNOWN = { tool_name: 'mcp__canonq__create_asset', tool_input: { title: 'SPEC-SELFCHECK-001', contentType: 'SPEC', content: '# SPEC-SELFCHECK-001\n\nThe self-check body carries an em-dash — outside any fence.\n' }, cwd: opts.root }
  const selfCheck = function () {
    const v = run(docCfg, 'PreToolUse', KNOWN)
    return { ok: v.decision === 'deny' && !v.crashed, v: v }
  }
  const first = selfCheck()
  if (!first.ok) refuseStart('the document engine did not deny a known barred body under the interpreter ' + JSON.stringify(opts.python) + ' (' + (first.v.reason || first.v.decision) + '), so the gates cannot judge a call, and this session does not start')
  function gate (cfg) {
    return async function (call) {
      let v = run(cfg, 'PreToolUse', call)
      if (v.crashed) {
        const again = selfCheck()
        if (!again.ok) v = { decision: 'deny', crashed: true, reason: cfg.script + ' did not complete (' + v.reason + '), and the document engine no longer denies a known barred body, so the engines cannot judge and the call is refused' }
      }
      if (opts.journal) opts.journal.line({ gate: cfg.script, event: 'PreToolUse', decision: v.decision, crashed: !!v.crashed })
      return v
    }
  }
  // An end runs each hook its event places, where the entry's matcher names the tool, and journals each.
  function atEnd (event) {
    const entries = config.filter(function (c) { return c.event === event })
    return async function (facts) {
      const notes = []
      for (const cfg of entries) {
        if (facts && facts.tool_name !== undefined && !matches(cfg.matcher, facts.tool_name)) continue
        const v = run(cfg, event, facts)
        if (opts.journal) opts.journal.line(Object.assign({ hook: cfg.script, event: event, crashed: !!v.crashed }, v.note ? { report: v.note } : {}, v.crashed ? { reason: v.reason } : {}))
        if (v.note) notes.push({ hook: cfg.script, note: v.note })
      }
      return notes
    }
  }
  const afterCall = atEnd('PostToolUse')
  const childEnded = atEnd('SubagentStop')
  const stopped = atEnd('Stop')
  // A session's start runs the settings entries and answers their text, which the runner adds to the context.
  const sessionStarted = function (facts) { return runSettings(opts, config, facts) }
  // The chat lint's report after a final reply, printed for the operator; it blocks nothing.
  const print = opts.print || function (text) { process.stdout.write(text + '\n') }
  async function replyEnded (facts) {
    const notes = await stopped(facts)
    for (const n of notes) print('[mc-run] ' + n.hook.replace(/\.py$/, '') + ': ' + n.note)
    return notes
  }
  return { secret: gate(cfgOf('secret')), document: gate(docCfg), branch: gate(cfgOf('branch')), heavy: gate(cfgOf('heavy')), afterCall: afterCall, childEnded: childEnded, replyEnded: replyEnded, sessionStarted: sessionStarted, config: config }
}

/* Register the gates and the listeners of the ends into a dispatch object of the runner. */
function register (dispatchObj, opts) {
  const gates = makeGates(opts)
  dispatchObj.registerGate('secret', gates.secret)
  dispatchObj.registerGate('document', gates.document)
  dispatchObj.registerGate('branch', gates.branch)
  dispatchObj.registerGate('heavy', gates.heavy)
  if (typeof dispatchObj.onEnd === 'function') {
    dispatchObj.onEnd('call', gates.afterCall)
    dispatchObj.onEnd('child', gates.childEnded)
    dispatchObj.onEnd('reply', gates.replyEnded)
  }
  if (typeof dispatchObj.onStart === 'function') dispatchObj.onStart(gates.sessionStarted)
  return gates
}

module.exports = { EVENTS, KINDS, SETTINGS, SETTINGS_LAUNCHER, readGateConfig, matches, composePayload, composeStdin, runEngine, runSettings, settingsEnv, interpreterOf, engineEnv, ENGINE_KEEP, pinFile, toctouChanged, makeGates, register }
