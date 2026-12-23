// server/models/Confirmation.js (TTL expires in 5 minutes!)
import mongoose from "mongoose";

const confirmationSchema = new mongoose.Schema({
  confirmation_id: { type: String, required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  restaurant_id: String,
  items: Array,
  subtotal: Number,
  delivery_fee: Number,
  total: Number,
  eta_min: Number,
  requires_high_value_confirm: { type: Boolean, default: false },
  used: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now, expires: 300 }, // 5 min auto-expiry
});

export default mongoose.model("Confirmation", confirmationSchema);
