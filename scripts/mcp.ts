// Local, stateless stdio interface. Never execute the prompts or access a repo.
import { createInterface } from "node:readline";
import { toPlaybook } from "../src/schema.ts";
import { loadEntries } from "./validate.ts";
import {
  dimensions,
  dispatch,
  createFilter,
  parseFilters,
  wrap,
  wrappers,
} from "../src/engine.ts";

const catalog = loadEntries().map(toPlaybook);
const filter = createFilter(catalog);
const ids = catalog.map((p) => p.id);
const tool = (
  name: string,
  description: string,
  properties: object,
  required: string[] = [],
) => ({
  name,
  description,
  inputSchema: {
    type: "object",
    properties,
    required,
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true },
});
const tools = [
  tool("search", "Search playbooks. Combine filters to narrow the results.", {
    q: { type: "string" },
    ...Object.fromEntries(
      Object.entries(dimensions).map(([k, v]) => [
        k,
        { type: "string", enum: v },
      ]),
    ),
  }),
  tool(
    "playbook",
    "Get prompt, credits and source excerpts by ID.",
    {
      id: { type: "string", enum: ids },
      wrapper: { type: "string", enum: wrappers },
    },
    ["id"],
  ),
  tool(
    "burn_plan",
    "Order playbooks and return one dispatcher prompt.",
    {
      ids: { type: "array", items: { type: "string", enum: ids }, minItems: 1 },
    },
    ["ids"],
  ),
];
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function lookup(id: unknown) {
  const p = catalog.find((item) => item.id === id);
  if (!p) throw Error("Unknown playbook");
  return p;
}
function call({ name, arguments: args = {} }: Record<string, unknown>) {
  const tool = tools.find((item) => item.name === name);
  if (!tool || !record(args)) throw Error("Invalid tool or arguments");
  const { required, properties } = tool.inputSchema;
  if (
    required.some((k) => !Object.hasOwn(args, k)) ||
    Object.keys(args).some((k) => !Object.hasOwn(properties, k))
  )
    throw Error("Missing or unknown tool argument");
  if (name === "search") {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(args)) {
      if (typeof value !== "string") throw Error("Expected a string filter");
      query.set(key, value);
    }
    const params = parseFilters(query);
    if (Object.keys(args).some((k) => k !== "q" && !Object.hasOwn(params, k)))
      throw Error("Invalid filter");
    return filter(params).map(
      ({ id, title, summary, size, safety, category, agent }) => ({
        id,
        title,
        summary,
        size,
        safety,
        category,
        agent,
      }),
    );
  }
  if (name === "playbook") {
    const p = lookup(args.id);
    const { wrapper = wrappers[0] } = args;
    const target = wrappers.find((w) => w === wrapper);
    if (!target) throw Error("Unknown wrapper");
    return { ...p, prompt: wrap(p, target) };
  }
  if (name === "burn_plan" && Array.isArray(args.ids) && args.ids.length)
    return dispatch(args.ids.map(lookup));
  throw Error("Expected search, playbook or burn_plan with valid arguments");
}
const send = (payload: object) =>
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...payload }) + "\n");
for await (const line of createInterface({ input: process.stdin })) {
  let request: unknown;
  try {
    request = JSON.parse(line);
  } catch {
    send({ id: null, error: { code: -32700, message: "Invalid JSON" } });
    continue;
  }
  if (
    !record(request) ||
    request.jsonrpc !== "2.0" ||
    typeof request.method !== "string" ||
    (request.id !== undefined &&
      typeof request.id !== "string" &&
      typeof request.id !== "number")
  ) {
    send({ id: null, error: { code: -32600, message: "Invalid request" } });
    continue;
  }
  const { method, id, params = {} } = request;
  if (id === undefined) continue; // Notifications have no response.
  if (!record(params)) {
    send({ id, error: { code: -32602, message: "Expected named params" } });
    continue;
  }
  let result: object;
  if (method === "initialize")
    result = {
      protocolVersion: "2025-11-25",
      capabilities: { tools: {} },
      serverInfo: { name: "quotamaxxing", version: "1.0.0" },
    };
  else if (method === "ping") result = {};
  else if (method === "tools/list") result = { tools };
  else if (method === "tools/call") {
    try {
      const data = call(params);
      result = {
        content: [
          {
            type: "text",
            text: typeof data === "string" ? data : JSON.stringify(data),
          },
        ],
      };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Invalid arguments";
      send({ id, error: { code: -32602, message } });
      continue;
    }
  } else {
    send({ id, error: { code: -32601, message: "Method not found" } });
    continue;
  }
  send({ id, result });
}
