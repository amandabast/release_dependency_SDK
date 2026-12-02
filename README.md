# release_dependency_SDK

A command-line agent for assessing the scope, readiness, and cross-team dependencies of a Jira release. It uses the OpenAI Agents SDK and reads Jira data through a Model Context Protocol (MCP) server.

The report tracks issues added to or removed from a release, story point changes, workflow regressions, and blocked work. It also highlights late additions, applications that multiple squads are working on, and linked issues that could delay delivery. Findings cite Jira evidence, and the report identifies any gaps in the data.

## Setup

With Node.js and npm available, install the dependencies from the repository directory.

```sh
npm ci
```

For a shared setup, put these settings in `../.env` in the parent `Repos` folder. Check that the parent repository ignores the file before adding credentials. Node gives any variables already set in your terminal priority over values from the file.

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | API key used by the OpenAI Agents SDK. |
| `JIRA_MCP_URL` | URL of the Jira MCP server's Streamable HTTP endpoint. |
| `JIRA_CLOUD_ID` | Jira site Cloud ID passed to Jira tools that require a site. Save it once in the shared `Repos/.env` file. |
| `JIRA_MCP_AUTH` | Set to `oauth` to sign in to Atlassian through a browser. |
| `JIRA_MCP_TOKEN` | Token for servers configured to accept API credentials. |
| `JIRA_MCP_EMAIL` | Atlassian account email for personal API-token authentication. |

For Atlassian Rovo MCP, set `JIRA_MCP_URL=https://mcp.atlassian.com/v2/mcp` and `JIRA_MCP_AUTH=oauth` in the shared file. On Windows, run `.\start-release-web.cmd signin` and complete the Atlassian browser prompt. On other platforms, run `node --env-file=../.env release-agent.mjs --sign-in`. The OAuth bridge stores the login in your user profile and reuses it for later analyses.

If your organization enables API-token authentication, a personal token needs Jira read and search scopes and its owner's email. A service-account API key uses bearer authentication. See [Atlassian's authentication guide](https://developer.atlassian.com/cloud/rovo-mcp/guides/authentication-and-authorization/).

The agent discovers the tools exposed by the Jira MCP server using the configured connection.

## Run an analysis in the browser

On Windows, start or restart the website from the repository directory with:

```powershell
.\start-release-web.cmd
```

The launcher uses the standard Windows Node.js installation when available and loads the shared `../.env` file when present. You can also start the website directly with Node.

```sh
node --env-file=../.env release-web.mjs
```

If your terminal already has the settings, you can run `node release-web.mjs` directly.

Open [the release analysis form](http://127.0.0.1:3000). Enter the fleet's Jira project key, a FixVersion name (or `next unpublished`), and a timeframe. Select **Run analysis** to see the report on the page. Use **Print / Save PDF** in the report to export it through your browser. Press Ctrl+C in the terminal to stop the website.

## Run an analysis from the command line

Provide the Jira project key, a specific Fix Version or a request for the next unpublished release, and an analysis window. The supported windows start one month, two weeks, or one week before the release date and run through today. The selected Fix Version needs a release date.

```sh
node --env-file=../.env release-agent.mjs "Analyze the next unpublished release for FLEET using the two-week window."
```

Replace `FLEET` with your Jira project key. The agent prints the report to the terminal. For the full risk rules and report format, see [the release agent instructions](release-agent-instructions.md).
