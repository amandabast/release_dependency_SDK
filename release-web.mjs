import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import MarkdownIt from "markdown-it";

const runFile = promisify(execFile);
const markdown = new MarkdownIt({ html: false }).disable("image");
markdown.validateLink = (url) => /^https?:\/\//i.test(url);
markdown.renderer.rules.table_open = () => '<div class="report-table"><table>\n';
markdown.renderer.rules.table_close = () => "</table></div>\n";
markdown.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
  const link = tokens[index];
  link.attrSet("target", "_blank");
  link.attrSet("rel", "noopener noreferrer");
  return renderer.renderToken(tokens, index, options);
};
const agentPath = fileURLToPath(new URL("./release-agent.mjs", import.meta.url));
const page = await readFile(new URL("./release-web.html", import.meta.url));
const host = "127.0.0.1";
const port = 3000;
const origin = `http://${host}:${port}`;
const timeframes = new Map([
  ["month", "one month"],
  ["two-weeks", "two weeks"],
  ["week", "one week"],
]);

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

async function handleRequest(request, response) {
  if (request.headers.host !== `${host}:${port}`) {
    return sendJson(response, 403, { error: "Open the form using its local address." });
  }

  if (request.method === "GET" && request.url === "/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(page);
    return;
  }

  if (request.method !== "POST" || request.url !== "/analyze") {
    return sendJson(response, 404, { error: "Page not found." });
  }

  if (request.headers.origin && request.headers.origin !== origin) {
    return sendJson(response, 403, { error: "Submit the form from its local address." });
  }

  if (request.headers["content-type"] !== "application/json") {
    return sendJson(response, 415, { error: "Expected a JSON form submission." });
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 4096) {
      request.resume();
      return sendJson(response, 413, { error: "The form submission is too large." });
    }
    chunks.push(chunk);
  }

  let input;
  try {
    input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return sendJson(response, 400, { error: "The form submission is invalid." });
  }

  const fleet = typeof input?.fleet === "string" ? input.fleet.trim().toUpperCase() : "";
  const fixVersion = typeof input?.fixVersion === "string" ? input.fixVersion.trim() : "";
  const timeframe = timeframes.get(input?.timeframe);
  if (!/^[A-Z][A-Z0-9_]*$/.test(fleet) || !fixVersion || /[\r\n]/.test(fixVersion) || !timeframe) {
    return sendJson(response, 400, { error: "Enter a Jira project key, a FixVersion, and a timeframe." });
  }

  if (!process.env.OPENAI_API_KEY || !process.env.JIRA_MCP_URL) {
    return sendJson(response, 503, {
      error: "Set OPENAI_API_KEY and JIRA_MCP_URL as described in the README, then restart the server.",
    });
  }

  const version = fixVersion.toLowerCase() === "next unpublished"
    ? "the next unpublished release"
    : `FixVersion ${JSON.stringify(fixVersion)}`;
  const prompt = `Analyze ${version} for Jira project ${fleet}. Use the timeframe from ${timeframe} before the release date through today.`;
  const { stdout } = await runFile(process.execPath, [agentPath, prompt], { windowsHide: true });
  const report = stdout.trim();
  sendJson(response, 200, { report, reportHtml: markdown.render(report) });
}

const server = createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    let message = "The release agent could not complete the analysis. Check its configuration and try again.";
    if (error.code === 4) {
      message = "Could not finish Atlassian OAuth. Run .\\start-release-web.cmd signin and complete the browser prompt.";
    } else if (error.code === 3) {
      message = "Jira MCP rejected the credentials. Check JIRA_MCP_TOKEN and, for a personal Atlassian token, JIRA_MCP_EMAIL.";
    } else if (error.code === 2) {
      message = "Could not connect to Jira MCP. Check JIRA_MCP_URL and network access.";
    }
    console.error(message);
    sendJson(response, 500, { error: message });
  });
});

server.on("error", (error) => {
  if (error.code !== "EADDRINUSE") throw error;
  console.error(`Port ${port} is already in use. If the form is open at ${origin}, stop its existing terminal with Ctrl+C before restarting.`);
  process.exitCode = 1;
});

server.listen(port, host, () => console.log(`Release agent form running at ${origin}`));
