require("dotenv").config();
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const app = express();
const allowedOrigins = (process.env.CORS_ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean);
app.use(cors({
  origin(origin, cb) {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) return cb(null, true);
    return cb(new Error("Origin not allowed by CORS"));
  }
}));
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

const PORT = process.env.PORT || 5000;
const SECRET = process.env.JWT_SECRET || "mindmate_dev_only_change_me";
const DEMO_MODE = process.env.DEMO_MODE !== "false";
if (process.env.NODE_ENV === "production" && SECRET === "mindmate_dev_only_change_me") {
  throw new Error("JWT_SECRET must be configured in production");
}

const requestBuckets = new Map();
function rateLimit(req, res, next) {
  const key = req.ip || "local";
  const now = Date.now();
  const bucket = requestBuckets.get(key) || { count: 0, reset: now + 60000 };
  if (now > bucket.reset) { bucket.count = 0; bucket.reset = now + 60000; }
  bucket.count += 1; requestBuckets.set(key, bucket);
  if (bucket.count > 180) return res.status(429).json({ message: "Too many requests. Please try again shortly." });
  next();
}
app.use("/api", rateLimit);

function cleanText(value, max = 500) {
  return String(value ?? "").replace(/[<>]/g, "").trim().slice(0, max);
}
function clamp(n, min, max, fallback) {
  const x = Number(n);
  return Number.isFinite(x) ? Math.max(min, Math.min(max, x)) : fallback;
}

// In-memory fallback stores
let memoryStore = [];
let moodStore = [];
let scoreStore = [
  { userId: "demo-user-komal", game: "Visual Memory", points: 20, level: 1, date: new Date(Date.now() - 3600000) },
  { userId: "demo-user-komal", game: "Number Recall", points: 20, level: 1, date: new Date(Date.now() - 7200000) }
];
let reminderStore = [
  { _id: "rem-1", userId: "demo-user-komal", title: "Morning hydration (2 glasses of water)", time: "08:30 AM", done: true },
  { _id: "rem-2", userId: "demo-user-komal", title: "10-minute mindful breathing & stretch", time: "11:00 AM", done: false },
  { _id: "rem-3", userId: "demo-user-komal", title: "Afternoon cognitive puzzle practice", time: "04:00 PM", done: false }
];

let defaultProfile = {
  _id: "demo-user-komal",
  name: "Komal",
  email: "komal@mindmate.app",
  bio: "BCA Student • MINDMATE demo profile",
  avatar: "",
  phone: "+91 98765 43210",
  emergencyContact: "Caregiver / Family (+91 98765 43210)",
  age: 21,
  cognitiveScore: 78,
  activitiesToday: 2,
  streak: 3,
  points: 120
};

// Mongoose Models
const UserSchema = new mongoose.Schema({
  name: { type: String, default: "Komal" },
  email: { type: String, unique: true },
  bio: { type: String, default: "BCA Student • MINDMATE demo profile" },
  avatar: { type: String, default: "" },
  phone: { type: String, default: "+91 98765 43210" },
  emergencyContact: { type: String, default: "Caregiver / Family (+91 98765 43210)" },
  age: { type: Number, default: 21 },
  cognitiveScore: { type: Number, default: 78 },
  activitiesToday: { type: Number, default: 0 },
  streak: { type: Number, default: 1 },
  points: { type: Number, default: 120 },
  password: String
}, { timestamps: true });

const User = mongoose.model("User", UserSchema);
const Memory = mongoose.model("Memory", new mongoose.Schema({ userId: String, title: String, text: String, date: Date }, { timestamps: true }));
const Mood = mongoose.model("Mood", new mongoose.Schema({ userId: String, mood: String, emoji: String, date: Date }, { timestamps: true }));
const Score = mongoose.model("Score", new mongoose.Schema({ userId: String, game: String, points: Number, level: Number, accuracy: Number, date: Date }, { timestamps: true }));
const Reminder = mongoose.model("Reminder", new mongoose.Schema({ userId: String, title: String, time: String, done: Boolean }, { timestamps: true }));

async function db() {
  if (process.env.MONGO_URI) {
    try {
      await mongoose.connect(process.env.MONGO_URI);
      console.log("MongoDB connected successfully.");
    } catch (e) {
      console.log("MongoDB connection failed; using local demo memory store.", e.message);
    }
  } else {
    console.log("No MONGO_URI; using enhanced in-memory store.");
  }
}

// Strict JWT authentication. Demo mode receives a real short-lived JWT from /auth/demo.
function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return res.status(401).json({ message: "Authentication required" });
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired session" });
  }
}

app.post("/api/auth/demo", (req, res) => {
  if (!DEMO_MODE) return res.status(404).json({ message: "Demo mode disabled" });
  const user = { id: defaultProfile._id, name: defaultProfile.name, email: defaultProfile.email, demo: true };
  const token = jwt.sign(user, SECRET, { expiresIn: "12h" });
  res.json({ token, user: defaultProfile });
});

// Health Check
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    service: "MINDMATE API",
    database: mongoose.connection.readyState === 1 ? "MongoDB" : "Enhanced In-Memory Store",
    timestamp: new Date().toISOString()
  });
});

// Authentication Routes
app.post("/api/auth/register", async (req, res) => {
  try {
    const name = cleanText(req.body.name, 80);
    const email = cleanText(req.body.email, 120).toLowerCase();
    const password = String(req.body.password || "");
    if (!name || !email || password.length < 8) {
      return res.status(400).json({ message: "Name, valid email and password of at least 8 characters are required" });
    }

    let user;
    if (mongoose.connection.readyState === 1) {
      if (await User.findOne({ email })) {
        return res.status(409).json({ message: "Email already registered" });
      }
      user = await User.create({
        name,
        email,
        password: await bcrypt.hash(password, 10),
        bio: "MINDMATE Member",
        avatar: ""
      });
    } else {
      user = {
        _id: Date.now().toString(),
        name,
        email,
        bio: "MINDMATE Member",
        avatar: ""
      };
      defaultProfile = { ...defaultProfile, ...user };
    }

    const token = jwt.sign({ id: user._id, name: user.name, email }, SECRET, { expiresIn: "7d" });
    res.json({ token, user });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const email = cleanText(req.body.email, 120).toLowerCase();
  const password = String(req.body.password || "");
  let user;
  if (mongoose.connection.readyState === 1) {
    user = await User.findOne({ email });
    if (!user) return res.status(401).json({ message: "Invalid credentials. Create an account first." });
    if (!(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: "Invalid credentials" });
    }
  } else {
    return res.status(503).json({ message: "Database unavailable. Use demo mode for local preview." });
  }

  const token = jwt.sign({ id: user._id, name: user.name, email: user.email }, SECRET, { expiresIn: "7d" });
  res.json({ token, user });
});

// Profile Management Routes
app.get("/api/profile", auth, async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      let user = await User.findById(req.user.id);
      if (!user) {
        user = await User.findOne({ email: req.user.email });
      }
      if (user) {
        const { password, ...safeUser } = user.toObject();
        return res.json(safeUser);
      }
    }
    res.json(defaultProfile);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.put("/api/profile", auth, async (req, res) => {
  try {
    const { name, bio, email, phone, emergencyContact, age, avatar, cognitiveScore, points, streak } = req.body;
    const updates = {};
    if (name !== undefined) updates.name = name.trim();
    if (bio !== undefined) updates.bio = bio.trim();
    if (email !== undefined) updates.email = email.trim();
    if (phone !== undefined) updates.phone = phone.trim();
    if (emergencyContact !== undefined) updates.emergencyContact = emergencyContact.trim();
    if (age !== undefined) updates.age = Number(age);
    if (avatar !== undefined) updates.avatar = avatar;
    if (cognitiveScore !== undefined) updates.cognitiveScore = Number(cognitiveScore);
    if (points !== undefined) updates.points = Number(points);
    if (streak !== undefined) updates.streak = Number(streak);

    if (mongoose.connection.readyState === 1) {
      let updatedUser = await User.findByIdAndUpdate(req.user.id, { $set: updates }, { new: true });
      if (!updatedUser) {
        updatedUser = await User.findOneAndUpdate({ email: req.user.email }, { $set: updates }, { new: true, upsert: true });
      }
      const { password, ...safeUser } = updatedUser.toObject();
      return res.json(safeUser);
    }

    defaultProfile = { ...defaultProfile, ...updates };
    res.json(defaultProfile);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post("/api/profile/avatar", auth, async (req, res) => {
  try {
    const { avatar } = req.body;
    if (!avatar) {
      return res.status(400).json({ message: "Avatar data is required" });
    }

    if (mongoose.connection.readyState === 1) {
      await User.findByIdAndUpdate(req.user.id, { $set: { avatar } });
    }
    defaultProfile.avatar = avatar;
    res.json({ ok: true, avatar, message: "Profile picture updated successfully!" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Cognitive Games API: Challenges Generator
app.get("/api/games/challenges/:gameId", (req, res) => {
  const { gameId } = req.params;
  const level = Number(req.query.level) || 1;

  if (gameId === "memory" || gameId === "visual-memory") {
    // Grid size based on level: level 1 is 3x3, level 2 is 4x4, level 3+ is 4x4 or 5x5
    const gridSize = level === 1 ? 3 : (level <= 3 ? 4 : 5);
    const totalTiles = gridSize * gridSize;
    const targetCount = Math.min(3 + level, totalTiles - 2);

    const targetIndices = [];
    while (targetIndices.length < targetCount) {
      const r = Math.floor(Math.random() * totalTiles);
      if (!targetIndices.includes(r)) targetIndices.push(r);
    }

    return res.json({
      game: "Visual Memory",
      level,
      gridSize,
      targetIndices,
      previewTimeMs: Math.max(1200, 2600 - (level * 200)),
      instructions: "Remember the highlighted tiles. Tap them once they turn face down!"
    });
  }

  if (gameId === "number" || gameId === "number-recall") {
    // Digit sequence length grows with level: 4 digits, 5 digits, 6 digits...
    const length = Math.min(3 + level, 9);
    let sequence = "";
    for (let i = 0; i < length; i++) {
      sequence += Math.floor(i === 0 ? 1 + Math.random() * 9 : Math.random() * 10).toString();
    }

    return res.json({
      game: "Number Recall",
      level,
      digits: sequence,
      displayTimeMs: 1500 + length * 400,
      instructions: "Study the number carefully. Enter it accurately after the countdown."
    });
  }

  if (gameId === "sequence" || gameId === "pattern-sequence") {
    const sequences = [
      {
        question: "🟢 🟢 🔵 🟢 🟢 ?",
        options: ["🔵", "🟢", "🟡", "🟣"],
        answer: "🔵",
        hint: "Observe the repeating pattern of two greens and one blue."
      },
      {
        question: "2, 4, 8, 16, ?",
        options: ["24", "32", "20", "64"],
        answer: "32",
        hint: "Each number is doubled (multiplied by 2)."
      },
      {
        question: "▲ ■ ▲ ▲ ■ ■ ▲ ▲ ?",
        options: ["▲", "■", "●", "◆"],
        answer: "▲",
        hint: "Count increases: 1 triangle 1 square, 2 triangles 2 squares, 3 triangles..."
      },
      {
        question: "3, 6, 11, 18, 27, ?",
        options: ["36", "38", "35", "40"],
        answer: "38",
        hint: "Differences are consecutive odd numbers (+3, +5, +7, +9, +11)."
      },
      {
        question: "🔴 🟡 🟢 🔴 🟡 ?",
        options: ["🟢", "🔴", "🟡", "🔵"],
        answer: "🟢",
        hint: "Traffic light cycle repeating in order."
      }
    ];

    const idx = (level - 1) % sequences.length;
    return res.json({
      game: "Pattern Sequence",
      level,
      challenge: sequences[idx],
      instructions: "Find the missing symbol or number that logically follows."
    });
  }

  if (gameId === "words" || gameId === "word-recall") {
    const wordPools = [
      {
        words: ["RIVER", "APPLE", "GARDEN", "SUNSHINE", "KEY"],
        distractors: ["FOREST", "BOOK", "ORANGE", "CLOUD", "DOOR"]
      },
      {
        words: ["COFFEE", "BICYCLE", "RAINBOW", "GUITAR", "OCEAN"],
        distractors: ["TEAPOT", "SCOOTER", "THUNDER", "PIANO", "MOUNTAIN"]
      },
      {
        words: ["CANDLE", "BRIDGE", "FEATHER", "COMPASS", "ISLAND"],
        distractors: ["LANTERN", "TUNNEL", "LEAF", "MAP", "DESERT"]
      }
    ];

    const pool = wordPools[(level - 1) % wordPools.length];
    return res.json({
      game: "Word Recall",
      level,
      words: pool.words,
      distractors: pool.distractors,
      displayTimeMs: 4000,
      instructions: "Memorize these 5 everyday words. Then select them from the mixed board!"
    });
  }

  if (gameId === "objects" || gameId === "object-recognition") {
    const objectPuzzles = [
      {
        icon: "⏰",
        riddle: "I have hands but cannot hold, I tick through time as stories unfold. What am I?",
        options: ["Alarm Clock", "Wrist Watch", "Wall Calendar", "Hourglass"],
        answer: "Alarm Clock"
      },
      {
        icon: "📖",
        riddle: "I have leaves but no branches, words without a voice, open me to travel anywhere of your choice.",
        options: ["Book", "Tree", "Newspaper", "Letter"],
        answer: "Book"
      },
      {
        icon: "👓",
        riddle: "Two circular windows resting on your nose, making distant words crystal clear as you get close.",
        options: ["Spectacles", "Binoculars", "Microscope", "Sunglasses"],
        answer: "Spectacles"
      },
      {
        icon: "☕",
        riddle: "Hot, aromatic, brewing in your mug to give your morning a warm, comforting hug.",
        options: ["Coffee / Tea", "Soup", "Warm Milk", "Herbal Juice"],
        answer: "Coffee / Tea"
      }
    ];

    const puzzle = objectPuzzles[(level - 1) % objectPuzzles.length];
    return res.json({
      game: "Object Recognition",
      level,
      puzzle,
      instructions: "Read the clue and identify the object shown."
    });
  }

  res.status(404).json({ message: "Game challenge not found" });
});

// Game Scores & Progress
app.post("/api/games/score", auth, async (req, res) => {
  try {
    const { game, points = 20, level = 1, accuracy = 100 } = req.body;
    const scorePoints = Number(points) || 20;

    const record = {
      userId: req.user.id,
      game: game || "Cognitive Practice",
      points: scorePoints,
      level: Number(level) || 1,
      accuracy: Number(accuracy) || 100,
      date: new Date()
    };

    if (mongoose.connection.readyState === 1) {
      await Score.create(record);
    }
    scoreStore.unshift(record);

    // Update aggregate user points & stats
    defaultProfile.points = (defaultProfile.points || 0) + scorePoints;
    defaultProfile.activitiesToday = (defaultProfile.activitiesToday || 0) + 1;
    defaultProfile.cognitiveScore = Math.min(99, Math.round((defaultProfile.cognitiveScore * 0.9) + (scorePoints * 0.4)));

    res.json({
      ok: true,
      message: "Score recorded successfully!",
      record,
      totalPoints: defaultProfile.points,
      activitiesToday: defaultProfile.activitiesToday,
      cognitiveScore: defaultProfile.cognitiveScore
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.get("/api/games/progress", auth, async (req, res) => {
  try {
    let history = [];
    if (mongoose.connection.readyState === 1) {
      history = await Score.find({ userId: req.user.id }).sort({ date: -1 }).limit(30);
    } else {
      history = scoreStore.filter(x => x.userId === req.user.id || x.userId === "demo-user-komal").slice(0, 30);
    }

    res.json({
      history,
      cognitiveScore: defaultProfile.cognitiveScore,
      points: defaultProfile.points,
      streak: defaultProfile.streak,
      activitiesToday: defaultProfile.activitiesToday,
      skills: {
        memory: 84,
        attention: 78,
        reasoning: 81,
        recall: 75
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});


// Adaptive Daily Mission Engine — personalized wellness routine, not a medical assessment.
app.get("/api/coach/adaptive-plan", auth, async (req, res) => {
  try {
    let scores = [], moods = [];
    if (mongoose.connection.readyState === 1) {
      scores = await Score.find({ userId: req.user.id }).sort({ date: -1 }).limit(12).lean();
      moods = await Mood.find({ userId: req.user.id }).sort({ date: -1 }).limit(7).lean();
    } else {
      scores = scoreStore.filter(x => x.userId === req.user.id).slice(0, 12);
      moods = moodStore.filter(x => x.userId === req.user.id).slice(0, 7);
    }

    const avgAccuracy = scores.length ? Math.round(scores.reduce((a,s) => a + clamp(s.accuracy,0,100,75),0) / scores.length) : 75;
    const avgLevel = scores.length ? scores.reduce((a,s) => a + clamp(s.level,1,20,1),0) / scores.length : 1;
    const latestMood = moods[0]?.mood || "Calm";
    const lowEnergy = /tired|low/i.test(latestMood);
    const highEnergy = /happy|energetic|great/i.test(latestMood);
    const readiness = clamp(Math.round(avgAccuracy * 0.55 + Math.min(avgLevel * 8, 25) + (highEnergy ? 12 : lowEnergy ? -8 : 5)), 35, 96, 70);
    const targetLevel = clamp(Math.round(avgLevel + (avgAccuracy >= 88 ? 1 : avgAccuracy < 60 ? -1 : 0)), 1, 8, 1);

    const weakest = (() => {
      const map = {}; scores.forEach(s => { const k=s.game || "Visual Memory"; (map[k] ||= []).push(clamp(s.accuracy,0,100,75)); });
      return Object.entries(map).sort((a,b) => (a[1].reduce((x,y)=>x+y,0)/a[1].length) - (b[1].reduce((x,y)=>x+y,0)/b[1].length))[0]?.[0] || "Visual Memory";
    })();

    const primaryGame = /number/i.test(weakest) ? "number" : /pattern/i.test(weakest) ? "pattern" : /word/i.test(weakest) ? "word" : /object/i.test(weakest) ? "object" : "memory";
    const duration = lowEnergy ? 6 : highEnergy ? 14 : 10;
    const missions = [
      { icon: "🎯", title: `Adaptive ${weakest}`, detail: `Play level ${targetLevel}. Difficulty is tuned from your recent practice.`, action: "game", gameId: primaryGame },
      { icon: "🫁", title: `${lowEnergy ? 2 : 4}-minute reset`, detail: "Quiet breathing, water, and a short screen break before the next task.", action: "reset" },
      { icon: "📖", title: "Memory anchor", detail: "Write one short positive or meaningful moment in your Memory Book.", action: "memory" }
    ];

    res.json({
      engine: "MindMate Adaptive Mission Engine v2",
      readiness,
      readinessLabel: readiness >= 82 ? "Ready for challenge" : readiness >= 62 ? "Balanced pace" : "Gentle pace",
      latestMood, avgAccuracy, targetLevel, durationMinutes: duration, weakestSkill: weakest, missions,
      explanation: `Plan adjusted from ${scores.length} recent game result(s) and ${moods.length} mood check-in(s).`,
      disclaimer: "This wellness readiness indicator is not a medical score, diagnosis, or treatment recommendation."
    });
  } catch (err) {
    res.status(500).json({ message: "Could not build adaptive plan" });
  }
});

// Memories API
app.get("/api/memories", auth, async (req, res) => {
  if (mongoose.connection.readyState === 1) {
    return res.json(await Memory.find({ userId: req.user.id }).sort({ createdAt: -1 }));
  }
  res.json(memoryStore.filter(x => x.userId === req.user.id));
});

app.post("/api/memories", auth, async (req, res) => {
  const data = {
    _id: "mem-" + Date.now(),
    userId: req.user.id,
    title: cleanText(req.body.title || "Special Moment", 120),
    text: cleanText(req.body.text || "", 3000),
    date: new Date()
  };
  if (mongoose.connection.readyState === 1) {
    return res.json(await Memory.create(data));
  }
  memoryStore.unshift(data);
  res.json(data);
});

// Moods API
app.post("/api/moods", auth, async (req, res) => {
  const data = {
    mood: cleanText(req.body.mood, 30),
    emoji: cleanText(req.body.emoji, 8),
    date: new Date(),
    userId: req.user.id
  };
  if (mongoose.connection.readyState === 1) {
    return res.json(await Mood.create(data));
  }
  moodStore.unshift(data);
  res.json(data);
});

app.get("/api/moods", auth, async (req, res) => {
  if (mongoose.connection.readyState === 1) {
    return res.json(await Mood.find({ userId: req.user.id }).sort({ date: -1 }).limit(30));
  }
  res.json(moodStore.filter(x => x.userId === req.user.id).slice(0, 30));
});

// Reminders API
app.get("/api/reminders", auth, async (req, res) => {
  if (mongoose.connection.readyState === 1) {
    return res.json(await Reminder.find({ userId: req.user.id }));
  }
  res.json(reminderStore.filter(x => x.userId === req.user.id));
});

app.post("/api/reminders", auth, async (req, res) => {
  const data = {
    _id: "rem-" + Date.now(),
    userId: req.user.id,
    title: cleanText(req.body.title || "Daily routine task", 160),
    time: cleanText(req.body.time || "Anytime", 40),
    done: false
  };
  if (mongoose.connection.readyState === 1) {
    return res.json(await Reminder.create(data));
  }
  reminderStore.push(data);
  res.json(data);
});

app.patch("/api/reminders/:id", auth, async (req, res) => {
  if (mongoose.connection.readyState === 1) {
    return res.json(await Reminder.findOneAndUpdate({ _id: req.params.id, userId: req.user.id }, { done: req.body.done }, { new: true }));
  }
  const item = reminderStore.find(r => r._id === req.params.id && r.userId === req.user.id);
  if (item) item.done = !!req.body.done;
  res.json(item || { message: "Not found" });
});

// Start Server
app.listen(PORT, async () => {
  await db();
  console.log(`MINDMATE API running at http://localhost:${PORT}`);
});
