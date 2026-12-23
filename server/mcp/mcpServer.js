// server/mcp/mcpServer.js
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import * as twiggy from "../services/twiggyService.js";

function createMcpServerForUser(user) {
  const server = new McpServer({ name: "twiggy-genie", version: "1.0.0" });

  const reply = (data) => ({
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  });

  server.tool("search_restaurants", {
    city: z.string().optional(),
    cuisine: z.string().optional(),
    min_rating: z.number().optional(),
    max_eta_min: z.number().optional(),
    only_open: z.boolean().optional(),
  }, async (args) => reply(await twiggy.searchRestaurants(user, args)));

  server.tool("get_menu", {
    restaurant_id: z.string(),
    max_price: z.number().optional(),
    spice_level: z.enum(["mild", "medium", "spicy"]).optional(),
  }, async (args) => reply(await twiggy.getMenu(user, args)));

  server.tool("add_to_cart", {
    dish_id: z.string(),
    quantity: z.number().int().min(1).default(1),
  }, async (args) => reply(await twiggy.addToCart(user, args)));

  server.tool("view_cart", {}, async () => reply(await twiggy.viewCart(user)));

  server.tool("preview_order", {}, async () => reply(await twiggy.previewOrder(user)));

  server.tool("place_order", {
    confirmation_id: z.string(),
    high_value_confirmed: z.boolean().optional(),
  }, async (args) => reply(await twiggy.placeOrder(user, args)));

  server.tool("track_order", { order_id: z.string() }, async (args) =>
    reply(await twiggy.trackOrder(user, args))
  );

  server.tool("cancel_order", { order_id: z.string() }, async (args) =>
    reply(await twiggy.cancelOrder(user, args))
  );

  return server;
}

export async function handleMcpRequest(req, res) {
  const server = createMcpServerForUser(req.user);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
