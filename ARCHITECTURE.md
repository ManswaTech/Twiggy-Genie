# Twiggy Genie — Architecture Overview

## End-to-End Request Flow

1. **React/Vite Client (`client/`)**
   - Stores an isolated JWT per user session in `localStorage` (`twiggy_token`).
   - Sends chat prompts to `POST /api/chat` and reads real-time Server-Sent Events (`getReader()`).
   - Displays tool-call badges, clickable restaurant/dish cards, guardrail shield badges, Live Cart controls, and auto-polling Order Status tracking (`GET /api/orders/:id`).

2. **Express Backend (`server/`)**
   - **`POST /api/eval/token`**: Issues an isolated, signed JWT encoding user preferences (`diet`, `allergens`, `city`, `budget`).
   - **`POST /api/chat`**: Orchestrates the Gemini agent loop, streams tokens and tool events over SSE.
   - **`POST /mcp`**: Exposes 8 MCP Streamable HTTP tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).

3. **Code-Enforced Guardrails (`twiggyService.js`)**
   - **Allergen & Diet Filtering**: Blocks `peanut`/`peanuts`, `jain`/`veg`/`nonveg` violations before items enter the cart.
   - **Two-Step Order Confirmation**: `preview_order` creates a 5-minute single-use `confirmation_id` in MongoDB; `place_order` rejects any missing, expired, or reused ID.
   - **High-Value Protection**: Totals `> ₹2,000` require explicit `high_value_confirmed: true`.
   - **Prompt Injection Defense**: Restaurant descriptions are sanitized (`[REDACTED]`) and wrapped in `<restaurant_data>` tags.

4. **Data & Persistence (MongoDB)**
   - Stores users, restaurants, dishes, carts, single-use confirmation documents, and simulated order lifecycles (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
