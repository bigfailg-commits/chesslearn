import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";

const $ = (id) => document.getElementById(id);
const symbols = { wp:"♙",wn:"♘",wb:"♗",wr:"♖",wq:"♕",wk:"♔",bp:"♟︎",bn:"♞",bb:"♝",br:"♜",bq:"♛",bk:"♚" };
const values = { p:100,n:320,b:330,r:500,q:900,k:20000 };
const puzzleFen = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";
const lines = {
  italian:{name:"The Italian Game",moves:["e4","e5","Nf3","Nc6","Bc4"],idea:"Develop the bishop actively and put pressure on f7."},
  vienna:{name:"The Vienna Game",moves:["e4","e5","Nc3","Nf6","f4"],idea:"Develop the knight, then prepare a kingside pawn advance."},
  caro:{name:"Caro-Kann Defence",moves:["e4","c6","d4","d5","Nc3"],idea:"Challenge the centre with a solid pawn structure."}
};
let chess = new Chess(), puzzle = new Chess(puzzleFen), analysis = new Chess();
let mode = "ai", chosenMode = "ai", orientation = "w", selected = null, puzzleSelected = null;
let lesson = null, aiBusy = false, aiTimer = null, clockBase = 300, clocks = {w:300,b:300}, clockStarted = false, clockLast = 0, clockTimer = null;
let resultText = "", timeResult = "", finished = false, puzzleSolved = false, toastTimer = null, savedClockSetting = null;
let online = {peer:null,conn:null,color:null,code:"",host:false,connected:false};
let stats = readStats();

function readStats(){try{return Object.assign({games:0,wins:0,losses:0,draws:0,puzzles:0},JSON.parse(localStorage.getItem("chesslearn-stats")||"{}"));}catch{return {games:0,wins:0,losses:0,draws:0,puzzles:0};}}
function saveStats(){localStorage.setItem("chesslearn-stats",JSON.stringify(stats));$("header-games").textContent=stats.games;if($("stat-wins"))$("stat-wins").textContent=stats.wins;if($("stat-losses"))$("stat-losses").textContent=stats.losses;if($("stat-draws"))$("stat-draws").textContent=stats.draws;if($("stat-puzzles"))$("stat-puzzles").textContent=stats.puzzles;}
function toast(msg){const el=$("toast");el.textContent=msg;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),2200);}
function view(name){document.querySelectorAll(".view").forEach(x=>x.classList.toggle("active",x.id==="view-"+name));document.querySelectorAll(".nav-link").forEach(x=>x.classList.toggle("active",x.dataset.view===name));if(name==="play")render();if(name==="puzzles")renderPuzzle();if(name==="analysis")renderAnalysis();}
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",e=>{e.preventDefault();view(b.dataset.view);}));

function lastMove(g){const h=g.history({verbose:true});return h.length?{from:h[h.length-1].from,to:h[h.length-1].to}:null;}
function drawBoard(el,g,orient,chosen,targets,interactive=true){
  if(!el)return;el.innerHTML="";
  const ranks=orient==="w"?[8,7,6,5,4,3,2,1]:[1,2,3,4,5,6,7,8],files=orient==="w"?["a","b","c","d","e","f","g","h"]:["h","g","f","e","d","c","b","a"],last=lastMove(g);
  ranks.forEach((rank,ri)=>files.forEach((file,fi)=>{
    const sq=file+rank,p=g.get(sq),b=document.createElement("button");b.type="button";b.className="square "+g.squareColor(sq);b.dataset.square=sq;b.setAttribute("role","gridcell");
    if(last&&(last.from===sq||last.to===sq))b.classList.add("last-move");if(chosen===sq)b.classList.add("selected");if(targets.includes(sq))b.classList.add(p?"capture-target":"legal-target");
    if(p){const span=document.createElement("span");span.className="piece "+(p.color==="w"?"white":"black");span.textContent=symbols[p.color+p.type];b.appendChild(span);}
    if(fi===0){const c=document.createElement("span");c.className="coord rank";c.textContent=rank;b.appendChild(c);}
    if(ri===7){const c=document.createElement("span");c.className="coord file";c.textContent=file;b.appendChild(c);}
    if(!interactive)b.tabIndex=-1;el.appendChild(b);
  }));
}
function humanTurn(){if(resultText||timeResult||chess.isGameOver()||aiBusy)return false;if(mode==="ai")return chess.turn()==="w";if(mode==="online")return online.connected&&chess.turn()===online.color;return true;}
function statusText(){
  if(resultText)return resultText;if(timeResult)return timeResult;
  if(chess.isCheckmate())return (chess.turn()==="w"?"Black":"White")+" wins by checkmate";
  if(chess.isStalemate())return "Draw by stalemate";if(chess.isThreefoldRepetition())return "Draw by repetition";if(chess.isInsufficientMaterial())return "Draw — insufficient material";if(chess.isDraw())return "Game drawn";
  if(mode==="online"&&!online.connected)return online.host?"Waiting for a friend…":"Connecting to room…";
  if(aiBusy)return "ChessLearn is thinking…";
  if(mode==="lesson"&&lesson)return chess.history().length>=lesson.moves.length?"Opening completed":(chess.turn()==="w"?"White":"Black")+" to play · Move "+(chess.history().length+1);
  return (chess.turn()==="w"?"White":"Black")+" to move"+(chess.isCheck()?" · Check":"");
}
function subtitle(){
  if(resultText||timeResult||chess.isGameOver())return "Start a new game to play again.";
  if(mode==="online"&&!online.connected)return "Share the room code and wait for your opponent.";
  if(aiBusy)return "Searching for a reply.";
  if(mode==="lesson"&&lesson)return lesson.moves[chess.history().length]?"Next move: "+lesson.moves[chess.history().length]+". "+lesson.idea:"You reached the end of this opening line.";
  if(mode==="ai"&&chess.turn()==="b")return "The computer is preparing its reply.";
  if(mode==="online")return chess.turn()===online.color?"Your move.":"Waiting for your opponent.";
  return "Select a piece, then a highlighted square.";
}
function renderMoves(){
  const h=chess.history(),el=$("move-list");$("move-count").textContent=Math.ceil(h.length/2)+" MOVES";
  if(!h.length){el.innerHTML='<div class="empty-moves">Your moves will appear here.</div>';return;}
  el.innerHTML="";for(let i=0;i<h.length;i+=2){const row=document.createElement("div");row.className="move-row";const n=document.createElement("span");n.className="move-number";n.textContent=(i/2+1)+".";const w=document.createElement("span");w.className="move-cell"+(i===h.length-1?" latest":"");w.textContent=h[i];const b=document.createElement("span");b.className="move-cell"+(i+1===h.length-1?" latest":"");b.textContent=h[i+1]||"";row.append(n,w,b);el.appendChild(row);}el.scrollTop=el.scrollHeight;
}
function clockString(s){s=Math.max(0,Math.ceil(s));return Math.floor(s/60)+":"+String(s%60).padStart(2,"0");}
function renderClocks(){
  $("white-clock").textContent=clockBase?clockString(clocks.w):"—:—";$("black-clock").textContent=clockBase?clockString(clocks.b):"—:—";
  $("white-clock").classList.toggle("active",!!clockBase&&clockStarted&&chess.turn()==="w"&&!chess.isGameOver()&&!timeResult);
  $("black-clock").classList.toggle("active",!!clockBase&&clockStarted&&chess.turn()==="b"&&!chess.isGameOver()&&!timeResult);
}
function stopClock(){clearInterval(clockTimer);clockTimer=null;clockStarted=false;}
function resetClock(){stopClock();clockBase=Number($("time-control").value||0);clocks={w:clockBase,b:clockBase};clockLast=0;renderClocks();}
function prepareOnline(){clearTimeout(aiTimer);aiBusy=false;if(savedClockSetting===null)savedClockSetting=$("time-control").value;$("time-control").value="0";$("time-control").disabled=true;chess=new Chess();selected=null;resultText="";timeResult="";finished=false;resetClock();render();}
function restoreOnlineClock(){if(savedClockSetting!==null){$("time-control").disabled=false;$("time-control").value=savedClockSetting;savedClockSetting=null;}}
function tickClock(){if(!clockStarted||!clockBase||chess.isGameOver()||timeResult)return;const now=Date.now();clocks[chess.turn()] -= (now-clockLast)/1000;clockLast=now;if(clocks[chess.turn()]<=0){clocks[chess.turn()]=0;timeResult=(chess.turn()==="w"?"Black":"White")+" wins on time";stopClock();render();recordResult();}else renderClocks();}
function startClock(){if(!clockBase||clockStarted)return;clockStarted=true;clockLast=Date.now();clockTimer=setInterval(tickClock,250);}
function recordResult(){if(finished||mode!=="ai"||(!chess.isGameOver()&&!timeResult&&!resultText))return;finished=true;stats.games++;let r="draw";if(timeResult)r=timeResult.startsWith("White")?"win":"loss";else if(chess.isCheckmate())r=chess.turn()==="b"?"win":"loss";else if(resultText.includes("You win"))r="win";if(r==="win")stats.wins++;else if(r==="loss")stats.losses++;else stats.draws++;saveStats();}
function render(){
  const targets=selected?chess.moves({square:selected,verbose:true}).map(m=>m.to):[];
  drawBoard($("board"),chess,orientation,selected,targets,true);
  $("game-status").textContent=statusText();$("status-subtitle").textContent=subtitle();$("mode-chip").textContent=mode.toUpperCase();
  $("turn-progress").style.width=chess.turn()==="w"?"50%":"100%";
  $("opponent-name").textContent=mode==="local"?"Player 2":mode==="online"?"Friend":mode==="lesson"?"Opening lesson":"ChessLearn AI";
  $("opponent-detail").textContent=mode==="online"?(online.color==="w"?"Playing as Black":"Playing as White"):"Black pieces";
  $("player-name").textContent=mode==="online"?"You":"You";$("player-detail").textContent=mode==="online"?(online.color==="b"?"Playing as Black":"Playing as White"):"White pieces";
  $("undo-move").disabled=!chess.history().length||mode==="online";$("resign-game").disabled=!chess.history().length||chess.isGameOver()||!!timeResult||!!resultText;
  $("mode-ai").classList.toggle("active",chosenMode==="ai");$("mode-local").classList.toggle("active",chosenMode==="local");$("difficulty-row").classList.toggle("hidden",chosenMode!=="ai");
  renderMoves();renderClocks();
}
function resetGame(){clearTimeout(aiTimer);aiBusy=false;selected=null;lesson=null;resultText="";timeResult="";finished=false;chess=new Chess();resetClock();}
function startGame(){if(mode==="online")leaveRoom(false);mode=chosenMode;resetGame();view("play");render();}
$("mode-ai").onclick=()=>{chosenMode="ai";$("mode-ai").classList.add("active");$("mode-local").classList.remove("active");$("difficulty-row").classList.remove("hidden");};
$("mode-local").onclick=()=>{chosenMode="local";$("mode-local").classList.add("active");$("mode-ai").classList.remove("active");$("difficulty-row").classList.add("hidden");};
$("new-game").onclick=$("start-game").onclick=startGame;
$("time-control").onchange=resetClock;
$("flip-board").onclick=()=>{orientation=orientation==="w"?"b":"w";render();};
$("undo-move").onclick=()=>{clearTimeout(aiTimer);aiBusy=false;stopClock();if(mode==="ai"&&chess.history().length>=2){chess.undo();chess.undo();}else chess.undo();selected=null;resultText="";timeResult="";finished=false;clockStarted=chess.history().length>0&&clockBase>0;clockLast=Date.now();if(clockStarted)clockTimer=setInterval(tickClock,250);render();};
$("export-pgn").onclick=()=>{const blob=new Blob([chess.pgn()||""],{type:"application/x-chess-pgn"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="chesslearn-game.pgn";a.click();URL.revokeObjectURL(url);toast("PGN downloaded");};
$("resign-game").onclick=()=>{if(mode==="online"&&online.conn&&online.conn.open){online.conn.send({type:"resign"});resultText="You resigned — your friend wins.";}else resultText=mode==="ai"?"You resigned — ChessLearn wins.":(chess.turn()==="w"?"White resigned.":"Black resigned.");stopClock();render();recordResult();};

function showPromotion(moves,callback){
  const el=$("promotion-options"),labels={q:"Queen",r:"Rook",b:"Bishop",n:"Knight"};el.innerHTML="";
  moves.forEach(m=>{const b=document.createElement("button");b.className="promotion-choice";b.innerHTML="<span>"+symbols[m.color+m.promotion]+"</span><small>"+labels[m.promotion]+"</small>";b.onclick=()=>{$("promotion-modal").classList.add("hidden");callback(m.promotion);};el.appendChild(b);});
  $("promotion-modal").classList.remove("hidden");
}
$("cancel-promotion").onclick=()=>$("promotion-modal").classList.add("hidden");
$("promotion-modal").onclick=e=>{if(e.target===$("promotion-modal"))$("promotion-modal").classList.add("hidden");};

function playMove(from,to,promotion){
  if(!humanTurn())return;if(clockBase&&!clockStarted)startClock();else tickClock();if(timeResult)return;
  let m;try{m=chess.move({from,to,promotion:promotion||"q"});}catch{m=null;}if(!m)return;
  if(mode==="lesson"&&lesson){const expected=lesson.moves[chess.history().length-1];if(m.san!==expected){chess.undo();toast("Try "+expected+" next.");selected=null;render();return;}}
  if(mode==="online"&&online.conn&&online.conn.open)online.conn.send({type:"move",move:{from:m.from,to:m.to,promotion:m.promotion}});
  selected=null;if(clockBase){startClock();clockLast=Date.now();}render();recordResult();
  if(mode==="ai"&&chess.turn()==="b"&&!chess.isGameOver())runAI();
}
function clickBoard(e){
  const b=e.target.closest(".square");if(!b||!humanTurn())return;const sq=b.dataset.square,p=chess.get(sq);
  if(selected){const possible=chess.moves({square:selected,verbose:true}).filter(m=>m.to===sq);if(possible.length){if(possible[0].promotion)showPromotion(possible,m=>playMove(selected,sq,m));else playMove(selected,sq);return;}}
  selected=p&&p.color===chess.turn()?(selected===sq?null:sq):null;render();
}
$("board").addEventListener("click",clickBoard);

function evaluate(g){
  let score=0;g.board().forEach((row,r)=>row.forEach((p,f)=>{if(!p)return;const sign=p.color==="w"?1:-1,centre=7-Math.abs(3.5-f)*2-Math.abs(3.5-r)*2;let v=values[p.type];if(p.type==="n"||p.type==="b")v+=centre*(p.type==="n"?4:2);if(p.type==="p")v+=(p.color==="w"?6-r:r-1)*5;score+=sign*v;}));return score;
}
function ordered(g){return g.moves({verbose:true}).sort((a,b)=>{const x=(a.captured?values[a.captured]*10-values[a.piece]:0)+(a.promotion?values[a.promotion]:0),y=(b.captured?values[b.captured]*10-values[b.piece]:0)+(b.promotion?values[b.promotion]:0);return y-x;});}
function search(g,depth,alpha,beta,start,budget){
  if(g.isCheckmate())return g.turn()==="w"?-100000-depth:100000+depth;if(g.isDraw())return 0;if(depth===0||Date.now()-start>budget)return evaluate(g);
  const max=g.turn()==="w",moves=ordered(g);let best=max?-Infinity:Infinity;
  for(const m of moves){g.move({from:m.from,to:m.to,promotion:m.promotion||"q"});const score=search(g,depth-1,alpha,beta,start,budget);g.undo();if(max){best=Math.max(best,score);alpha=Math.max(alpha,best);}else{best=Math.min(best,score);beta=Math.min(beta,best);}if(beta<=alpha||Date.now()-start>budget)break;}return best;
}
function bestMove(g,depth,budget){
  const side=g.turn(),start=Date.now(),moves=ordered(g);let best=null,scoreBest=side==="w"?-Infinity:Infinity;
  for(const m of moves){g.move({from:m.from,to:m.to,promotion:m.promotion||"q"});const score=search(g,depth-1,-Infinity,Infinity,start,budget);g.undo();if((side==="w"&&score>scoreBest)||(side==="b"&&score<scoreBest)){scoreBest=score;best=m;}if(Date.now()-start>budget)break;}return best?{move:best,score:scoreBest}:null;
}
function runAI(){
  aiBusy=true;render();aiTimer=setTimeout(()=>{if(mode!=="ai"||chess.turn()!=="b"||chess.isGameOver()){aiBusy=false;render();return;}
    const depth=Number($("difficulty").value||2),result=bestMove(chess,depth,depth===4?650:400);if(clockStarted)tickClock();aiBusy=false;if(timeResult){render();return;}
    if(result){const m=result.move;chess.move({from:m.from,to:m.to,promotion:m.promotion||"q"});if(clockBase)clockLast=Date.now();}render();recordResult();
  },80);
}

function loadLesson(id){
  if(mode==="online")leaveRoom(false);mode="lesson";resetGame();lesson=lines[id];if(!lesson)return;view("play");render();toast("Lesson loaded: "+lesson.name);
}
document.querySelectorAll("[data-lesson]").forEach(b=>b.onclick=()=>loadLesson(b.dataset.lesson));

function renderPuzzle(){
  const targets=puzzleSelected?puzzle.moves({square:puzzleSelected,verbose:true}).map(m=>m.to):[];
  drawBoard($("puzzle-board"),puzzle,"w",puzzleSelected,targets,true);
}
function resetPuzzle(){puzzle=new Chess(puzzleFen);puzzleSelected=null;puzzleSolved=false;$("puzzle-feedback").textContent="White to move. Find checkmate.";renderPuzzle();}
$("puzzle-board").addEventListener("click",e=>{
  if(puzzleSolved)return;const b=e.target.closest(".square");if(!b)return;const sq=b.dataset.square,p=puzzle.get(sq);
  if(puzzleSelected){const ms=puzzle.moves({square:puzzleSelected,verbose:true}).filter(m=>m.to===sq);if(ms.length){const m=ms[0];puzzle.move({from:m.from,to:m.to,promotion:m.promotion||"q"});if(m.san==="Qxf7#"){puzzleSolved=true;stats.puzzles++;saveStats();$("puzzle-feedback").textContent="Correct! Qxf7# — checkmate.";}else{puzzle.undo();$("puzzle-feedback").textContent="Legal move, but not mate. Look for a forcing check.";}puzzleSelected=null;renderPuzzle();return;}}
  puzzleSelected=p&&p.color===puzzle.turn()?(puzzleSelected===sq?null:sq):null;renderPuzzle();
});
$("reset-puzzle").onclick=resetPuzzle;
$("show-puzzle-solution").onclick=()=>{resetPuzzle();puzzle.move("Qxf7#");puzzleSolved=true;$("puzzle-feedback").textContent="Qxf7# — the bishop on c4 protects the queen.";renderPuzzle();};

function renderAnalysis(){drawBoard($("analysis-board"),analysis,"w",null,[],false);}
$("use-current-position").onclick=()=>{analysis=new Chess(chess.fen());$("analysis-result").textContent="Current game position loaded. Find the best move to review it.";renderAnalysis();};
$("load-start-position").onclick=()=>{analysis=new Chess();$("analysis-score").textContent="0.0";$("eval-fill").style.width="50%";$("analysis-result").textContent="Starting position loaded.";renderAnalysis();};
$("analyze-position").onclick=()=>{ $("analysis-result").textContent="Searching legal moves…";setTimeout(()=>{const found=bestMove(analysis,3,550);if(!found){$("analysis-result").textContent="No legal moves in this position.";return;}const score=found.score/100;$("analysis-score").textContent=(score>0?"+":"")+score.toFixed(1);$("eval-fill").style.width=Math.max(4,Math.min(96,50+score*7))+"%";$("analysis-result").textContent="Suggested move: "+found.move.san+". Evaluation is from White's perspective. The built-in search is intended for practice, not professional analysis.";},20);};

function roomCode(){return Math.random().toString(36).slice(2,8).toUpperCase().padEnd(6,"A");}
function statusOnline(title,message){$("online-status-title").textContent=title;$("online-status-text").textContent=message;}
function destroyPeer(){try{if(online.conn)online.conn.close();}catch{}try{if(online.peer)online.peer.destroy();}catch{}online={peer:null,conn:null,color:null,code:"",host:false,connected:false};}
function setupConnection(conn,host){
  online.conn=conn;online.host=host;
  conn.on("open",()=>{
    online.connected=true;mode="online";selected=null;
    if(host){online.color="w";chess=new Chess();resultText="";timeResult="";conn.send({type:"init",fen:chess.fen()});statusOnline("Friend connected","You are White. Make the first move.");}
    else statusOnline("Connected","Waiting for the host to send the starting position…");
    $("leave-room").classList.remove("hidden");view("play");render();
  });
  conn.on("data",data=>{
    if(!data)return;
    if(data.type==="init"&&!host){online.color="b";mode="online";chess=new Chess(data.fen);resultText="";timeResult="";statusOnline("Game connected","You are Black. White moves first.");$("leave-room").classList.remove("hidden");view("play");render();}
    if(data.type==="move"){try{chess.move(data.move);selected=null;render();}catch{statusOnline("Sync issue","Could not apply the received move. Rejoin the room.");}}
    if(data.type==="resign"){resultText="Your friend resigned — you win.";render();}
    if(data.type==="leave"){resultText="Your opponent left the room.";statusOnline("Friend left","The other player disconnected.");render();}
  });
  conn.on("close",()=>{online.connected=false;resultText="Opponent disconnected.";statusOnline("Connection closed","Your opponent left the room.");render();});
  conn.on("error",err=>statusOnline("Connection error",err&&err.message?err.message:"Could not connect to this room."));
}
$("create-room").onclick=()=>{
  if(!window.Peer){toast("PeerJS failed to load. Check your internet connection.");return;}destroyPeer();mode="online";prepareOnline();online.code=roomCode();online.host=true;statusOnline("Creating room…","Connecting to the peer network.");
  const peer=new window.Peer("chesslearn-"+online.code.toLowerCase(),{debug:1});online.peer=peer;
  peer.on("open",()=>{$("room-code").textContent=online.code;$("room-display").classList.remove("hidden");statusOnline("Room is ready","Share the code. You will play White when your friend joins.");});
  peer.on("connection",conn=>setupConnection(conn,true));
  peer.on("error",err=>{statusOnline("Could not create room",err&&err.message?err.message:"Try creating another room.");toast("Room connection failed");});
};
$("join-room").onclick=()=>{
  if(!window.Peer){toast("PeerJS failed to load. Check your internet connection.");return;}const code=$("join-code").value.trim().toUpperCase();if(!/^[A-Z0-9]{6}$/.test(code)){toast("Enter the six-character room code.");return;}
  destroyPeer();mode="online";prepareOnline();statusOnline("Joining room…","Looking for room "+code+".");const peer=new window.Peer(undefined,{debug:1});online.peer=peer;
  peer.on("open",()=>setupConnection(peer.connect("chesslearn-"+code.toLowerCase(),{reliable:true}),false));
  peer.on("error",err=>{statusOnline("Could not join room",err&&err.message?err.message:"Check the code and try again.");toast("Could not join that room");});
};
$("copy-room-code").onclick=async()=>{try{await navigator.clipboard.writeText(online.code);toast("Room code copied");}catch{toast("Room code: "+online.code);}};
function leaveRoom(show=true){try{if(online.conn&&online.conn.open)online.conn.send({type:"leave"});}catch{}destroyPeer();$("room-display").classList.add("hidden");$("leave-room").classList.add("hidden");restoreOnlineClock();mode=chosenMode;resetGame();if(show)statusOnline("Left the room","Create a new room or join a friend's room code.");render();}
$("leave-room").onclick=()=>leaveRoom(true);

function init(){saveStats();resetClock();render();renderPuzzle();renderAnalysis();}
init();
