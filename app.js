import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./supabase-config.js";

const $ = (id) => document.getElementById(id);
const PIECE_NAMES = { p:"Pawn", n:"Knight", b:"Bishop", r:"Rook", q:"Queen", k:"King" };
const VALUE = { p:100,n:320,b:335,r:500,q:900,k:20000 };
const OPPONENTS = [
  {name:"Pip",elo:400,depth:1,budget:80,style:"Learning"},
  {name:"Scout",elo:800,depth:2,budget:130,style:"Casual"},
  {name:"Mira",elo:1100,depth:2,budget:260,style:"Club"},
  {name:"Rook",elo:1400,depth:3,budget:360,style:"Tactical"},
  {name:"Bishop",elo:1700,depth:3,budget:560,style:"Strategic"},
  {name:"Queen",elo:2000,depth:4,budget:850,style:"Advanced"},
  {name:"Magnus",elo:2300,depth:4,budget:1300,style:"Expert"}
];
const OPENINGS = {
  italian:{name:"The Italian Game",moves:["e4","e5","Nf3","Nc6","Bc4"],idea:"Develop the bishop actively and put pressure on f7."},
  vienna:{name:"The Vienna Game",moves:["e4","e5","Nc3","Nf6","f4"],idea:"Develop the knight, then prepare a kingside pawn advance."},
  caro:{name:"Caro-Kann Defence",moves:["e4","c6","d4","d5","Nc3"],idea:"Challenge the centre with a solid pawn structure."}
};
const PUZZLE_FEN = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";
let chess = new Chess(), puzzle = new Chess(PUZZLE_FEN), analysis = new Chess();
let mode = "ai", chosenMode = "ai", orientation = "w", selected = null, puzzleSelected = null, lesson = null;
let aiBusy = false, aiTimer = null, lastAnimatedKey = "", animateNextMove = false, dragState = null, suppressClick = false;
let premove = null, executingPremove = false;
let clockBase = 300, clocks = {w:300,b:300}, clockStarted = false, clockLast = 0, clockTimer = null;
let resultText = "", timeResult = "", finished = false, puzzleSolved = false, toastTimer = null, endOverlayTimer = null;
let settings = readSettings(), stats = readStats(), soundContext = null, supabase = null, authUser = null;
let online = {peer:null,conn:null,color:null,code:"",host:false,connected:false};

function readSettings() {
  const defaults = {premoves:true,sounds:true,animations:true,coordinates:true};
  try { return Object.assign(defaults, JSON.parse(localStorage.getItem("chesslearn-settings") || "{}")); } catch { return defaults; }
}
function saveSettings() { localStorage.setItem("chesslearn-settings", JSON.stringify(settings)); }
function readStats() {
  try { return Object.assign({games:0,wins:0,losses:0,draws:0,puzzles:0}, JSON.parse(localStorage.getItem("chesslearn-stats") || "{}")); }
  catch { return {games:0,wins:0,losses:0,draws:0,puzzles:0}; }
}
function saveStats() {
  localStorage.setItem("chesslearn-stats", JSON.stringify(stats));
  $("header-games").textContent = stats.games;
  $("stat-wins").textContent = stats.wins; $("stat-losses").textContent = stats.losses;
  $("stat-draws").textContent = stats.draws; $("stat-puzzles").textContent = stats.puzzles;
}
function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2300);
}
function setView(name) {
  document.querySelectorAll(".view").forEach(el => el.classList.toggle("active", el.id === "view-" + name));
  document.querySelectorAll(".nav-link").forEach(el => el.classList.toggle("active", el.dataset.view === name));
  if (name === "play") render();
  if (name === "puzzles") renderPuzzle();
  if (name === "analysis") renderAnalysis();
}
document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", event => {
  event.preventDefault(); setView(button.dataset.view);
}));

/* Custom vector Staunton pieces: no emoji or platform-dependent chess glyphs. */
function pieceSvg(piece, square, animate) {
  const white = piece.color === "w";
  const fill = white ? "#f8f2df" : "#18232b";
  const shade = white ? "#c4c9bd" : "#3e505b";
  const edge = white ? "#66746d" : "#0a1117";
  const hi = white ? "#ffffff" : "#8096a1";
  const gid = "chess-piece-gradient-" + (++pieceGradientCounter);
  let shape = "";
  switch (piece.type) {
    case "p":
      shape = '<path d="M27 81 Q50 75 73 81 L78 91 Q50 98 22 91 Z"/><path d="M38 78 L42 58 Q50 53 58 58 L62 78 Z"/><circle cx="50" cy="36" r="13"/><path d="M38 49 Q50 54 62 49 L59 57 Q50 61 41 57 Z"/>';
      break;
    case "r":
      shape = '<path d="M24 25 L37 25 L37 34 L45 34 L45 25 L55 25 L55 34 L63 34 L63 25 L76 25 L72 48 L68 78 Q50 84 32 78 L28 48 Z"/><path d="M25 79 Q50 73 75 79 L80 91 Q50 98 20 91 Z"/><path d="M34 48 L66 48" fill="none" stroke="' + edge + '" stroke-width="3"/>';
      break;
    case "n":
      shape = '<path d="M24 83 Q27 68 35 58 Q29 49 34 39 Q39 26 57 20 Q55 29 66 33 Q75 39 77 54 L69 64 L74 82 Q51 91 24 83 Z"/><path d="M36 58 Q49 53 61 61 L69 75 L40 75 Z"/><path d="M43 32 Q50 27 58 31 Q54 37 47 39 Z"/><circle cx="58" cy="39" r="3.1" fill="' + edge + '"/><path d="M25 84 Q50 77 75 84 L80 92 Q50 99 20 92 Z"/>';
      break;
    case "b":
      shape = '<path d="M50 12 Q69 30 65 43 Q62 51 58 58 L65 78 L35 78 L42 58 Q30 46 36 32 Q40 22 50 12 Z"/><path d="M36 79 Q50 73 64 79 L78 91 Q50 99 22 91 Z"/><path d="M44 28 L58 50" fill="none" stroke="' + edge + '" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="11" r="4"/>';
      break;
    case "q":
      shape = '<path d="M27 40 L37 54 L50 31 L63 54 L73 40 L68 76 Q50 84 32 76 Z"/><path d="M22 79 Q50 72 78 79 L82 91 Q50 99 18 91 Z"/><circle cx="26" cy="35" r="6"/><circle cx="50" cy="24" r="6"/><circle cx="74" cy="35" r="6"/><path d="M35 55 L65 55" fill="none" stroke="' + edge + '" stroke-width="3"/>';
      break;
    case "k":
      shape = '<path d="M44 12 L56 12 L56 28 L69 28 L69 39 L56 39 L56 50 L64 78 L36 78 L44 50 L44 39 L31 39 L31 28 L44 28 Z"/><path d="M28 80 Q50 73 72 80 L80 91 Q50 99 20 91 Z"/><path d="M50 7 L50 46 M36 32 L64 32" fill="none" stroke="' + edge + '" stroke-width="2.5"/>';
      break;
  }
  return '<svg class="piece-svg ' + (white ? "piece-white" : "piece-black") + (animate ? " piece-arrive" : "") + '" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + hi + '"/><stop offset=".48" stop-color="' + fill + '"/><stop offset="1" stop-color="' + shade + '"/></linearGradient></defs><g fill="url(#' + gid + ')" stroke="' + edge + '" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round">' + shape + '</g><path d="M30 84 Q50 80 70 84" fill="none" stroke="' + (white ? "#fff" : "#99aab2") + '" stroke-opacity=".65" stroke-width="2"/></svg>';
}
function lastMove(g) {
  const history = g.history({verbose:true});
  return history.length ? {from:history.at(-1).from,to:history.at(-1).to} : null;
}
function drawBoard(element, game, boardOrientation, chosen, targets, interactive = true) {
  if (!element) return;
  element.innerHTML = "";
  const ranks = boardOrientation === "w" ? [8,7,6,5,4,3,2,1] : [1,2,3,4,5,6,7,8];
  const files = boardOrientation === "w" ? ["a","b","c","d","e","f","g","h"] : ["h","g","f","e","d","c","b","a"];
  const previous = lastMove(game);
  const isCheck = game.isCheck();
  const checkedKingSquare = isCheck ? game.board().flatMap((row,ri)=>row.map((p,fi)=>p&&p.type==="k"&&p.color===game.turn() ? "abcdefgh"[fi]+(8-ri) : null)).find(Boolean) : null;
  ranks.forEach((rank,row) => files.forEach((file,col) => {
    const square = file + rank, piece = game.get(square);
    const cell = document.createElement("button");
    cell.type = "button"; cell.className = "square " + game.squareColor(square); cell.dataset.square = square;
    cell.setAttribute("role","gridcell");
    cell.setAttribute("aria-label", square + (piece ? " " + (piece.color === "w" ? "white " : "black ") + PIECE_NAMES[piece.type] : " empty"));
    if (previous && (previous.from === square || previous.to === square)) cell.classList.add("last-move");
    if (chosen === square) cell.classList.add("selected");
    if (targets.includes(square)) cell.classList.add(piece ? "capture-target" : "legal-target");
    if (premove && premove.from === square) cell.classList.add("premove-source");
    if (premove && premove.to === square) cell.classList.add("premove-target");
    if (isCheck && square === checkedKingSquare) cell.classList.add("king-in-check");
    if (piece) cell.innerHTML += pieceSvg(piece,square,animateNextMove && previous && previous.to === square);
    if (settings.coordinates) {
      if (col === 0) cell.innerHTML += '<span class="coord rank">' + rank + '</span>';
      if (row === 7) cell.innerHTML += '<span class="coord file">' + file + '</span>';
    }
    if (!interactive) cell.tabIndex = -1;
    element.appendChild(cell);
  }));
  element.classList.toggle("check-position", isCheck);
}
function boardTargets() {
  if (!selected) return [];
  if (canPremove() && !humanTurn()) return [];
  return chess.moves({square:selected,verbose:true}).map(move => move.to);
}
function renderMoves() {
  const history = chess.history(), el = $("move-list");
  $("move-count").textContent = Math.ceil(history.length / 2) + " MOVES";
  if (!history.length) { el.innerHTML = '<div class="empty-moves">Your moves will appear here.</div>'; return; }
  el.innerHTML = "";
  for (let i=0;i<history.length;i+=2) {
    const row=document.createElement("div"); row.className="move-row";
    const n=document.createElement("span"); n.className="move-number"; n.textContent=(i/2+1)+".";
    const w=document.createElement("span"); w.className="move-cell"+(i===history.length-1?" latest":""); w.textContent=history[i];
    const b=document.createElement("span"); b.className="move-cell"+(i+1===history.length-1?" latest":""); b.textContent=history[i+1]||"";
    row.append(n,w,b); el.appendChild(row);
  }
  el.scrollTop=el.scrollHeight;
}
function clockText(seconds) {
  const s=Math.max(0,Math.ceil(seconds)); return Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
}
function renderClocks() {
  $("white-clock").textContent=clockBase?clockText(clocks.w):"—:—";
  $("black-clock").textContent=clockBase?clockText(clocks.b):"—:—";
  $("white-clock").classList.toggle("active",!!clockBase&&clockStarted&&chess.turn()==="w"&&!chess.isGameOver()&&!timeResult);
  $("black-clock").classList.toggle("active",!!clockBase&&clockStarted&&chess.turn()==="b"&&!chess.isGameOver()&&!timeResult);
}
function stopClock(){clearInterval(clockTimer);clockTimer=null;clockStarted=false;}
function resetClock(){stopClock();clockBase=Number($("time-control").value||0);clocks={w:clockBase,b:clockBase};clockLast=0;renderClocks();}
function startClock(){if(!clockBase||clockStarted)return;clockStarted=true;clockLast=Date.now();clockTimer=setInterval(tickClock,250);}
function tickClock(){
  if(!clockStarted||!clockBase||chess.isGameOver()||timeResult||resultText)return;
  const now=Date.now(); clocks[chess.turn()] -= (now-clockLast)/1000; clockLast=now;
  if(clocks[chess.turn()]<=0){clocks[chess.turn()]=0;timeResult=(chess.turn()==="w"?"Black":"White")+" wins on time";stopClock();render();recordResult();}
  else renderClocks();
}
function resetGame() {
  clearTimeout(aiTimer); clearTimeout(endOverlayTimer); aiBusy=false; selected=null; lesson=null; premove=null;
  resultText="";timeResult="";finished=false;chess=new Chess();$("game-over-overlay").classList.add("hidden");resetClock();
}
function activeOpponent(){return OPPONENTS[Math.max(0,Math.min(OPPONENTS.length-1,Number($("difficulty").value||2)-1))];}
function humanColor(){return mode==="online"?online.color:"w";}
function humanTurn(){
  if(resultText||timeResult||chess.isGameOver()||aiBusy)return false;
  if(mode==="ai")return chess.turn()==="w";
  if(mode==="online")return online.connected&&chess.turn()===online.color;
  return true;
}
function canPremove(){
  if(!settings.premoves||resultText||timeResult||chess.isGameOver())return false;
  if(mode==="ai")return chess.turn()==="b"&&aiBusy;
  if(mode==="online")return online.connected&&chess.turn()!==online.color;
  return false;
}
function evaluatePosition(game) {
  let score=0;
  game.board().forEach((row,r)=>row.forEach((piece,f)=>{
    if(!piece)return;
    const sign=piece.color==="w"?1:-1;
    const center=6-Math.abs(3.5-f)*2-Math.abs(3.5-r)*2;
    let value=VALUE[piece.type];
    if(piece.type==="n"||piece.type==="b")value+=center*(piece.type==="n"?5:2);
    if(piece.type==="p")value+=(piece.color==="w"?6-r:r-1)*5;
    if(piece.type==="k"&&game.history().length>20)value-=center*2;
    score+=sign*value;
  }));
  return score;
}
function renderEvaluation(){
  const score=evaluatePosition(chess)/100;
  const ratio=Math.max(.04,Math.min(.96,.5+Math.tanh(score/5)*.46));
  $("eval-white").style.height=(ratio*100)+"%";
  $("eval-black").style.height=((1-ratio)*100)+"%";
  $("eval-score").textContent=chess.isCheckmate()?"M":(score>0?"+":"")+score.toFixed(1);
  $("eval-bar").classList.toggle("eval-mate",chess.isCheckmate());
}
function statusText(){
  if(resultText)return resultText;if(timeResult)return timeResult;
  if(chess.isCheckmate())return (chess.turn()==="w"?"Black":"White")+" wins by checkmate";
  if(chess.isStalemate())return "Draw by stalemate";
  if(chess.isThreefoldRepetition())return "Draw by repetition";
  if(chess.isInsufficientMaterial())return "Draw — insufficient material";
  if(chess.isDraw())return "Game drawn";
  if(mode==="online"&&!online.connected)return online.host?"Waiting for a friend…":"Connecting to room…";
  if(aiBusy)return "Opponent is thinking…";
  if(mode==="lesson"&&lesson)return chess.history().length>=lesson.moves.length?"Opening completed":(chess.turn()==="w"?"White":"Black")+" to play · Move "+(chess.history().length+1);
  return (chess.turn()==="w"?"White":"Black")+" to move"+(chess.isCheck()?" · Check":"");
}
function subtitle(){
  if(resultText||timeResult||chess.isGameOver())return "Game complete. Copy the PGN or FEN below.";
  if(premove)return "Premove queued: "+premove.from+" → "+premove.to+". It plays if the move is legal.";
  if(mode==="online"&&!online.connected)return "Share the room code and wait for your opponent.";
  if(aiBusy)return settings.premoves?"Opponent is thinking. You can queue a premove.":"Searching for a reply.";
  if(mode==="lesson"&&lesson)return lesson.moves[chess.history().length]?"Next move: "+lesson.moves[chess.history().length]+". "+lesson.idea:"You reached the end of this opening line.";
  if(mode==="ai"&&chess.turn()==="b")return "The computer is preparing its reply.";
  if(mode==="online")return chess.turn()===online.color?"Your move.":"Waiting for your opponent.";
  return "Pick up a piece and drop it on a highlighted square.";
}
function syncProgress(){
  $("header-games").textContent=stats.games;$("stat-wins").textContent=stats.wins;$("stat-losses").textContent=stats.losses;$("stat-draws").textContent=stats.draws;$("stat-puzzles").textContent=stats.puzzles;
}
function isFinished(){return !!(resultText||timeResult||chess.isGameOver());}
function render(){
  const targets=boardTargets();
  drawBoard($("board"),chess,orientation,selected,targets,true);
  $("game-status").textContent=statusText();$("status-subtitle").textContent=subtitle();
  $("mode-chip").textContent=mode==="ai"?"VS AI":mode==="online"?"ONLINE":mode==="lesson"?"LESSON":"LOCAL";
  $("turn-progress").style.width=chess.turn()==="w"?"50%":"100%";
  const opponent=activeOpponent();
  $("opponent-name").textContent=mode==="local"?"Player 2":mode==="online"?"Friend":mode==="lesson"?"Opening lesson":opponent.name;
  $("opponent-detail").textContent=mode==="ai"?"≈ "+opponent.elo+" ELO · "+opponent.style:mode==="online"?(online.color==="w"?"Playing as Black":"Playing as White"):"Black pieces";
  $("player-name").textContent=authUser?(authUser.user_metadata?.username||authUser.email?.split("@")[0]||"You"):"You";
  $("player-detail").textContent=mode==="online"?(online.color==="b"?"Playing as Black":"Playing as White"):"White pieces";
  $("undo-move").disabled=!chess.history().length||mode==="online";
  $("resign-game").disabled=!chess.history().length||isFinished();
  $("mode-ai").classList.toggle("active",chosenMode==="ai");$("mode-local").classList.toggle("active",chosenMode==="local");
  $("difficulty-row").classList.toggle("hidden",chosenMode!=="ai");
  $("game-tools").classList.toggle("hidden",!isFinished());
  renderMoves();renderClocks();renderEvaluation();syncProgress();
  if(isFinished()){stopClock();recordResult();showGameOver();}
}
function showGameOver(){
  if($("game-over-overlay").dataset.shown==="yes")return;
  $("game-over-overlay").dataset.shown="yes";
  let title=statusText(),sub="Review the moves, then start another game.";
  if(chess.isCheckmate()){title="Checkmate";sub=(chess.turn()==="w"?"Black":"White")+" wins. That was a decisive finish.";}
  else if(chess.isDraw()||chess.isStalemate()){title="Draw";sub="A balanced game. Try another opening.";}
  else if(timeResult){title="Time";sub=timeResult;}
  else if(resultText){title="Game ended";sub=resultText;}
  $("game-over-title").textContent=title;$("game-over-subtitle").textContent=sub;
  $("game-over-icon").textContent=chess.isCheckmate()?"♛":chess.isDraw()?"½":"♞";
  if(settings.animations)endOverlayTimer=setTimeout(()=>$("game-over-overlay").classList.remove("hidden"),450);
  else $("game-over-overlay").classList.remove("hidden");
}
$("game-over-new").addEventListener("click",()=>{$("game-over-overlay").classList.add("hidden");$("game-over-overlay").dataset.shown="";startGame();});
function recordResult(){
  if(finished||mode!=="ai"||!isFinished())return;
  finished=true;stats.games++;
  let outcome="draw";
  if(timeResult)outcome=timeResult.startsWith("White")?"win":"loss";
  else if(chess.isCheckmate())outcome=chess.turn()==="b"?"win":"loss";
  else if(resultText.includes("friend wins")||resultText.includes("ChessLearn wins"))outcome="loss";
  if(outcome==="win")stats.wins++;else if(outcome==="loss")stats.losses++;else stats.draws++;
  saveStats();
}
function sound(kind){
  if(!settings.sounds)return;
  try {
    const AudioCtx=window.AudioContext||window.webkitAudioContext;
    if(!AudioCtx)return;
    soundContext=soundContext||new AudioCtx();
    if(soundContext.state==="suspended")soundContext.resume();
    const now=soundContext.currentTime;
    const notes=kind==="mate"?[440,660,880]:kind==="check"?[520,390]:kind==="capture"?[240,180]:kind==="castle"?[360,520]:[320];
    notes.forEach((hz,i)=>{
      const osc=soundContext.createOscillator(),gain=soundContext.createGain();
      osc.type=kind==="mate"?"triangle":"sine";osc.frequency.setValueAtTime(hz,now+i*.09);
      gain.gain.setValueAtTime(.0001,now+i*.09);gain.gain.exponentialRampToValueAtTime(kind==="mate"?.08:.035,now+i*.09+.015);
      gain.gain.exponentialRampToValueAtTime(.0001,now+i*.09+.18);
      osc.connect(gain);gain.connect(soundContext.destination);osc.start(now+i*.09);osc.stop(now+i*.09+.2);
    });
  } catch {}
}
function afterMove(move){
  animateNextMove=true;
  sound(chess.isCheckmate()?"mate":chess.isCheck()?"check":move.captured?"capture":move.flags.includes("k")||move.flags.includes("q")?"castle":"move");
  render();animateNextMove=false;
  recordResult();
}
function copyText(text){
  if(navigator.clipboard&&navigator.clipboard.writeText)return navigator.clipboard.writeText(text).then(()=>toast("Copied to clipboard")).catch(()=>fallbackCopy(text));
  fallbackCopy(text);
}
function fallbackCopy(text){
  const area=document.createElement("textarea");area.value=text;area.style.position="fixed";area.style.opacity="0";document.body.appendChild(area);area.select();
  try{document.execCommand("copy");toast("Copied to clipboard");}catch{toast("Copy is not available in this browser.");}area.remove();
}
function currentPgn(){return chess.pgn({newline:"\n"});}
$("export-pgn").addEventListener("click",()=>copyText(currentPgn()));
$("copy-final-pgn").addEventListener("click",()=>copyText(currentPgn()));
$("copy-final-fen").addEventListener("click",()=>copyText(chess.fen()));
async function boardPng(){
  const size=900,cell=size/8,files="abcdefgh";
  let inner="";
  for(let r=0;r<8;r++)for(let f=0;f<8;f++){
    const rank=8-r,square=files[f]+rank,p=chess.get(square),light=(r+f)%2===0;
    inner+='<rect x="'+(f*cell)+'" y="'+(r*cell)+'" width="'+cell+'" height="'+cell+'" fill="'+(light?"#e9e3d2":"#78947e")+'"/>';
    if(p){const nested=pieceSvg(p,square,false).replace('class="piece-svg piece-white"','').replace('class="piece-svg piece-black"','');inner+='<g transform="translate('+(f*cell+9)+' '+(r*cell+8)+') scale(0.82)">'+nested+'</g>';}
  }
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+size+'" height="'+size+'" viewBox="0 0 '+size+' '+size+'">'+inner+'</svg>';
  const image=new Image(),url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml"}));
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url;});
  const canvas=document.createElement("canvas");canvas.width=size;canvas.height=size;
  const ctx=canvas.getContext("2d");ctx.drawImage(image,0,0);URL.revokeObjectURL(url);
  return await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
}
$("copy-final-png").addEventListener("click",async()=>{
  try{
    const blob=await boardPng();
    if(navigator.clipboard&&window.ClipboardItem){await navigator.clipboard.write([new ClipboardItem({"image/png":blob})]);toast("Board image copied");}
    else{const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="chesslearn-position.png";a.click();URL.revokeObjectURL(url);toast("PNG saved (image clipboard unavailable)");}
  }catch{toast("Could not export this board image.");}
});
$("resign-game").addEventListener("click",()=>{
  if(mode==="online"&&online.conn&&online.conn.open){online.conn.send({type:"resign"});resultText="You resigned — your friend wins.";}
  else resultText=mode==="ai"?"You resigned — ChessLearn wins.":(chess.turn()==="w"?"White resigned.":"Black resigned.");
  stopClock();render();recordResult();
});

function legalMovesFrom(square){return chess.moves({square,verbose:true});}
function executePremove(){
  if(!premove||!isHumanTurn())return;
  const queued=premove;premove=null;selected=null;
  let move=null;
  try{move=chess.move({from:queued.from,to:queued.to,promotion:queued.promotion||"q"});}catch{}
  if(move){
    if(mode==="online"&&online.conn&&online.conn.open)online.conn.send({type:"move",move:{from:move.from,to:move.to,promotion:move.promotion}});
    afterMove(move);
    if(mode==="ai"&&chess.turn()==="b"&&!chess.isGameOver())runAI();
  } else {render();toast("Premove cancelled because that move is no longer legal.");}
}
function setPremove(from,to,promotion){
  const p=chess.get(from);
  if(!p||p.color!==humanColor()||from===to){selected=null;render();return;}
  premove={from,to,promotion:promotion||"q"};selected=null;render();toast("Premove queued");
}
function makeMove(from,to,promotion){
  if(!humanTurn())return;
  if(clockBase&&!clockStarted)startClock();else tickClock();
  if(timeResult)return;
  let move=null;try{move=chess.move({from,to,promotion:promotion||"q"});}catch{}
  if(!move)return;
  if(mode==="lesson"&&lesson){
    const expected=lesson.moves[chess.history().length-1];
    if(move.san!==expected){chess.undo();toast("Try "+expected+" next.");selected=null;render();return;}
  }
  if(mode==="online"&&online.conn&&online.conn.open)online.conn.send({type:"move",move:{from:move.from,to:move.to,promotion:move.promotion}});
  selected=null;
  if(clockBase){startClock();clockLast=Date.now();}
  afterMove(move);
  if(mode==="ai"&&chess.turn()==="b"&&!chess.isGameOver())runAI();
}
function pickSquare(square){
  if(humanTurn()){
    const piece=chess.get(square);
    if(selected){
      const options=legalMovesFrom(selected).filter(m=>m.to===square);
      if(options.length){
        if(options[0].promotion)showPromotion(options,p=>makeMove(selected,square,p));
        else makeMove(selected,square);
        return;
      }
    }
    selected=piece&&piece.color===chess.turn()?(selected===square?null:square):null;
    render();return;
  }
  if(canPremove()){
    const piece=chess.get(square);
    if(!selected){
      selected=piece&&piece.color===humanColor()?square:null;
      render();return;
    }
    if(piece&&piece.color===humanColor()){selected=square;render();return;}
    setPremove(selected,square);
  }
}
function showPromotion(moves,callback){
  const el=$("promotion-options"),labels={q:"Queen",r:"Rook",b:"Bishop",n:"Knight"};el.innerHTML="";
  moves.forEach(m=>{
    const button=document.createElement("button");button.className="promotion-choice";
    button.innerHTML=pieceSvg({color:m.color,type:m.promotion},"a1",false)+'<small>'+labels[m.promotion]+'</small>';
    button.addEventListener("click",()=>{$("promotion-modal").classList.add("hidden");callback(m.promotion);});
    el.appendChild(button);
  });
  $("promotion-modal").classList.remove("hidden");
}
$("cancel-promotion").addEventListener("click",()=>$("promotion-modal").classList.add("hidden"));
$("promotion-modal").addEventListener("click",e=>{if(e.target===$("promotion-modal"))$("promotion-modal").classList.add("hidden");});
const boardElement=$("board");
boardElement.addEventListener("click",event=>{
  if(suppressClick){suppressClick=false;return;}
  const cell=event.target.closest(".square");if(cell)pickSquare(cell.dataset.square);
});
boardElement.addEventListener("pointerdown",event=>{
  const cell=event.target.closest(".square");if(!cell||event.button!==0)return;
  const from=cell.dataset.square,piece=chess.get(from);
  const canStart=humanTurn()?piece&&piece.color===chess.turn():canPremove()&&piece&&piece.color===humanColor();
  if(!canStart)return;
  event.preventDefault();suppressClick=true;
  dragState={from,pointerId:event.pointerId,piece};
  selected=from;cell.classList.add("selected");
  const ghost=document.createElement("div");ghost.id="drag-ghost";ghost.innerHTML=pieceSvg(piece,from,false);
  document.body.appendChild(ghost);moveGhost(event.clientX,event.clientY);
  try{boardElement.setPointerCapture(event.pointerId);}catch{}
});
function moveGhost(x,y){const ghost=$("drag-ghost");if(ghost){ghost.style.left=x+"px";ghost.style.top=y+"px";}}
boardElement.addEventListener("pointermove",event=>{if(dragState&&event.pointerId===dragState.pointerId)moveGhost(event.clientX,event.clientY);});
boardElement.addEventListener("pointerup",event=>{
  if(!dragState||event.pointerId!==dragState.pointerId)return;
  const toElement=document.elementFromPoint(event.clientX,event.clientY)?.closest(".square");
  const to=toElement?.dataset.square,from=dragState.from;
  $("drag-ghost")?.remove();dragState=null;
  if(to&&to!==from){
    if(humanTurn()){
      const choices=legalMovesFrom(from).filter(move=>move.to===to);
      if(choices.some(move=>move.promotion))showPromotion(choices,p=>makeMove(from,to,p));
      else makeMove(from,to);
    } else if(canPremove())setPremove(from,to);
  } else {selected=from;render();}
  setTimeout(()=>{suppressClick=false;},80);
});
boardElement.addEventListener("pointercancel",()=>{$("drag-ghost")?.remove();dragState=null;selected=null;render();suppressClick=false;});

function orderedMoves(game){
  return game.moves({verbose:true}).sort((a,b)=>{
    const av=(a.captured?VALUE[a.captured]*10-VALUE[a.piece]:0)+(a.promotion?VALUE[a.promotion]:0);
    const bv=(b.captured?VALUE[b.captured]*10-VALUE[b.piece]:0)+(b.promotion?VALUE[b.promotion]:0);
    return bv-av;
  });
}
function minimax(game,depth,alpha,beta,start,budget){
  if(game.isCheckmate())return game.turn()==="w"?-100000-depth:100000+depth;
  if(game.isDraw())return 0;
  if(depth<=0||Date.now()-start>budget)return evaluatePosition(game);
  const maximizing=game.turn()==="w";let best=maximizing?-Infinity:Infinity;
  for(const move of orderedMoves(game)){
    game.move({from:move.from,to:move.to,promotion:move.promotion||"q"});
    const score=minimax(game,depth-1,alpha,beta,start,budget);game.undo();
    if(maximizing){best=Math.max(best,score);alpha=Math.max(alpha,best);}else{best=Math.min(best,score);beta=Math.min(beta,best);}
    if(beta<=alpha||Date.now()-start>budget)break;
  }
  return best;
}
function bestMove(game,depth,budget){
  const side=game.turn(),start=Date.now(),moves=orderedMoves(game);let best=null,bestScore=side==="w"?-Infinity:Infinity;
  for(const move of moves){
    game.move({from:move.from,to:move.to,promotion:move.promotion||"q"});
    const score=minimax(game,depth-1,-Infinity,Infinity,start,budget);game.undo();
    if((side==="w"&&score>bestScore)||(side==="b"&&score<bestScore)){bestScore=score;best=move;}
    if(Date.now()-start>budget)break;
  }
  return best?{move:best,score:bestScore}:null;
}
function runAI(){
  aiBusy=true;render();
  const opponent=activeOpponent();
  aiTimer=setTimeout(()=>{
    if(mode!=="ai"||chess.turn()!=="b"||chess.isGameOver()){aiBusy=false;render();return;}
    const choice=bestMove(chess,opponent.depth,opponent.budget);
    if(clockStarted)tickClock();
    aiBusy=false;
    if(timeResult){render();return;}
    if(choice){
      const m=choice.move,move=chess.move({from:m.from,to:m.to,promotion:m.promotion||"q"});
      if(clockBase)clockLast=Date.now();
      afterMove(move);
      if(premove)executePremove();
    } else render();
  },650);
}
function loadLesson(id){
  if(mode==="online")leaveRoom(false);
  mode="lesson";resetGame();lesson=OPENINGS[id];if(!lesson)return;setView("play");render();toast("Lesson loaded: "+lesson.name);
}
document.querySelectorAll("[data-lesson]").forEach(button=>button.addEventListener("click",()=>loadLesson(button.dataset.lesson)));

/* Puzzles */
function renderPuzzle(){
  const targets=puzzleSelected?puzzle.moves({square:puzzleSelected,verbose:true}).map(m=>m.to):[];
  drawBoard($("puzzle-board"),puzzle,"w",puzzleSelected,targets,true);
}
function resetPuzzle(){puzzle=new Chess(PUZZLE_FEN);puzzleSelected=null;puzzleSolved=false;$("puzzle-feedback").textContent="White to move. Find checkmate.";renderPuzzle();}
$("puzzle-board").addEventListener("click",event=>{
  if(puzzleSolved)return;const cell=event.target.closest(".square");if(!cell)return;
  const square=cell.dataset.square,piece=puzzle.get(square);
  if(puzzleSelected){
    const moves=puzzle.moves({square:puzzleSelected,verbose:true}).filter(m=>m.to===square);
    if(moves.length){
      const move=moves[0];puzzle.move({from:move.from,to:move.to,promotion:move.promotion||"q"});
      if(move.san==="Qxf7#"){puzzleSolved=true;stats.puzzles++;saveStats();$("puzzle-feedback").textContent="Correct! Qxf7# — checkmate.";sound("mate");}
      else{puzzle.undo();$("puzzle-feedback").textContent="That move is legal, but not mate. Look for a forcing check.";}
      puzzleSelected=null;renderPuzzle();return;
    }
  }
  puzzleSelected=piece&&piece.color===puzzle.turn()?(puzzleSelected===square?null:square):null;renderPuzzle();
});
$("reset-puzzle").addEventListener("click",resetPuzzle);
$("show-puzzle-solution").addEventListener("click",()=>{resetPuzzle();puzzle.move("Qxf7#");puzzleSolved=true;$("puzzle-feedback").textContent="Qxf7# — the bishop on c4 protects the queen.";renderPuzzle();});

/* Local position analysis */
function renderAnalysis(){drawBoard($("analysis-board"),analysis,"w",null,[],false);}
$("use-current-position").addEventListener("click",()=>{analysis=new Chess(chess.fen());$("analysis-result").textContent="Current game position loaded. Find the best move to review it.";renderAnalysis();});
$("load-start-position").addEventListener("click",()=>{analysis=new Chess();$("analysis-score").textContent="0.0";$("eval-fill").style.width="50%";$("analysis-result").textContent="Starting position loaded.";renderAnalysis();});
$("analyze-position").addEventListener("click",()=>{
  $("analysis-result").textContent="Searching legal moves…";
  setTimeout(()=>{
    const found=bestMove(analysis,3,550);
    if(!found){$("analysis-result").textContent="No legal moves in this position.";return;}
    const score=found.score/100;
    $("analysis-score").textContent=(score>0?"+":"")+score.toFixed(1);
    $("eval-fill").style.width=Math.max(4,Math.min(96,50+score*7))+"%";
    $("analysis-result").textContent="Suggested move: "+found.move.san+". Evaluation is from White's perspective. This small practice engine is not Stockfish.";
  },20);
});

/* Settings */
function applySettingsToUI(){
  $("premoves-toggle").checked=settings.premoves;$("sounds-toggle").checked=settings.sounds;
  $("animations-toggle").checked=settings.animations;$("coordinates-toggle").checked=settings.coordinates;
  document.body.classList.toggle("no-animations",!settings.animations);
  render();
}
$("settings-open").addEventListener("click",()=>$("settings-modal").classList.remove("hidden"));
$("settings-close").addEventListener("click",()=>$("settings-modal").classList.add("hidden"));
$("settings-done").addEventListener("click",()=>$("settings-modal").classList.add("hidden"));
$("settings-modal").addEventListener("click",e=>{if(e.target===$("settings-modal"))$("settings-modal").classList.add("hidden");});
for(const [id,key] of [["premoves-toggle","premoves"],["sounds-toggle","sounds"],["animations-toggle","animations"],["coordinates-toggle","coordinates"]]){
  $(id).addEventListener("change",()=>{settings[key]=$(id).checked;saveSettings();applySettingsToUI();});
}
$("difficulty").addEventListener("change",()=>{const opponent=activeOpponent();$("opponent-name").textContent=opponent.name;$("opponent-detail").textContent="≈ "+opponent.elo+" ELO · "+opponent.style;});

/* Private friend rooms */
function roomCode(){return Math.random().toString(36).slice(2,8).toUpperCase().padEnd(6,"A");}
function onlineStatus(title,message){$("online-status-title").textContent=title;$("online-status-text").textContent=message;}
function destroyPeer(){
  try{if(online.conn)online.conn.close();}catch{}
  try{if(online.peer)online.peer.destroy();}catch{}
  online={peer:null,conn:null,color:null,code:"",host:false,connected:false};
}
function prepareOnline(){
  clearTimeout(aiTimer);aiBusy=false;chess=new Chess();selected=null;premove=null;mode="online";resultText="";timeResult="";finished=false;
  clockBase=0;stopClock();clocks={w:0,b:0};render();
}
function setupConnection(conn,host){
  online.conn=conn;online.host=host;
  conn.on("open",()=>{
    online.connected=true;mode="online";selected=null;
    if(host){online.color="w";chess=new Chess();conn.send({type:"init",fen:chess.fen()});onlineStatus("Friend connected","You are White. Make the first move.");}
    else onlineStatus("Connected","Waiting for the host to send the starting position…");
    $("leave-room").classList.remove("hidden");setView("play");render();
  });
  conn.on("data",data=>{
    if(!data)return;
    if(data.type==="init"&&!host){
      online.color="b";mode="online";chess=new Chess(data.fen);resultText="";timeResult="";
      onlineStatus("Game connected","You are Black. White moves first.");$("leave-room").classList.remove("hidden");setView("play");render();
    }
    if(data.type==="move"){
      try{chess.move(data.move);selected=null;afterMove(lastMoveData(chess));if(premove)executePremove();}
      catch{onlineStatus("Sync issue","Could not apply the received move. Rejoin the room.");}
    }
    if(data.type==="resign"){resultText="Your friend resigned — you win.";render();}
    if(data.type==="leave"){resultText="Your opponent left the room.";onlineStatus("Friend left","The other player disconnected.");render();}
  });
  conn.on("close",()=>{online.connected=false;resultText="Opponent disconnected.";onlineStatus("Connection closed","Your opponent left the room.");render();});
  conn.on("error",error=>onlineStatus("Connection error",error?.message||"Could not connect to this room."));
}
function lastMoveData(game){const h=game.history({verbose:true});return h.length?h[h.length-1]:{flags:""};}
$("create-room").addEventListener("click",()=>{
  if(!window.Peer){toast("PeerJS failed to load. Check your internet connection.");return;}
  destroyPeer();prepareOnline();online.code=roomCode();online.host=true;onlineStatus("Creating room…","Connecting to the peer network.");
  const peer=new window.Peer("chesslearn-"+online.code.toLowerCase(),{debug:0});online.peer=peer;
  peer.on("open",()=>{$("room-code").textContent=online.code;$("room-display").classList.remove("hidden");onlineStatus("Room is ready","Share the code. You will play White when your friend joins.");});
  peer.on("connection",conn=>setupConnection(conn,true));
  peer.on("error",error=>{onlineStatus("Could not create room",error?.message||"Try creating another room.");toast("Room connection failed");});
});
$("join-room").addEventListener("click",()=>{
  if(!window.Peer){toast("PeerJS failed to load. Check your internet connection.");return;}
  const code=$("join-code").value.trim().toUpperCase();if(!/^[A-Z0-9]{6}$/.test(code)){toast("Enter the six-character room code.");return;}
  destroyPeer();prepareOnline();onlineStatus("Joining room…","Looking for room "+code+".");
  const peer=new window.Peer(undefined,{debug:0});online.peer=peer;
  peer.on("open",()=>setupConnection(peer.connect("chesslearn-"+code.toLowerCase(),{reliable:true}),false));
  peer.on("error",error=>{onlineStatus("Could not join room",error?.message||"Check the code and try again.");toast("Could not join that room");});
});
$("copy-room-code").addEventListener("click",()=>copyText(online.code));
function leaveRoom(show=true){
  try{if(online.conn&&online.conn.open)online.conn.send({type:"leave"});}catch{}
  destroyPeer();$("room-display").classList.add("hidden");$("leave-room").classList.add("hidden");
  mode=chosenMode;resetGame();if(show)onlineStatus("Left the room","Create a new room or join a friend's room code.");render();
}
$("leave-room").addEventListener("click",()=>leaveRoom(true));

/* Supabase Auth: configuration stays in a separate, public anon-key-only file. */
const authConfigured=SUPABASE_URL.startsWith("https://")&&SUPABASE_ANON_KEY.length>20&&!SUPABASE_URL.includes("YOUR_")&&!SUPABASE_ANON_KEY.includes("YOUR_");
if(authConfigured){try{supabase=createClient(SUPABASE_URL,SUPABASE_ANON_KEY);}catch(error){console.error("Supabase init failed",error);}}
function setAuthMessage(message,isError=false){$("auth-message").textContent=message;$("auth-message").classList.toggle("error",isError);}
function setAuthTab(signup){
  $("auth-tab-login").classList.toggle("active",!signup);$("auth-tab-signup").classList.toggle("active",signup);
  $("username-field").classList.toggle("hidden",!signup);$("auth-title").textContent=signup?"Create your account":"Welcome back";
  $("auth-submit").innerHTML=signup?'Create account <span>→</span>':'Sign in <span>→</span>';
  $("auth-password").autocomplete=signup?"new-password":"current-password";
}
async function loadProfile(user){
  authUser=user;
  let username=user.user_metadata?.username||user.email?.split("@")[0]||"Player";
  if(supabase){
    const {data}=await supabase.from("profiles").select("username,avatar_url,rapid_elo").eq("id",user.id).maybeSingle();
    if(data?.username)username=data.username;
  }
  $("account-label").textContent=username;$("account-avatar").textContent=username.slice(0,1).toUpperCase();
  $("auth-signout").classList.remove("hidden");$("auth-message").textContent="Signed in as "+(user.email||username)+".";
  render();
}
async function refreshAuth(){
  if(!supabase){setAuthMessage("Accounts are ready to connect, but this site still needs its Supabase project URL and public anon key.");return;}
  const {data}=await supabase.auth.getSession();
  if(data.session)await loadProfile(data.session.user);
  supabase.auth.onAuthStateChange((_event,session)=>{if(session)loadProfile(session.user);else{authUser=null;$("account-label").textContent="Sign in";$("account-avatar").textContent="G";$("auth-signout").classList.add("hidden");render();}});
}
$("account-open").addEventListener("click",()=>{
  $("auth-modal").classList.remove("hidden");
  if(authUser){setAuthMessage("Signed in as "+(authUser.email||"your account")+".");$("auth-signout").classList.remove("hidden");}
  else setAuthMessage(authConfigured?"Sign in with email or continue with Google.":"Add your Supabase configuration to activate real accounts.");
});
$("auth-close").addEventListener("click",()=>$("auth-modal").classList.add("hidden"));
$("auth-modal").addEventListener("click",e=>{if(e.target===$("auth-modal"))$("auth-modal").classList.add("hidden");});
$("auth-tab-login").addEventListener("click",()=>setAuthTab(false));
$("auth-tab-signup").addEventListener("click",()=>setAuthTab(true));
$("auth-form").addEventListener("submit",async event=>{
  event.preventDefault();
  if(!supabase){setAuthMessage("Account sign-up is not active yet. Configure Supabase first; see supabase-schema.sql and README.",true);return;}
  const identity=$("auth-identity").value.trim(),password=$("auth-password").value,signup=$("auth-tab-signup").classList.contains("active");
  const username=$("auth-username").value.trim();
  if(!identity.includes("@")){setAuthMessage("Use your email address to sign in. Your username is shown on your profile.",true);return;}
  if(signup&&!/^[a-zA-Z0-9_]{3,20}$/.test(username)){setAuthMessage("Username must be 3–20 letters, numbers or underscores.",true);return;}
  $("auth-submit").disabled=true;
  try{
    const response=signup
      ? await supabase.auth.signUp({email:identity,password,options:{data:{username}}})
      : await supabase.auth.signInWithPassword({email:identity,password});
    if(response.error)throw response.error;
    if(signup&&!response.data.session)setAuthMessage("Account created. Check your email to confirm it, then sign in.");
    else if(response.data.user){await loadProfile(response.data.user);setAuthMessage("You're signed in.");}
  }catch(error){setAuthMessage(error.message||"Authentication failed.",true);}
  finally{$("auth-submit").disabled=false;}
});
$("google-signin").addEventListener("click",async()=>{
  if(!supabase){setAuthMessage("Google sign-in needs Supabase configured and the Google provider enabled. See README.",true);return;}
  try{const {error}=await supabase.auth.signInWithOAuth({provider:"google",options:{redirectTo:window.location.href}});if(error)throw error;}
  catch(error){setAuthMessage(error.message||"Google sign-in failed.",true);}
});
$("auth-signout").addEventListener("click",async()=>{
  if(supabase){const {error}=await supabase.auth.signOut();if(error){setAuthMessage(error.message,true);return;}}
  authUser=null;$("account-label").textContent="Sign in";$("account-avatar").textContent="G";$("auth-signout").classList.add("hidden");setAuthMessage("Signed out.");render();
});
$("game-over-overlay").addEventListener("click",event=>{if(event.target===$("game-over-overlay"))$("game-over-overlay").classList.add("hidden");});
function startGame(){
  if(mode==="online")leaveRoom(false);
  mode=chosenMode;resetGame();$("game-over-overlay").classList.add("hidden");$("game-over-overlay").dataset.shown="";
  setView("play");render();
}
$("mode-ai").addEventListener("click",()=>{chosenMode="ai";$("mode-ai").classList.add("active");$("mode-local").classList.remove("active");$("difficulty-row").classList.remove("hidden");});
$("mode-local").addEventListener("click",()=>{chosenMode="local";$("mode-local").classList.add("active");$("mode-ai").classList.remove("active");$("difficulty-row").classList.add("hidden");});
$("new-game").addEventListener("click",startGame);$("start-game").addEventListener("click",startGame);
$("time-control").addEventListener("change",resetClock);
$("flip-board").addEventListener("click",()=>{orientation=orientation==="w"?"b":"w";render();});
$("undo-move").addEventListener("click",()=>{
  clearTimeout(aiTimer);aiBusy=false;stopClock();
  if(mode==="ai"&&chess.history().length>=2){chess.undo();chess.undo();}else chess.undo();
  selected=null;premove=null;resultText="";timeResult="";finished=false;$("game-over-overlay").classList.add("hidden");$("game-over-overlay").dataset.shown="";
  clockStarted=chess.history().length>0&&clockBase>0;clockLast=Date.now();if(clockStarted)clockTimer=setInterval(tickClock,250);render();
});
function applySettings(){
  $("premoves-toggle").checked=settings.premoves;$("sounds-toggle").checked=settings.sounds;
  $("animations-toggle").checked=settings.animations;$("coordinates-toggle").checked=settings.coordinates;
  document.body.classList.toggle("no-animations",!settings.animations);
}
function init(){
  syncProgress();resetClock();applySettings();render();renderPuzzle();renderAnalysis();refreshAuth();
}
init();
