/**
 * Call the Astrato MCP server with a personal access token, without an MCP client.
 * Used by tools/layer.mjs to build the semantic layer and its questions.
 *
 *   ASTRATO_MCP_URL=<your Astrato origin>/mcp ASTRATO_PAT=<token> node tools/mcp.mjs              # list tools
 *   ASTRATO_MCP_URL=... ASTRATO_PAT=... node tools/mcp.mjs <tool> '<json-args>'               # call a tool
 *   ASTRATO_MCP_URL=... ASTRATO_PAT=... node tools/mcp.mjs <tool> @args.json                  # arguments from a file
 *
 * The token needs the semantic-layer scopes (sl:read, sl:write, sl:version) to author and publish.
 * It is read from the environment only and never printed.
 */
import { readFileSync } from 'node:fs';

const URL_MCP = process.env.ASTRATO_MCP_URL;
const token = process.env.ASTRATO_PAT;
if (!URL_MCP || !token) throw new Error('Set ASTRATO_MCP_URL (your Astrato origin + /mcp) and ASTRATO_PAT (a personal access token).');

let session;
let id = 0;

const post = (body) =>
  fetch(URL_MCP, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${token}`,
      ...(session ? { 'mcp-session-id': session } : {}),
    },
    body: JSON.stringify(body),
  });

async function rpc(method, params) {
  const response = await post({ jsonrpc: '2.0', id: ++id, method, params });
  session ??= response.headers.get('mcp-session-id') ?? undefined;
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} -> HTTP ${response.status}: ${text.slice(0, 400)}`);
  // A streamed answer can open with ': keepalive' comment lines before its event; read the data line.
  const dataLine = text.split('\n').find((line) => line.startsWith('data:'));
  const payload = dataLine ? JSON.parse(dataLine.slice(5)) : JSON.parse(text);
  if (payload.error) throw new Error(`${method} -> ${JSON.stringify(payload.error).slice(0, 400)}`);
  return payload.result;
}

await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'river-flood-levels-tools', version: '1.0.0' } });
await post({ jsonrpc: '2.0', method: 'notifications/initialized' });

const [tool, rawArgs] = process.argv.slice(2);
if (!tool) {
  const { tools } = await rpc('tools/list', {});
  console.log(tools.map((entry) => entry.name).join('\n'));
} else {
  const args = rawArgs ? JSON.parse(rawArgs.startsWith('@') ? readFileSync(rawArgs.slice(1), 'utf8') : rawArgs) : {};
  const result = await rpc('tools/call', { name: tool, arguments: args });
  const body = result.content?.find((item) => item.type === 'text')?.text ?? JSON.stringify(result);
  if (result.isError) {
    console.error('REFUSED:', body);
    process.exitCode = 1;
  } else {
    console.log(body);
  }
}
