require("dotenv").config();
const express = require("express");
const Anthropic = require("@anthropic-ai/sdk");
const path = require("path");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const anthropic = new Anthropic();

const FLIPLET_API = "https://api.fliplet.com";
const FLIPLET_TOKEN = process.env.FLIPLET_API_TOKEN;
const DEFAULT_APP_ID = process.env.FLIPLET_APP_ID;

const tools = [
  {
    name: "list_apps",
    description:
      "List all Fliplet apps the current user has access to. Returns app id, name, and other metadata.",
    input_schema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "list_data_sources",
    description:
      "List data sources for a given Fliplet app. If no appId is provided the default app from the environment is used.",
    input_schema: {
      type: "object",
      properties: {
        appId: {
          type: "number",
          description:
            "The Fliplet app ID. Optional — defaults to FLIPLET_APP_ID env var.",
        },
      },
      required: [],
    },
  },
  {
    name: "get_data_source",
    description:
      "Get metadata and column definitions for a specific data source by its ID.",
    input_schema: {
      type: "object",
      properties: {
        dataSourceId: {
          type: "number",
          description: "The data source ID to retrieve.",
        },
      },
      required: ["dataSourceId"],
    },
  },
  {
    name: "query_data_source_entries",
    description:
      "Query entries from a Fliplet data source. Supports optional where filters and limit.",
    input_schema: {
      type: "object",
      properties: {
        dataSourceId: {
          type: "number",
          description: "The data source ID to query.",
        },
        where: {
          type: "object",
          description:
            'Optional filter object, e.g. {"Status":"Active"}. Keys are column names.',
        },
        limit: {
          type: "number",
          description: "Max number of entries to return. Defaults to 50.",
        },
      },
      required: ["dataSourceId"],
    },
  },
  {
    name: "list_media",
    description:
      "List media folders and files for a Fliplet app. If no appId is provided the default app is used.",
    input_schema: {
      type: "object",
      properties: {
        appId: {
          type: "number",
          description:
            "The Fliplet app ID. Optional — defaults to FLIPLET_APP_ID env var.",
        },
      },
      required: [],
    },
  },
];

// ---------- Execute a single Fliplet API tool call ----------

async function executeTool(name, input) {
  const headers = { Auth: FLIPLET_TOKEN };

  try {
    switch (name) {
      case "list_apps": {
        const res = await fetch(`${FLIPLET_API}/v1/apps`, { headers });
        return await res.json();
      }

      case "list_data_sources": {
        const appId = input.appId || DEFAULT_APP_ID;
        const url = appId
          ? `${FLIPLET_API}/v1/data-sources?appId=${appId}`
          : `${FLIPLET_API}/v1/data-sources`;
        const res = await fetch(url, { headers });
        return await res.json();
      }

      case "get_data_source": {
        const res = await fetch(
          `${FLIPLET_API}/v1/data-sources/${input.dataSourceId}`,
          { headers },
        );
        return await res.json();
      }

      case "query_data_source_entries": {
        const body = {};
        if (input.where) body.where = input.where;
        body.limit = input.limit || 50;

        const res = await fetch(
          `${FLIPLET_API}/v1/data-sources/${input.dataSourceId}/data/query`,
          {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
        );
        return await res.json();
      }

      case "list_media": {
        const appId = input.appId || DEFAULT_APP_ID;
        const url = appId
          ? `${FLIPLET_API}/v1/media?appId=${appId}`
          : `${FLIPLET_API}/v1/media`;
        const res = await fetch(url, { headers });
        return await res.json();
      }

      default:
        return { error: `Unknown tool: ${name}` };
    }
  } catch (err) {
    return { error: err.message };
  }
}

// ---------- Chat endpoint ----------

app.post("/api/chat", async (req, res) => {
  try {
    const { message, history } = req.body;

    // Build messages array from history + new user message
    const messages = Array.isArray(history) ? [...history] : [];
    messages.push({ role: "user", content: message });

    const systemPrompt = [
      "You are a helpful assistant that answers questions about a user's Fliplet app data.",
      `The default Fliplet app ID is ${DEFAULT_APP_ID}.`,
      "Use the provided tools to look up apps, data sources, entries, and media files.",
      "Always call a tool when you need live data — never guess or fabricate Fliplet data.",
      "Present results clearly, using tables or lists when appropriate.",
    ].join(" ");

    // Initial Claude request
    let response = await anthropic.messages.create({
      model: "claude-sonnet-4-5-20250929",
      max_tokens: 4096,
      system: systemPrompt,
      tools,
      messages,
    });

    // Tool-use loop: keep going while Claude wants to call tools
    while (response.stop_reason === "tool_use") {
      const assistantContent = response.content;
      messages.push({ role: "assistant", content: assistantContent });

      // Execute every tool_use block in this response
      const toolResults = [];
      for (const block of assistantContent) {
        if (block.type === "tool_use") {
          const result = await executeTool(block.name, block.input);
          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: JSON.stringify(result),
          });
        }
      }

      messages.push({ role: "user", content: toolResults });

      // Send results back to Claude
      response = await anthropic.messages.create({
        model: "claude-sonnet-4-5-20250929",
        max_tokens: 4096,
        system: systemPrompt,
        tools,
        messages,
      });
    }

    // Extract final text reply
    const reply = response.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n");

    // Return reply + updated history so client can maintain conversation
    messages.push({ role: "assistant", content: response.content });

    res.json({ reply, history: messages });
  } catch (err) {
    console.error("Chat error:", err);
    res.status(500).json({ error: err.message });
  }
});

// ---------- Start ----------

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
