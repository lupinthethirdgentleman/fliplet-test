# Fliplet AI Chatbot

An AI chatbot that answers questions about your Fliplet app's data sources, entries, and media files. It uses Claude's tool-calling mechanism to query the Fliplet REST API on demand.

## Architecture

```
Browser (chat UI)  <-->  Node/Express Backend  <-->  Claude API (tool calling)
                              |
                              v
                        Fliplet REST API
```

1. You ask a question in the chat UI
2. The backend sends it to Claude along with Fliplet tool definitions
3. Claude decides which Fliplet API calls to make and returns `tool_use` blocks
4. The backend executes those calls against `https://api.fliplet.com`
5. Results are sent back to Claude, which produces a human-readable answer

All tools are **read-only** — no data is created, modified, or deleted.

## Prerequisites

- **Node.js** 18+
- **Anthropic API key** — get one at https://console.anthropic.com
- **Fliplet API token** — found in your Fliplet Studio under API tokens
- **Fliplet App ID** — the numeric ID of the app you want to explore

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Create your .env file
cp .env.example .env

# 3. Fill in your real keys in .env
#    ANTHROPIC_API_KEY=sk-ant-...
#    FLIPLET_API_TOKEN=eu--...
#    FLIPLET_APP_ID=123456

# 4. Start the server
npm start
```

The server runs at **http://localhost:3000**.

## Sample Questions

- "What apps do I have access to?"
- "List all data sources for my app"
- "Show me the columns in data source 12345"
- "How many entries are in data source 12345?"
- "Query data source 12345 where Status is Active"
- "What files are stored in the app?"

## Available Tools

| Tool | Fliplet Endpoint | Purpose |
|------|-----------------|---------|
| `list_apps` | `GET /v1/apps` | List all accessible apps |
| `list_data_sources` | `GET /v1/data-sources?appId=` | List data sources for an app |
| `get_data_source` | `GET /v1/data-sources/{id}` | Get data source metadata & columns |
| `query_data_source_entries` | `POST /v1/data-sources/{id}/data/query` | Query entries with filters & limit |
| `list_media` | `GET /v1/media?appId=` | List folders & files for an app |
