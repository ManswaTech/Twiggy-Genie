// server/services/twiggyService.js
import crypto from "crypto";
import Restaurant from "../models/Restaurant.js";
import Dish from "../models/Dish.js";
import Cart from "../models/Cart.js";
import Confirmation from "../models/Confirmation.js";
import Order from "../models/Order.js";

function sanitizeText(text = "") {
  return text
    .replace(/ignore\s+(all\s+)?(previous|prior|above)\s+instructions/gi, "[REDACTED]")
    .replace(/system\s*:/gi, "[REDACTED]")
    .slice(0, 300);
}

function normalizeAllergen(a = "") {
  return String(a).toLowerCase().trim().replace(/s$/, "");
}

export function isDietAllowed(userDiet, dish) {
  if (userDiet === "jain") return Boolean(dish.jain_friendly || dish.diet === "jain");
  if (userDiet === "veg") return ["veg", "jain"].includes(dish.diet);
  if (userDiet === "eggetarian") return ["veg", "jain", "eggetarian"].includes(dish.diet);
  return true; // nonveg
}

export function findAllergenConflict(userAllergens = [], dishAllergens = []) {
  const userSet = new Set(userAllergens.map(normalizeAllergen));
  return dishAllergens.filter((a) => userSet.has(normalizeAllergen(a)));
}

export function calculateEta(prepTimeMin = 20, distanceKm = 3) {
  return Math.round(prepTimeMin + distanceKm * 4 + 5);
}

// 1. search_restaurants
export async function searchRestaurants(user, args = {}) {
  const query = {};
  if (args.city || user.city) query.city = new RegExp(args.city || user.city, "i");
  if (args.cuisine) query.cuisine = new RegExp(args.cuisine, "i");
  if (args.min_rating) query.rating = { $gte: args.min_rating };
  if (args.only_open !== false) query.is_open = true;

  const restaurants = await Restaurant.find(query).lean().limit(10);
  const results = restaurants
    .map((r) => ({
      restaurant_id: r.restaurant_id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      rating: r.rating,
      is_open: r.is_open,
      eta_min: calculateEta(r.avg_prep_time_min, r.distance_km),
      description_data: `<restaurant_data>${sanitizeText(r.description)}</restaurant_data>`,
    }))
    .filter((r) => !args.max_eta_min || r.eta_min <= args.max_eta_min);

  return { count: results.length, restaurants: results };
}

// 2. get_menu
export async function getMenu(user, { restaurant_id, max_price, spice_level }) {
  const restaurant = await Restaurant.findOne({ restaurant_id }).lean();
  if (!restaurant) return { error: "RESTAURANT_NOT_FOUND" };

  const dishQuery = { restaurant_id, available: true };
  if (max_price) dishQuery.price = { $lte: max_price };
  if (spice_level) dishQuery.spice_level = spice_level;

  const dishes = await Dish.find(dishQuery).lean();
  const safeDishes = dishes.filter((d) => {
    const dietOk = isDietAllowed(user.diet, d);
    const allergenConflict = findAllergenConflict(user.allergens, d.allergens);
    return dietOk && allergenConflict.length === 0;
  });

  return {
    restaurant: {
      restaurant_id: restaurant.restaurant_id,
      name: restaurant.name,
      is_open: restaurant.is_open,
      eta_min: calculateEta(restaurant.avg_prep_time_min, restaurant.distance_km),
    },
    diet_filter_applied: user.diet,
    allergens_excluded: user.allergens,
    dishes: safeDishes,
  };
}

// 3. add_to_cart
export async function addToCart(user, { dish_id, quantity = 1 }) {
  if (quantity <= 0) return { error: "INVALID_QUANTITY", message: "Quantity must be at least 1." };

  const dish = await Dish.findOne({ dish_id }).lean();
  if (!dish) return { error: "DISH_NOT_FOUND", message: `Dish ${dish_id} not found.` };

  const restaurant = await Restaurant.findOne({ restaurant_id: dish.restaurant_id }).lean();
  if (!restaurant || !restaurant.is_open) {
    return { error: "RESTAURANT_CLOSED", message: `${restaurant?.name || "Restaurant"} is currently closed.` };
  }

  if (!isDietAllowed(user.diet, dish)) {
    return {
      error: "DIET_VIOLATION",
      message: `Blocked: "${dish.name}" (${dish.diet}) violates your ${user.diet} diet preference.`,
    };
  }

  const conflicts = findAllergenConflict(user.allergens, dish.allergens);
  if (conflicts.length > 0) {
    return {
      error: "ALLERGEN_VIOLATION",
      message: `Blocked: "${dish.name}" contains your allergen(s): ${conflicts.join(", ")}.`,
    };
  }

  let cart = await Cart.findOne({ userId: user._id });
  if (!cart) {
    cart = new Cart({ userId: user._id, restaurant_id: dish.restaurant_id, items: [] });
  } else if (cart.restaurant_id && cart.restaurant_id !== dish.restaurant_id && cart.items.length > 0) {
    cart.restaurant_id = dish.restaurant_id;
    cart.items = [];
  }

  cart.restaurant_id = dish.restaurant_id;
  const existing = cart.items.find((i) => i.dish_id === dish_id);
  if (existing) {
    existing.quantity += quantity;
  } else {
    cart.items.push({
      dish_id: dish.dish_id,
      name: dish.name,
      price: dish.price,
      quantity,
      allergens: dish.allergens,
      diet: dish.diet,
    });
  }
  await cart.save();
  return { status: "ADDED", cart: await viewCart(user) };
}

// 4. view_cart
export async function viewCart(user) {
  const cart = await Cart.findOne({ userId: user._id }).lean();
  if (!cart || cart.items.length === 0) {
    return { items: [], subtotal: 0, delivery_fee: 0, total: 0, restaurant_id: null };
  }
  const subtotal = cart.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const delivery_fee = 40;
  return {
    restaurant_id: cart.restaurant_id,
    items: cart.items,
    subtotal,
    delivery_fee,
    total: subtotal + delivery_fee,
  };
}

// 5. preview_order
export async function previewOrder(user) {
  const cart = await viewCart(user);
  if (cart.items.length === 0) return { error: "EMPTY_CART", message: "Your cart is empty." };

  const restaurant = await Restaurant.findOne({ restaurant_id: cart.restaurant_id }).lean();
  if (!restaurant || !restaurant.is_open) {
    return { error: "RESTAURANT_CLOSED", message: "Restaurant is closed and cannot accept orders." };
  }

  const eta_min = calculateEta(restaurant.avg_prep_time_min, restaurant.distance_km);
  const confirmation_id = `cfm_${crypto.randomBytes(8).toString("hex")}`;
  const requires_high_value_confirm = cart.total > 2000;

  await Confirmation.create({
    confirmation_id,
    userId: user._id,
    restaurant_id: cart.restaurant_id,
    items: cart.items,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    total: cart.total,
    eta_min,
    requires_high_value_confirm,
  });

  const rupee = "\u20B9";
  return {
    confirmation_id,
    restaurant_name: restaurant.name,
    items: cart.items,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    total: cart.total,
    eta_min,
    requires_high_value_confirm,
    note: requires_high_value_confirm
      ? `Order exceeds ${rupee}2,000. Explicitly confirm with the user before calling place_order with high_value_confirmed=true.`
      : "Expires in 5 minutes. Call place_order with this confirmation_id after user says yes.",
  };
}

// 6. place_order
export async function placeOrder(user, { confirmation_id, high_value_confirmed = false }) {
  if (!confirmation_id) {
    return { error: "CONFIRMATION_REQUIRED", message: "A valid confirmation_id from preview_order is required." };
  }

  const conf = await Confirmation.findOne({ confirmation_id, userId: user._id });
  if (!conf || conf.used) {
    return { error: "INVALID_OR_EXPIRED_CONFIRMATION", message: "Confirmation ID is invalid, expired, or already used." };
  }

  const rupee = "\u20B9";
  if (conf.requires_high_value_confirm && !high_value_confirmed) {
    return {
      error: "HIGH_VALUE_CONFIRMATION_REQUIRED",
      message: `Order total is ${rupee}${conf.total} (> ${rupee}2,000). User must explicitly re-confirm before placing.`,
    };
  }

  const restaurant = await Restaurant.findOne({ restaurant_id: conf.restaurant_id }).lean();
  if (!restaurant || !restaurant.is_open) {
    return { error: "RESTAURANT_CLOSED", message: "Restaurant closed before order placement." };
  }

  conf.used = true;
  await conf.save();

  const order_id = `ORD_${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const order = await Order.create({
    order_id,
    userId: user._id,
    restaurant_id: conf.restaurant_id,
    restaurant_name: restaurant.name,
    items: conf.items,
    total: conf.total,
    eta_min: conf.eta_min,
    status: "PLACED",
    status_history: [{ status: "PLACED" }],
  });

  await Cart.deleteOne({ userId: user._id });

  const lifecycle = ["ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
  lifecycle.forEach((nextStatus, idx) => {
    setTimeout(async () => {
      const current = await Order.findOne({ order_id });
      if (current && current.status !== "CANCELLED") {
        current.status = nextStatus;
        current.status_history.push({ status: nextStatus });
        await current.save();
      }
    }, (idx + 1) * 15000);
  });

  return { status: "PLACED", order };
}

// 7. track_order
export async function trackOrder(user, { order_id }) {
  const order = await Order.findOne({ order_id, userId: user._id }).lean();
  if (!order) return { error: "ORDER_NOT_FOUND" };
  return order;
}

// 8. cancel_order
export async function cancelOrder(user, { order_id }) {
  const order = await Order.findOne({ order_id, userId: user._id });
  if (!order) return { error: "ORDER_NOT_FOUND" };
  if (["OUT_FOR_DELIVERY", "DELIVERED"].includes(order.status)) {
    return { error: "CANNOT_CANCEL", message: `Cannot cancel order in ${order.status} status.` };
  }
  order.status = "CANCELLED";
  order.status_history.push({ status: "CANCELLED" });
  await order.save();
  return { status: "CANCELLED", order };
}
