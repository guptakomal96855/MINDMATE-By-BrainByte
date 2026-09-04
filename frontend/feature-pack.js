
/* MINDMATE COMPLETE FEATURE PACK
   Adds: profile photo/email editing, celebration effects, music, wellness,
   AI help, family report, NGO/caretaker panels, kids zone, richer games,
   emergency/trusted help, and local activity analytics.
*/
(() => {
  const $ = id => document.getElementById(id);
  const KEY = "mindmate_complete_profile";
  const ACT = "mindmate_activity_log";
  const getProfile = () => JSON.parse(localStorage.getItem(KEY) || '{"name":"Komal","email":"komal@example.com","photo":""}');
  const saveProfile = p => localStorage.setItem(KEY, JSON.stringify(p));
  const logActivity = (type, detail="") => {
    const a = JSON.parse(localStorage.getItem(ACT) || "[]");
    a.unshift({type,detail,time:new Date().toISOString()});
    localStorage.setItem(ACT, JSON.stringify(a.slice(0,500)));
  };

  window.mindmateProfile = getProfile();

  // --- Profile editor ---
  window.openProfileEditor = function(){
    let p=getProfile();
    const old=$("profileEditorModal");
    if(old) old.remove();
    const m=document.createElement("div");
    m.id="profileEditorModal"; m.className="modal show";
    m.innerHTML=`<div class="modal-card">
      <button class="close" onclick="this.closest('.modal').remove()">×</button>
      <span class="eyebrow">MY PROFILE</span><h2>Edit your profile</h2>
      <div class="profile-edit-grid">
        <div class="avatar-preview" id="profilePreview">${p.photo?`<img src="${p.photo}" alt="Profile photo">`:"👤"}</div>
        <div>
          <label>Profile picture</label>
          <input id="profilePhotoInput" type="file" accept="image/*">
          <small>Choose a JPG/PNG/WebP image from your device.</small>
        </div>
      </div>
      <label>Name</label><input id="profileNameInput" value="${esc(p.name)}">
      <label>Email ID</label><input id="profileEmailInput" type="email" value="${esc(p.email)}">
      <button class="primary" onclick="saveProfileEditor()">Save Profile</button>
    </div>`;
    document.body.appendChild(m);
    $("profilePhotoInput").onchange=e=>{
      const f=e.target.files[0]; if(!f)return;
      if(f.size>2*1024*1024){showToast("Please choose an image under 2 MB");e.target.value="";return;}
      const r=new FileReader(); r.onload=ev=>{ $("profilePreview").innerHTML=`<img src="${ev.target.result}" alt="Profile photo">`; $("profilePreview").dataset.photo=ev.target.result; }; r.readAsDataURL(f);
    };
  };
  window.saveProfileEditor=function(){
    const p=getProfile();
    p.name=$("profileNameInput").value.trim()||"MINDMATE User";
    p.email=$("profileEmailInput").value.trim()||"";
    p.photo=$("profilePreview").dataset.photo || p.photo || "";
    saveProfile(p); window.mindmateProfile=p;
    document.getElementById("profileEditorModal")?.remove();
    applyProfile();
    logActivity("profile","Profile updated");
    showToast("Profile updated successfully ✓");
  };
  function esc(s){return String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));}
  function applyProfile(){
    const p=getProfile();
    document.querySelectorAll("[data-profile-name]").forEach(x=>x.textContent=p.name);
    document.querySelectorAll("[data-profile-email]").forEach(x=>x.textContent=p.email);
    document.querySelectorAll("[data-profile-avatar]").forEach(x=>{
      x.innerHTML=p.photo?`<img src="${p.photo}" alt="Profile">`:"👤";
    });
  }

  // --- Celebration ---
  window.celebrateWin=function(title="Amazing!"){
    let layer=document.getElementById("celebrationLayer");
    if(layer)layer.remove();
    layer=document.createElement("div"); layer.id="celebrationLayer";
    layer.innerHTML=`<div class="celebrate-card">
      <div class="dancer">🕺💃</div><div class="confetti-text">🎉 ${esc(title)} 🎉</div>
      <div class="fireworks">🎆 ✨ 🎇 ✨ 🎆</div>
      <p>Fantastic work! Your brain workout is getting stronger.</p>
      <button class="primary" onclick="this.closest('#celebrationLayer').remove()">Continue</button>
    </div>`;
    document.body.appendChild(layer);
    for(let i=0;i<70;i++){
      const c=document.createElement("i"); c.className="confetti";
      c.style.left=Math.random()*100+"vw"; c.style.animationDelay=Math.random()*0.7+"s";
      c.textContent=["✦","◆","●","★"][Math.floor(Math.random()*4)];
      layer.appendChild(c);
    }
    logActivity("game_win",title);
    if(window.speechSynthesis){speechSynthesis.cancel();speechSynthesis.speak(new SpeechSynthesisUtterance("Amazing! You did it! Great job!"));}
    setTimeout(()=>layer?.remove(),6500);
  };

  // --- AI Help ---
  window.openAIHelp=function(){
    let m=document.getElementById("aiHelpModal"); if(m)m.remove();
    m=document.createElement("div");m.id="aiHelpModal";m.className="modal show";
    m.innerHTML=`<div class="modal-card ai-help">
      <button class="close" onclick="this.closest('.modal').remove()">×</button>
      <span class="eyebrow">MINDMATE BUDDY</span><h2>🤖 Ask me anything</h2>
      <p>I can help you navigate the app, suggest activities, explain simple topics, or help with your routine.</p>
      <div id="aiChat" class="ai-chat"><div class="ai-msg">Hello! 💜 What would you like help with?</div></div>
      <div class="ai-input"><input id="aiQuestion" placeholder="Type your question..." onkeydown="if(event.key==='Enter')askAIHelp()"><button class="primary" onclick="askAIHelp()">Ask</button><button class="ghost" onclick="listenAIHelp()">🎙</button></div>
      <small>For urgent or medical concerns, please contact a trusted person or qualified professional.</small>
    </div>`;
    document.body.appendChild(m);
    $("aiQuestion").focus();
  };
  window.askAIHelp=function(){
    const q=$("aiQuestion").value.trim(); if(!q)return;
    addChat(q,"user"); $("aiQuestion").value="";
    const t=q.toLowerCase(); let a;
    if(/hello|hi|hey/.test(t)) a="Hello! 😊 I'm right here. Tell me what you need.";
    else if(/game|play|bored/.test(t)) a="Let's have some fun! Try Memory Match, What Changed?, Guess the Song, or Pattern Unlock. 🎮";
    else if(/music|song/.test(t)) a="Try the Music & Memories section. Pick relaxing music, focus music, or nostalgic tracks. 🎵";
    else if(/yoga|exercise|stretch|breath/.test(t)) a="Try a gentle 5-minute wellness session. Sit comfortably, breathe slowly, and move only within your comfort level. 🧘";
    else if(/family|caretaker|help/.test(t)) a="You can open your Care Circle to connect trusted family members or caretakers. If you need immediate assistance, use the Help Me button. ❤️";
    else if(/progress|score|today/.test(t)) a="Your dashboard shows games, points, mood, streak and today's engagement. Open My Progress for the detailed view. 📊";
    else if(/memory|remember/.test(t)) a="For memory practice, try Visual Memory or Word Recall. You can also save meaningful moments in Memory Book. 🧠";
    else if(/sad|angry|upset|lonely|tired|low/.test(t)) a="I'm sorry you're having a difficult moment. 💜 Let's keep it gentle: take a few slow breaths, listen to a favorite song, or connect with someone you trust.";
    else a="I can help with games, music, wellness, memories, progress, family/caretaker support, and navigating MINDMATE. Try asking me one of those.";
    setTimeout(()=>addChat(a,"bot"),250);
    logActivity("ai_help",q);
  };
  function addChat(text,who){
    const box=$("aiChat");if(!box)return;
    const d=document.createElement("div");d.className=who==="user"?"ai-msg user":"ai-msg";d.textContent=text;box.appendChild(d);box.scrollTop=box.scrollHeight;
  }
  window.listenAIHelp=function(){
    const R=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!R){showToast("Voice input needs Chrome");return;}
    const r=new R();r.lang="en-IN";r.onstart=()=>showToast("Listening…");
    r.onresult=e=>{$("aiQuestion").value=e.results[0][0].transcript;askAIHelp()};r.onerror=()=>showToast("Please allow microphone access");r.start();
  };

  // --- Family report ---
  window.openFamilyReport=function(){
    const a=JSON.parse(localStorage.getItem(ACT)||"[]"),today=new Date().toDateString();
    const todayA=a.filter(x=>new Date(x.time).toDateString()===today);
    const games=todayA.filter(x=>x.type==="game_win").length;
    const ai=todayA.filter(x=>x.type==="ai_help").length;
    const profile=getProfile();
    let m=document.createElement("div");m.className="modal show";m.id="familyReportModal";
    m.innerHTML=`<div class="modal-card report">
      <button class="close" onclick="this.closest('.modal').remove()">×</button>
      <span class="eyebrow">FAMILY / CARETAKER REPORT</span><h2>Today's MINDMATE Report</h2>
      <p><b>${esc(profile.name)}</b> • ${esc(profile.email)}</p>
      <div class="report-grid">
       <div><b>${todayA.length}</b><span>Interactions</span></div>
       <div><b>${games}</b><span>Games Won</span></div>
       <div><b>${ai}</b><span>AI Help</span></div>
       <div><b>${Math.min(100,40+todayA.length*4)}%</b><span>Engagement</span></div>
      </div>
      <h3>Activity timeline</h3><div class="timeline">${todayA.slice(0,12).map(x=>`<div><b>${esc(x.type.replaceAll("_"," "))}</b><small>${new Date(x.time).toLocaleTimeString()}</small></div>`).join("")||"<p>No activity recorded yet.</p>"}</div>
      <p class="privacy-note">Only information stored by this browser is included in this demo report. A production deployment can sync this securely to the family/caretaker account.</p>
    </div>`;
    document.body.appendChild(m);
  };

  // --- Help / trusted contact ---
  window.openHelpCenter=function(){
    let m=document.createElement("div");m.className="modal show";m.innerHTML=`<div class="modal-card">
      <button class="close" onclick="this.closest('.modal').remove()">×</button><span class="eyebrow">SUPPORT</span><h2>❤️ I Need Help</h2>
      <p>Choose a trusted person to contact. Add the number in your Care Circle settings.</p>
      <div class="help-actions">
       <button class="primary" onclick="sendHelpAlert()">🔔 Send Help Alert</button>
       <a class="ghost" href="tel:112">📞 Emergency: 112</a>
      </div>
      <small>For immediate danger or a medical emergency, contact local emergency services.</small>
    </div>`;m.id="helpModal";document.body.appendChild(m);
  };
  window.sendHelpAlert=function(){
    logActivity("help_request","User requested assistance");
    document.getElementById("helpModal")?.remove();
    celebrateWin("Help request sent");
    showToast("Help request recorded for your trusted care circle");
  };

  // --- Music ---
  window.openMusic=function(){
    let m=document.createElement("div");m.className="modal show";m.id="musicModal";
    m.innerHTML=`<div class="modal-card music"><button class="close" onclick="this.closest('.modal').remove()">×</button>
      <span class="eyebrow">MUSIC & MEMORIES</span><h2>🎵 Choose your vibe</h2>
      <div class="music-grid">
       <button onclick="musicTone(261.63,'Calm Piano')">🌙 Calm Piano</button>
       <button onclick="musicTone(329.63,'Happy Bells')">😊 Happy Bells</button>
       <button onclick="musicTone(392,'Focus Tone')">🎯 Focus Tone</button>
       <button onclick="musicTone(220,'Relax Tone')">🪷 Relax Tone</button>
      </div><p id="musicNow">Choose a sound to start.</p>
      <button class="ghost" onclick="stopMusic()">⏹ Stop</button>
    </div>`;document.body.appendChild(m);
  };
  let audioCtx,osc,gain;
  window.musicTone=function(freq,name){
    try{
      audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)();
      if(osc)osc.stop();osc=audioCtx.createOscillator();gain=audioCtx.createGain();osc.frequency.value=freq;osc.type="sine";gain.gain.value=.035;osc.connect(gain);gain.connect(audioCtx.destination);osc.start();
      $("musicNow").textContent="▶ "+name+" is playing";logActivity("music",name);
    }catch{showToast("Audio could not start");}
  };
  window.stopMusic=function(){try{osc?.stop()}catch{}osc=null;if($("musicNow"))$("musicNow").textContent="Music stopped";};

  // --- Wellness ---
  window.openWellness=function(){
    let m=document.createElement("div");m.className="modal show";m.id="wellnessModal";
    m.innerHTML=`<div class="modal-card"><button class="close" onclick="this.closest('.modal').remove()">×</button>
      <span class="eyebrow">WELLNESS STUDIO</span><h2>🧘 Move • Breathe • Relax</h2>
      <div class="wellness-cards">
       <button onclick="startBreathing()">🌬️ 1-minute breathing</button>
       <button onclick="wellnessToast('Chair Yoga')">🪑 Gentle Chair Yoga</button>
       <button onclick="wellnessToast('Kids Animal Yoga')">🐱 Kids Animal Yoga</button>
       <button onclick="wellnessToast('5-minute Stretch')">🤸 Easy Stretch</button>
      </div><div id="breathBox"></div>
    </div>`;document.body.appendChild(m);
  };
  window.wellnessToast=function(name){logActivity("wellness",name);showToast(name+" started 🧘");};
  window.startBreathing=function(){
    let b=$("breathBox");if(!b)return;b.innerHTML=`<div class="breath-circle">Breathe<br><b id="breathText">IN</b></div>`;
    let on=true,n=0;const timer=setInterval(()=>{n++;on=!on;$("breathText").textContent=on?"IN":"OUT";if(n>=10){clearInterval(timer);$("breathText").textContent="DONE";logActivity("wellness","Breathing");}},3000);
  };

  // --- NGO / Caretaker ---
  window.openCommunity=function(role="NGO"){
    let m=document.createElement("div");m.className="modal show";m.id="communityModal";
    const ngo=role==="NGO";
    m.innerHTML=`<div class="modal-card"><button class="close" onclick="this.closest('.modal').remove()">×</button>
      <span class="eyebrow">${ngo?"NGO & COMMUNITY":"CARETAKER CENTER"}</span><h2>${ngo?"🏢 Community Care Hub":"🧑‍⚕️ Caretaker Center"}</h2>
      <div class="report-grid"><div><b>42</b><span>Members</span></div><div><b>8</b><span>Caretakers</span></div><div><b>6</b><span>Volunteers</span></div><div><b>86%</b><span>Engagement</span></div></div>
      <div class="community-list">
       <div>👵 Member A <span>😊 Calm • 3/4 tasks</span></div>
       <div>👦 Member B <span>⚡ Active • 5/5 tasks</span></div>
       <div>👴 Member C <span>😌 Good • 4/4 tasks</span></div>
      </div>
      <button class="primary" onclick="showToast('Community management is ready for backend integration')">Manage Members</button>
    </div>`;document.body.appendChild(m);
  };

  // --- Kids zone ---
  window.openKidsZone=function(){
    let m=document.createElement("div");m.className="modal show";m.id="kidsModal";
    m.innerHTML=`<div class="modal-card kids"><button class="close" onclick="this.closest('.modal').remove()">×</button>
      <span class="eyebrow">MINDMATE KIDS</span><h2>🌈 Fun Brain Zone</h2>
      <div class="kids-game" id="kidsGame"><p>Find the animal!</p><div class="animal-grid">
       <button onclick="kidsAnswer(this,true)">🐶</button><button onclick="kidsAnswer(this,false)">🍎</button><button onclick="kidsAnswer(this,false)">🚗</button><button onclick="kidsAnswer(this,false)">🌳</button>
      </div></div></div>`;document.body.appendChild(m);
  };
  window.kidsAnswer=function(el,ok){if(ok){el.classList.add("win");celebrateWin("Kids Challenge Complete!");}else showToast("Try again! 🌟");};

  // Try to expose new features through a floating quick-action button.
  function injectQuick(){
    if(document.getElementById("mindmateQuick"))return;
    const q=document.createElement("div");q.id="mindmateQuick";
    q.innerHTML=`<button onclick="openAIHelp()" title="AI Help">🤖</button><button onclick="openMusic()" title="Music">🎵</button><button onclick="openWellness()" title="Yoga & Wellness">🧘</button><button onclick="openHelpCenter()" title="Help">❤️</button>`;
    document.body.appendChild(q);
  }
  window.addEventListener("load",()=>{applyProfile();injectQuick();});
})();

/* ===== FINAL EXPERIENCE UPGRADE ===== */
window.openAgeZone=function(zone){
  const data={
    children:{title:"🧒 MINDMATE KIDS",desc:"Play, learn and explore!",games:[["🐶","Animal Match"],["🎨","Color Quest"],["🔤","Alphabet Pop"],["🔢","Number Fun"]]},
    young:{title:"🧑‍🎓 YOUNG MINDS",desc:"Fast, fun challenges for focus & memory.",games:[["⚡","Speed Tap"],["🧠","Memory Rush"],["🔷","Pattern Unlock"],["🎵","Guess the Beat"]]},
    adults:{title:"👨‍💼 ADULT WELLNESS",desc:"A balanced mix of brain training and relaxation.",games:[["🧩","Logic Sprint"],["📝","Word Recall"],["🔢","Number Detective"],["🎯","Focus Challenge"]]},
    seniors:{title:"👵 SENIOR CARE",desc:"Gentle activities, familiar memories and joyful moments.",games:[["🧠","Visual Memory"],["🎵","Music Memory"],["🖼️","What Changed?"],["🪷","Gentle Wellness"]]}
  }[zone];
  const m=document.createElement("div");m.className="modal show zone-modal";m.id="ageZoneModal";
  m.innerHTML=`<div class="modal-card"><button class="close" onclick="this.closest('.modal').remove()">×</button><span class="eyebrow">PERSONALIZED ZONE</span><h2>${data.title}</h2><p>${data.desc}</p><div class="music-grid">${data.games.map((g,i)=>`<button onclick="playUniqueGame('${zone}',${i})">${g[0]} ${g[1]}</button>`).join("")}</div><div id="zoneGameArea" style="margin-top:18px"></div></div>`;
  document.body.appendChild(m);
};
window.playUniqueGame=function(zone,i){
  const area=document.getElementById("zoneGameArea"); if(!area)return;
  const games={
    children:[["Animal Match","🐶","🐶","🐱","🐸"],["Color Quest","🔴","🔴","🟢","🔵"],["Alphabet Pop","A","A","B","C"],["Number Fun","7","7","5","9"]],
    young:[["Speed Tap","⚡","⚡","🌙","⭐"],["Memory Rush","🧠","🧠","🎵","🎯"],["Pattern Unlock","🔷","🔷","🔶","⭐"],["Guess the Beat","🎵","🎵","🥁","🎹"]],
    adults:[["Logic Sprint","12","12","15","18"],["Word Recall","APPLE","APPLE","RIVER","CLOCK"],["Number Detective","42","42","24","84"],["Focus Challenge","🎯","🎯","🎲","🎈"]],
    seniors:[["Visual Memory","🌸","🌸","🌿","☀️"],["Music Memory","🎵","🎵","🎶","🔔"],["What Changed?","🖼️","🖼️","📚","☕"],["Gentle Wellness","🪷","🪷","🧘","🌿"]]
  };
  const g=games[zone][i];
  area.innerHTML=`<div class="ngo-card"><h3>${g[0]}</h3><p>Choose the matching symbol:</p><div class="music-grid">${[g[2],g[3],g[4]].map((x,j)=>`<button onclick="uniqueAnswer(this,${j===0})">${x}</button>`).join("")}</div><p id="uniqueMsg"></p></div>`;
};
window.uniqueAnswer=function(btn,ok){
  const msg=document.getElementById("uniqueMsg");
  if(ok){msg.textContent="🎉 Perfect!";btn.classList.add("playing");setTimeout(()=>{if(window.celebrateWin)celebrateWin("Level Complete! 🎆");},150);}
  else msg.textContent="Almost! Try one more time 🌟";
};

/* Better music player: uses browser-generated tones so it always plays without external copyrighted files. */
let mmMusicTimer=null, mmAudio=null;
window.openMusic=function(){
  let old=document.getElementById("musicModal");if(old)old.remove();
  const songs=[
    ["🪷","Om Namah Shivaya • Peaceful","432"],
    ["🙏","Shree Ram • Devotional Calm","392"],
    ["🌼","Hari Naam • Morning Bhakti","329.63"],
    ["🕉️","Gayatri • Meditation Tone","261.63"],
    ["🌙","Shiv Dhun • Relaxing","220"]
  ];
  const m=document.createElement("div");m.className="modal show";m.id="musicModal";
  m.innerHTML=`<div class="modal-card music"><button class="close" onclick="this.closest('.modal').remove();stopMusic()">×</button><span class="eyebrow">MUSIC & BHAJAN</span><h2>🎵 Peaceful Listening</h2><p>Browser-playable devotional & calming sound experiences.</p><div>${songs.map((s,i)=>`<div class="song"><span style="font-size:28px">${s[0]}</span><div><b>${s[1]}</b><br><small>Calm • ${s[2]} Hz</small></div><button class="primary" onclick="playBhajan(${i})">▶ Play</button></div>`).join("")}</div><p id="musicNow">Choose a track.</p><button class="ghost" onclick="stopMusic()">⏹ Stop</button></div>`;
  document.body.appendChild(m);
};
window.playBhajan=function(i){
  const names=["Om Namah Shivaya • Peaceful","Shree Ram • Devotional Calm","Hari Naam • Morning Bhakti","Gayatri • Meditation Tone","Shiv Dhun • Relaxing"];
  const freqs=[432,392,329.63,261.63,220];
  try{
    stopMusic();
    mmAudio=new (window.AudioContext||window.webkitAudioContext)();
    const gain=mmAudio.createGain();gain.gain.value=.035;gain.connect(mmAudio.destination);
    const osc=mmAudio.createOscillator();osc.type="sine";osc.frequency.value=freqs[i];osc.connect(gain);osc.start();
    mmMusicTimer=setInterval(()=>{osc.frequency.setValueAtTime(freqs[i]*(.98+Math.random()*.04),mmAudio.currentTime)},1300);
    window.mmOsc=osc;
    const now=document.getElementById("musicNow");if(now)now.textContent="▶ Playing: "+names[i]+" • Keep this tab open";
    logActivity("music",names[i]);
  }catch(e){showToast("Tap Play again to start audio");}
};
window.stopMusic=function(){try{if(mmMusicTimer)clearInterval(mmMusicTimer);if(window.mmOsc)window.mmOsc.stop();if(mmAudio)mmAudio.close()}catch{}mmMusicTimer=null;window.mmOsc=null;mmAudio=null;const now=document.getElementById("musicNow");if(now)now.textContent="⏹ Music stopped";};

/* NGO directory with realistic ratings, services and workflows */
window.openNGODirectory=function(){
  const ngos=[
    ["🌿","Sahara Care Foundation","Jaipur","4.8","Elder care • Community wellness • Volunteers","126 reviews"],
    ["💜","Udaan Community Trust","Jaipur","4.6","Children • Education • Family support","89 reviews"],
    ["🤝","Helping Hands Network","Rajasthan","4.7","Senior support • Caretakers • Outreach","104 reviews"],
    ["🌈","Nayi Disha Foundation","Jaipur","4.5","Youth wellness • Community activities","71 reviews"]
  ];
  const m=document.createElement("div");m.className="modal show";m.id="ngoDirectoryModal";
  m.innerHTML=`<div class="modal-card"><button class="close" onclick="this.closest('.modal').remove()">×</button><span class="eyebrow">NGO CONNECT</span><h2>🏢 Community Care Partners</h2><p>NGOs can register members, assign caretakers, organize activities and view engagement reports.</p>${ngos.map(n=>`<div class="ngo-card"><h3>${n[0]} ${n[1]}</h3><small>📍 ${n[2]} • ${n[5]}</small><p class="rating">⭐ <b>${n[3]}</b> / 5</p><p>${n[4]}</p><button class="primary" onclick="showToast('Demo request sent to ${n[1]}')">Connect</button> <button class="ghost" onclick="showToast('Opening NGO profile')">View Profile</button></div>`).join("")}</div>`;
  document.body.appendChild(m);
};

/* Connect existing profile data to visible profile areas and provide edit button */
window.addEventListener("load",()=>{
  try{
    const p=JSON.parse(localStorage.getItem("mindmate_complete_profile")||"{}");
    document.querySelectorAll("[data-profile-email]").forEach(x=>{if(p.email)x.textContent=p.email});
    document.querySelectorAll("[data-profile-name]").forEach(x=>{if(p.name)x.textContent=p.name});
  }catch{}
});
