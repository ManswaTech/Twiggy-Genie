// server/models/Dish.js
import mongoose from "mongoose";

const dishSchema = new mongoose.Schema({
  dish_id: { type: String, required: true, unique: true },
  restaurant_id: { type: String, required: true, index: true },
  name: String,
  category: String,
  price: Number,
  diet: { type: String, enum: ["veg", "jain", "eggetarian", "nonveg"], default: "veg" },
  jain_friendly: { type: Boolean, default: false },
  spice_level: { type: String, enum: ["mild", "medium", "spicy"], default: "medium" },
  allergens: { type: [String], default: [] },
  prep_time_min: { type: Number, default: 15 },
  rating: { type: Number, default: 4.0 },
  available: { type: Boolean, default: true },
});

export default mongoose.model("Dish", dishSchema);
