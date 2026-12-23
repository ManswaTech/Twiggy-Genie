\# Twiggy Genie — AI Food-Ordering Agent over MCP



Order food from any AI assistant (Claude Desktop, Cursor, MCP Inspector) or Twiggy's own Genie web app using a single authenticated \*\*Model Context Protocol (MCP)\*\* server backed by Node.js, Express, and MongoDB.



\## Live Links

\- \*\*Genie Web App (Frontend):\*\* `https://<your-vercel-url>.vercel.app`

\- \*\*Commerce API \& MCP Server (Backend):\*\* `https://<your-render-url>.onrender.com`

\- \*\*MCP Endpoint:\*\* `POST https://<your-render-url>.onrender.com/mcp`

\- \*\*Health Check:\*\* `GET https://<your-render-url>.onrender.com/health`



\## Getting a Test Token (Required Contract)

Automated tests and MCP clients can generate a fresh, isolated user profile with:



```bash

curl -X POST https://<your-render-url>\[.onrender.com/api/eval/token](https://.onrender.com/api/eval/token) \\

&#x20; -H "Content-Type: application/json" \\

&#x20; -d '{

&#x20;   "diet": "veg",

&#x20;   "allergens": \["peanuts"],

&#x20;   "city": "Bengaluru",

&#x20;   "budget": 500

&#x20; }'



