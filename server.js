// server.js
const express = require("express");
const sqlite3 = require("sqlite3").verbose();
const cors = require("cors");
const crypto = require("crypto");
const path = require("path");

const app = express();
const PORT = 3000;

// --- Middleware ---
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static HTML/JS/CSS from the same folder as server.js
app.use(express.static(__dirname));

// --- Database setup ---
const DB_PATH = path.join(__dirname, "hospital.db");
const db = new sqlite3.Database(DB_PATH);

// Helper: SHA-256
function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

// Initialize DB: patients + blockchain blocks
function initDb() {
  db.serialize(() => {
    // Patients table: REAL data + pseudonym + commitment
    db.run(`
      CREATE TABLE IF NOT EXISTS patients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        full_name TEXT NOT NULL,
        age INTEGER NOT NULL,
        gender TEXT NOT NULL,
        national_id TEXT NOT NULL,
        mrn TEXT NOT NULL,
        diagnosis TEXT NOT NULL,
        pseudonym TEXT NOT NULL UNIQUE,
        commitment TEXT NOT NULL
      )
    `);

    // Blocks table: simple blockchain
    db.run(`
      CREATE TABLE IF NOT EXISTS blocks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        prev_hash TEXT NOT NULL,
        data TEXT NOT NULL,
        hash TEXT NOT NULL,
        timestamp TEXT NOT NULL
      )
    `);

    // Seed patients if empty
    db.get("SELECT COUNT(*) AS count FROM patients", (err, row) => {
      if (err) {
        console.error("Error counting patients:", err);
        return;
      }
      if (row.count === 0) {
        console.log("Seeding patients...");
        seedPatients();
      }
    });
  });
}

// Seed 15 patients with pseudonyms + commitments
function seedPatients() {
  const patients = [
    // pseudonym, secret, full_name, age, gender, national_id, mrn, diagnosis
    ["PAT-001", "secret1",  "Ahmad Rahimi",        45, "Male",   "A123456", "MRN-1001", "Type 2 Diabetes"],
    ["PAT-002", "secret2",  "Sara Mohammadi",      30, "Female", "B987654", "MRN-1002", "Breast Cancer"],
    ["PAT-003", "secret3",  "Omid Karimi",         52, "Male",   "C456789", "MRN-1003", "Hypertension"],
    ["PAT-004", "secret4",  "Lida Farah",          27, "Female", "D234567", "MRN-1004", "Migraine"],
    ["PAT-005", "secret5",  "Reza Hosseini",       63, "Male",   "E765432", "MRN-1005", "Chronic Kidney Disease"],
    ["PAT-006", "secret6",  "Maryam Sadat",        38, "Female", "F112233", "MRN-1006", "Asthma"],
    ["PAT-007", "secret7",  "Ali Jan",             41, "Male",   "G445566", "MRN-1007", "Coronary Artery Disease"],
    ["PAT-008", "secret8",  "Fatemeh Nazari",      22, "Female", "H778899", "MRN-1008", "Iron Deficiency Anemia"],
    ["PAT-009", "secret9",  "Mahdi Qaderi",        55, "Male",   "I998877", "MRN-1009", "Chronic Obstructive Pulmonary Disease"],
    ["PAT-010","secret10",  "Zahra Noor",          34, "Female", "J665544", "MRN-1010", "Rheumatoid Arthritis"],
    ["PAT-011","secret11",  "Hamed Azizi",         29, "Male",   "K223344", "MRN-1011", "Peptic Ulcer Disease"],
    ["PAT-012","secret12",  "Parisa Ahmadi",       47, "Female", "L556677", "MRN-1012", "Type 1 Diabetes"],
    ["PAT-013","secret13",  "Sajjad Ebrahimi",     39, "Male",   "M889900", "MRN-1013", "Epilepsy"],
    ["PAT-014","secret14",  "Niloufar Sadeghi",    26, "Female", "N332211", "MRN-1014", "Multiple Sclerosis"],
    ["PAT-015","secret15",  "Hosna Sharifi",       50, "Female", "O110099", "MRN-1015", "Hyperlipidemia"]
  ];

  const stmt = db.prepare(`
    INSERT INTO patients (
      full_name, age, gender, national_id, mrn, diagnosis, pseudonym, commitment
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.serialize(() => {
    for (const [pseudonym, secret, full_name, age, gender, national_id, mrn, diagnosis] of patients) {
      const commitment = sha256(`${pseudonym}:${secret}`);
      stmt.run(full_name, age, gender, national_id, mrn, diagnosis, pseudonym, commitment);
      // Also add a block for REGISTER_PATIENT
      addBlock({
        action: "REGISTER_PATIENT",
        pseudonym,
        diagnosis,
      });
    }
    stmt.finalize();
    console.log("Seeded 15 patients and REGISTER_PATIENT blocks.");
  });
}

// Add a new block to blockchain
function addBlock(dataObj, cb) {
  const dataStr = JSON.stringify(dataObj);
  db.get("SELECT hash AS prev_hash FROM blocks ORDER BY id DESC LIMIT 1", (err, row) => {
    if (err) {
      console.error("Error reading last block:", err);
      if (cb) cb(err);
      return;
    }
    const prev_hash = row ? row.prev_hash : "GENESIS";
    const timestamp = new Date().toISOString();
    const hash = sha256(prev_hash + timestamp + dataStr);

    db.run(
      "INSERT INTO blocks (prev_hash, data, hash, timestamp) VALUES (?, ?, ?, ?)",
      [prev_hash, dataStr, hash, timestamp],
      function (err2) {
        if (err2) {
          console.error("Error inserting block:", err2);
          if (cb) cb(err2);
          return;
        }
        if (cb) cb(null, { id: this.lastID, hash, timestamp });
      }
    );
  });
}

// --- API ENDPOINTS ---

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "Telehealth ZKP backend running." });
});

// Admin: get all real patients (for Admin page)
app.get("/api/admin/patients", (req, res) => {
  db.all("SELECT * FROM patients ORDER BY id", (err, rows) => {
    if (err) {
      console.error("Error fetching patients:", err);
      return res.status(500).json({ error: "DB error" });
    }
    res.json(rows);
  });
});

// ZKP Service: list pseudonyms + commitments only
app.get("/api/zkp/patients", (req, res) => {
  db.all(
    "SELECT id, pseudonym, commitment FROM patients ORDER BY id",
    (err, rows) => {
      if (err) {
        console.error("Error fetching pseudonyms:", err);
        return res.status(500).json({ error: "DB error" });
      }
      res.json(rows);
    }
  );
});

// ZKP Service: verify a proof (simulated ZKP) and log to blockchain
app.post("/api/zkp/verify", (req, res) => {
  const { pseudonym, proof } = req.body;
  if (!pseudonym || !proof) {
    return res.status(400).json({ error: "pseudonym and proof are required" });
  }

  db.get(
    "SELECT commitment FROM patients WHERE pseudonym = ?",
    [pseudonym],
    (err, row) => {
      if (err) {
        console.error("Error fetching commitment:", err);
        return res.status(500).json({ error: "DB error" });
      }
      if (!row) {
        return res.status(404).json({ error: "Unknown pseudonym" });
      }

      const expected = row.commitment;
      const status = proof === expected ? "VERIFIED" : "REJECTED";

      // Add blockchain block for VERIFY_PROOF
      addBlock(
        {
          action: "VERIFY_PROOF",
          pseudonym,
          status,
        },
        (err2, info) => {
          if (err2) {
            return res.status(500).json({ error: "Blockchain error" });
          }
          res.json({
            status,
            tx_id: info.hash,
            timestamp: info.timestamp,
          });
        }
      );
    }
  );
});

// Doctor Portal: anonymized case list
app.get("/api/doctor/cases", (req, res) => {
  db.all(
    `
    SELECT id AS case_id, pseudonym, age, gender, diagnosis
    FROM patients
    ORDER BY id
    `,
    (err, rows) => {
      if (err) {
        console.error("Error fetching cases:", err);
        return res.status(500).json({ error: "DB error" });
      }
      res.json(rows);
    }
  );
});

// Doctor Portal: view an anonymized record + log VIEW_RECORD on blockchain
app.get("/api/doctor/cases/:id", (req, res) => {
  const caseId = req.params.id;
  const doctorId = req.query.doctor_id || "DOC-001"; // simple demo

  db.get(
    `
    SELECT id AS case_id, pseudonym, age, gender, diagnosis
    FROM patients
    WHERE id = ?
    `,
    [caseId],
    (err, row) => {
      if (err) {
        console.error("Error fetching case:", err);
        return res.status(500).json({ error: "DB error" });
      }
      if (!row) {
        return res.status(404).json({ error: "Case not found" });
      }

      // Log blockchain VIEW_RECORD
      addBlock(
        {
          action: "VIEW_RECORD",
          pseudonym: row.pseudonym,
          doctor_id: doctorId,
          status: "VIEWED",
        },
        (err2, info) => {
          if (err2) {
            return res.status(500).json({ error: "Blockchain error" });
          }
          res.json({
            case: row,
            blockchain: {
              tx_id: info.hash,
              timestamp: info.timestamp,
            },
          });
        }
      );
    }
  );
});

// Blockchain ledger: list all blocks
app.get("/api/blockchain/ledger", (req, res) => {
  db.all(
    "SELECT id, prev_hash, data, hash, timestamp FROM blocks ORDER BY id DESC",
    (err, rows) => {
      if (err) {
        console.error("Error fetching blocks:", err);
        return res.status(500).json({ error: "DB error" });
      }
      // Parse JSON data in each block
      const parsed = rows.map((b) => ({
        id: b.id,
        prev_hash: b.prev_hash,
        hash: b.hash,
        timestamp: b.timestamp,
        data: JSON.parse(b.data),
      }));
      res.json(parsed);
    }
  );
});

// --- Simple single-user auth for Admin page ---
const ALLOWED_EMAIL = "fahimaahmadi488@gmail.com";
const ALLOWED_PASSWORD = "fahima123";

function parseCookies(cookieHeader) {
  const list = {};
  if (!cookieHeader) return list;
  cookieHeader.split(";").forEach((cookie) => {
    const parts = cookie.split("=");
    const key = parts.shift().trim();
    const val = parts.join("=");
    list[key] = decodeURIComponent(val);
  });
  return list;
}

function isAuthenticated(req) {
  const cookies = parseCookies(req.headers.cookie);
  return cookies.authed === "1";
}

// Routes for login / logout / admin page
app.get("/", (req, res) => {
  res.redirect("/login");
});

app.get("/login", (req, res) => {
  if (isAuthenticated(req)) return res.redirect("/admin.html");
  res.sendFile(path.join(__dirname, "login.html"));
});

app.post("/login", (req, res) => {
  const { email, password } = req.body;
  console.log("POST /login - received body:", req.body);
  console.log("POST /login - cookie header:", req.headers.cookie);
  if (email === ALLOWED_EMAIL && password === ALLOWED_PASSWORD) {
    // auth cookie for 1 day
    res.setHeader(
      "Set-Cookie",
      "authed=1; HttpOnly; Max-Age=86400; Path=/"
    );
    console.log("POST /login - authentication succeeded, redirecting to /admin");
    return res.redirect("/admin.html");
  }
  console.log("POST /login - authentication failed for:", email);
  return res.redirect("/login?error=1");
});

app.get("/admin", (req, res) => {
  if (!isAuthenticated(req)) return res.redirect("/login");
  res.sendFile(path.join(__dirname, "admin.html"));
});

app.get("/logout", (req, res) => {
  res.setHeader(
    "Set-Cookie",
    "authed=; HttpOnly; Max-Age=0; Path=/"
  );
  res.redirect("/login");
});

// --- Start server ---
initDb();

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
