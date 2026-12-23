// server/models/Cart.js
import mongoose from "mongoose";

const cartSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  restaurant_id: { type: String, default: null },
  items: [{
    dish_id: String,
    name: String,
    price: Number,
    quantity: Number,
    allergens: [String],
    diet: String,
  }],
}, { timestamps: true });

export default mongoose.model("Cart", cartSchema);
