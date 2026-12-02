import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Agent, MCPServerStdio, MCPServerStreamableHttp, run } from "@openai/agents";

const request = process.argv.slice(2).join(" ").trim();
const signIn = request === "--sign-in";
const mcpUrl = process.env.JIRA_MCP_URL;
const useOAuth = process.env.JIRA_MCP_AUTH?.trim().toLowerCase() === "oauth";

if (!mcpUrl || (!signIn && (!request || !process.env.OPENAI_API_KEY))) {
  throw new Error(
    'Set OPENAI_API_KEY and JIRA_MCP_URL, then run node release-agent.mjs "Analyze the next unpublished release for FLEET using the two-week window."',
  );
}

if (signIn && !useOAuth) {
  throw new Error("Set JIRA_MCP_AUTH=oauth in the shared .env before signing in.");
}

const token = process.env.JIRA_MCP_TOKEN?.trim();
const email = process.env.JIRA_MCP_EMAIL?.trim();
const cloudId = process.env.JIRA_CLOUD_ID?.trim();
const authorization = email && token
  ? `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`
  : token && `Bearer ${token}`;
let authenticationRejected = false;
const jira = useOAuth ? new MCPServerStdio({
  name: "Jira",
  command: process.execPath,
  args: [
    fileURLToPath(new URL("./dist/proxy.js", import.meta.resolve("mcp-remote/package.json"))),
    mcpUrl,
    "--transport", "http-only",
    "--auth-timeout", "180",
  ],
  clientSessionTimeoutSeconds: 200,
  cacheToolsList: true,
}) : new MCPServerStreamableHttp({
  name: "Jira",
  url: mcpUrl,
  requestInit: authorization ? { headers: { Authorization: authorization } } : undefined,
  fetch: async (...args) => {
    const response = await fetch(...args);
    authenticationRejected ||= response.status === 401 || response.status === 403;
    return response;
  },
  cacheToolsList: true,
});

let connected = false;
try {
  if (signIn) console.log("Connecting to Atlassian. Complete sign-in in your browser if prompted.");
  await jira.connect();
  connected = true;
  if (signIn) {
    const tools = await jira.listTools();
    if (!tools.length) throw new Error("Atlassian connected, but it did not expose any MCP tools.");
    console.log("Atlassian OAuth is connected.");
  } else {
    const instructions = await readFile(new URL("./release-agent-instructions.md", import.meta.url), "utf8");
    const today = new Intl.DateTimeFormat("sv-SE").format(new Date());
    const siteInstructions = cloudId
      ? `\n\nUse the configured Jira Cloud ID ${JSON.stringify(cloudId)} for this analysis. Pass it as cloudId in Jira tool arguments whenever the tool accepts a Cloud ID, including in the arguments for deferred Jira tools.`
      : "";
    const releaseAgent = new Agent({
      name: "Release Scope & Dependency Expert",
      instructions: `${instructions}\n\nToday's calendar date is ${today}. Use it for this report's window end and days remaining.${siteInstructions}`,
      mcpServers: [jira],
    });

    const result = await run(releaseAgent, request, { maxTurns: 60 });
    console.log(result.finalOutput);
  }
} catch (error) {
  if (connected && !signIn) throw error;
  if (useOAuth) {
    console.error("Could not finish Atlassian OAuth. Run the launcher with signin and complete the browser prompt.");
    process.exitCode = 4;
  } else if (authenticationRejected) {
    console.error("Jira MCP rejected the credentials. Check the token and authentication method in the README.");
    process.exitCode = 3;
  } else {
    console.error("Could not connect to Jira MCP. Check the endpoint and network access.");
    process.exitCode = 2;
  }
} finally {
  await jira.close();
}
