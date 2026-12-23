import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  name: { type: String, default: "Twiggy User" },
  address: { type: String, default: "MG Road, Bengaluru" },
  city: { type: String, default: "Bengaluru" },
  diet: {
    type: String,
    enum: ["veg", "jain", "eggetarian", "nonveg"],
    default: "veg",
  },
  allergens: { type: [String], default: [] },
  budget: { type: Number, default: 500 },
}, { timestamps: true });

export default mongoose.model("User", userSchema);
