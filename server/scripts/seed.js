import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import dotenv from "dotenv";
import Restaurant from "../models/Restaurant.js";
import Dish from "../models/Dish.js";

dotenv.config();

function mapSpiceLevel(level) {
  if (typeof level === "number") {
    if (level <= 2) return "mild";
    if (level === 3) return "medium";
    return "spicy";
  }
  return ["mild", "medium", "spicy"].includes(level) ? level : "medium";
}

function mapDiet(vegType, jainFriendly) {
  if (jainFriendly) return "jain";
  if (vegType === "veg") return "veg";
  if (vegType === "egg" || vegType === "eggetarian") return "eggetarian";
  return "nonveg";
}

async function seed() {
  await mongoose.connect(process.env.MONGO_URI);
  const rawRestaurants = JSON.parse(fs.readFileSync(path.resolve("data/restaurants.json"), "utf8"));
  const rawDishes = JSON.parse(fs.readFileSync(path.resolve("data/dishes.json"), "utf8"));

  const restaurants = rawRestaurants.map((r) => ({
    restaurant_id: r.id,
    name: r.name,
    city: r.city,
    cuisine: Array.isArray(r.cuisine) ? r.cuisine : [r.cuisine],
    rating: r.rating ?? 4.0,
    is_open: r.is_open ?? true,
    avg_prep_time_min: r.avg_prep_time_min ?? 20,
    distance_km: r.distance_km ?? 3,
    description: r.description ?? "",
  }));

  const dishes = rawDishes.map((d) => ({
    dish_id: d.id,
    restaurant_id: d.restaurant_id,
    name: d.name,
    category: d.category ?? "Main",
    price: d.price,
    diet: mapDiet(d.veg_type, d.jain_friendly),
    jain_friendly: Boolean(d.jain_friendly),
    spice_level: mapSpiceLevel(d.spice_level),
    allergens: d.allergens ?? [],
    prep_time_min: d.prep_minutes ?? 15,
    rating: d.rating ?? 4.0,
    available: d.available ?? true,
  }));

  await Restaurant.deleteMany({});
  await Dish.deleteMany({});
  await Restaurant.insertMany(restaurants);
  await Dish.insertMany(dishes);

  console.log(`Seeded ${restaurants.length} restaurants and ${dishes.length} dishes.`);
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
