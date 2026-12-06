# FlowSync MCP: local workspace snapshot

A read-only Model Context Protocol server over **stdio**. It lets a compatible local MCP host read project and task metadata from one curated FlowSync workspace snapshot. It does not connect to the live web app or Firebase.

## Quick start

Requirements: Node.js 20+ and npm. From the repository root:

```sh
npm --prefix mcp ci
npm --prefix mcp run smoke
```

The smoke test builds the server, spawns it as a child process, completes a real MCP handshake, and exercises tool discovery, project pagination, task filtering and lookup, and input/snapshot validation. The fixture data is fictional.

Configure the **local host** to launch Node with these arguments. This is a typical JSON configuration; the settings location and shape depend on the host.

```json
{
  "mcpServers": {
    "flowsync": {
      "command": "node",
      "args": [
        "/absolute/path/to/Flow-sync/mcp/dist/server.js",
        "--snapshot",
        "/absolute/path/to/Flow-sync/mcp/fixtures/workspace.sample.json",
        "--workspace",
        "demo-workspace"
      ]
    }
  }
}
```

Replace both paths with real absolute paths. If the host cannot find Node, use its absolute executable path. For a different snapshot, use its absolute path and its exact workspace ID. Use the direct Node command in the MCP host; npm's own stdout is not part of the protocol. Testing or using the package requires a local host and does not require signing in to FlowSync.

## Tools

| Tool | Inputs | Result |
| --- | --- | --- |
| `list_projects` | Optional `limit`, `offset` | Workspace and project page |
| `list_tasks` | Optional `projectId`, `status`, `limit`, `offset` | Workspace and matching task page |
| `get_task` | Required exact `taskId` | Workspace and one task, or not found |

List results preserve snapshot order. Page size defaults to 25 and is capped at 100. Start at offset 0 and use the returned `nextOffset`; `null` means no further page. Filters are exact and case-sensitive. There is no cross-workspace selector.

## Snapshot contract

See [the fixture](fixtures/workspace.sample.json) for a complete example. Where the app offers a local export, use a workspace export you selected and reviewed. Otherwise prepare an equivalent curated JSON file manually; a raw database dump or browser storage backup is not supported.

| JSON location | Allowed keys |
| --- | --- |
| Root | `format` (literal `flowsync-workspace-v1`), `workspace`, `projects`, `tasks` |
| Workspace | `id`, `name` |
| Project | `id`, `workspaceId`, `name`, `status` |
| Task | `id`, `workspaceId`, `projectId`, `title`, `status`, optional `priority`, optional `dueDate` |

All row workspace IDs must match the configured workspace; all tasks must reference projects present in the snapshot. IDs are unique within their type and up to 128 characters, beginning with a letter or digit and otherwise using letters, digits, hyphens or underscores. Names and titles are nonblank and up to 180 characters; status and priority are nonblank and up to 40. Due dates use `YYYY-MM-DD`; omit absent optionals rather than sending null. The snapshot is limited to 4 MiB of UTF-8 JSON, 1,000 projects and 5,000 tasks. Additional fields are rejected.

In particular, do not include payroll, contacts, assignee details, descriptions, comments, files, credential values, or tokens. Review names and titles themselves for sensitive information before loading them. Keep private snapshots out of Git; the package ignores `*.local.json` in its directory.

## Boundaries and production requirements

- The operator chooses the file and workspace at launch. Startup validates the whole snapshot and fails closed on schema, workspace, duplicate ID, or reference errors. Changing the snapshot requires restarting the server. A model cannot specify a file path or switch workspaces.
- The server has no network listener, outbound provider calls, credentials, write tools, or live synchronization. It does not itself transmit the snapshot elsewhere, but **your MCP host can send tool results to its configured model/provider**. Only attach a file appropriate for that host and model.
- This is an operator-scoped development connector, not production access control. A real shared FlowSync connector needs server-verified user authentication and membership on every query, explicit authorization scopes, tenant-separated storage, protected credentials, and auditing. Do not expose this stdio process as a shared HTTP service.

Reference: [official TypeScript SDK stdio serving](https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio) and [client connection guide](https://ts.sdk.modelcontextprotocol.io/v2/clients/connect).
