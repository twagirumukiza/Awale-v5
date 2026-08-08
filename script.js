import { firebaseConfig } from "./firebase-init.js";

const INITIAL=Array(12).fill(4), P1=0, P2=1;
const LOCAL_SAVE="awale_v5_game", ONLINE_SAVE="awale_v5_online_session";
const own=(p,i)=>p===P1?i>=0&&i<=5:i>=6&&i<=11;
const opp=p=>p===P1?P2:P1;
const rowIndices=p=>p===P1?[0,1,2,3,4,5]:[6,7,8,9,10,11];
const sumRow=(b,p)=>rowIndices(p).reduce((s,i)=>s+b[i],0);
const $=id=>document.getElementById(id);

const els={
 topRow:$("topRow"),bottomRow:$("bottomRow"),mode:$("modeSelect"),diff:$("difficultySelect"),diffWrap:$("difficultyWrap"),speed:$("speedSelect"),
 newGame:$("newGameBtn"),help:$("helpBtn"),helpQuick:$("helpQuickBtn"),quit:$("quitBtn"),undo:$("undoBtn"),rules:$("rulesBtn"),dialog:$("rulesDialog"),
 closeRules:$("closeRulesBtn"),quitDialog:$("quitDialog"),cancelQuit:$("cancelQuitBtn"),confirmQuit:$("confirmQuitBtn"),sound:$("soundBtn"),
 leftPanel:$("leftPlayerPanel"),rightPanel:$("rightPlayerPanel"),leftName:$("leftPlayerName"),rightName:$("rightPlayerName"),leftScore:$("leftScore"),rightScore:$("rightScore"),
 leftDot:$("leftDot"),rightDot:$("rightDot"),message:$("message"),turnBadge:$("turnBadge"),
 topOwner:$("topRowOwner"),bottomOwner:$("bottomRowOwner"),topStoreLabel:$("topStoreLabel"),bottomStoreLabel:$("bottomStoreLabel"),
 topStoreScore:$("topStoreScore"),bottomStoreScore:$("bottomStoreScore"),topStoreSeeds:$("topStoreSeeds"),bottomStoreSeeds:$("bottomStoreSeeds"),
 onlineLobby:$("onlineLobby"),onlineDisconnected:$("onlineDisconnected"),roomCodeInput:$("roomCodeInput"),createRoom:$("createRoomBtn"),joinRoom:$("joinRoomBtn"),
 roomInfo:$("roomInfo"),roomCodeLabel:$("roomCodeLabel"),shareLink:$("shareLinkBtn"),onlineStatus:$("onlineStatus"),roomChip:$("roomChip"),
 invitePanel:$("invitePanel"),inviteCode:$("inviteCode"),inviteName:$("inviteNameInput"),inviteJoin:$("inviteJoinBtn"),inviteStatus:$("inviteStatus"),
 player1CustomName:$("player1CustomName"),player2CustomName:$("player2CustomName"),player2NameWrap:$("player2NameWrap"),
 menuBtn:$("menuBtn"),closeMenu:$("closeMenuBtn"),sideMenu:$("sideMenu"),menuOverlay:$("menuOverlay"),
 statWins:$("statWins"),statLosses:$("statLosses"),statDraws:$("statDraws")
};

let state,history=[],animating=false,soundOn=localStorage.getItem("awale_sound")!=="off",audioCtx=null,aiToken=0;
let helpMode=false,helpSource=null,helpTarget=null;
let online={ready:false,db:null,auth:null,refs:null,roomId:null,myUid:null,mySeat:null,unsub:null,app:null,syncingRemote:false};

function cleanName(v,fallback){const n=(v||"").trim().slice(0,24);return n||fallback}
function configuredNames(){return[cleanName(els.player1CustomName.value,"Joueur 1"),cleanName(els.player2CustomName.value,"Joueur 2")]}
function freshState(){return{board:[...INITIAL],scores:[0,0],turn:P1,over:false,winner:null,moveCount:0,lastPit:null,lastPlayer:null,message:"Choisissez une de vos cases.",players:configuredNames(),_version:0}}
function snap(){return JSON.parse(JSON.stringify(state))}
function sleep(ms){return new Promise(r=>setTimeout(r,ms))}
function delay(){return({slow:260,normal:120,fast:55,instant:0})[els.speed.value]??120}
function playerName(p){if(els.mode.value==="online")return state.players?.[p]||`Joueur ${p+1}`;if(p===P1)return state.players?.[0]||"Joueur 1";return els.mode.value==="ai"?"IA":(state.players?.[1]||"Joueur 2")}
function viewSeat(){return els.mode.value==="online"&&online.mySeat===P2?P2:P1}
function topSeat(){return opp(viewSeat())}
function bottomSeat(){return viewSeat()}

function beep(type="move"){if(!soundOn)return;try{audioCtx??=new(window.AudioContext||window.webkitAudioContext)();const o=audioCtx.createOscillator(),g=audioCtx.createGain(),n=audioCtx.currentTime;const m={seed:[460,.022,.025],capture:[680,.08,.09],win:[880,.15,.12],error:[150,.06,.06]};const[f,d,v]=m[type]||[310,.035,.05];o.frequency.value=f;g.gain.setValueAtTime(v,n);g.gain.exponentialRampToValueAtTime(.0001,n+d);o.connect(g).connect(audioCtx.destination);o.start();o.stop(n+d)}catch{}}

function sow(board,origin){const b=[...board];let seeds=b[origin];b[origin]=0;let i=origin;const path=[];while(seeds>0){i=(i+1)%12;if(i===origin)continue;b[i]++;seeds--;path.push(i)}return{board:b,last:i,path}}
function captureInfo(board,p,last){const enemy=opp(p),caps=[];let i=last;while(own(enemy,i)&&(board[i]===2||board[i]===3)){caps.push(i);i=(i+11)%12}if(!caps.length)return[];const remain=sumRow(board,enemy)-caps.reduce((s,x)=>s+board[x],0);return remain===0?[]:caps}
function simulateMove(board,scores,p,origin){if(!own(p,origin)||!board[origin])return null;const s=sow(board,origin),caps=captureInfo(s.board,p,s.last),b=[...s.board],sc=[...scores];let captured=0;for(const i of caps){captured+=b[i];b[i]=0}sc[p]+=captured;return{board:b,scores:sc,last:s.last,path:s.path,captures:caps,captured}}
function legalMoves(board,p){const candidates=rowIndices(p).filter(i=>board[i]>0),enemy=opp(p);if(sumRow(board,enemy)>0)return candidates;const feeding=candidates.filter(i=>sumRow(sow(board,i).board,enemy)>0);return feeding.length?feeding:candidates}

function humanTurn(){if(els.mode.value==="ai")return state.turn===P1;if(els.mode.value==="online")return online.mySeat===state.turn;return true}
function terminal(){if(state.scores[P1]>=25)return P1;if(state.scores[P2]>=25)return P2;if(state.scores[P1]===24&&state.scores[P2]===24)return"draw";return null}
function applyTerminal(fromOnline=false){const t=terminal();if(t===null)return false;state.over=true;state.winner=t;state.message=t==="draw"?"24–24 : match nul.":`${playerName(t)} a capturé 25 graines et gagne !`;beep("win");render();saveLocal();if(els.mode.value==="online"&&!fromOnline)pushOnlineState();return true}

function seedPositions(n){const a=[[50,50],[35,38],[65,38],[36,64],[64,64],[50,27],[50,74],[25,49],[75,49],[28,27],[72,27],[28,74],[72,74],[50,15],[50,86],[16,38],[84,38],[16,63],[84,63],[39,18],[61,18],[39,83],[61,83],[18,20],[82,20],[18,82],[82,82],[50,39],[50,62],[39,50],[61,50]];return Array.from({length:n},(_,i)=>a[i]||[50+Math.cos(i*2.4)*(10+(i*13)%32),50+Math.sin(i*2.4)*(10+(i*13)%32)])}
function pitHTML(i){const n=state.board[i],seeds=seedPositions(Math.min(n,36)).map((p,k)=>`<span class="seed" style="left:${p[0]}%;top:${p[1]}%;--r:${(k*47)%180}deg"></span>`).join("");return`<span class="seed-field">${seeds}</span><span class="seed-count">${n}</span>`}
function makePit(i,legal){const b=document.createElement("button");b.className="pit";b.dataset.index=i;b.innerHTML=pitHTML(i);b.disabled=state.over||animating||!humanTurn()||!legal.has(i);if(!b.disabled)b.classList.add("legal");if(i===state.lastPit&&state.lastPlayer===P1)b.classList.add("last-p1");if(i===state.lastPit&&state.lastPlayer===P2)b.classList.add("last-p2");if(i===helpSource)b.classList.add("help-source");if(i===helpTarget)b.classList.add("help-target");b.onclick=()=>pitClick(i);return b}
function mini(el,count){el.innerHTML="";for(let i=0;i<Math.min(count,24);i++){const s=document.createElement("span");s.className="mini-seed";s.style.left=`${8+(i*17)%78}%`;s.style.top=`${4+(i*23)%72}%`;s.style.transform=`rotate(${(i*41)%180}deg)`;el.appendChild(s)}}
function rowOrder(){return viewSeat()===P1?{top:[11,10,9,8,7,6],bottom:[0,1,2,3,4,5]}:{top:[5,4,3,2,1,0],bottom:[6,7,8,9,10,11]}}

function render(){
 const legal=new Set(state.over?[]:legalMoves(state.board,state.turn)), order=rowOrder(), top=topSeat(), bottom=bottomSeat();
 els.topRow.innerHTML="";els.bottomRow.innerHTML="";order.top.forEach(i=>els.topRow.appendChild(makePit(i,legal)));order.bottom.forEach(i=>els.bottomRow.appendChild(makePit(i,legal)));
 els.topOwner.textContent=playerName(top);els.bottomOwner.textContent=playerName(bottom);els.topStoreLabel.textContent=playerName(top);els.bottomStoreLabel.textContent=playerName(bottom);
 els.topStoreScore.textContent=state.scores[top];els.bottomStoreScore.textContent=state.scores[bottom];mini(els.topStoreSeeds,state.scores[top]);mini(els.bottomStoreSeeds,state.scores[bottom]);

 const left=top,right=bottom;
 els.leftName.textContent=playerName(left);els.rightName.textContent=playerName(right);els.leftScore.textContent=state.scores[left];els.rightScore.textContent=state.scores[right];
 els.leftDot.className=`player-dot ${left===P1?"p1":"p2"}`;els.rightDot.className=`player-dot ${right===P1?"p1":"p2"}`;
 els.leftPanel.className=`player ${left===P1?"p1":"p2"}${!state.over&&state.turn===left?" active":""}`;
 els.rightPanel.className=`player player-right ${right===P1?"p1":"p2"}${!state.over&&state.turn===right?" active":""}`;
 els.turnBadge.textContent=state.over?"Partie terminée":`${playerName(state.turn)} joue`;els.message.textContent=state.message||"";
 els.undo.disabled=!history.length||animating||els.mode.value==="online";els.diffWrap.classList.toggle("hidden",els.mode.value!=="ai");els.player2NameWrap.classList.toggle("hidden",els.mode.value!=="local");
 els.onlineLobby.classList.toggle("hidden",els.mode.value!=="online"||els.invitePanel&&!els.invitePanel.classList.contains("hidden"));
 els.sound.textContent=soundOn?"🔊 Son activé":"🔇 Son coupé";els.help.classList.toggle("primary",helpMode);els.helpQuick.classList.toggle("primary",helpMode);
 els.roomChip.classList.toggle("hidden",!(els.mode.value==="online"&&online.roomId));if(online.roomId)els.roomChip.textContent=`Salon ${online.roomId}`;
 updateLobby();
}

async function pitClick(i){if(animating||state.over||!humanTurn())return;if(!legalMoves(state.board,state.turn).includes(i)){beep("error");return}
 if(helpMode&&helpSource!==i){helpSource=i;helpTarget=sow(state.board,i).last;state.message="La case d’arrivée est illuminée. Touchez à nouveau la case de départ pour jouer.";render();return}
 if(helpMode&&helpSource===i){helpSource=helpTarget=null}
 await playMove(i,false)
}

async function playMove(origin,fromOnline=false){
 const legal=legalMoves(state.board,state.turn);if(!legal.includes(origin))return;
 const player=state.turn,before=[...state.board],result=simulateMove(state.board,state.scores,player,origin);if(!result)return;
 if(!fromOnline)history.push(snap());animating=true;state.lastPit=null;state.lastPlayer=player;state.message=`${playerName(player)} sème ${before[origin]} graine${before[origin]>1?"s":""}…`;
 state.board=[...before];state.board[origin]=0;render();let cursor=[...state.board],d=delay();
 for(const idx of result.path){cursor[idx]++;state.board=[...cursor];state.lastPit=idx;render();document.querySelector(`.pit[data-index="${idx}"]`)?.classList.add("sowing");beep("seed");if(d)await sleep(d)}
 if(result.captures.length){for(const idx of result.captures){document.querySelector(`.pit[data-index="${idx}"]`)?.classList.add("capture");if(d)await sleep(Math.max(35,d*.65))}beep("capture")}
 state.board=result.board;state.scores=result.scores;state.lastPit=result.last;state.lastPlayer=player;state.moveCount++;state.message=result.captured?`${playerName(player)} capture ${result.captured} graine${result.captured>1?"s":""}.`:"Aucune capture.";animating=false;
 if(applyTerminal(fromOnline))return;
 state.turn=opp(player);state.message=`${playerName(state.turn)} doit jouer.`;helpSource=helpTarget=null;render();saveLocal();
 if(els.mode.value==="online"&&!fromOnline)await pushOnlineState({origin,player,id:Date.now()});
 if(els.mode.value==="ai"&&state.turn===P2&&!state.over)scheduleAI()
}

function evaluate(b,s){return(s[P2]-s[P1])*28+(sumRow(b,P2)-sumRow(b,P1))*.6+(legalMoves(b,P2).length-legalMoves(b,P1).length)*1.5}
function aiEasy(){const m=legalMoves(state.board,P2);return m[Math.floor(Math.random()*m.length)]}
function aiMedium(){let best,bs=-Infinity;for(const m of legalMoves(state.board,P2)){const r=simulateMove(state.board,state.scores,P2,m),v=r.captured*10+evaluate(r.board,r.scores)+Math.random();if(v>bs){bs=v;best=m}}return best}
function minimax(b,s,t,d,a,bb){if(s[P2]>=25)return 1e5;if(s[P1]>=25)return-1e5;if(!d)return evaluate(b,s);const moves=legalMoves(b,t);if(!moves.length)return evaluate(b,s);if(t===P2){let v=-Infinity;for(const m of moves){const r=simulateMove(b,s,t,m);v=Math.max(v,minimax(r.board,r.scores,P1,d-1,a,bb));a=Math.max(a,v);if(bb<=a)break}return v}else{let v=Infinity;for(const m of moves){const r=simulateMove(b,s,t,m);v=Math.min(v,minimax(r.board,r.scores,P2,d-1,a,bb));bb=Math.min(bb,v);if(bb<=a)break}return v}}
function aiHard(){let best,bs=-Infinity;for(const m of legalMoves(state.board,P2)){const r=simulateMove(state.board,state.scores,P2,m),v=minimax(r.board,r.scores,P1,6,-Infinity,Infinity);if(v>bs){bs=v;best=m}}return best}
function scheduleAI(){const token=++aiToken;setTimeout(()=>{if(token!==aiToken||state.over||state.turn!==P2||els.mode.value!=="ai")return;const m=els.diff.value==="easy"?aiEasy():els.diff.value==="hard"?aiHard():aiMedium();if(m!==undefined)playMove(m)},420)}

function saveLocal(){
 if(els.mode.value==="online")return;
 localStorage.setItem(LOCAL_SAVE,JSON.stringify({mode:els.mode.value,diff:els.diff.value,speed:els.speed.value,state,history:history.slice(-10)}))
}
function restoreLocal(){
 try{
  const saved=JSON.parse(localStorage.getItem(LOCAL_SAVE)||"null");if(!saved||!saved.state)return false;
  els.mode.value=saved.mode==="local"?"local":"ai";els.diff.value=saved.diff||"medium";els.speed.value=saved.speed||"normal";state=saved.state;history=saved.history||[];return true
 }catch{return false}
}
function newGame(){
 aiToken++;helpSource=helpTarget=null;
 if(els.mode.value==="online"){state=freshState();state.message=online.roomId?"La partie en ligne est synchronisée.":"Créez ou rejoignez un salon.";history=[];render();return}
 state=freshState();history=[];render();saveLocal()
}
function undo(){if(!history.length||animating||els.mode.value==="online")return;aiToken++;state=history.pop();if(els.mode.value==="ai"&&state.turn===P2&&history.length)state=history.pop();state.over=false;state.message="Coup annulé.";render();saveLocal()}
function toggleHelp(){helpMode=!helpMode;helpSource=helpTarget=null;state.message=helpMode?"Aide activée : touchez une case jouable.":"Aide désactivée.";render()}
function openMenu(){els.menuOverlay.classList.remove("hidden");els.sideMenu.classList.add("open");els.sideMenu.setAttribute("aria-hidden","false")}
function closeMenu(){els.menuOverlay.classList.add("hidden");els.sideMenu.classList.remove("open");els.sideMenu.setAttribute("aria-hidden","true")}

async function initFirebase(){
 if(online.ready)return true;
 try{
  const [{initializeApp},{getAuth,signInAnonymously,setPersistence,browserLocalPersistence},{getDatabase,ref,set,get,onValue,update,remove,serverTimestamp}] = await Promise.all([
   import("https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js"),
   import("https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js"),
   import("https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js")
  ]);
  online.refs={ref,set,get,onValue,update,remove,serverTimestamp};online.app=initializeApp(firebaseConfig);online.auth=getAuth(online.app);online.db=getDatabase(online.app);
  await setPersistence(online.auth,browserLocalPersistence);if(online.auth.authStateReady)await online.auth.authStateReady();
  if(online.auth.currentUser)online.myUid=online.auth.currentUser.uid;else online.myUid=(await signInAnonymously(online.auth)).user.uid;
  online.ready=true;return true
 }catch(e){console.error(e);showOnlineMessage("Erreur Firebase : "+e.message);return false}
}
const roomCode=()=>Math.random().toString(36).slice(2,8).toUpperCase();
function inviteURL(code=online.roomId){return`${location.origin}${location.pathname}?room=${code}`}
function saveOnlineSession(){if(online.roomId&&online.mySeat!==null)localStorage.setItem(ONLINE_SAVE,JSON.stringify({roomId:online.roomId,mySeat:online.mySeat}))}
function clearOnlineSession(){localStorage.removeItem(ONLINE_SAVE)}
function showOnlineMessage(msg){els.onlineStatus.textContent=msg;els.inviteStatus.textContent=msg}
function updateLobby(){
 if(els.mode.value!=="online")return;
 const connected=!!online.roomId;els.onlineDisconnected.classList.toggle("hidden",connected);els.roomInfo.classList.toggle("hidden",!connected);
 if(connected){els.roomCodeLabel.textContent=online.roomId;els.onlineStatus.textContent=state.players?.[0]&&state.players?.[1]&&!String(state.players[1]).startsWith("En attente")?(online.mySeat===state.turn?"À vous de jouer.":"Tour de l’adversaire."):"En attente d’un adversaire…"}
}

async function createRoom(){
 if(!await initFirebase())return;
 const code=roomCode(),name=cleanName(els.player1CustomName.value,"Joueur 1");online.roomId=code;online.mySeat=P1;state=freshState();state.players=[name,"En attente…"];state._version=0;
 const {ref,set,serverTimestamp}=online.refs;
 await set(ref(online.db,`rooms/${code}`),{hostId:online.myUid,phase:"lobby",createdAt:serverTimestamp(),players:{[online.myUid]:{name,seat:0}},game:{board:state.board,scores:state.scores,turn:state.turn,over:false,moveCount:0,lastPit:null,lastPlayer:null,message:state.message,players:state.players,version:0}});
 saveOnlineSession();listenRoom(code);history.replaceState(null,"",`${location.pathname}?room=${code}`);render();await shareInvite(false)
}
async function joinRoom(codeArg,nameArg){
 if(!await initFirebase())return false;
 const code=(codeArg||els.roomCodeInput.value).trim().toUpperCase();if(!code)return false;
 const {ref,get,update}=online.refs,r=ref(online.db,`rooms/${code}`);let snap;
 try{snap=await get(r)}catch(e){showOnlineMessage("Impossible d’ouvrir le salon. Vérifiez les règles Firebase.");return false}
 if(!snap.exists()){showOnlineMessage("Salon introuvable.");return false}
 const data=snap.val(),players=data.players||{},existing=players[online.myUid];
 if(Object.keys(players).length>=2&&!existing){showOnlineMessage("Salon complet.");return false}
 const seat=existing?.seat??1,name=cleanName(nameArg||els.player1CustomName.value,seat===0?"Joueur 1":"Joueur 2");
 online.roomId=code;online.mySeat=seat;
 await update(ref(online.db,`rooms/${code}`),{[`players/${online.myUid}`]:{name,seat},phase:"playing",[`game/players/${seat}`]:name});
 localStorage.setItem("awale_player1_name",name);els.player1CustomName.value=name;saveOnlineSession();listenRoom(code);history.replaceState(null,"",`${location.pathname}?room=${code}`);
 els.invitePanel.classList.add("hidden");render();return true
}
async function resumeOnline(code,seatHint=null){
 if(!await initFirebase())return false;const {ref,get}=online.refs;let snap;
 try{snap=await get(ref(online.db,`rooms/${code}`))}catch{return false}
 if(!snap.exists())return false;const data=snap.val(),mine=data.players?.[online.myUid];if(!mine)return false;
 online.roomId=code;online.mySeat=mine.seat??seatHint??P1;state={...freshState(),...(data.game||{}),_version:Number(data.game?.version||0)};saveOnlineSession();listenRoom(code);els.invitePanel.classList.add("hidden");render();return true
}

function listenRoom(code){
 online.unsub?.();const {ref,onValue}=online.refs;
 online.unsub=onValue(ref(online.db,`rooms/${code}`),async snap=>{
  if(!snap.exists()){state.message="Le salon n’est plus disponible.";state.over=true;clearOnlineSession();online.roomId=null;render();return}
  const d=snap.val(),players=d.players||{};if(players[online.myUid])online.mySeat=players[online.myUid].seat;const remote=d.game;if(!remote)return;
  const rv=Number(remote.version||0),lv=Number(state?._version||0);
  if(rv>lv){
   const move=remote.lastMove;
   if(move&&Number(move.player)!==online.mySeat&&!animating&&state&&state.turn===Number(move.player)&&legalMoves(state.board,state.turn).includes(Number(move.origin))){
    online.syncingRemote=true;
    try{await playMove(Number(move.origin),true)}finally{online.syncingRemote=false}
   }
   state={...state,...remote,_version:rv};render()
  }else{
   state.players=remote.players||state.players;render()
  }
  saveOnlineSession()
 })
}
async function pushOnlineState(lastMove=null){
 if(!online.ready||!online.roomId)return;const {ref,update}=online.refs;const version=Number(state._version||0)+1;state._version=version;
 await update(ref(online.db,`rooms/${online.roomId}/game`),{board:state.board,scores:state.scores,turn:state.turn,over:state.over,winner:state.winner??null,moveCount:state.moveCount,lastPit:state.lastPit,lastPlayer:state.lastPlayer,message:state.message,players:state.players,version,lastMove})
}
async function shareInvite(auto=true){
 if(!online.roomId)return;const url=inviteURL(),text=`Rejoins ma partie d’Awalé — salon ${online.roomId}`;
 try{if(navigator.share){await navigator.share({title:"Awalé",text,url});if(auto)showOnlineMessage("Invitation prête à être partagée.")}else{await navigator.clipboard.writeText(url);showOnlineMessage("Lien d’invitation copié.")}}catch(e){if(e.name!=="AbortError"){try{await navigator.clipboard.writeText(url);showOnlineMessage("Lien d’invitation copié.")}catch{}}}
}
async function quitGame(){
 els.quitDialog.close();closeMenu();
 if(els.mode.value==="online"&&online.ready&&online.roomId){
  try{const {ref,update,remove}=online.refs;const room=online.roomId;if(online.mySeat===P1)await remove(ref(online.db,`rooms/${room}`));else await update(ref(online.db,`rooms/${room}`),{[`players/${online.myUid}`]:null,phase:"lobby",["game/players/1"]:"En attente…"})}catch{}
 }
 online.unsub?.();online.roomId=null;online.mySeat=null;online.unsub=null;clearOnlineSession();history.replaceState(null,"",location.pathname);els.mode.value="ai";newGame()
}

function applyNames(){
 const names=configuredNames();localStorage.setItem("awale_player1_name",names[0]);localStorage.setItem("awale_player2_name",names[1]);
 if(els.mode.value!=="online"){state.players=names;render();saveLocal()}
}
function loadStats(){try{const s=JSON.parse(localStorage.getItem("awale_stats")||"{}");els.statWins.textContent=s.wins||0;els.statLosses.textContent=s.losses||0;els.statDraws.textContent=s.draws||0}catch{}}

els.player1CustomName.value=localStorage.getItem("awale_player1_name")||"";
els.player2CustomName.value=localStorage.getItem("awale_player2_name")||"";
els.inviteName.value=localStorage.getItem("awale_player1_name")||"";
els.player1CustomName.addEventListener("change",applyNames);els.player2CustomName.addEventListener("change",applyNames);
els.menuBtn.onclick=openMenu;els.closeMenu.onclick=closeMenu;els.menuOverlay.onclick=closeMenu;
els.newGame.onclick=()=>{closeMenu();if(els.mode.value==="online"){state.message=online.roomId?"Partie en ligne synchronisée.":"Créez ou rejoignez un salon.";render()}else newGame()};
els.undo.onclick=undo;els.help.onclick=()=>{toggleHelp();closeMenu()};els.helpQuick.onclick=toggleHelp;
els.mode.onchange=()=>{if(els.mode.value==="online"){state=freshState();initFirebase()}else{online.unsub?.();online.roomId=null;online.mySeat=null;history.replaceState(null,"",location.pathname);newGame()}render()};
els.diff.onchange=saveLocal;els.speed.onchange=()=>{localStorage.setItem("awale_speed",els.speed.value);saveLocal()};
els.rules.onclick=()=>{closeMenu();els.dialog.showModal()};els.closeRules.onclick=()=>els.dialog.close();
els.quit.onclick=()=>{closeMenu();els.quitDialog.showModal()};els.cancelQuit.onclick=()=>els.quitDialog.close();els.confirmQuit.onclick=quitGame;
els.sound.onclick=()=>{soundOn=!soundOn;localStorage.setItem("awale_sound",soundOn?"on":"off");render()};
els.createRoom.onclick=createRoom;els.joinRoom.onclick=()=>joinRoom();els.shareLink.onclick=()=>shareInvite(true);
els.inviteJoin.onclick=()=>joinRoom(els.inviteCode.textContent,els.inviteName.value);

async function boot(){
 loadStats();els.speed.value=localStorage.getItem("awale_speed")||"normal";
 const q=new URLSearchParams(location.search),inviteCode=(q.get("room")||"").toUpperCase();
 let session=null;try{session=JSON.parse(localStorage.getItem(ONLINE_SAVE)||"null")}catch{}
 if(inviteCode){
  els.mode.value="online";state=freshState();render();
  if(session?.roomId===inviteCode && await resumeOnline(inviteCode,session.mySeat))return;
  els.inviteCode.textContent=inviteCode;els.roomCodeInput.value=inviteCode;els.invitePanel.classList.remove("hidden");els.onlineLobby.classList.add("hidden");state.message="Invitation reçue.";render();return
 }
 if(session?.roomId){
  els.mode.value="online";state=freshState();render();
  if(await resumeOnline(session.roomId,session.mySeat)){history.replaceState(null,"",`${location.pathname}?room=${session.roomId}`);return}
  clearOnlineSession();els.mode.value="ai"
 }
 if(!restoreLocal())state=freshState();render();
 if(els.mode.value==="ai"&&state.turn===P2&&!state.over)scheduleAI()
}
boot();
