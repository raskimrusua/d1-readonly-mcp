# d1-readonly-mcp

An [MCP](https://modelcontextprotocol.io) server that gives Claude (or any MCP client) read-only SQL access to a [Cloudflare D1](https://developers.cloudflare.com/d1/) database.

All queries are validated server-side before execution — write operations (`INSERT`, `UPDATE`, `DELETE`, `DROP`, etc.) are rejected before they ever reach D1.

## Why

When using Claude Code or other AI tools with production databases, you want the AI to be able to query data for context without any risk of modification. This server enforces that boundary at the MCP layer.

## Setup

### Prerequisites

- Node.js 18+
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/) authenticated with your Cloudflare account
- A `wrangler.toml` in your project with a D1 binding

### Install

```bash
git clone https://github.com/raskimrusua/d1-readonly-mcp.git
cd d1-readonly-mcp
npm install
```

### Configure

Add the server to your Claude Code settings (`.claude/settings.local.json`):

```json
{
  "mcpServers": {
    "d1-readonly": {
      "command": "node",
      "args": ["/path/to/d1-readonly-mcp/server.js"],
      "env": {
        "D1_DATABASE": "my-database",
        "D1_PROJECT_DIR": "/path/to/project-with-wrangler-toml"
      }
    }
  }
}
```

### Environment Variables

| Variable | Required | Description |
|---|---|---|
| `D1_DATABASE` | Yes | Name of your D1 database (must match a binding in `wrangler.toml`) |
| `D1_PROJECT_DIR` | No | Path to the directory containing `wrangler.toml`. Defaults to cwd |

## Tools

### `query_d1`

Execute a read-only SQL query against the D1 database.

```
query_d1({ sql: "SELECT * FROM users LIMIT 10" })
```

Returns query results as JSON with row count and metadata.

### `list_tables`

List all tables in the database.

```
list_tables()
```

Returns a comma-separated list of table names.

## Write Protection

The following statement types are blocked at the server level:

`INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `CREATE`, `REPLACE`, `TRUNCATE`, `MERGE`, `UPSERT`, `PRAGMA`, `ATTACH`, `DETACH`, `REINDEX`, `VACUUM`, `BEGIN`, `COMMIT`, `ROLLBACK`

Queries are checked via regex before being passed to wrangler. No write operation reaches D1.

## How It Works

```
Claude Code  →  MCP Protocol (stdio)  →  d1-readonly-mcp  →  wrangler d1 execute --remote
```

The server runs `wrangler d1 execute` under the hood, which means it uses your existing Cloudflare authentication and `wrangler.toml` bindings. No API tokens are needed beyond what wrangler already has.

## License

MIT
