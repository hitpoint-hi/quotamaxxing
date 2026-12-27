// Local, stateless stdio interface. Never execute the prompts or access a repo.
import { createInterface } from "node:readline";
import { catalog } from "../src/catalog.ts";
import {
  dimensions,
  dispatch,
  filter,
  parseFilters,
  wrap,
  wrappers,
} from "../src/engine.ts";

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
function lookup(id: string) {
  const p = catalog.find((item) => item.id === id);
  if (!p) throw Error("Unknown playbook");
  return p;
}
function call(name: string, args: Record<string, unknown>) {
  if (name === "search") {
    const params = parseFilters(
      new URLSearchParams(Object.entries(args).map(([k, v]) => [k, String(v)])),
    );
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
    const p = lookup(String(args.id));
    const target = wrappers.find((w) => w === (args.wrapper ?? wrappers[0]));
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
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    send({ id: null, error: { code: -32700, message: "Invalid JSON" } });
    continue;
  }
  if (request?.id === undefined) continue;
  const { method, id, params } = request;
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
      const data = call(params.name, params.arguments ?? {});
      result = {
        content: [
          {
            type: "text",
            text: typeof data === "string" ? data : JSON.stringify(data),
          },
        ],
      };
    } catch (e) {
      result = {
        isError: true,
        content: [
          {
            type: "text",
            text: e instanceof Error ? e.message : "Invalid request",
          },
        ],
      };
    }
  } else {
    send({ id, error: { code: -32601, message: "Method not found" } });
    continue;
  }
  send({ id, result });
}
