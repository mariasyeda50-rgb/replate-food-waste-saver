require("dotenv").config();
const path = require("path");
const express = require("express");
const { Pool } = require("pg");

const app = express();
const PORT = Number(process.env.PORT) || 3000;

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

function normalizeRoleType(raw) {
  const value = String(raw || "").trim();
  const lower = value.toLowerCase();
  if (lower.startsWith("vendor")) return "vendor";
  if (lower.startsWith("ngo")) return "ngo";
  if (lower.startsWith("customer") || lower.startsWith("student")) return "student";
  if (lower.startsWith("donor")) return "donor";
  return value;
}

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
    const listingId = Number(req.body.listingId ?? req.body.listing_id);
    if (!Number.isInteger(listingId) || listingId <= 0) {
      await client.query("ROLLBACK").catch(() => {});
      return res.status(400).json({ error: "Invalid listingId" });
    }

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
    await client.query("ROLLBACK").catch(() => {});
    console.error(err);
    res.status(500).json({ error: "Failed to create booking" });
  } finally {
    client.release();
  }
});

app.post("/api/handover/verify", async (req, res) => {
  try {
    const code = String(req.body?.code || "").trim();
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
    const name = String(req.body?.name || "").trim();
    const rawRole = String(req.body?.role_type ?? req.body?.roleType ?? "donor").trim();
    const metaValue = req.body?.meta;
    const serializedMeta =
      metaValue === undefined || metaValue === null
        ? null
        : typeof metaValue === "string"
          ? metaValue.trim()
          : JSON.stringify(metaValue);

    const email = String(req.body?.email || "").trim() || serializedMeta || "";
    const organization = String(req.body?.organization || "").trim() || serializedMeta || "";

    if (!name) {
      return res.status(400).json({ error: "name is required" });
    }

    const normalizedRole = normalizeRoleType(rawRole);

    const runInsert = (roleToInsert) =>
      pool.query(
        `INSERT INTO applications (name, email, role_type, organization, status)
         VALUES ($1, $2, $3, $4, 'pending')
         RETURNING *`,
        [name, email, roleToInsert, organization]
      );

    let result;
    try {
      result = await runInsert(normalizedRole);
    } catch (firstErr) {
      if (firstErr.code === "23514" && normalizedRole !== rawRole) {
        result = await runInsert(rawRole);
      } else {
        throw firstErr;
      }
    }

    return res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("POST /api/applications error:", {
      code: err.code,
      message: err.message,
      detail: err.detail,
      constraint: err.constraint,
    });

    if (err.code === "23505") {
      return res.status(409).json({
        error: "Duplicate application",
        code: err.code,
        detail: err.detail,
      });
    }
    if (["23514", "23502", "22P02", "42703", "42P01"].includes(err.code)) {
      return res.status(400).json({
        error: err.message,
        code: err.code,
        detail: err.detail,
        constraint: err.constraint,
      });
    }
    return res.status(500).json({
      error: err.message || "Failed to submit application",
      code: err.code || "DB_ERROR",
      detail: err.detail || null,
    });
  }
});

app.patch("/api/applications/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid application id" });
    }

    const { status } = req.body;
    const { rows } = await pool.query(
      `UPDATE applications SET status = $1 WHERE id = $2 RETURNING *`,
      [status, id]
    );
    if (!rows.length) return res.status(404).json({ error: "Application not found" });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to update application" });
  }
});

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`RePlate running on http://localhost:${PORT}`);
});

function shutdown(signal) {
  console.log(`${signal} received, closing server...`);
  server.close(async () => {
    await pool.end().catch(() => {});
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
