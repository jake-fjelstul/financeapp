import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const PRODUCT_CATALOG = [
  { id: 1, name: "Meal Prep Containers Set", description: "BPA-free glass containers to batch-prep lunches and cut takeout spend.", price: 24.99, category: "Food", badge: "Save on dining out", image: "https://images.unsplash.com/photo-1556910096-6f5e72db6803?w=400&h=300&fit=crop", url: "https://www.amazon.com/s?k=meal+prep+containers" },
  { id: 2, name: "Air Fryer", description: "Cook crisp, quick meals at home in minutes instead of ordering delivery.", price: 89.99, category: "Food", badge: "Top Pick", image: "https://images.unsplash.com/photo-1556911220-bff31c812dba?w=400&h=300&fit=crop", url: "https://www.amazon.com/s?k=air+fryer" },
  { id: 3, name: "Programmable Coffee Maker", description: "Brew specialty coffee at home and save $100+/month vs cafe runs.", price: 49.99, category: "Food", badge: "High ROI", image: "https://images.unsplash.com/photo-1517668808823-d6c8b0e3b2e3?w=400&h=300&fit=crop", url: "https://www.amazon.com/s?k=coffee+maker" },
  { id: 4, name: "Travel Rewards Credit Card", description: "Earn 2x-3x points on flights and dining with zero foreign transaction fees.", price: 0, category: "Travel", badge: "Partner Offer", image: "https://images.unsplash.com/photo-1553729459-efe14ef6055d?w=400&h=300&fit=crop", url: "https://www.creditcards.com/travel/" },
  { id: 5, name: "Carry-On Luggage Set", description: "Durable hardshell carry-on that avoids checked-baggage airline fees.", price: 129.99, category: "Travel", badge: "Avoid bag fees", image: "https://images.unsplash.com/photo-1540979388789-6cee28a1cdc9?w=400&h=300&fit=crop", url: "https://www.amazon.com/s?k=luggage+set" },
  { id: 6, name: "Trip Protection Insurance", description: "Protect non-refundable flights and lodging against cancellations.", price: 29.99, category: "Travel", badge: "Partner Offer", image: "https://images.unsplash.com/photo-1488646953014-85cb44e25828?w=400&h=300&fit=crop", url: "https://www.travelinsurance.com/" },
  { id: 7, name: "Smart Thermostat", description: "Lower heating and cooling bills by up to 20% with automated schedules.", price: 199.99, category: "Rent", badge: "Utility Saver", image: "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=400&h=300&fit=crop", url: "https://www.amazon.com/s?k=smart+thermostat" },
  { id: 8, name: "LED Light Bulbs (8-Pack)", description: "Use 75% less electricity than incandescent bulbs with multi-year lifespan.", price: 19.99, category: "Rent", badge: "Quick Win", image: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=300&fit=crop", url: "https://www.amazon.com/s?k=led+light+bulbs" },
  { id: 10, name: "Grocery Delivery Pass", description: "Save on delivery fees and stick to a list to curb impulse aisle spending.", price: 9.99, category: "Groceries", badge: "Partner Offer", image: "https://images.unsplash.com/photo-1556910096-6f5e72db6803?w=400&h=300&fit=crop", url: "https://www.instacart.com/" },
  { id: 11, name: "Insulated Reusable Tote Bags", description: "Heavy-duty washable grocery bags that replace single-use bag fees.", price: 14.99, category: "Groceries", badge: "Everyday Saver", image: "https://images.unsplash.com/photo-1558618047-3c8c76ca7d13?w=400&h=300&fit=crop", url: "https://www.amazon.com/s?k=reusable+shopping+bags" },
  { id: 13, name: "High-Yield Savings Account", description: "Earn competitive APY on your emergency fund and short-term savings goals.", price: 0, category: "Finance", badge: "Partner Offer", image: "https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?w=400&h=300&fit=crop", url: "https://www.bankrate.com/banking/savings/" },
  { id: 14, name: "Automated Index Investing", description: "Low-fee diversified index portfolios tailored to your risk profile.", price: 0, category: "Finance", badge: "Partner Offer", image: "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=400&h=300&fit=crop", url: "https://www.wealthfront.com/" },
  { id: 27, name: "Free Credit Score Monitoring", description: "Track credit utilization, score changes, and lower-APR card offers.", price: 0, category: "Finance", badge: "Free Tool", image: "https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?w=400&h=300&fit=crop", url: "https://www.creditkarma.com/" },
  { id: 28, name: "Flat 2% Cashback Card", description: "Earn unlimited cash back on groceries, bills, and everyday purchases.", price: 0, category: "Finance", badge: "Partner Offer", image: "https://images.unsplash.com/photo-1553729459-efe14ef6055d?w=400&h=300&fit=crop", url: "https://www.creditcards.com/cash-back/" },
  { id: 22, name: "Water Filter Pitcher", description: "Cut bottled water spending with crisp filtered tap water at home.", price: 34.99, category: "Groceries", badge: "Save Monthly", image: "https://images.unsplash.com/photo-1556911220-bff31c812dba?w=400&h=300&fit=crop", url: "https://www.amazon.com/s?k=water+filter+pitcher" },
  { id: 25, name: "Programmable Slow Cooker", description: "Hands-off weeknight dinners that beat expensive food delivery.", price: 39.99, category: "Food", badge: "Meal Saver", image: "https://images.unsplash.com/photo-1556911220-bff31c812dba?w=400&h=300&fit=crop", url: "https://www.amazon.com/s?k=slow+cooker" },
];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const authHeader = req.headers.get("Authorization") ?? "";
    const client = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await client.auth.getUser();
    if (userErr || !userData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = req.method === "GET" ? {} : await req.json().catch(() => ({}));
    const page = Math.max(0, Number(body.page || 0));
    const size = Math.max(1, Number(body.size || 12));

    const [{ data: transactions }, { data: goals }] = await Promise.all([
      client.from("transactions").select("type, category, amount").eq("type", "expense"),
      client.from("goals").select("text, completed").eq("completed", false),
    ]);

    const categorySpend: Record<string, number> = {};
    for (const tx of transactions || []) {
      const cat = String(tx.category || "").trim();
      if (cat) categorySpend[cat] = (categorySpend[cat] || 0) + Number(tx.amount || 0);
    }

    const topCats = Object.entries(categorySpend).sort(([, a], [, b]) => b - a);
    const ranked = new Map<number, Record<string, unknown>>();

    for (const [cat, spend] of topCats.slice(0, 3)) {
      for (const p of PRODUCT_CATALOG) {
        if (p.category.toLowerCase() === cat.toLowerCase() && !ranked.has(p.id)) {
          ranked.set(p.id, { ...p, reason: `Based on $${Math.round(spend)} in ${cat} spending` });
        }
      }
    }

    for (const g of goals || []) {
      const lower = String(g.text || "").toLowerCase();
      for (const p of PRODUCT_CATALOG) {
        if (lower.includes("travel") && p.category === "Travel" && !ranked.has(p.id)) {
          ranked.set(p.id, { ...p, reason: `Supports your "${g.text}" goal` });
        }
      }
    }

    for (const p of PRODUCT_CATALOG) {
      if (!ranked.has(p.id)) {
        ranked.set(p.id, { ...p, reason: "Recommended financial & savings pick" });
      }
    }

    const all = Array.from(ranked.values());
    const start = page * size;
    const end = Math.min(start + size, all.length);

    return new Response(
      JSON.stringify({
        products: start < all.length ? all.slice(start, end) : [],
        page,
        size,
        total: all.length,
        hasMore: end < all.length,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Failed to load recommendations" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
