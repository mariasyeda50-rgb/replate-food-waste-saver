require("dotenv").config();
const path = require("path");
const express = require("express");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.DATABASE_URL) {
  console.error("Missing DATABASE_URL in environment");
  process.exit(1);
}

const useSsl =
  process.env.DATABASE_URL.includes("rlwy.net") ||
  process.env.DATABASE_URL.includes("sslmode=require") ||
  process.env.NODE_ENV === "production";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: useSsl ? { rejectUnauthorized: false } : false,
});

app.use(express.json());
app.use(express.static(__dirname));

app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "landing.html"));
});

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, db: "connected" });
  } catch (err) {
    console.error("Healthcheck DB error:", err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get("/api/listings", async (_req, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM listings ORDER BY id DESC");
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load listings" });
  }
});

app.post("/api/listings", async (req, res) => {
  try {
    const {
      title,
      vendor,
      category,
      qty,
      price,
      orig_price,
      is_mystery,
      is_ngo_free,
      expires_at,
    } = req.body;

    const { rows } = await pool.query(
      `INSERT INTO listings
        (title, vendor, category, qty, price, orig_price, is_mystery, is_ngo_free, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [
        title,
        vendor,
        category || "Meal",
        Number(qty) || 1,
        Number(price) || 0,
        Number(orig_price) || 0,
        Boolean(is_mystery),
        Boolean(is_ngo_free),
        expires_at || null,
      ]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to create listing" });
  }
});

app.post("/api/bookings", async (req, res) => {
  const client = await pool.connect();
  try {
    const listingId = req.body.listingId ?? req.body.listing_id;
    await client.query("BEGIN");

    const updated = await client.query(
      `UPDATE listings
       SET qty = qty - 1
       WHERE id = $1 AND qty > 0
       RETURNING *`,
      [listingId]
    );
    if (updated.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Listing unavailable or sold out" });
    }

    const code = "RP-" + Math.floor(100000 + Math.random() * 900000);
    const bookingRes = await client.query(
      `INSERT INTO bookings (listing_id, code, status)
       VALUES ($1, $2, 'reserved')
       RETURNING *`,
      [listingId, code]
    );

    await client.query("COMMIT");
    res.status(201).json({ booking: bookingRes.rows[0], listing: updated.rows[0] });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err);
    res.status(500).json({ error: "Failed to create booking" });
  } finally {
    client.release();
  }
});

app.post("/api/handover/verify", async (req, res) => {
  try {
    const { code } = req.body;
    const { rows } = await pool.query(
      `UPDATE bookings
       SET status = 'collected'
       WHERE code = $1
       RETURNING *`,
      [code]
    );
    if (!rows.length) return res.status(404).json({ error: "Code not found" });
    res.json({ ok: true, booking: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to verify handover" });
  }
});

app.get("/api/applications", async (_req, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM applications ORDER BY id DESC");
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load applications" });
  }
});

app.post("/api/applications", async (req, res) => {
  try {
    const { name, email, role_type, organization } = req.body;
    const { rows } = await pool.query(
      `INSERT INTO applications (name, email, role_type, organization, status)
       VALUES ($1, $2, $3, $4, 'pending')
       RETURNING *`,
      [name, email, role_type || "donor", organization || ""]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to submit application" });
  }
});

app.patch("/api/applications/:id", async (req, res) => {
  try {
    const { status } = req.body;
    const { rows } = await pool.query(
      `UPDATE applications SET status = $1 WHERE id = $2 RETURNING *`,
      [status, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Application not found" });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to update application" });
  }
});

app.listen(PORT, () => {
  console.log(`RePlate running on http://localhost:${PORT}`);
});
