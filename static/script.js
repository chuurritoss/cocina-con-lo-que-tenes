const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const MEALS=[["desayuno","Desayuno","☕"],["media_manana","Media mañana","🍎"],["almuerzo","Almuerzo","🍝"],["merienda","Merienda","🧁"],["cena","Cena","🌙"],["snack","Snack o colación","🥜"],["entrada","Entrada","🥗"],["postre","Postre","🍮"],["bebida","Bebida o batido","🥤"],["cualquiera","Cualquier comida","✨"]];
const CAT={Frutas:"🍎","Verduras y hortalizas":"🥕",Carnes:"🍗",Huevos:"🥚","Lácteos y quesos":"🧀"};
let S=Object.assign({sel:[],custom:[],theme:"light",excl:[]},JSON.parse(localStorage.getItem("cc")||"{}"));
let ALL=[],meal=null,sweet="indistinto",seen=[],user=null,favs=[],step=1,timer=null;
const save=()=>{localStorage.setItem("cc",JSON.stringify(S));if(user)api("/api/pantry","PUT",{items:S.sel})};
async function api(u,m="GET",b){const r=await fetch(u,{method:m,headers:{"Content-Type":"application/json"},body:b?JSON.stringify(b):undefined});return Object.assign(await r.json(),{_ok:r.ok})}
const esc=t=>String(t).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function go(n){step=+n;$$("main>section").forEach((s,i)=>s.hidden=i+1!==step);$("#prog").innerHTML=[1,2,3,4].map(i=>`<i class="${i<=step?"on":""}"></i>`).join("")}
function chip(i,sel){return `<button class="chip ${sel?"sel":""}" data-k="${i.key}">${CAT[i.cat]||"🥣"} ${esc(i.name)}</button>`}
function render(list){
 $("#results").innerHTML=list.length?list.map(i=>chip(i,S.sel.includes(i.key))).join(""):"<span class=note>No encontramos ese ingrediente. Podés agregarlo como propio.</span>";
 const by=k=>ALL.find(i=>i.key===k);
 $("#pantry").innerHTML=(S.sel.map(k=>by(k)).filter(Boolean).map(i=>chip(i,1)).join("")+S.custom.map(n=>`<button class="chip sel" data-c="${esc(n)}">${esc(n)} ✕</button>`).join(""))||"<span class=note>Todavía no elegiste nada.</span>";
 $("#excl").innerHTML=S.sel.map(k=>by(k)).filter(Boolean).map(i=>`<button type="button" class="chip ${S.excl.includes(i.key)?"sel":""}" data-x="${i.key}">${esc(i.name)}</button>`).join("")||"<span class=note>Elegí ingredientes primero.</span>"}
async function search(){const q=$("#q").value;const r=await fetch("/api/ingredients?q="+encodeURIComponent(q));render(await r.json())}
document.addEventListener("click",e=>{const t=e.target.closest("button");if(!t)return;
 if(t.dataset.k){const k=t.dataset.k;S.sel=S.sel.includes(k)?S.sel.filter(x=>x!==k):[...S.sel,k];save();search()}
 if(t.dataset.c){S.custom=S.custom.filter(x=>x!==t.dataset.c);save();search()}
 if(t.dataset.x){const k=t.dataset.x;S.excl=S.excl.includes(k)?S.excl.filter(x=>x!==k):[...S.excl,k];save();render(ALL.filter(i=>true).slice(0,0).concat([]));search()}
 if(t.dataset.go){if(t.dataset.go==="2"&&!S.sel.length)return alert("Seleccioná al menos un ingrediente.");if(t.dataset.go==="3"&&!meal)return alert("Elegí qué comida querés preparar.");go(t.dataset.go)}});
$("#q").oninput=search;
$("#custom").onsubmit=e=>{e.preventDefault();const n=$("#cname").value.trim();if(n&&!S.custom.includes(n)){S.custom.push(n);save();search()}$("#cname").value=""};
$("#meals").innerHTML=MEALS.map(m=>`<button class="card mc" data-m="${m[0]}"><b>${m[2]}</b>${m[1]}</button>`).join("");
$("#meals").onclick=e=>{const b=e.target.closest("[data-m]");if(!b)return;meal=b.dataset.m;$$(".mc").forEach(x=>x.classList.toggle("on",x===b))};
$("#sweet").onclick=e=>{const b=e.target.closest("button");if(!b)return;sweet=b.dataset.v;$$("#sweet button").forEach(x=>x.classList.toggle("on",x===b))};
function payload(extra){const v=id=>$("#"+id).value;return Object.assign({selected:S.sel,meal,sweet,portions:v("portions"),max_time:v("max_time"),max_kcal:v("max_kcal"),difficulty:v("difficulty"),sort:v("sort"),
 diet:$$("[name=diet]:checked").map(x=>x.value),equipment:$$("[name=eq]:checked").map(x=>x.value),healthy:$("#healthy").checked,high_protein:$("#high_protein").checked,low_carb:$("#low_carb").checked,exclude:S.excl,seen:[]},extra)}
async function gen(extra,append){$("#msg").textContent="Buscando recetas…";const r=await api("/api/recipes","POST",payload(extra));go(4);
 if(!r._ok){$("#msg").textContent=r.error;return}$("#msg").textContent=r.message||"";
 if(!append)seen=[];if(r.recipes.length){seen.push(...r.recipes.map(x=>x.id));if(!append)$("#out").innerHTML="";$("#out").insertAdjacentHTML("beforeend",r.recipes.map(card).join(""))}
 else if(append)$("#msg").textContent="No hay más recetas distintas con estos ingredientes."}
$("#gen").onclick=()=>gen({});$("#again").onclick=()=>gen({seen,single:true},true);
let R={};
function card(r){R[r.id]=r;return `<article class="card rec" data-id="${r.id}"><div class="e">${r.emoji}</div><h3>${esc(r.name)}</h3><p>${esc(r.desc)}</p>
<p>${r.tags.map(t=>`<span class=tag>${t}</span>`).join("")}</p><p class=note>Prep ${r.prep} min · Cocción ${r.cook} min · Total ${r.total} min · ${r.portions} porciones · Dificultad ${["","fácil","media","difícil"][r.difficulty]}<br>Equipo: ${r.equipment.join(", ")}</p>
<ul>${r.ingredients.map(i=>`<li>${i.qty} de ${esc(i.name)}</li>`).join("")}</ul>
<p><b>${r.kcal} kcal</b> por porción · P ${r.protein} g · C ${r.carbs} g · G ${r.fat} g · Fibra ${r.fiber} g<br><span class=note>${r.nutrition_note}</span></p>
${r.unused.length?`<p class=note>Sin usar: ${r.unused.map(esc).join(", ")}</p>`:""}
<div class="row"><button data-a="cook">Cocinar</button><button data-a="fav">${favs.includes(r.id)?"★":"☆"} Favorita</button><button data-a="print">Imprimir</button><button data-a="share">Compartir</button></div></article>`}
$("#out").onclick=async e=>{const b=e.target.closest("[data-a]");if(!b)return;const r=R[b.closest("article").dataset.id];
 if(b.dataset.a==="cook")cook(r);
 if(b.dataset.a==="print")window.print();
 if(b.dataset.a==="share"){const t=`${r.name}\n`+r.ingredients.map(i=>`- ${i.qty} de ${i.name}`).join("\n")+"\n"+r.steps.map((s,i)=>`${i+1}. ${s.text}`).join("\n");navigator.share?navigator.share({title:r.name,text:t}).catch(()=>{}):(navigator.clipboard.writeText(t),alert("Receta copiada."))}
 if(b.dataset.a==="fav"){if(!user)return alert("Ingresá para guardar favoritas.");const on=favs.includes(r.id);const x=await api("/api/favorites",on?"DELETE":"POST",{id:r.id});favs=x.ids;b.textContent=(on?"☆":"★")+" Favorita"}};
function beep(){try{const a=new AudioContext(),o=a.createOscillator();o.connect(a.destination);o.start();setTimeout(()=>o.stop(),600)}catch(e){}}
function cook(r){let i=0,done=[];$("#modal").hidden=false;
 const draw=()=>{clearInterval(timer);const s=r.steps[i];$("#cook").innerHTML=`<h3>${esc(r.name)}</h3><p class=note>Paso ${i+1} de ${r.steps.length}</p><div class=step><label><input type=checkbox id=ck ${done[i]?"checked":""} style="width:auto"> ${esc(s.text)}</label></div>
 ${s.min?`<div id=timer>${String(s.min).padStart(2,"0")}:00</div><button id=ts>Iniciar temporizador</button>`:""}<div class=row><button id=pv ${i?"":"disabled"}>Anterior</button><button id=nx>${i<r.steps.length-1?"Siguiente":"Terminar"}</button></div>`;
  $("#ck").onchange=e=>done[i]=e.target.checked;$("#pv").onclick=()=>{i--;draw()};$("#nx").onclick=()=>{if(i<r.steps.length-1){i++;draw()}else $("#modal").hidden=true};
  if(s.min)$("#ts").onclick=()=>{let t=s.min*60;clearInterval(timer);timer=setInterval(()=>{t--;$("#timer").textContent=String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");if(t<=0){clearInterval(timer);beep();$("#timer").textContent="¡Listo!"}},1000)}};draw()}
$("#close").onclick=()=>{clearInterval(timer);$("#modal").hidden=true};
$("#theme").onclick=()=>{S.theme=S.theme==="dark"?"light":"dark";document.documentElement.dataset.theme=S.theme;save()};
$("#auth").onclick=async()=>{if(user){await api("/api/logout","POST");user=null;favs=[];$("#auth").textContent="Ingresar"}else $("#authbox").hidden=false};
$("#acancel").onclick=()=>$("#authbox").hidden=true;
$("#af").onsubmit=async e=>{e.preventDefault();const a=e.submitter.dataset.a;if(!a)return;const r=await api("/api/"+a,"POST",{email:$("#em").value,password:$("#pw").value});
 if(!r._ok){$("#aerr").textContent=r.error;return}user=r.email;$("#auth").textContent="Salir ("+user+")";$("#authbox").hidden=true;if(r.pantry&&r.pantry.length){S.sel=[...new Set([...S.sel,...r.pantry])]}save();favs=(await api("/api/favorites")).ids||[];search()};
$("#fav").onclick=async()=>{if(!user)return alert("Ingresá para ver tus favoritas e historial.");const h=await api("/api/history");alert("Favoritas: "+(favs.join(", ")||"ninguna")+"\n\nÚltimas generadas:\n"+h.items.map(x=>x.name).join("\n"))};
(async()=>{document.documentElement.dataset.theme=S.theme;ALL=await (await fetch("/api/ingredients")).json();const m=await api("/api/me");if(m.email){user=m.email;$("#auth").textContent="Salir ("+user+")";favs=(await api("/api/favorites")).ids||[]}go(1);render(ALL)})();
