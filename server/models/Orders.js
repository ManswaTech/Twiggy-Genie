// server/models/Order.js
import mongoose from "mongoose";

const orderSchema = new mongoose.Schema({
  order_id: { type: String, required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  restaurant_id: String,
  restaurant_name: String,
  items: Array,
  total: Number,
  eta_min: Number,
  status: {
    type: String,
    enum: ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"],
    default: "PLACED",
  },
  status_history: [{ status: String, timestamp: { type: Date, default: Date.now } }],
}, { timestamps: true });

export default mongoose.model("Order", orderSchema);
