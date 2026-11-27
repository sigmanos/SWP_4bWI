import express, { Request, Response, NextFunction } from "express";
import session from "express-session";
import connectSqlite3 from "connect-sqlite3";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import multer from "multer";
import Database from "better-sqlite3";
import argon2 from "argon2";
import { randomBytes, timingSafeEqual, randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { z } from "zod";

declare module "express-session" {
  interface SessionData {
    csrfToken: string;
  }
}

const app = express();
const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === "production";
const SESSION_SECRET = process.env.SESSION_SECRET;

if (IS_PRODUCTION && (!SESSION_SECRET || SESSION_SECRET.length < 32)) {
  throw new Error("In Produktion muss SESSION_SECRET mit mindestens 32 Zeichen gesetzt sein.");
}
if (!IS_PRODUCTION) {
  console.warn("WARNUNG: Entwicklungsmodus. Vor öffentlichem Betrieb NODE_ENV=production und SESSION_SECRET setzen.");
}

const dataDir = path.resolve("data");
const uploadDir = path.resolve("private_uploads");
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(uploadDir, { recursive: true });

const db = new Database(path.join(dataDir, "formulare.sqlite"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(`
  CREATE TABLE IF NOT EXISTS submissions (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    age INTEGER NOT NULL,
    phone TEXT,
    website TEXT,
    date_value TEXT NOT NULL,
    datetime_value TEXT,
    month_value TEXT,
    time_value TEXT,
    week_value TEXT,
    color_value TEXT,
    rating INTEGER NOT NULL,
    choice_value TEXT NOT NULL,
    search_value TEXT,
    password_hash TEXT NOT NULL,
    file_name TEXT,
    stored_file TEXT
  )
`);

const SQLiteStore = connectSqlite3(session);

app.disable("x-powered-by");
app.set("trust proxy", IS_PRODUCTION ? 1 : false);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: IS_PRODUCTION ? [] : null
    }
  },
  crossOriginEmbedderPolicy: false,
  hsts: IS_PRODUCTION ? { maxAge: 31536000, includeSubDomains: true } : false
}));

app.use(session({
  store: new SQLiteStore({
    db: "sessions.sqlite",
    dir: dataDir,
    concurrentDB: true
  }),
  name: "sid",
  secret: SESSION_SECRET || randomBytes(48).toString("hex"),
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    secure: IS_PRODUCTION,
    sameSite: "strict",
    maxAge: 30 * 60 * 1000
  }
}));

app.use(express.static(path.join(process.cwd(), "public"), {
  index: "index.html",
  dotfiles: "deny",
  fallthrough: false,
  maxAge: IS_PRODUCTION ? "1h" : 0
}));

const formLimiter = rateLimit({
  windowMs: 15 *  60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Zu viele Versuche. Bitte später erneut versuchen." }
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 30,
    fieldSize: 10 * 1024
  }
});

function issueCsrf(req: Request, res: Response, next: NextFunction) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = randomBytes(32).toString("hex");
  }
  res.locals.csrfToken = req.session.csrfToken;
  next();
}

function safeEqual(a: string, b: string): boolean {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}

function verifyCsrf(req: Request, res: Response, next: NextFunction) {
  const token = String(req.body?._csrf || "");
  const expected = req.session.csrfToken || "";
  if (!token || !expected || !safeEqual(token, expected)) {
    res.status(403).json({ error: "Sicherheitsprüfung fehlgeschlagen. Bitte Seite neu laden." });
    return;
  }
  // Token nach erfolgreicher Prüfung rotieren.
  req.session.csrfToken = randomBytes(32).toString("hex");
  next();
}

const schema = z.object({
  zustimmung: z.literal("ja"),
  farbe: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  datum: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  zeitpunkt: z.string().max(16).optional().or(z.literal("")),
  email: z.string().email().max(254),
  monat: z.string().regex(/^\d{4}-\d{2}$/).optional().or(z.literal("")),
  alter: z.coerce.number().int().min(18).max(120),
  passwort: z.string().min(12).max(128),
  auswahl: z.enum(["option1", "option2", "option3"]),
  bewertung: z.coerce.number().int().min(1).max(10),
  suche: z.string().max(100).optional().default(""),
  telefon: z.string().max(30).optional().default(""),
  name: z.string().trim().min(2).max(100),
  uhrzeit: z.string().regex(/^\d{2}:\d{2}$/).optional().or(z.literal("")),
  website: z.string().url().max(2048).optional().or(z.literal("")),
  kalenderwoche: z.string().regex(/^\d{4}-W\d{2}$/).optional().or(z.literal(""))
});

function detectAllowedFile(buffer: Buffer): "pdf" | "png" | "jpeg" | null {
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-") return "pdf";
  if (buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))) return "png";
  if (buffer.length >= 3 &&
      buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpeg";
  return null;
}

app.get("/", issueCsrf, (_req, res) => {
  res.sendFile(path.join(process.cwd(), "public", "index.html"));
});

app.get("/api/csrf", issueCsrf, (_req, res) => {
  res.json({ csrfToken: res.locals.csrfToken });
});

app.post(
  "/api/formular",
  formLimiter,
  upload.single("datei"),
  express.urlencoded({ extended: false, limit: "20kb" }),
  express.json({ limit: "20kb" }),
  (req, res, next) => verifyCsrf(req, res, next),
  async (req, res) => {
    let storedPath: string | undefined;

    try {
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Eingaben ungültig.",
          fields: parsed.error.issues.map(issue => ({
            field: issue.path.join("."),
            message: issue.message
          }))
        });
        return;
      }

      let storedName: string | null = null;
      let originalName: string | null = null;

      if (req.file) {
        const detected = detectAllowedFile(req.file.buffer);
        if (!detected) {
          res.status(400).json({ error: "Dateiinhalt ist kein erlaubtes PDF-, PNG- oder JPEG-Format." });
          return;
        }

        const extension = path.extname(req.file.originalname).toLowerCase();
        const extensionMatches =
          (detected === "pdf" && extension === ".pdf") ||
          (detected === "png" && extension === ".png") ||
          (detected === "jpeg" && [".jpg", ".jpeg"].includes(extension));

        if (!extensionMatches) {
          res.status(400).json({ error: "Dateiendung stimmt nicht mit dem Dateiinhalt überein." });
          return;
        }

        storedName = `${randomUUID()}.${detected === "jpeg" ? "jpg" : detected}`;
        storedPath = path.join(uploadDir, storedName);
        fs.writeFileSync(storedPath, req.file.buffer, { flag: "wx", mode: 0o600 });
        originalName = path.basename(req.file.originalname).slice(0, 180);
      }

      const passwordHash = await argon2.hash(parsed.data.passwort, {
        type: argon2.argon2id,
        memoryCost: 19456,
        timeCost: 2,
        parallelism: 1
      });

      const id = randomUUID();
      db.prepare(`
        INSERT INTO submissions (
          id, created_at, name, email, age, phone, website,
          date_value, datetime_value, month_value, time_value,
          week_value, color_value, rating, choice_value, search_value,
          password_hash, file_name, stored_file
        ) VALUES (
          @id, @created_at, @name, @email, @age, @phone, @website,
          @date_value, @datetime_value, @month_value, @time_value,
          @week_value, @color_value, @rating, @choice_value, @search_value,
          @password_hash, @file_name, @stored_file
        )
      `).run({
        id,
        created_at: new Date().toISOString(),
        name: parsed.data.name,
        email: parsed.data.email,
        age: parsed.data.alter,
        phone: parsed.data.telefon || null,
        website: parsed.data.website || null,
        date_value: parsed.data.datum,
        datetime_value: parsed.data.zeitpunkt || null,
        month_value: parsed.data.monat || null,
        time_value: parsed.data.uhrzeit || null,
        week_value: parsed.data.kalenderwoche || null,
        color_value: parsed.data.farbe,
        rating: parsed.data.bewertung,
        choice_value: parsed.data.auswahl,
        search_value: parsed.data.suche || null,
        password_hash: passwordHash,
        file_name: originalName,
        stored_file: storedName
      });

      res.status(201).json({ message: "Formular wurde angenommen.", id });
    } catch (error) {
      if (storedPath && fs.existsSync(storedPath)) fs.unlinkSync(storedPath);
      console.error("Form submission failed:", error);
      res.status(500).json({ error: "Interner Fehler. Bitte später erneut versuchen." });
    }
  }
);

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: "Datei zu groß oder Upload-Limit überschritten." });
    return;
  }
  console.error("Unhandled request error:", err);
  res.status(400).json({ error: "Anfrage konnte nicht verarbeitet werden." });
});

app.listen(PORT, () => {
  console.log(`Server läuft: http://localhost:${PORT}`);
});
