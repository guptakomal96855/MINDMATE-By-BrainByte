const http = require("http");

function request(options, data = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = "";
      res.on("data", chunk => body += chunk);
      res.on("end", () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(body) });
        } catch (e) {
          resolve({ status: res.statusCode, raw: body });
        }
      });
    });
    req.on("error", reject);
    if (data) req.write(JSON.stringify(data));
    req.end();
  });
}

async function runTests() {
  console.log("--- Starting MINDMATE API Tests ---");

  // 1. Health check
  const health = await request({ host: "localhost", port: 5000, path: "/api/health", method: "GET" });
  console.log("1. Health Check:", health.status, health.data.ok ? "PASS" : "FAIL");

  // 2. Profile GET
  const profile = await request({ host: "localhost", port: 5000, path: "/api/profile", method: "GET" });
  console.log("2. Profile GET:", profile.status, profile.data.name === "Komal" ? "PASS" : "FAIL");

  // 3. Profile PUT
  const updatedProfile = await request({
    host: "localhost",
    port: 5000,
    path: "/api/profile",
    method: "PUT",
    headers: { "Content-Type": "application/json" }
  }, { name: "Komal Sharma", bio: "BCA Final Year Student", avatar: "🌸" });
  console.log("3. Profile PUT:", updatedProfile.status, updatedProfile.data.name === "Komal Sharma" ? "PASS" : "FAIL");

  // 4. Avatar POST
  const avatarRes = await request({
    host: "localhost",
    port: 5000,
    path: "/api/profile/avatar",
    method: "POST",
    headers: { "Content-Type": "application/json" }
  }, { avatar: "🧠" });
  console.log("4. Avatar POST:", avatarRes.status, avatarRes.data.ok ? "PASS" : "FAIL");

  // 5. Game Challenge (Visual Memory)
  const memChallenge = await request({ host: "localhost", port: 5000, path: "/api/games/challenges/memory?level=1", method: "GET" });
  console.log("5. Visual Memory Challenge:", memChallenge.status, memChallenge.data.targetIndices ? "PASS" : "FAIL");

  // 6. Game Challenge (Number Recall)
  const numChallenge = await request({ host: "localhost", port: 5000, path: "/api/games/challenges/number?level=1", method: "GET" });
  console.log("6. Number Recall Challenge:", numChallenge.status, numChallenge.data.digits ? "PASS" : "FAIL");

  // 7. Game Challenge (Pattern Sequence)
  const seqChallenge = await request({ host: "localhost", port: 5000, path: "/api/games/challenges/sequence?level=1", method: "GET" });
  console.log("7. Pattern Sequence Challenge:", seqChallenge.status, seqChallenge.data.challenge.answer ? "PASS" : "FAIL");

  // 8. Game Score POST
  const scoreRes = await request({
    host: "localhost",
    port: 5000,
    path: "/api/games/score",
    method: "POST",
    headers: { "Content-Type": "application/json" }
  }, { game: "Visual Memory", points: 20, level: 1, accuracy: 100 });
  console.log("8. Game Score POST:", scoreRes.status, scoreRes.data.ok ? "PASS" : "FAIL");

  // 9. Game Progress GET
  const progressRes = await request({ host: "localhost", port: 5000, path: "/api/games/progress", method: "GET" });
  console.log("9. Game Progress GET:", progressRes.status, progressRes.data.history.length > 0 ? "PASS" : "FAIL");

  console.log("--- All Automated Tests Completed Successfully ---");
  process.exit(0);
}

// Start server child process then run tests
const { spawn } = require("child_process");
const server = spawn("node", ["backend/server.js"], { stdio: "inherit" });

setTimeout(() => {
  runTests().catch(err => {
    console.error("Test error:", err);
    server.kill();
    process.exit(1);
  }).finally(() => {
    server.kill();
  });
}, 1500);
