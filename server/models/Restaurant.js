// server/models/Restaurant.js
import mongoose from "mongoose";

const restaurantSchema = new mongoose.Schema({
  restaurant_id: { type: String, required: true, unique: true },
  name: String,
  city: String,
  cuisine: [String],
  rating: Number,
  is_open: { type: Boolean, default: true },
  avg_prep_time_min: { type: Number, default: 20 },
  distance_km: { type: Number, default: 3 },
  description: { type: String, default: "" },
});

export default mongoose.model("Restaurant", restaurantSchema);
