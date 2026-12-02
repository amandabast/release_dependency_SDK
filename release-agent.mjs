import { readFile } from "node:fs/promises";
import { Agent, MCPServerStreamableHttp, createMCPToolStaticFilter, run } from "@openai/agents";

const request = process.argv.slice(2).join(" ").trim();
const mcpUrl = process.env.JIRA_MCP_URL;
const readTools = (process.env.JIRA_READ_TOOLS ?? "")
  .split(",")
  .map((name) => name.trim())
  .filter(Boolean);

if (!request || !mcpUrl || !process.env.OPENAI_API_KEY) {
  throw new Error(
    'Set OPENAI_API_KEY and JIRA_MCP_URL, then run node release-agent.mjs "Analyze the next unpublished release for FLEET using the two-week window."',
  );
}

if (!readTools.includes("jira-get-issue-full")) {
  throw new Error(
    "Set JIRA_READ_TOOLS to the comma-separated Jira read tool names, including jira-get-issue-full from the prompt.",
  );
}

const instructions = await readFile(
  new URL("./release-agent-instructions.md", import.meta.url),
  "utf8",
);
const token = process.env.JIRA_MCP_TOKEN;
const jira = new MCPServerStreamableHttp({
  name: "Jira",
  url: mcpUrl,
  requestInit: token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  toolFilter: createMCPToolStaticFilter({ allowed: readTools }),
  cacheToolsList: true,
});

try {
  await jira.connect();
  const names = new Set((await jira.listTools()).map(({ name }) => name));
  const missing = readTools.filter((name) => !names.has(name));
  if (missing.length > 0) {
    throw new Error(`Configured Jira tools missing from the MCP server: ${missing.join(", ")}`);
  }

  const releaseAgent = new Agent({
    name: "Release Scope & Dependency Expert",
    instructions,
    mcpServers: [jira],
  });

  const result = await run(releaseAgent, request, { maxTurns: 60 });
  console.log(result.finalOutput);
} finally {
  await jira.close();
}
