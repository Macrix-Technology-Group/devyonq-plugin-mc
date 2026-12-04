/* mc-run: the corpus surface.
 * The read tools the package's skills name, each carrying the MCP original's name and argument shape, each mapped onto a
 * read of the plugin's client, `mc17 read <kind>`, which reads through DevyonQ with the person's own sign-in. The surface
 * holds no CanonQ address and no credential, and reads no variable of either: the client reads the corpus through the
 * harness gateway. The write tools are gone, because the
 * gate hooks refuse a CanonQ write: a skill writes through an mc17 command, which the Bash route runs.
 * An enforcement sibling: the runner's sanctioned block pins its sha256, because a corpus surface that quietly rewrites
 * a route is a way past the gate. */
'use strict'

/* A corpus refusal is a third outcome: a read the client answers with another exit than 0 returns to the model as
 * the tool result carrying the client's own words verbatim, journal outcome corpus-refused, no retry. The dispatcher
 * reads the { corpus, status, body } shape and tags the channel. */
function corpusError (status, body) {
  const e = new Error('corpus ' + status)
  e.corpus = true
  e.status = status
  e.body = typeof body === 'string' ? body : JSON.stringify(body)
  return e
}

/* The collection an argument names, under the MCP original's name or its alias. */
function collectionOf (args) {
  return (args && (args.targetSourceContainer || args.collectionId)) || null
}

function requireCollection (tool, args) {
  const c = collectionOf(args)
  if (typeof c !== 'string' || !c.trim()) {
    throw new Error(tool + ' names no collectionId, and the read of a collection takes its id. Name the collection and call again.')
  }
}

/* A value the client takes as one argument: a string with no line break, which is handed to the launcher as its own
 * word and never through a shell. */
function word (tool, field, v) {
  if (typeof v !== 'string' || !v.trim() || /[\r\n\0]/.test(v)) throw new Error(tool + ' needs ' + field + ' as one line of text')
  return v
}

/* opts.client(args) runs the plugin's launcher with `args` and answers { exit, stdout, stderr }. */
function makeSurface (opts) {
  const client = opts && opts.client
  async function read (argv) {
    if (typeof client !== 'function') throw new Error('the corpus surface was built with no client, so it reads nothing')
    const r = client(argv)
    if (r.exit !== 0) throw corpusError(r.exit === null ? 'client unanswered' : 'client exit ' + r.exit, String(r.stderr || r.stdout || '').trim())
    const text = String(r.stdout || '').replace(/\r?\n$/, '')
    try { return JSON.parse(text) } catch (_) { return { content: text } }
  }

  return {
    // get_document: the read of kind document. A pointer into a JSON asset has no read of the client.
    async get_document (args) {
      if (args && args.pointer) {
        throw new Error('the client carries no read by RFC 6901 pointer: read the document whole, or a record of a ledger with mc17 read record --ledger <id> --n <n> from the Bash tool')
      }
      return read(['read', 'document', '--id', word('get_document', 'documentId', (args && (args.documentId || args.id)) || '')])
    },
    // list_documents: the read of kind collection, which takes a collection id, never a title.
    async list_documents (args) {
      requireCollection('list_documents', args)
      return read(['read', 'collection', '--id', word('list_documents', 'collectionId', collectionOf(args))])
    },
    // search_documents: the read of kind search, corpus-wide. A caller that names a scope is refused by name, because
    // the read carries no scope; the skills' own rule stands: the search is a candidate generator and the exact title
    // comparison is the decision.
    async search_documents (args) {
      if (collectionOf(args) || (args && args.collection)) {
        throw new Error('search_documents was given a collection to scope to, and the read of kind search carries no scope. Search without a scope and compare the titles exactly, which is what the skills instruct.')
      }
      return read(['read', 'search', '--q', word('search_documents', 'query', (args && args.query) || '')])
    },
    // list_collections: the read of kind collections. The answer is large on a real corpus.
    async list_collections () {
      return read(['read', 'collections'])
    },
    // The three tools the client carries no read for. Each answers the named refusal so the model takes the path the
    // skill text actually writes, and the refusal text is a constant of this pinned sibling.
    async semantic_search () {
      throw new Error('the client carries no read for semantic_search; the Step 0.2 written path stops where search_documents also answered nothing, and this refusal makes that stop legible')
    },
    async search_by_facets () {
      throw new Error('the client carries no read for search_by_facets; record the value unvalidated as the skill orders where no call can answer')
    },
    async list_selected_documents () {
      throw new Error('the client carries no read for list_selected_documents; the source-priority list of the verification skill carries through its other sources')
    }
  }
}

/* The read tools' names, under the Claude-line spellings the gates match (mcp__canonq__<tool>), and the argument
 * shape each takes, which is what a model is handed as its tool set. No tool carries a governed write, so none
 * declares the document gate. The three tools with no read keep their shapes, so the printed table and the model's
 * tool set name every read tool the skills name, and their handlers answer the named refusal. */
const TOOLS = [
  { tool: 'get_document',
    gates: [],
    description: 'Read a document whole, through the plugin\'s client (mc17 read document).',
    args: { documentId: 'string', pointer: 'string, an RFC 6901 pointer; the client carries no pointer read and the call is refused' },
    required: ['documentId'] },
  { tool: 'list_documents',
    gates: [],
    description: 'List the documents of one collection, through the plugin\'s client (mc17 read collection).',
    args: { collectionId: 'string, the collection whose documents are listed' },
    required: ['collectionId'] },
  { tool: 'search_documents',
    gates: [],
    description: 'Full-text search across the whole corpus, through the plugin\'s client (mc17 read search). The read carries no scope, so naming a collection is refused; search wide and compare titles exactly.',
    args: { query: 'string' },
    required: ['query'] },
  { tool: 'list_collections',
    gates: [],
    description: 'List every collection the person reaches, through the plugin\'s client (mc17 read collections). The answer is large on a real corpus.',
    args: {},
    required: [] },
  { tool: 'semantic_search',
    gates: [],
    description: 'Meaning-based search. The client carries no read for it and the call answers a named refusal.',
    args: { query: 'string', collectionId: 'string, optional scope', limit: 'number' },
    required: ['query'] },
  { tool: 'search_by_facets',
    gates: [],
    description: 'Structured facet query. The client carries no read for it and the call answers a named refusal.',
    args: { properties: 'object, facet name to value', exact: 'boolean' },
    required: ['properties'] },
  { tool: 'list_selected_documents',
    gates: [],
    description: 'The documents selected in the application. The client carries no read for it and the call answers a named refusal.',
    args: {},
    required: [] }
]

/* Register every tool into a dispatch of the runner under its Claude Code spelling. */
function register (dispatchObj, opts) {
  const surface = makeSurface(opts)
  for (const t of TOOLS) {
    const name = 'mcp__canonq__' + t.tool
    dispatchObj.route(name, { gates: t.gates, bodyArm: null, typeFrom: null, decl: { description: t.description, args: t.args, required: t.required }, handler: function (args) { return surface[t.tool](args) } })
  }
  return { surface: surface, tools: TOOLS.map(function (t) { return 'mcp__canonq__' + t.tool }) }
}

module.exports = { makeSurface, register, corpusError, requireCollection, collectionOf, TOOLS }
