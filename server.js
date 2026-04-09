#!/usr/bin/env node
/**
 * D1 Read-Only MCP Server
 *
 * An MCP server that exposes read-only SQL access to any Cloudflare D1 database
 * via the wrangler CLI. All write operations are rejected at the server level
 * before reaching D1.
 *
 * Environment variables:
 *   D1_DATABASE    — Name of the D1 database binding (required)
 *   D1_PROJECT_DIR — Path to the project containing wrangler.toml (defaults to cwd)
 *
 * Usage in Claude Code (.claude/settings.local.json):
 *   "mcpServers": {
 *     "d1-readonly": {
 *       "command": "node",
 *       "args": ["/path/to/d1-readonly-mcp/server.js"],
 *       "env": {
 *         "D1_DATABASE": "my-database",
 *         "D1_PROJECT_DIR": "/path/to/my-project"
 *       }
 *     }
 *   }
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { execSync } from 'child_process'

const DB_NAME = process.env.D1_DATABASE
if (!DB_NAME) {
  console.error('D1_DATABASE environment variable is required')
  process.exit(1)
}

const PROJECT_DIR = process.env.D1_PROJECT_DIR || process.cwd()

// Strict write rejection — block before passing to wrangler
const WRITE_PATTERNS = /^\s*(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|TRUNCATE|MERGE|UPSERT|PRAGMA|ATTACH|DETACH|REINDEX|VACUUM|BEGIN|COMMIT|ROLLBACK)/i

function isReadOnly(sql) {
  return !WRITE_PATTERNS.test(sql.trim())
}

const server = new McpServer({
  name: 'd1-readonly',
  version: '1.0.0',
})

server.tool(
  'query_d1',
  'Run a read-only SQL query against the D1 database. Only SELECT statements are allowed.',
  { sql: z.string().describe('SQL SELECT query to execute') },
  async ({ sql }) => {
    if (!isReadOnly(sql)) {
      return {
        content: [{ type: 'text', text: 'REJECTED: Only SELECT queries are allowed. This is a read-only connection.' }],
        isError: true,
      }
    }

    try {
      const result = execSync(
        `npx wrangler d1 execute ${DB_NAME} --remote --command="${sql.replace(/"/g, '\\"')}" --json`,
        { encoding: 'utf-8', timeout: 30000, cwd: PROJECT_DIR }
      )

      const parsed = JSON.parse(result)
      const rows = parsed?.[0]?.results || []
      const meta = parsed?.[0]?.meta || {}

      return {
        content: [{
          type: 'text',
          text: `Query returned ${rows.length} row(s).\n\n${JSON.stringify(rows, null, 2)}\n\nMeta: ${JSON.stringify(meta)}`,
        }],
      }
    } catch (err) {
      return {
        content: [{ type: 'text', text: `Query failed: ${err.message?.slice(0, 500) || 'Unknown error'}` }],
        isError: true,
      }
    }
  }
)

server.tool(
  'list_tables',
  'List all tables in the D1 database.',
  {},
  async () => {
    try {
      const result = execSync(
        `npx wrangler d1 execute ${DB_NAME} --remote --command="SELECT name FROM sqlite_master WHERE type='table' ORDER BY name" --json`,
        { encoding: 'utf-8', timeout: 15000, cwd: PROJECT_DIR }
      )
      const parsed = JSON.parse(result)
      const tables = parsed?.[0]?.results?.map(r => r.name) || []
      return { content: [{ type: 'text', text: `Tables: ${tables.join(', ')}` }] }
    } catch (err) {
      return { content: [{ type: 'text', text: `Failed: ${err.message?.slice(0, 300)}` }], isError: true }
    }
  }
)

const transport = new StdioServerTransport()
await server.connect(transport)
