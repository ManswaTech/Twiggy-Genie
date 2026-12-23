// server/server.js
import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import authRoutes, { requireAuth } from "./routes/authRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";
import { handleMcpRequest } from "./mcp/mcpServer.js";
import * as twiggy from "./services/twiggyService.js";

dotenv.config();

process.on("unhandledRejection", (reason) => {
  console.error("[UNHANDLED REJECTION]", reason);
});
process.on("uncaughtException", (err) => {
  console.error("[UNCAUGHT EXCEPTION]", err);
});

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL || "*" }));
app.use(express.json());

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// Health checks
app.get("/health", (_, res) => res.json({ status: "ok" }));
app.get("/api/health", (_, res) => res.json({ status: "ok" }));

// Auth & Eval Token
app.use("/api", authRoutes);

// Commerce REST API
app.get("/api/restaurants", requireAuth, asyncHandler(async (req, res) => {
  res.json(await twiggy.searchRestaurants(req.user, req.query));
}));
app.get("/api/restaurants/:id/menu", requireAuth, asyncHandler(async (req, res) => {
  res.json(await twiggy.getMenu(req.user, { restaurant_id: req.params.id, ...req.query }));
}));
app.get("/api/cart", requireAuth, asyncHandler(async (req, res) => {
  res.json(await twiggy.viewCart(req.user));
}));
app.post("/api/cart/add", requireAuth, asyncHandler(async (req, res) => {
  res.json(await twiggy.addToCart(req.user, req.body));
}));
app.post("/api/orders/preview", requireAuth, asyncHandler(async (req, res) => {
  res.json(await twiggy.previewOrder(req.user));
}));
app.post("/api/orders/place", requireAuth, asyncHandler(async (req, res) => {
  res.json(await twiggy.placeOrder(req.user, req.body));
}));
app.get("/api/orders/:id", requireAuth, asyncHandler(async (req, res) => {
  res.json(await twiggy.trackOrder(req.user, { order_id: req.params.id }));
}));

// Genie Streaming Chat
app.use("/api", chatRoutes);

// Remote MCP Server (Streamable HTTP + Bearer auth)
app.post("/mcp", requireAuth, asyncHandler(handleMcpRequest));

// JSON 404 for unknown API routes
app.use("/api", (_, res) => {
  res.status(404).json({ error: "API route not found" });
});

// Global JSON error handler
app.use((err, req, res, _next) => {
  console.error(`[API ERROR] ${req.method} ${req.originalUrl}:`, err);
  if (res.headersSent) return;
  res.status(err.status || 500).json({
    error: err.message || "Internal server error",
  });
});

const PORT = process.env.PORT || 5000;

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("MongoDB connected");
    app.listen(PORT, () => {
      console.log(`Twiggy Genie backend running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("MongoDB connection failed:", err.message);
    process.exit(1);
  });
