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

  // 6. Nostalgia & Retro Cinema Trivia (Golden Era Joy)
  if (type === "nostalgia") {
    const trivia = [
      {
        question: "In the iconic film 'Sholay', what was the memorable name of Basanti's loyal tonga horse?",
        options: ["Dhanno", "Badal", "Chetak", "Toofan"],
        answer: "Dhanno",
        hint: "Remember the famous dialogue: 'Chal Dhanno, aaj teri Basanti ki izzat ka sawal hai!' 🐴",
        fact: "Released in 1975, Sholay ran continuously for over 5 years at Minerva Theatre, Mumbai."
      },
      {
        question: "Which legendary playback singer sang the immortal melody 'Aane Wala Pal, Jaane Wala Hai' from the movie Gol Maal?",
        options: ["Kishore Kumar", "Mohammed Rafi", "Mukesh", "Manna Dey"],
        answer: "Kishore Kumar",
        hint: "Composed by R.D. Burman with lyrics by Gulzar.",
        fact: "This masterpiece song won both Filmfare Best Playback Singer and Best Lyricist awards."
      },
      {
        question: "Who was affectionately honored as the 'Nightingale of India' (Swara Kokila) for her timeless melodious voice?",
        options: ["Lata Mangeshkar", "Asha Bhosle", "Geeta Dutt", "Sharda"],
        answer: "Lata Mangeshkar",
        hint: "Her rendition of 'Aye Mere Watan Ke Logo' moved Prime Minister Nehru to tears.",
        fact: "She recorded songs in over 36 Indian languages during a career spanning seven decades."
      },
      {
        question: "In which evergreen comedy did Sunil Dutt, Kishore Kumar, and Mehmood sing 'Ek Chatur Naar Karke Sringar'?",
        options: ["Padosan", "Chalti Ka Naam Gaadi", "Bombay To Goa", "Half Ticket"],
        answer: "Padosan",
        hint: "Mehmood played Master Pillai and Kishore Kumar played Vidyapati in this 1968 classic.",
        fact: "The musical duel was largely improvised by Kishore Kumar and Manna Dey during rehearsal."
      },
      {
        question: "Which sacred river meets the Yamuna and mythical Saraswati at the sacred Triveni Sangam in Prayagraj?",
        options: ["Ganga", "Godavari", "Narmada", "Kaveri"],
        answer: "Ganga",
        hint: "The holiest river in India, originating from Gomukh / Gangotri.",
        fact: "Triveni Sangam is the world-renowned site of the grand Kumbh Mela celebration."
      }
    ];

    const item = trivia[(level - 1) % trivia.length];
    return res.json({
      game: "Retro Nostalgia Trivia",
      level,
      trivia: item,
      instructions: "Remember the golden memories and choose the correct answer!"
    });
  }

  // 7. Sound Melody & Instrument Match
  if (type === "sound") {
    const soundChallenges = [
      {
        soundType: "flute",
        icon: "🪈",
        soundName: "Bansuri (Bamboo Flute)",
        description: "A soft, breathy, melodic hollow wind instrument closely associated with Lord Krishna.",
        options: ["Bansuri (Flute)", "Shehnai", "Harmonium", "Santoor"],
        answer: "Bansuri (Flute)"
      },
      {
        soundType: "tabla",
        icon: "🪘",
        soundName: "Tabla & Dholak",
        description: "A pair of twin hand drums producing rich rhythmic 'Dha-Dhin-Dha' bol beats.",
        options: ["Tabla", "Mridangam", "Damru", "Cajon"],
        answer: "Tabla"
      },
      {
        soundType: "sitar",
        icon: "🎸",
        soundName: "Sitar",
        description: "A resonant long-necked stringed instrument made famous globally by Pandit Ravi Shankar.",
        options: ["Sitar", "Sarod", "Tanpura", "Veena"],
        answer: "Sitar"
      },
      {
        soundType: "temple_bell",
        icon: "🪔",
        soundName: "Mandir Ki Ghanti (Temple Bell)",
        description: "A reverberating brass chime echoing peace and spiritual positive frequency in the early morning.",
        options: ["Temple Bell", "Sankha (Conch)", "Manjira", "Ghungroo"],
        answer: "Temple Bell"
      }
    ];

    const challenge = soundChallenges[(level - 1) % soundChallenges.length];
    return res.json({
      game: "Melody & Sound Match",
      level,
      challenge,
      instructions: "Listen to the melody description and sound tone, then choose the matching Indian instrument."
    });
  }

  // 8. Hindi Proverbs (Muhavare) & Wisdom Match
  if (type === "proverbs") {
    const proverbs = [
      {
        start: "Naach na jaane...",
        options: ["Aangan tedha", "Ghar tedha", "Rasta tedha", "Kadam tedha"],
        answer: "Aangan tedha",
        meaning: "Apni kami chupane ke liye doosron ya halaat ko dosh dena."
      },
      {
        start: "Aasman se gira...",
        options: ["Khajoor mein atka", "Zameen par gira", "Darakht par atka", "Ghar mein atka"],
        answer: "Khajoor mein atka",
        meaning: "Ek musibat se nikal kar doosri nayi musibat me phans jana."
      },
      {
        start: "Door ke dhol...",
        options: ["Suhavane lagte hain", "Bhari lagte hain", "Meethe lagte hain", "Tez lagte hain"],
        answer: "Suhavane lagte hain",
        meaning: "Door ki cheezein bina jaanche door se hamesha achi lagti hain."
      },
      {
        start: "Ab pachhtaye hot kya jab...",
        options: ["Chidiya chug gayi khet", "Khet sookh gaya", "Mausam nikal gaya", "Bail bhaag gaya"],
        answer: "Chidiya chug gayi khet",
        meaning: "Waqt nikal jaane ke baad afsos karne ka koi fayda nahi hota."
      },
      {
        start: "Jitni lambi sour ho...",
        options: ["Utne hi pair pasariye", "Utna aaram kijiye", "Utna soiye", "Utna chalna chahiye"],
        answer: "Utne hi pair pasariye",
        meaning: "Apni samarthya aur aamdani ke mutabiq hi kharcha karna chahiye."
      }
    ];

    const pz = proverbs[(level - 1) % proverbs.length];
    return res.json({
      game: "Muhavare & Wisdom Match",
      level,
      proverb: pz,
      instructions: "Complete this timeless Hindi proverb and reflect on its wisdom!"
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

// ==========================================
// NOTIFICATIONS & APP DOWNLOAD SYSTEM
// ==========================================
app.post("/api/notifications/download", async (req, res) => {
  try {
    const device = cleanText(req.body.device || "Desktop / Mobile", 80);
    const platform = cleanText(req.body.platform || "Web Browser", 80);
    const downloadType = cleanText(req.body.downloadType || "PWA Web App", 60);
    const ip = req.ip || "local";

    const logEntry = {
      _id: "dl-" + Date.now(),
      device,
      platform,
      downloadType,
      ip,
      date: new Date()
    };
    downloadLogs.unshift(logEntry);

    const notification = {
      _id: "notif-" + Date.now(),
      title: "📥 App Download / Install Alert",
      message: `MINDMATE was downloaded / installed on ${device} via ${downloadType}.`,
      type: "download",
      read: false,
      date: new Date()
    };

    if (mongoose.connection.readyState === 1) {
      await DownloadLog.create(logEntry);
      await Notification.create(notification);
    }
    notificationStore.unshift(notification);

    res.json({
      ok: true,
      message: "Download logged and alert sent successfully!",
      notification
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to record download notification: " + err.message });
  }
});

app.get("/api/notifications", async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const items = await Notification.find().sort({ createdAt: -1 }).limit(30);
      return res.json(items);
    }
    res.json(notificationStore.slice(0, 30));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.patch("/api/notifications/:id/read", async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const updated = await Notification.findByIdAndUpdate(req.params.id, { read: true }, { new: true });
      return res.json(updated || { ok: true });
    }
    const notif = notificationStore.find(n => n._id === req.params.id);
    if (notif) notif.read = true;
    res.json(notif || { ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.delete("/api/notifications/clear", async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      await Notification.deleteMany({});
    }
    notificationStore = [];
    res.json({ ok: true, message: "Notifications cleared" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ==========================================
// NGO & COMMUNITY SUPPORT SYSTEM
// ==========================================
app.get("/api/ngo/partners", async (req, res) => {
  try {
    const { category, search } = req.query;
    let list = ngoPartners;
    if (mongoose.connection.readyState === 1) {
      const dbList = await NgoPartner.find();
      if (dbList.length > 0) list = dbList;
    }
    if (category && category !== "All") {
      const catLower = category.toLowerCase();
      list = list.filter(n => (n.category || "").toLowerCase().includes(catLower) || (n.services || []).some(s => s.toLowerCase().includes(catLower)));
    }
    if (search) {
      const sLower = search.toLowerCase();
      list = list.filter(n => (n.name || "").toLowerCase().includes(sLower) || (n.description || "").toLowerCase().includes(sLower) || (n.city || "").toLowerCase().includes(sLower));
    }
    res.json(list);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post("/api/ngo/partner", async (req, res) => {
  try {
    const name = cleanText(req.body.name, 120);
    const regNo = cleanText(req.body.regNo || "In Progress", 60);
    const contactPerson = cleanText(req.body.contactPerson, 100);
    const email = cleanText(req.body.email, 100).toLowerCase();
    const phone = cleanText(req.body.phone, 30);
    const category = cleanText(req.body.category || "Mental Health", 80);
    const city = cleanText(req.body.city || "Pan-India", 80);
    const proposal = cleanText(req.body.proposal, 1000);

    if (!name || !contactPerson || !email || !phone) {
      return res.status(400).json({ message: "Name, contact person, email and phone are required." });
    }

    const application = {
      _id: "ngo-app-" + Date.now(),
      name,
      regNo,
      contactPerson,
      email,
      phone,
      category,
      city,
      proposal,
      status: "Submitted",
      date: new Date()
    };

    if (mongoose.connection.readyState === 1) {
      await NgoApplication.create(application);
    }
    ngoApplications.unshift(application);

    // Notify Caregivers & Admin
    const alert = {
      _id: "notif-" + Date.now(),
      title: "🤝 New NGO Partnership Application",
      message: `${name} (${category}, ${city}) applied to partner with MINDMATE.`,
      type: "ngo",
      read: false,
      date: new Date()
    };
    if (mongoose.connection.readyState === 1) await Notification.create(alert);
    notificationStore.unshift(alert);

    res.json({
      ok: true,
      message: `Thank you, ${name}! Your partnership application has been received. Our community coordinator will connect with ${contactPerson} within 24 hours.`,
      application
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post("/api/ngo/request-help", async (req, res) => {
  try {
    const name = cleanText(req.body.name, 100);
    const phone = cleanText(req.body.phone, 30);
    const city = cleanText(req.body.city || "Not specified", 80);
    const ngoId = cleanText(req.body.ngoId, 50);
    const ngoName = cleanText(req.body.ngoName || "General Support", 100);
    const supportType = cleanText(req.body.supportType || "Counseling", 80);
    const urgency = cleanText(req.body.urgency || "Normal", 30);
    const notes = cleanText(req.body.notes, 1000);

    if (!name || !phone) {
      return res.status(400).json({ message: "Name and phone number are required for the support request." });
    }

    const helpReq = {
      _id: "help-" + Date.now(),
      userId: (req.user && req.user.id) || "demo-user-komal",
      name,
      phone,
      city,
      ngoId,
      ngoName,
      supportType,
      urgency,
      notes,
      status: "Under Review - Priority Assigned",
      date: new Date()
    };

    if (mongoose.connection.readyState === 1) {
      await NgoHelpRequest.create(helpReq);
    }
    ngoHelpRequests.unshift(helpReq);

    const alert = {
      _id: "notif-" + Date.now(),
      title: `🆘 Support Request: ${supportType}`,
      message: `Free assistance request received for ${name} (${city}). Priority: ${urgency}. Assigned to ${ngoName}.`,
      type: "support",
      read: false,
      date: new Date()
    };
    if (mongoose.connection.readyState === 1) await Notification.create(alert);
    notificationStore.unshift(alert);

    res.json({
      ok: true,
      message: `Support request submitted successfully! A verified counselor from ${ngoName} or our volunteer desk will call ${phone} shortly.`,
      request: helpReq
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.get("/api/ngo/requests", async (req, res) => {
  try {
    const userId = (req.user && req.user.id) || "demo-user-komal";
    if (mongoose.connection.readyState === 1) {
      const items = await NgoHelpRequest.find({ userId }).sort({ createdAt: -1 });
      return res.json(items);
    }
    res.json(ngoHelpRequests.filter(r => r.userId === userId));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ==========================================
// DAILY FAMILY REPORT CONNECT (WHATSAPP/SMS)
// ==========================================
app.post("/api/family/report", async (req, res) => {
  try {
    const phone = cleanText(req.body.phone || defaultProfile.phone || defaultProfile.emergencyContact || "+919876543210", 30);
    const recipientName = cleanText(req.body.recipientName || "Family / Caregiver", 60);
    const memberName = defaultProfile.name || "Komal";

    const completedReminders = reminderStore.filter(r => r.done).length;
    const totalReminders = reminderStore.length;
    const latestMood = moodStore[0]?.mood || "Calm";
    const moodEmoji = moodStore[0]?.emoji || "😌";

    const dateStr = new Date().toLocaleDateString("en-IN", { weekday: "long", year: "numeric", month: "short", day: "numeric" });

    const messageText = 
`🌸 *MINDMATE Daily Wellness Report* 🌸
📅 *Date:* ${dateStr}
👤 *Member:* ${memberName}

📊 *Today's Highlights:*
• Cognitive Score: ${defaultProfile.cognitiveScore || 78}/100 🧠
• Activities Completed: ${defaultProfile.activitiesToday || 2} sessions 🎯
• Practice Streak: ${defaultProfile.streak || 1} Days 🔥
• Current Mood: ${latestMood} ${moodEmoji}
• Care & Hydration Routine: ${completedReminders}/${totalReminders} completed ✅

💡 *Companion Note:* ${memberName} spent quality time engaging in brain wellness, soothing music, and gentle breathing today. Everything looks peaceful!

MINDMATE Care Companion — Keeping Family Connected ❤️`;

    // Clean phone number for WhatsApp link
    const cleanPhone = phone.replace(/[^0-9]/g, "");
    const whatsappUrl = `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(messageText)}`;

    const reportRecord = {
      _id: "rep-" + Date.now(),
      userId: defaultProfile._id,
      phone,
      recipientName,
      text: messageText,
      whatsappUrl,
      date: new Date()
    };

    if (mongoose.connection.readyState === 1) {
      await FamilyReport.create(reportRecord);
    }
    familyReportStore.unshift(reportRecord);

    const alert = {
      _id: "notif-" + Date.now(),
      title: "👨‍👩‍👧 Daily Family Report Ready",
      message: `Daily report prepared for ${recipientName} (${phone}). Ready to share via WhatsApp.`,
      type: "family",
      read: false,
      date: new Date()
    };
    if (mongoose.connection.readyState === 1) await Notification.create(alert);
    notificationStore.unshift(alert);

    res.json({
      ok: true,
      report: reportRecord,
      whatsappUrl,
      message: "Daily family report compiled successfully!"
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ==========================================
// EMPATHETIC ELDER AI COMPANION ("MINDMATE MITR")
// ==========================================
app.post("/api/ai/companion", async (req, res) => {
  try {
    const rawQuery = cleanText(req.body.message || "", 500);
    const q = rawQuery.toLowerCase();
    const name = defaultProfile.name || "Dada ji";

    let reply = "";
    let action = null;
    let moodAdvice = "peaceful";

    if (!rawQuery) {
      reply = `Pranaam ${name}! Main aapka MindMate Mitr hoon. Aap bilkul aaram se baithiye aur batayein, aaj aap kaisa mehsoos kar rahe hain?`;
    } else if (q.includes("ghabrahat") || q.includes("bechaini") || q.includes("darr") || q.includes("anxiety") || q.includes("tension")) {
      reply = `Aap bilkul chinta mat kijiye ${name}. Aap apne ghar par surakshit hain. Kripya do ghoont taaza paani pi lijiye aur mere sath 3 baar lambi saans lijiye. Hum Yoga section me chal kar shaant pranayama karein ya madhur flute suniye?`;
      action = { type: "navigate", target: "yoga", label: "🧘 Pranayama Karein" };
      moodAdvice = "calming";
    } else if (q.includes("chidchid") || q.includes("gussa") || q.includes("mood kharab") || q.includes("irritat") || q.includes("pareshan")) {
      reply = `Main aapki baat samajh sakta hoon ${name}. Kabhi-kabhi thakaan ya sharir me aaram na milne se aisi bechaini ho jaati hai. Aap bilkul theek hain. Aaiye hum dono purane zamane ke madhur geet sunte hain ya ek aasan sa puzzle khelte hain.`;
      action = { type: "navigate", target: "music", label: "🎵 Sur & Shanti Sunein" };
    } else if (q.includes("bhul") || q.includes("yaad nahi") || q.includes("dawai") || q.includes("medicine")) {
      reply = `${name}, choti-moti baatein bhoolna bilkul aam baat hai, isme chidchidane ya ghabrane ki koi zaroorat nahi hai. Aapke parivar ke log hamesha aapke sath hain. Kripya Daily Care section me dekh lijiye ya hum aapke caregiver ko phone milayein?`;
      action = { type: "navigate", target: "care", label: "⏰ Daily Care Reminders" };
    } else if (q.includes("song") || q.includes("gana") || q.includes("music") || q.includes("bhajan") || q.includes("flute")) {
      reply = `Zaroor ${name}! Humne aapke liye Raag Yaman, Baansuri dhun aur 60s-70s ke evergreen golden retro melodies sajaye hain. Aaiye Sur & Shanti sunte hain.`;
      action = { type: "navigate", target: "music", label: "🎵 Open Music Player" };
    } else if (q.includes("game") || q.includes("khel") || q.includes("puzzle") || q.includes("bore")) {
      reply = `Chaliye kuch mazedaar dimagi khel khelte hain! Aapke liye 'Retro Cinema Trivia' aur aasan 'Bubble Pop' tayar hai. Khelne se dimaag taaza ho jata hai!`;
      action = { type: "navigate", target: "games", label: "🎮 Games Khele" };
    } else if (q.includes("yoga") || q.includes("exercise") || q.includes("kasrat") || q.includes("dard") || q.includes("joint")) {
      reply = `Bohat badhiya vichar hai ${name}! Bujurgon ke liye sabse behtar 'Kursi Yoga' (Chair Yoga) aur 'Anulom-Vilom' hai jisme jodon par koi dabav nahi padta. Chaliye 5 minute aaram se stretch karte hain.`;
      action = { type: "navigate", target: "yoga", label: "🧘 Kursi Yoga Shuru Karein" };
    } else if (q.includes("bachche") || q.includes("pota") || q.includes("poti") || q.includes("kids") || q.includes("story") || q.includes("kahani")) {
      reply = `Kitni pyari baat hai! Bachchon ke sath waqt bitane ke liye hamare paas 'Panchatantra ki Rochak Kahaniyan' aur 'Colorful Drawing Pad' hai jahan aap aur bachche milkar rang bhar sakte hain!`;
      action = { type: "navigate", target: "kids", label: "👶 Kids & Grandkids Zone" };
    } else if (q.includes("ngo") || q.includes("doctor") || q.includes("help") || q.includes("madad")) {
      reply = `${name}, hamare sath Vandrevala Foundation aur HelpAge India jaise certified organizations jude hain jo 24 ghante muft salah dete hain. Aap 1 button dabakar unse baat kar sakte hain.`;
      action = { type: "navigate", target: "ngo", label: "🤝 NGO Helplines Dekhein" };
    } else {
      reply = `Aapki baat sunkar acha laga ${name}. Main har waqt aapke sath hoon. Aap chahein to mere sath koi bhi purani yaad baat sakte hain, geet sun sakte hain, ya halka-phulka khel khel sakte hain.`;
    }

    res.json({
      ok: true,
      reply,
      action,
      userName: name,
      timestamp: new Date()
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ==========================================
// WELLNESS: MUSIC & YOGA METADATA
// ==========================================
app.get("/api/wellness/music", (req, res) => {
  const tracks = [
    {
      id: "track-1",
      title: "Raag Yaman - Shanti Flute",
      artist: "Indian Classical Meditative Flute",
      duration: "04:30",
      genre: "Soothing Flute",
      icon: "🪈",
      freq: 432,
      desc: "Gentle classical bansuri melody designed to ease irritability and calm overactive thoughts.",
      type: "synth_flute"
    },
    {
      id: "track-2",
      title: "Evergreen Retro Melodies",
      artist: "Golden Era Nostalgic Sitar",
      duration: "05:15",
      genre: "Retro Nostalgia",
      icon: "📻",
      freq: 528,
      desc: "Nostalgic acoustic harmonies evoking peaceful memories of the 60s and 70s golden era.",
      type: "retro_strings"
    },
    {
      id: "track-3",
      title: "Subah Ka Dhyan & Temple Bells",
      artist: "Spiritual Morning Chimes",
      duration: "03:45",
      genre: "Devotional Peace",
      icon: "🪔",
      freq: 639,
      desc: "Resonant brass temple bells and morning tanpura humming for deep positive energy.",
      type: "temple_bells"
    },
    {
      id: "track-4",
      title: "Monsoon Rain & Malabar Birds",
      artist: "Pure Nature Soundscape",
      duration: "06:00",
      genre: "Restorative Nature",
      icon: "🌧️",
      freq: 396,
      desc: "Soft rain tapping on broad leaves with cheerful evening birds chirping in harmony.",
      type: "nature_rain"
    },
    {
      id: "track-5",
      title: "Alpha Brainwave Harmony (10 Hz)",
      artist: "Cognitive Focus Binaural Beats",
      duration: "05:00",
      genre: "Brain Wellness",
      icon: "🧠",
      freq: 10,
      desc: "Scientifically tuned frequency to enhance memory clarity, relaxation, and peaceful focus.",
      type: "alpha_wave"
    }
  ];
  res.json({ ok: true, tracks });
});

app.get("/api/wellness/yoga", (req, res) => {
  const routines = [
    {
      id: "yoga-chair",
      title: "Kursi Yoga (Gentle Chair Yoga)",
      forWho: "Elderly & Joint Stiffness Relief",
      duration: "8 Minutes",
      icon: "🪑",
      color: "var(--cyan)",
      steps: [
        { name: "Seated Mountain (Tadasana on Chair)", time: "60s", instruction: "Sit upright with feet flat on the floor, shoulders relaxed, hands resting gently on knees." },
        { name: "Gentle Neck Rolls (Greeva Sanchalana)", time: "60s", instruction: "Slowly tilt head to right, center, then left. Breathe out as you tilt, breathe in at center." },
        { name: "Seated Cat-Cow Stretch (Marjaryasana)", time: "90s", instruction: "Inhale, arch your back looking gently upward. Exhale, round your spine tucking chin to chest." },
        { name: "Seated Twist (Ardha Matsyendrasana)", time: "90s", instruction: "Hold the back of your chair gently and twist softly to the right for 3 breaths, then left." },
        { name: "Ankle & Wrist Rotations", time: "60s", instruction: "Lift one foot slightly and rotate ankles clockwise, then anticlockwise to boost blood circulation." }
      ]
    },
    {
      id: "yoga-pranayama",
      title: "Anulom Vilom & Deep Pranayama",
      forWho: "Mental Peace, Blood Pressure Balance & Anxiety Relief",
      duration: "5 Minutes",
      icon: "🫁",
      color: "var(--purple)",
      cycle: { inhale: 4, hold: 4, exhale: 4, rest: 2 },
      instruction: "Follow the animated breathing visualizer. Inhale cool air, hold gently, and exhale all tension completely."
    },
    {
      id: "yoga-bhramari",
      title: "Bhramari Pranayama (Humming Bee Breath)",
      forWho: "Instant Stress & Irritability Relief",
      duration: "4 Minutes",
      icon: "🐝",
      color: "var(--blue)",
      steps: [
        { name: "Shanmukhi Mudra Posture", time: "30s", instruction: "Close eyes, gently place thumbs on ears to block outside noise, resting index fingers above eyebrows." },
        { name: "Deep Inhale", time: "5s", instruction: "Take a deep, gentle breath filling your chest with air." },
        { name: "Humming Bee Exhale ('Mmm')", time: "15s", instruction: "Exhale making a smooth humming bee sound like 'Mmmmmm', feeling soothing vibrations in the brain." }
      ]
    }
  ];
  res.json({ ok: true, routines });
});

// Start Server
app.listen(PORT, async () => {
  await db();
  console.log(`MINDMATE API running at http://localhost:${PORT}`);
});
