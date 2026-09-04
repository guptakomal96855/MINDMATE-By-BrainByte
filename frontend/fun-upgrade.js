
/* ===== BRAINBYTE FUN UPGRADE ===== */
(() => {
  const $ = id => document.getElementById(id);
  const LS = "mindmate_fun_stats";
  const loadStats = () => JSON.parse(localStorage.getItem(LS) || '{"played":0,"wins":0,"best":0,"combo":0}');
  const saveStats = s => localStorage.setItem(LS, JSON.stringify(s));
  const esc = s => String(s ?? "").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));

  function log(type, detail=""){ try { const a=JSON.parse(localStorage.getItem("mindmate_activity_log")||"[]"); a.unshift({type,detail,time:new Date().toISOString()}); localStorage.setItem("mindmate_activity_log",JSON.stringify(a.slice(0,500))); }catch{} }

  // Visual assets + richer experience cards
  function injectVisuals(){
    const hub=document.getElementById("featureHub");
    if(hub && !document.getElementById("funHero")){
      const h=document.createElement("div");h.id="funHero";h.className="fun-hero";
      h.innerHTML=`<div class="panel"><span class="eyebrow">WELCOME TO YOUR FUN SIDE</span><h2>Don't just use MINDMATE — <em>play with it.</em> ✨</h2><p>Choose a zone, beat challenges, collect points, complete care routines and build your daily streak.</p><div class="arena-stats"><div class="arena-stat"><b id="funPlayed">0</b><span>Played</span></div><div class="arena-stat"><b id="funWins">0</b><span>Wins</span></div><div class="arena-stat"><b id="funBest">0</b><span>Best</span></div><div class="arena-stat"><b id="funCombo">0</b><span>Combo</span></div></div><button class="primary" onclick="openGameArena()">🎮 Enter Game Arena</button></div><img src="assets/hero-wellness.svg" alt="MINDMATE wellness illustration">`;
      hub.prepend(h);
    }
    const zones=document.querySelectorAll(".age-zone");
    const imgs=["children.svg","young.svg","adults.svg","seniors.svg"];
    zones.forEach((z,i)=>{ if(!z.querySelector(".fun-zone-img")){ const img=document.createElement("img");img.className="fun-zone-img";img.src="assets/"+imgs[i];img.alt=z.querySelector("h3")?.textContent||"MINDMATE zone";z.prepend(img); }});
    const games=document.querySelector("#games .games-grid");
    if(games && !document.getElementById("arenaBanner")){
      const b=document.createElement("div");b.id="arenaBanner";b.className="panel fun-card";b.style.gridColumn="1/-1";
      b.innerHTML=`<span class="shine"></span><img class="mind-pic" src="assets/games.svg" alt="MINDMATE Game Arena"><span class="eyebrow">NEW GAME MODE</span><h2>🎮 Game Arena — levels, lives & combos</h2><p>Short challenges with timers, streaks, score multipliers and celebration effects.</p><button class="primary" onclick="openGameArena()">Play Arena →</button>`;
      games.prepend(b);
    }
    updateFunStats();
  }

  function updateFunStats(){
    const s=loadStats();
    ["funPlayed","funWins","funBest","funCombo"].forEach((id,i)=>{const el=$(id);if(el)el.textContent=[s.played,s.wins,s.best,s.combo][i]});
  }

  // A proper mini-game arena with 5 rounds.
  window.openGameArena=function(){
    let old=$("gameArenaModal");if(old)old.remove();
    const m=document.createElement("div");m.className="modal show";m.id="gameArenaModal";
    m.innerHTML=`<div class="modal-card" style="max-width:760px"><button class="close" onclick="stopArena();this.closest('.modal').remove()">×</button>
      <span class="eyebrow">BRAINBYTE GAME ARENA</span><h2 id="arenaTitle">⚡ Ready for a 5-round challenge?</h2>
      <p id="arenaInstruction">Every round gives you points. Faster correct answers build your combo.</p>
      <div class="arena-stats"><div class="arena-stat"><b id="arenaRound">0/5</b><span>Round</span></div><div class="arena-stat"><b id="arenaScore">0</b><span>Score</span></div><div class="arena-stat"><b id="arenaLives">❤️❤️❤️</b><span>Lives</span></div><div class="arena-stat"><b id="arenaCombo">0x</b><span>Combo</span></div></div>
      <div class="game-board" id="arenaBoard"><button class="primary" onclick="startArena()">Start Challenge 🚀</button></div>
    </div>`;
    document.body.appendChild(m);
  };

  let arena=null;
  window.startArena=function(){
    arena={round:0,score:0,lives:3,combo:0,timer:null,answer:null,startedAt:0};
    const s=loadStats();s.played++;saveStats(s);updateFunStats();nextArenaRound();
  };
  function stopArena(){if(arena?.timer)clearInterval(arena.timer);arena=null}
  window.stopArena=stopArena;

  function nextArenaRound(){
    if(!arena)return;
    if(arena.round>=5){finishArena();return;}
    arena.round++;arena.answer=Math.floor(Math.random()*3);arena.startedAt=Date.now();
    const bank=[
      {q:"Which tile matches the target?",items:["🌸","🌿","☀️"],target:["🌸","🌿","☀️"]},
      {q:"Which number continues 2 • 4 • 6 • ?",items:["7","8","10"],target:["8","8","8"]},
      {q:"Which one is different?",items:["🍎","🍎","🚗"],target:["2","2","0"]},
      {q:"Remember: 🐶 → ?  (same animal)",items:["🐱","🐶","🐰"],target:["1","1","1"]},
      {q:"Which symbol is a musical note?",items:["⭐","🎵","🍀"],target:["1","1","1"]}
    ];
    const r=bank[(arena.round-1)%bank.length];
    let correct=[0,1,2][arena.answer];
    // For each round, define a visible correct index explicitly.
    correct=[0,1,2,1,1][arena.round-1];
    arena.answer=correct;
    $("arenaRound").textContent=arena.round+"/5";$("arenaScore").textContent=arena.score;$("arenaLives").textContent="❤️".repeat(arena.lives)+"🖤".repeat(3-arena.lives);$("arenaCombo").textContent=arena.combo+"x";
    $("arenaTitle").textContent="Round "+arena.round+" • "+r.q;
    $("arenaInstruction").textContent="You have 8 seconds — go!";
    const board=$("arenaBoard");board.innerHTML=`<div class="timer-wrap"><div class="timer-fill" id="arenaTimer"></div></div><div class="game-options">${r.items.map((x,i)=>`<button class="game-option" onclick="arenaAnswer(${i})">${x}</button>`).join("")}</div><small>Correct +20 • Speed bonus up to +30 • Wrong = lose a life</small>`;
    let left=8;const fill=$("arenaTimer");arena.timer=setInterval(()=>{left--;if(fill)fill.style.width=(left/8*100)+"%";if(left<=0){clearInterval(arena.timer);arenaAnswer(-1)}},1000);
  }
  window.arenaAnswer=function(i){
    if(!arena)return;clearInterval(arena.timer);
    const buttons=[...document.querySelectorAll("#arenaBoard .game-option")];
    const correct=arena.answer;
    if(i===correct){
      buttons[i]?.classList.add("correct");arena.combo++;let speed=Math.max(0,8-Math.floor((Date.now()-arena.startedAt)/1000));arena.score+=20+speed*3+Math.max(0,(arena.combo-1)*5);
      $("arenaScore").textContent=arena.score;$("arenaCombo").textContent=arena.combo+"x";
      setTimeout(nextArenaRound,650);
    }else{
      if(i>=0)buttons[i]?.classList.add("wrong");arena.lives--;arena.combo=0;
      $("arenaLives").textContent="❤️".repeat(arena.lives)+"🖤".repeat(3-arena.lives);$("arenaCombo").textContent="0x";
      if(arena.lives<=0){setTimeout(finishArena,500)}else setTimeout(nextArenaRound,700);
    }
  };
  function finishArena(){
    if(!arena)return;clearInterval(arena.timer);
    const final=arena.score,won=arena.lives>0 && final>0;
    const s=loadStats();s.wins+=won?1:0;s.best=Math.max(s.best,final);s.combo=Math.max(s.combo,arena.combo);saveStats(s);updateFunStats();log("arena",`score ${final}`);
    if(won && window.celebrateWin)window.celebrateWin(`Arena Score ${final}! 🎆`);
    const board=$("arenaBoard");if(board)board.innerHTML=`<div class="reward-banner"><div style="font-size:42px">🏆</div><div><b>${won?"Challenge Complete!":"Keep practicing!"}</b><br><small>Score: ${final} • Best: ${s.best}</small></div></div><button class="primary" style="margin-top:12px" onclick="startArena()">Play Again 🔁</button>`;
    $("arenaTitle").textContent=won?"YOU CRUSHED IT! 🔥":"ONE MORE TRY? 🌟";$("arenaInstruction").textContent=won?"Your combo and speed earned extra points.":"You ran out of lives — your next attempt can beat this score.";
    arena=null;
  }

  // ===== Much better reminders =====
  function getReminders(){return JSON.parse(localStorage.getItem("mindmateFunReminders")||"[]")}
  function saveReminders(a){localStorage.setItem("mindmateFunReminders",JSON.stringify(a))}
  function reminderModal(){
    let old=$("funReminderModal");if(old)old.remove();
    const m=document.createElement("div");m.className="modal show";m.id="funReminderModal";
    m.innerHTML=`<div class="modal-card"><button class="close" onclick="this.closest('.modal').remove()">×</button><span class="eyebrow">SMART ROUTINE</span><h2>⏰ Create a reminder</h2><p>Make your day feel like a little checklist game.</p>
      <label>What do you want to do?</label><input id="funRemTitle" placeholder="e.g. Drink water, call Mom, play memory game">
      <label>When?</label><input id="funRemTime" type="time">
      <label>Category</label><select id="funRemCat"><option>💧 Wellness</option><option>🧠 Brain Game</option><option>🎵 Music</option><option>🧘 Yoga</option><option>❤️ Family</option><option>📚 Study</option><option>🌙 Sleep</option></select>
      <label>Repeat</label><select id="funRemRepeat"><option>Once</option><option>Daily</option><option>Weekdays</option><option>Weekly</option></select>
      <div class="reminder-tools"><button class="ghost" onclick="notifyPermission()">🔔 Enable notifications</button><button class="ghost" onclick="addQuickReminder('Drink water','08:30','💧 Wellness')">💧 Quick water</button><button class="ghost" onclick="addQuickReminder('5-minute memory game','16:00','🧠 Brain Game')">🧠 Quick brain game</button></div>
      <button class="primary" style="margin-top:14px" onclick="saveFunReminder()">Add Reminder ✨</button></div>`;
    document.body.appendChild(m);
  }
  window.addReminder=function(){reminderModal()};
  window.saveReminder=function(){saveFunReminder()};
  window.saveFunReminder=function(){
    const title=$("funRemTitle")?.value.trim();if(!title){showToast("⚠️ Add a reminder name first");return}
    const item={id:"frem-"+Date.now(),title,time:$("funRemTime")?.value||"Anytime",category:$("funRemCat")?.value||"✨ Routine",repeat:$("funRemRepeat")?.value||"Once",done:false,created:new Date().toISOString()};
    const a=getReminders();a.unshift(item);saveReminders(a);renderFunReminders();$("funReminderModal")?.remove();showToast("⏰ Reminder added!");log("reminder_add",title);
  };
  window.addQuickReminder=function(title,time,cat){const a=getReminders();a.unshift({id:"frem-"+Date.now(),title,time,category:cat,repeat:"Daily",done:false,created:new Date().toISOString()});saveReminders(a);renderFunReminders();showToast("✨ Quick reminder added");log("reminder_add",title)};
  window.toggleFunReminder=function(id){
    const a=getReminders();const x=a.find(r=>r.id===id);if(!x)return;x.done=!x.done;saveReminders(a);renderFunReminders();if(x.done){showToast("🎉 Routine complete! +10 points");if(window.celebrateWin)window.celebrateWin("Routine Complete!");log("routine_done",x.title)}
  };
  window.deleteFunReminder=function(id){saveReminders(getReminders().filter(r=>r.id!==id));renderFunReminders();showToast("Reminder removed")};
  window.snoozeFunReminder=function(id){const a=getReminders();const x=a.find(r=>r.id===id);if(!x)return;x.snoozedUntil=Date.now()+15*60000;saveReminders(a);renderFunReminders();showToast("😴 Snoozed for 15 minutes")};
  window.notifyPermission=async function(){if(!("Notification"in window)){showToast("Notifications aren't supported in this browser");return}const p=await Notification.requestPermission();showToast(p==="granted"?"🔔 Notifications enabled":"Notifications not enabled")};

  function renderFunReminders(){
    const list=$("routineList");if(!list)return;
    const a=getReminders();
    if(!a.length){list.innerHTML=`<div class="reminder-empty"><div style="font-size:42px">🌟</div><h3>Your routine can be more fun.</h3><p>Add a reminder for water, yoga, games, music, study, sleep or family time.</p><button class="primary" onclick="addReminder()">+ Create My First Reminder</button></div>`;return}
    list.innerHTML=a.map(r=>`<div class="reminder-card ${r.done?"done":""}">
      <input type="checkbox" ${r.done?"checked":""} onchange="toggleFunReminder('${r.id}')">
      <div class="reminder-main"><b>${esc(r.category)} ${esc(r.title)}</b><small>⏰ ${esc(r.time)} • ${esc(r.repeat)}${r.snoozedUntil?" • 😴 Snoozed":""}</small></div>
      <div class="reminder-actions"><button class="mini-btn" onclick="snoozeFunReminder('${r.id}')">+15m</button><button class="mini-btn" onclick="deleteFunReminder('${r.id}')">🗑</button></div>
    </div>`).join("")+`<button class="primary" style="margin-top:12px" onclick="addReminder()">+ Add another reminder</button>`;
  }

  // Replace the old boring care page header with a richer routine dashboard.
  function enhanceCare(){
    const care=document.getElementById("care");if(!care||document.getElementById("careFunHero"))return;
    const title=care.querySelector(".page-title");
    if(title){
      title.id="careFunHero";
      const p=title.querySelector("p");if(p)p.textContent="Build a routine that feels like a game — complete tasks, celebrate wins and keep your streak alive.";
      const b=title.querySelector("button");if(b)b.textContent="✨ Add Reminder";
    }
    const panel=document.createElement("div");panel.className="panel";panel.style.marginBottom="14px";
    panel.innerHTML=`<span class="eyebrow">MAKE IT FUN</span><h2>🎯 Pick today's mini missions</h2><div class="reminder-tools">
      <button class="ghost" onclick="addQuickReminder('Drink water','08:30','💧 Wellness')">💧 Water</button>
      <button class="ghost" onclick="addQuickReminder('5-minute yoga','11:00','🧘 Yoga')">🧘 Yoga</button>
      <button class="ghost" onclick="addQuickReminder('Play one brain game','16:00','🧠 Brain Game')">🧠 Brain Game</button>
      <button class="ghost" onclick="addQuickReminder('Call family','19:30','❤️ Family')">❤️ Family</button>
      <button class="ghost" onclick="addQuickReminder('Relax with music','20:30','🎵 Music')">🎵 Music</button>
    </div>`;
    care.insertBefore(panel,care.querySelector("#routineList"));
    renderFunReminders();
  }

  window.addEventListener("load",()=>{injectVisuals();enhanceCare();});
})();
