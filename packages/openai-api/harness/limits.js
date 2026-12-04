/* The limits a caller of `mc-run run` sets at the start of a session: a tool allow-list (--allowed-tools <file>) and a
 * token cap (--max-tokens <n>). bin/mc-run holds both outside the runner's sanctioned block, through two seams the runner
 * offers its caller: the dispatch object its `wire` receives, through which the session loop dispatches every call, and
 * the fetch it hands the transport, which sees every response the endpoint sends.
 *
 * The allow-list file reads:
 *
 *   { "tools": [names],
 *     "bash": { "programs": [launcher paths], "ask": "the ask command's line", "readOnly": ["sed -n {n}p", "sed -n {n},{m}p", "wc -l"] },
 *     "readFolders": [absolute folders], "writeFolders": [absolute folders] }
 *
 * A tool named under `tools` runs as it runs with no allow-list. Beyond them the file admits three things and nothing
 * else: a Bash line whose every command runs a listed launcher, joined by &&, || or ;, or whose one command is a listed
 * reading form with each file operand inside a read folder; one launcher command that is no append, its output sent with
 * `>` to one file inside a write folder, which a skill reads back as an evidence file of `mc17 append`; the ask command in its one exact form, a here-document of one
 * line; and a Write whose path stands inside a write folder. A list that names Bash under `tools` beside `bash` forms, or
 * Write under `tools` beside write folders, does not read: either part would make the other say nothing. A launcher is
 * named by its absolute path, or as ${CLAUDE_PLUGIN_ROOT}/client/mc17, which names the package's own launcher. A Bash line
 * is read as one shell line: a redirection, a pipe, a command substitution, a here-document outside the ask form, a glob, a
 * subshell, a background job or any variable expansion but the plugin-root form in the launcher's place is refused, and so
 * is that form unquoted where the root holds a space or a glob character. A program or a file operand that holds a `..`
 * part is refused, since the shell reads `..` after a link where a lexical reading does not. Every call the file admits
 * still meets the package's own gates, in their order. Requiring this file starts nothing. */
'use strict'
const fs = require('node:fs')
const path = require('node:path')

const KEYS = ['tools', 'bash', 'readFolders', 'writeFolders']
const BASH_KEYS = ['programs', 'ask', 'readOnly']
const READ_FORMS = { 'sed -n {n}p': /^[0-9]+p$/, 'sed -n {n},{m}p': /^[0-9]+,[0-9]+p$/, 'wc -l': null }
const ROOT_FORMS = ['${CLAUDE_PLUGIN_ROOT}', '$CLAUDE_PLUGIN_ROOT']
// The one plugin-root form a list may name a launcher by.
const ROOT_LAUNCHER = '${CLAUDE_PLUGIN_ROOT}/client/mc17'
// A root an unquoted plugin-root form would split or glob.
const ROOT_UNSAFE = /[\s*?[\]]/
// A path rooted with no drive letter, which Windows reads against the drive of the working folder, or a UNC path.
const DRIVELESS = /^[\\/]/
// A path that holds a .. part, in either slash spelling.
const CLIMBS = /(^|[\\/])\.\.([\\/]|$)/
const ASK_END = 'DQ_ASK'

const fwd = function (p) { return String(p).split(String.fromCharCode(92)).join('/') }
// The form two paths are compared in: forward slashes, and on Windows one letter case.
const same = function (p) { const f = fwd(p).replace(/\/+$/, ''); return process.platform === 'win32' ? f.toLowerCase() : f }
const expand = function (text, root) { let t = String(text); for (const f of ROOT_FORMS) t = t.split(f).join(fwd(root)); return t }

/* The allow-list of the file at `file` for the package at `root`: { tools, programs, ask, readOnly, readFolders,
 * writeFolders }, or throws naming what does not read. */
function readAllowList (file, root) {
  let doc
  try { doc = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) { throw new Error('the allow-list ' + file + ' could not be read as JSON: ' + e.message) }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error('the allow-list ' + file + ' is no JSON object')
  for (const k of Object.keys(doc)) if (KEYS.indexOf(k) < 0) throw new Error('the allow-list ' + file + ' holds the key ' + JSON.stringify(k) + '; its keys are ' + KEYS.join(', '))
  const strings = function (v, label) {
    if (v === undefined) return []
    if (!Array.isArray(v) || v.some(function (x) { return typeof x !== 'string' || !x })) throw new Error('the allow-list ' + file + ': ' + label + ' is no list of names')
    return v.slice()
  }
  const folders = function (v, label) {
    return strings(v, label).map(function (f) {
      if (!path.isAbsolute(f)) throw new Error('the allow-list ' + file + ': ' + label + ' names ' + JSON.stringify(f) + ', which is no absolute folder')
      let real = path.resolve(f)
      try { real = fs.realpathSync.native(real) } catch (e) { /* a folder that does not stand yet is compared as written */ }
      return real
    })
  }
  const bash = doc.bash === undefined ? {} : doc.bash
  if (!bash || typeof bash !== 'object' || Array.isArray(bash)) throw new Error('the allow-list ' + file + ': bash is no object')
  for (const k of Object.keys(bash)) if (BASH_KEYS.indexOf(k) < 0) throw new Error('the allow-list ' + file + ': bash holds the key ' + JSON.stringify(k) + '; its keys are ' + BASH_KEYS.join(', '))
  const programs = strings(bash.programs, 'bash.programs').map(function (p) {
    const e = p === ROOT_LAUNCHER ? expand(p, root) : p
    if (!path.isAbsolute(e) || /\$/.test(e)) throw new Error('the allow-list ' + file + ': bash.programs names ' + JSON.stringify(p) + ', which is no absolute path and not ' + ROOT_LAUNCHER)
    return same(path.resolve(e))
  })
  const readOnly = strings(bash.readOnly, 'bash.readOnly')
  for (const r of readOnly) if (!Object.prototype.hasOwnProperty.call(READ_FORMS, r)) throw new Error('the allow-list ' + file + ': bash.readOnly names ' + JSON.stringify(r) + '; the reading forms are ' + Object.keys(READ_FORMS).join(', '))
  if (bash.ask !== undefined && (typeof bash.ask !== 'string' || !bash.ask || /[\r\n]/.test(bash.ask))) throw new Error('the allow-list ' + file + ': bash.ask is no one-line command')
  const tools = strings(doc.tools, 'tools')
  if (tools.indexOf('Bash') >= 0 && (programs.length || readOnly.length || bash.ask !== undefined)) throw new Error('the allow-list ' + file + ' names Bash under tools beside bash forms, and Bash under tools admits every shell line, so the forms would say nothing')
  if (tools.indexOf('Bash') >= 0 && (strings(doc.readFolders, 'readFolders').length || strings(doc.writeFolders, 'writeFolders').length)) throw new Error('the allow-list ' + file + ' names Bash under tools beside readFolders or writeFolders, and Bash under tools reads and writes any folder, so the folders would say nothing')
  if (strings(doc.readFolders, 'readFolders').length && !readOnly.length) throw new Error('the allow-list ' + file + ' names readFolders and no reading form, so the read folders would say nothing')
  if (tools.indexOf('Write') >= 0 && strings(doc.writeFolders, 'writeFolders').length) throw new Error('the allow-list ' + file + ' names Write under tools beside writeFolders, and Write under tools admits every write the runner\'s folders admit, so the write folders would say nothing')
  return {
    tools: tools,
    programs: programs,
    ask: bash.ask === undefined ? null : bash.ask,
    readOnly: readOnly,
    readFolders: folders(doc.readFolders, 'readFolders'),
    writeFolders: folders(doc.writeFolders, 'writeFolders')
  }
}

/* Whether `command` is the ask command of the line `askLine`: the first line exactly that line followed by
 * ` <<'DQ_ASK'`, the third line exactly DQ_ASK, between them one line that is not DQ_ASK, and one line feed at the end at
 * most. */
function isAskCall (command, askLine) {
  if (typeof command !== 'string' || !askLine) return false
  let text = command
  if (text.endsWith('\r\n')) text = text.slice(0, -2)
  else if (text.endsWith('\n')) text = text.slice(0, -1)
  const lines = text.split('\n')
  if (lines.length !== 3) return false
  return lines[0] === askLine + " <<'" + ASK_END + "'" && lines[2] === ASK_END && lines[1] !== ASK_END && lines[1].indexOf('\r') < 0
}

/* The commands of one shell line, each a list of words { text, root } where `root` marks a word that held the plugin-root
 * form, which `text` holds expanded to `root`; or { refused } naming the first thing the line holds that a session under
 * an allow-list may not run. */
function shellCommands (line, root) {
  const text = String(line)
  if (/[\r\n]/.test(text)) return { refused: 'the command is not one shell line' }
  const commands = [[]]
  let word = null
  // The one redirection a line may hold: `>` and one file after it, ending the line.
  let redirectAt = null
  const end = function () { if (word !== null) { commands[commands.length - 1].push(word); word = null } }
  const add = function (s) { if (word === null) word = { text: '', root: false }; word.text += s }
  const rootAt = function (i) {
    for (const f of ROOT_FORMS) {
      if (text.startsWith(f, i) && !(f === '$CLAUDE_PLUGIN_ROOT' && /[A-Za-z0-9_]/.test(text.charAt(i + f.length)))) return f
    }
    return null
  }
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i)
    if (c === ' ' || c === '\t') { end(); continue }
    if (c === "'") {
      const close = text.indexOf("'", i + 1)
      if (close < 0) return { refused: 'a quote stands open' }
      add(text.slice(i + 1, close))
      i = close
      continue
    }
    if (c === '"') {
      add('')
      let j = i + 1
      for (; j < text.length && text.charAt(j) !== '"'; j++) {
        const d = text.charAt(j)
        if (d === '$') {
          const f = rootAt(j)
          if (!f) return { refused: 'a variable expansion' }
          word.text += fwd(root); word.root = true; j += f.length - 1
          continue
        }
        if (d === '`') return { refused: 'a command substitution' }
        if (d === '\\' || d === '!') return { refused: 'an escape or a history mark' }
        word.text += d
      }
      if (j >= text.length) return { refused: 'a quote stands open' }
      i = j
      continue
    }
    if (c === '&' && text.charAt(i + 1) === '&') { end(); commands.push([]); i++; continue }
    if (c === '|' && text.charAt(i + 1) === '|') { end(); commands.push([]); i++; continue }
    if (c === ';') { end(); commands.push([]); continue }
    if (c === '|') return { refused: 'a pipe' }
    if (c === '&') return { refused: 'a background job' }
    if (c === '>' && word === null && redirectAt === null && !/[>&|]/.test(text.charAt(i + 1))) { redirectAt = { cmd: commands.length - 1, at: commands[commands.length - 1].length }; continue }
    if (c === '<' || c === '>') return { refused: text.startsWith('<<', i) ? 'a here-document' : 'a redirection' }
    if (c === '`') return { refused: 'a command substitution' }
    if (c === '$') {
      if (text.charAt(i + 1) === '(') return { refused: 'a command substitution' }
      const f = rootAt(i)
      if (!f) return { refused: 'a variable expansion' }
      if (ROOT_UNSAFE.test(String(root))) return { refused: 'the plugin-root form unquoted, and the root holds a space or a glob character' }
      add(fwd(root)); word.root = true; i += f.length - 1
      continue
    }
    if (c === '(' || c === ')' || c === '{' || c === '}') return { refused: 'a subshell, a group or a brace expansion' }
    if (c === '*' || c === '?' || c === '[' || c === ']') return { refused: 'a glob' }
    if (c === '\\' || c === '!' || c === '~' || c === '#') return { refused: 'an escape, a history mark, a home folder or a comment' }
    add(c)
  }
  end()
  if (commands.some(function (cmd) { return cmd.length === 0 })) return { refused: 'an empty command beside an operator' }
  if (redirectAt === null) return { commands: commands }
  const last = commands[commands.length - 1]
  if (commands.length !== 1 || redirectAt.cmd !== 0 || redirectAt.at === 0 || last.length !== redirectAt.at + 1 || last[redirectAt.at].root) return { refused: 'a redirection other than the output of one command into one file' }
  return { commands: commands, redirect: last.pop().text }
}

/* Whether the real path of `p`, read against `cwd`, stands inside one of `folders`. A path that does not stand is read by
 * the real path of its nearest folder that does. */
function inside (p, folders, cwd) {
  let abs = path.resolve(cwd, p)
  let rest = ''
  for (;;) {
    try { abs = path.join(fs.realpathSync.native(abs), rest); break } catch (e) {
      const up = path.dirname(abs)
      if (up === abs) break
      rest = path.join(path.basename(abs), rest)
      abs = up
    }
  }
  const at = same(abs)
  return folders.some(function (f) { const base = same(f); return at === base || at.startsWith(base + '/') })
}

/* The reason a Bash line falls outside the allow-list `list`, or null where the list admits it. */
function bashRefusal (command, list, root, cwd) {
  if (list.ask && isAskCall(command, list.ask)) return null
  const read = shellCommands(command, root)
  if (read.refused) return { code: 'shell-form', why: 'the line holds ' + read.refused }
  const cmds = read.commands
  for (const cmd of cmds) for (let i = 1; i < cmd.length; i++) if (cmd[i].root) return { code: 'shell-form', why: 'the line holds a variable expansion outside the launcher\'s place' }
  // The reading forms: one command alone, its output unredirected.
  if (read.redirect === undefined && cmds.length === 1 && !cmds[0][0].root && (cmds[0][0].text === 'sed' || cmds[0][0].text === 'wc')) {
    const w = cmds[0].map(function (x) { return x.text })
    let operands = null
    if (w[0] === 'sed' && w[1] === '-n' && w.length === 4) {
      const form = list.readOnly.find(function (f) { return READ_FORMS[f] && READ_FORMS[f].test(w[2]) })
      if (!form) return { code: 'read-form', why: 'the sed script is no print script of digits this allow-list names' }
      operands = [w[3]]
    } else if (w[0] === 'wc' && w[1] === '-l' && w.length >= 3 && list.readOnly.indexOf('wc -l') >= 0) {
      operands = w.slice(2)
    } else return { code: 'read-form', why: 'the command is no reading form this allow-list names' }
    for (const o of operands) {
      if (o.startsWith('-') || !o) return { code: 'read-form', why: 'an operand is an option' }
      if (CLIMBS.test(o)) return { code: 'read-folder', why: 'a file operand holds a .. part' }
      if (process.platform === 'win32' && DRIVELESS.test(o)) return { code: 'read-folder', why: 'a file operand is rooted with no drive letter' }
      if (!inside(o, list.readFolders, cwd)) return { code: 'read-folder', why: 'a file operand stands outside the read folders' }
    }
    return null
  }
  for (const cmd of cmds) {
    const p = cmd[0].text
    if (!path.isAbsolute(p) || CLIMBS.test(p) || (process.platform === 'win32' && DRIVELESS.test(p)) || list.programs.indexOf(same(path.resolve(p))) < 0) return { code: 'shell-program', why: 'a command runs a program outside the allow-list' }
  }
  if (read.redirect !== undefined) {
    // An append prints the record's number and mark to the session, which reads them there, so its output stays unredirected.
    if (cmds[0].length > 1 && cmds[0][1].text === 'append') return { code: 'shell-form', why: 'the output of an append is redirected, and its record lines stay in the session' }
    const f = read.redirect
    if (!path.isAbsolute(f) || CLIMBS.test(f) || (process.platform === 'win32' && DRIVELESS.test(f))) return { code: 'write-folder', why: 'the redirected file is no absolute path, or holds a .. part' }
    if (!list.writeFolders.length || !inside(f, list.writeFolders, cwd)) return { code: 'write-folder', why: 'the redirected file stands outside the write folders' }
  }
  return null
}

/* The guard of the allow-list `list` over one call { id, name, arguments }: null where the list admits it, else
 * { code, why }. `root` is the package's root and `cwd` the working folder the session's shell starts in. */
function callRefusal (call, list, root, cwd) {
  const name = call && call.name
  if (list.tools.indexOf(name) >= 0) return null
  let args = call.arguments
  if (typeof args === 'string') { try { args = JSON.parse(args) } catch (e) { args = null } }
  if (name === 'Bash' && (list.ask || list.programs.length || list.readOnly.length)) {
    if (!args || typeof args.command !== 'string') return { code: 'shell-form', why: 'the call names no command' }
    return bashRefusal(args.command, list, root, cwd)
  }
  if (name === 'Write' && list.writeFolders.length) {
    if (!args || typeof args.file_path !== 'string' || !args.file_path) return { code: 'write-folder', why: 'the call names no file' }
    return inside(args.file_path, list.writeFolders, cwd) ? null : { code: 'write-folder', why: 'the file stands outside the write folders' }
  }
  return { code: 'tool-not-allowed', why: 'the tool stands outside the allow-list' }
}

/* The names of the tools the list lets the model call at all: those under `tools`, Bash where a shell form is admitted,
 * and Write where a write folder is named. */
function offeredNames (list) {
  const out = list.tools.slice()
  if (list.ask || list.programs.length || list.readOnly.length) out.push('Bash')
  if (list.writeFolders.length) out.push('Write')
  return out
}

/* The token figure of one response body: total_tokens where the endpoint reports it, else prompt_tokens and
 * completion_tokens added, else 0. A figure that is no whole number of 0 or more counts as none. */
function tokensOf (body) {
  const u = body && body.usage
  if (!u || typeof u !== 'object') return 0
  const count = function (x) { return Number.isSafeInteger(x) && x >= 0 }
  if (count(u.total_tokens)) return u.total_tokens
  return (count(u.prompt_tokens) ? u.prompt_tokens : 0) + (count(u.completion_tokens) ? u.completion_tokens : 0)
}

/* The token cap `cap` over the fetch `inner`: { fetch, reached, used }. The fetch hands each request to `inner` until the
 * figures the endpoint reported reach the cap, and refuses every request after the answer that reached it, sending
 * nothing; `onRefused`, where given, hears each refusal before the fetch throws. */
function tokenCap (cap, inner, onRefused) {
  const state = { used: 0, reached: false }
  async function capped (url, init) {
    if (state.reached) {
      const e = new Error('the session reached its token cap: the endpoint reported ' + state.used + ' token(s), at or above the cap of ' + cap + ', and no further request was sent')
      e.tokenCap = { cap: cap, used: state.used }
      if (onRefused) { try { onRefused(e.tokenCap) } catch (_) { /* the refusal stands whatever its record does */ } }
      throw e
    }
    const res = await inner(url, init)
    if (!res || !res.ok) return res
    const text = await res.text()
    let body = null
    try { body = JSON.parse(text) } catch (e) { /* the transport names a body that does not read */ }
    state.used += tokensOf(body)
    if (state.used >= cap) state.reached = true
    return { ok: res.ok, status: res.status, headers: res.headers, text: async function () { return text } }
  }
  return { fetch: capped, reached: function () { return state.reached }, used: function () { return state.used } }
}

module.exports = { readAllowList, isAskCall, shellCommands, bashRefusal, callRefusal, offeredNames, tokensOf, tokenCap, READ_FORMS, ASK_END }
