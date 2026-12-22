require("dotenv").config();
const path = require("path");
const express = require("express");
const { Pool } = require("pg");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DATABASE_URL = process.env.DATABASE_URL || "";

let pool = null;
if (DATABASE_URL) {
  const useSsl =
    DATABASE_URL.includes("rlwy.net") ||
    DATABASE_URL.includes("sslmode=require") ||
    process.env.NODE_ENV === "production";

  pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  });

  pool.on("error", (err) => {
    console.error("Unexpected PostgreSQL pool error:", err.message);
  });
} else {
  console.warn("DATABASE_URL is not set; DB routes will return 503 until configured.");
}

app.use(express.json());
app.use(express.static(__dirname, { etag: false, maxAge: 0 }));

function requirePool(res) {
  if (!pool) {
    res.status(503).json({ error: "Database not configured (missing DATABASE_URL)" });
    return null;
  }
  return pool;
}

function normalizeRoleType(raw) {
  const value = String(raw || "").trim();
  const lower = value.toLowerCase();
  if (lower.startsWith("vendor")) return "vendor";
  if (lower.startsWith("ngo")) return "ngo";
  if (lower.startsWith("customer") || lower.startsWith("student")) return "student";
  if (lower.startsWith("donor")) return "donor";
  return value;
}

async function updateBookingStatus(db, id, status) {
  return db.query(
    `UPDATE bookings
     SET status = $2
     WHERE id = $1
     RETURNING *`,
    [id, status]
  );
}

app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "landing.html"));
});

app.get("/api/health", async (_req, res) => {
  if (!pool) {
    return res.status(503).json({ ok: false, db: "unconfigured" });
  }
  try {
    await pool.query("SELECT 1");
    return res.json({ ok: true, db: "connected" });
  } catch (err) {
    console.error("Healthcheck DB error:", err.message);
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.get("/api/listings", async (_req, res) => {
  const db = requirePool(res);
  if (!db) return;

  try {
    let result;
    try {
      result = await db.query("SELECT * FROM listings ORDER BY id DESC");
    } catch (orderErr) {
      if (orderErr.code === "42703") {
        result = await db.query("SELECT * FROM listings");
      } else {
        throw orderErr;
      }
    }
    return res.json(result.rows);
  } catch (err) {
    console.error("GET /api/listings error:", {
      code: err.code,
      message: err.message,
      detail: err.detail,
    });
    const status = ["42P01", "42703"].includes(err.code) ? 400 : 500;
    return res.status(status).json({
      error: err.message || "Failed to load listings",
      code: err.code || "DB_ERROR",
      detail: err.detail || null,
    });
  }
});

app.post("/api/listings", async (req, res) => {
  const db = requirePool(res);
  if (!db) return;

  try {
    const body = req.body || {};
    const title = String(body.title || "").trim();
    const vendor = String(body.vendor || body.vendor_name || "Campus Vendor").trim();
    const category = String(body.category || body.dietary || "Non-Veg").trim();
    const qty = Math.max(1, Number(body.qty ?? body.quantity) || 1);
    const price = Number(body.price ?? body.discounted_price) || 0;
    const origPrice = Number(body.orig_price ?? body.original_price) || price;
    const listingType = String(body.listing_type || body.type || "").toLowerCase();
    const isMystery =
      body.is_mystery !== undefined
        ? Boolean(body.is_mystery)
        : listingType.includes("mystery");
    const isNgoFree =
      body.is_ngo_free !== undefined
        ? Boolean(body.is_ngo_free)
        : listingType.includes("ngo") || price === 0;

    const rawExpiry =
      body.expires_at ??
      body.expiresAt ??
      body.pickup_minutes ??
      body.pickupMinutes ??
      body.window_minutes ??
      body.pickup_window ??
      body.minutes ??
      15;

    let expiresAt;
    if (typeof rawExpiry === "string" && Number.isNaN(Number(rawExpiry))) {
      const parsed = new Date(rawExpiry);
      expiresAt = Number.isNaN(parsed.getTime())
        ? new Date(Date.now() + 15 * 60 * 1000).toISOString()
        : parsed.toISOString();
    } else {
      const mins = Math.min(120, Math.max(1, Number(rawExpiry) || 15));
      expiresAt = new Date(Date.now() + mins * 60 * 1000).toISOString();
    }

    if (!title) {
      return res.status(400).json({ error: "title is required" });
    }

    const { rows } = await db.query(
      `INSERT INTO listings
        (title, vendor, category, qty, price, orig_price, is_mystery, is_ngo_free, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [title, vendor, category, qty, price, origPrice, isMystery, isNgoFree, expiresAt]
    );

    return res.status(201).json(rows[0]);
  } catch (err) {
    console.error("POST /api/listings error:", {
      code: err.code,
      message: err.message,
      detail: err.detail,
      constraint: err.constraint,
    });

    const status = ["23514", "23502", "22P02", "22007", "42703", "42P01"].includes(err.code)
      ? 400
      : 500;

    return res.status(status).json({
      error: err.message || "Failed to create listing",
      code: err.code || "DB_ERROR",
      detail: err.detail || null,
      constraint: err.constraint || null,
    });
  }
});

app.patch("/api/listings/:id", async (req, res) => {
  const db = requirePool(res);
  if (!db) return;

  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid listing id" });
    }

    const body = req.body || {};
    const rawExpiry =
      body.expires_at ??
      body.expiresAt ??
      body.pickup_minutes ??
      body.pickupMinutes ??
      body.window_minutes ??
      body.minutes;

    if (rawExpiry === undefined) {
      return res.status(400).json({ error: "No timer field provided" });
    }

    let expiresAt;
    if (typeof rawExpiry === "string" && Number.isNaN(Number(rawExpiry))) {
      const parsed = new Date(rawExpiry);
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({ error: "Invalid expires_at date" });
      }
      expiresAt = parsed.toISOString();
    } else {
      const mins = Math.min(120, Math.max(0, Number(rawExpiry)));
      expiresAt = new Date(Date.now() + mins * 60 * 1000).toISOString();
    }

    const { rows } = await db.query(
      `UPDATE listings
       SET expires_at = $1
       WHERE id = $2
       RETURNING *`,
      [expiresAt, id]
    );

    if (!rows.length) {
      return res.status(404).json({ error: "Listing not found" });
    }

    return res.json(rows[0]);
  } catch (err) {
    console.error("PATCH /api/listings/:id error:", err);
    return res.status(500).json({ error: "Failed to update listing timer" });
  }
});

app.post("/api/listings/fast-forward", async (req, res) => {
  const db = requirePool(res);
  if (!db) return;

  try {
    const deltaMinutes = Number(req.body?.minutes ?? 10);
    const safeMinutes = Number.isFinite(deltaMinutes) ? deltaMinutes : 10;

    const { rows } = await db.query(
      `UPDATE listings
       SET expires_at = COALESCE(expires_at, NOW() + INTERVAL '15 minutes') - ($1 * INTERVAL '1 minute')
       RETURNING *`,
      [safeMinutes]
    );

    return res.json({ ok: true, minutes: safeMinutes, listings: rows });
  } catch (err) {
    console.error("POST /api/listings/fast-forward error:", err);
    return res.status(500).json({ error: "Failed to fast-forward timers" });
  }
});

app.get("/api/bookings", async (_req, res) => {
  const db = requirePool(res);
  if (!db) return;

  try {
    const { rows } = await db.query("SELECT * FROM bookings ORDER BY id DESC LIMIT 100");
    return res.json(rows);
  } catch (err) {
    console.error("GET /api/bookings error:", err);
    return res.status(500).json({ error: "Failed to load bookings" });
  }
});

app.post("/api/bookings", async (req, res) => {
  const db = requirePool(res);
  if (!db) return;

  const client = await db.connect();
  try {
    const body = req.body || {};
    const listingId = Number(body.listingId ?? body.listing_id ?? body.id);
    if (!Number.isInteger(listingId) || listingId <= 0) {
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

    const code = String(Math.floor(1000 + Math.random() * 9000));
    const bookingRes = await client.query(
      `INSERT INTO bookings (listing_id, code, status)
       VALUES ($1, $2, 'active')
       RETURNING *`,
      [listingId, code]
    );

    await client.query("COMMIT");
    return res.status(201).json({
      booking: bookingRes.rows[0],
      listing: updated.rows[0],
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("POST /api/bookings error:", {
      code: err.code,
      message: err.message,
      detail: err.detail,
      constraint: err.constraint,
    });
    const status = ["23514", "23502", "23503", "22P02", "22001", "42703", "42P01"].includes(err.code)
      ? 400
      : 500;
    return res.status(status).json({
      error: err.message || "Failed to create booking",
      code: err.code || "DB_ERROR",
      detail: err.detail || null,
      constraint: err.constraint || null,
    });
  } finally {
    client.release();
  }
});

app.post("/api/handover/verify", async (req, res) => {
  const db = requirePool(res);
  if (!db) return;

  try {
    const rawCode = String(req.body?.code || "").replace(/\s+/g, "").trim();
    if (!rawCode) {
      return res.status(400).json({ error: "Code is required" });
    }

    const digitsOnly = rawCode.replace(/\D/g, "");
    const suffix4 = digitsOnly.slice(-4);

    const match = await db.query(
      `SELECT id FROM bookings
       WHERE TRIM(code) = $1
          OR ($2 <> '' AND RIGHT(TRIM(code), 4) = $2)
       ORDER BY id DESC
       LIMIT 1`,
      [rawCode, suffix4]
    );

    if (!match.rows.length) {
      return res.status(404).json({ error: "Code not found" });
    }

    const bookingId = match.rows[0].id;
    let updated;
    try {
      updated = await updateBookingStatus(db, bookingId, "collected");
    } catch (err) {
      if (err.code === "23514" && err.constraint === "bookings_status_check") {
        updated = await updateBookingStatus(db, bookingId, "completed");
      } else {
        throw err;
      }
    }

    return res.json({ ok: true, booking: updated.rows[0] });
  } catch (err) {
    console.error("POST /api/handover/verify error:", {
      code: err.code,
      message: err.message,
      detail: err.detail,
      constraint: err.constraint,
    });
    const status = ["23514", "23502", "22P02", "42703", "42P01"].includes(err.code)
      ? 400
      : 500;
    return res.status(status).json({
      error: err.message || "Failed to verify handover",
      code: err.code || "DB_ERROR",
      detail: err.detail || null,
      constraint: err.constraint || null,
    });
  }
});

app.get("/api/applications", async (_req, res) => {
  const db = requirePool(res);
  if (!db) return;

  try {
    const { rows } = await db.query("SELECT * FROM applications ORDER BY id DESC");
    return res.json(rows);
  } catch (err) {
    console.error("GET /api/applications error:", err);
    return res.status(500).json({ error: "Failed to load applications" });
  }
});

app.post("/api/applications", async (req, res) => {
  const db = requirePool(res);
  if (!db) return;

  try {
    const name = String(req.body?.name || "").trim();
    const rawRole = String(req.body?.role_type ?? req.body?.roleType ?? "").trim();
    const metaValue = req.body?.meta;

    const fallbackMeta = [req.body?.email, req.body?.organization]
      .map((v) => String(v || "").trim())
      .filter(Boolean)
      .join(" | ");

    const serializedMeta =
      metaValue !== undefined && metaValue !== null
        ? typeof metaValue === "string"
          ? metaValue.trim()
          : JSON.stringify(metaValue)
        : fallbackMeta || null;

    if (!name || !rawRole) {
      return res.status(400).json({ error: "name and roleType are required" });
    }

    const normalizedRole = normalizeRoleType(rawRole);

    const runInsert = (roleToInsert) =>
      db.query(
        `INSERT INTO applications (name, role_type, meta, status)
         VALUES ($1, $2, $3, 'pending')
         RETURNING *`,
        [name, roleToInsert, serializedMeta]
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
  const db = requirePool(res);
  if (!db) return;

  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid application id" });
    }

    const { status } = req.body || {};
    const { rows } = await db.query(
      `UPDATE applications SET status = $1 WHERE id = $2 RETURNING *`,
      [status, id]
    );
    if (!rows.length) return res.status(404).json({ error: "Application not found" });
    return res.json(rows[0]);
  } catch (err) {
    console.error("PATCH /api/applications/:id error:", err);
    return res.status(500).json({ error: "Failed to update application" });
  }
});

app.use((err, _req, res, _next) => {
  console.error("Unhandled Express error:", err);
  if (!res.headersSent) {
    res.status(500).json({ error: "Internal server error" });
  }
});

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`RePlate running on http://localhost:${PORT}`);
});

function shutdown(signal) {
  console.log(`${signal} received, closing server...`);
  server.close(async () => {
    if (pool) {
      await pool.end().catch(() => {});
    }
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
});
process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err);
});
