// Personalizadas, ranking e extrato. Conteúdo dos jogadores sempre como texto.
window.SocietyArena = (() => {
  const $ = id => document.getElementById(id);
  const api = (...args) => window.SocietyApi.api(...args);
  const date = n => new Date(n*1000).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});
  const names = {custom_win:"Vitória 5v5",custom_loss:"Partida completa",custom_mvp:"MVP",
    build_approved:"Build aprovada",quiz:"Quiz perfeito",entry:"Inscrição de torneio",
    tournament:"Prêmio de torneio",shop_buy:"Compra na loja",admin_adjust:"Ajuste da equipe",clawback:"Estorno"};
  let page=1, sort="rating", version=0;

  function node(tag,content,cls) {
    const n=document.createElement(tag);
    if (cls) n.className=cls;
    if (content!=null) n.textContent=content;
    return n;
  }
  function group(cls,...children) {
    const n=node("div",null,cls);
    n.append(...children);
    return n;
  }
  function button(text,handler,cls="") {
    const b=node("button",text,cls);
    b.type="button";
    b.onclick=async()=>{
      b.disabled=true;
      try { await handler(); }
      catch(err) { window.Society.toast(err.message); }
      finally { b.disabled=false; }
    };
    return b;
  }
  function field(name,caption,choices,initial) {
    const label=node("label",caption);
    const s=node("select");
    s.name=name;
    s.required=true;
    s.append(new Option("Escolha…",""));
    for (const option of choices) {
      s.append(Array.isArray(option)?new Option(option[1],option[0]):new Option(option,option));
    }
    s.value=initial||"";
    label.append(s);
    return label;
  }
  function heading(title,subtitle,action) {
    return group("arena-head",group("",node("p","SOCIETY  /  COMPETITIVO","arena-kicker"),
      node("h2",title),node("p",subtitle)),action);
  }
  const go = tab => { window.Society.tab(tab); window.scrollTo(0,0); };
  function panel(title,...children) {
    return group("arena-panel",node("h3",title),...children);
  }
  async function play(action,data={}) {
    await api("/api/customs",{method:"POST",body:{action,...data}});
    await load("customs");
  }
  function queue(d) {
    const ready=d.queue.filter(p=>p.checked).length;
    const own=d.queue.find(p=>p.id===d.me);
    const box=panel("Sua inscrição",node("p","Confirme sua presença. Os dez primeiros a fazer check-in entram no próximo draft."));
    if (!d.me) box.append(node("strong","Entre na sua conta para jogar."));
    else if (d.match?.roster.some(p=>p.id===d.me)) box.append(node("strong","Você já está em partida."));
    else if (own) {
      box.append(node("strong",own.rank+" · "+own.main+" / "+own.alt),
        group("arena-actions",own.checked ? node("b","Presença confirmada","positive") :
          button("Fazer check-in",()=>play("check"),"arena-gold"),button("Sair da fila",()=>play("leave"))));
    } else {
      const form=node("form");
      const me=window.SocietyApi.me();
      form.append(field("rank","Elo atual",d.ranks,me?.rank),field("main","Rota principal",d.lanes,me?.lane),
        field("alt","Rota secundária",d.lanes),node("button","Entrar na fila","arena-gold"));
      form.onsubmit=async e=>{
        e.preventDefault();
        const data=Object.fromEntries(new FormData(form));
        if (data.main===data.alt) return window.Society.toast("Escolha duas rotas diferentes.");
        try { await play("join",data); } catch(err) { window.Society.toast(err.message); }
      };
      box.append(form);
    }
    const list=panel("Inscritos · "+d.queue.length,
      group("arena-row",node("b",ready+" / 10 confirmados"),button("Atualizar",()=>load("customs"))));
    const meter=node("progress");
    meter.max=10;
    meter.value=ready;
    meter.setAttribute("aria-label","Check-ins");
    list.append(meter);
    if (!d.queue.length) list.append(node("p","Fila aberta. Seja o primeiro a entrar."));
    for (const p of d.queue) list.append(group("arena-row",
      group("",node("b",p.nick),node("small",[p.rank,p.main+" / "+p.alt,p.band].join(" · "))),
      node("small",p.checked?"Confirmado":"Aguardando",p.checked?"positive":"")));
    if (d.staff && !d.match) {
      const draft=button("Montar times",()=>play("draft"),"arena-gold");
      draft.disabled=ready<10;
      list.append(draft);
    }
    return group("arena-grid",box,list);
  }

  function match(m,staff) {
    const result=m.result;
    const title=result?"Vitória da equipe "+result.winner+" · MVP "+m.roster.find(p=>p.id===result.mvp).nick:"Partida em andamento";
    const box=panel(title,node("p",date(m.created)+" · "+({playing:"Draft concluído",reported:"Em revisão",validated:"Resultado validado"})[m.state]));
    box.append(group("arena-grid",...["A","B"].map(team=>{
      const side=group("arena-team",node("h4","Equipe "+team));
      m.roster.forEach((p,i)=>{
        if (p.team!==team) return;
        const tags=[p.captain?"Capitão":"",p.band,result?.left.includes(p.id)?"Abandono":""].filter(Boolean);
        const lane=p.lane+(![p.main,p.alt].includes(p.lane)?" · ajuste":"");
        side.append(group("arena-row",group("",node("b",(i+1)+". "+p.nick),node("small",tags.join(" · "))),node("strong",lane)));
      });
      return side;
    })));
    const id=m.id;
    if (m.canReport) {
      const form=node("form");
      form.append(field("winner","Equipe vencedora",["A","B"]),field("mvp","MVP",m.roster.map(p=>[p.id,p.nick])));
      const left=node("details");
      left.append(node("summary","Quem abandonou a partida?"));
      for (const p of m.roster) {
        const label=node("label",p.nick);
        const input=node("input");
        input.type="checkbox"; input.name="left"; input.value=p.id;
        label.prepend(input);
        left.append(label);
      }
      form.append(left,node("button","Enviar à moderação","arena-gold"));
      form.onsubmit=async e=>{
        e.preventDefault();
        const data=new FormData(form);
        try { await play("report",{id,winner:data.get("winner"),mvp:data.get("mvp"),left:data.getAll("left")}); }
        catch(err) { window.Society.toast(err.message); }
      };
      box.append(form);
    }
    if (m.canValidate) box.append(group("arena-actions",
      button("Validar resultado",()=>confirm("Confirmar placar, MVP e abandonos? Isso atualiza o ranking e paga as recompensas.") && play("validate",{id,revision:result.revision}),"arena-gold"),
      button("Devolver para correção",()=>play("reject",{id,revision:result.revision}))));
    if (staff && m.state!=="validated") box.append(button("Cancelar partida",()=>confirm("Cancelar sem pontuar?") && play("cancel",{id})));
    return box;
  }
  function customs(d) {
    const history=group("arena-list",node("h3","Histórico de partidas"));
    if (!d.history.length) history.append(node("p","As partidas aparecem aqui depois da validação."));
    d.history.forEach(m=>history.append(match(m,false)));
    if (page>1) history.append(button("Mais recentes",()=>{page--;return load("customs");}));
    if (d.more) history.append(button("Mais antigas",()=>{page++;return load("customs");}));
    const rules=node("details",null,"arena-panel");
    rules.append(node("summary","Como funciona o draft e a pontuação?"),
      node("p","A moderação forma times em serpente por força e rota. Cada equipe recebe um capitão por sorteio. A marca ‘ajuste’ indica uma rota fora das preferências."),
      node("p","Um capitão informa o resultado. Um moderador de fora valida. Vitória aumenta a faixa, derrota ou abandono reduz a pontuação e MVP dá bônus."),
      node("p","Vitória +50 · derrota completa +10 · MVP +20. Abandono não rende moedas. Cada fonte paga até cinco vezes por semana após sete dias de conta."));
    return [heading("Personalizadas 5v5","Inscrição individual · Draft serpente",button("Ver ranking",()=>go("ranking"))),
      ...(d.match?[match(d.match,d.staff)]:[]),queue(d),rules,history];
  }
  function ranking(d) {
    const controls=group("arena-actions");
    for (const [key,label] of [["rating","Faixa"],["wins","Vitórias"],["mvps","MVPs"]]) {
      const action=button(label,()=>{sort=key;return load("ranking");},sort===key?"arena-gold":"");
      action.setAttribute("aria-pressed",sort===key);
      controls.append(action);
    }
    const list=panel("Top 100",controls);
    if (!d.ranking.length) list.append(node("p","A classificação começa com a primeira personalizada validada."));
    else {
      const row=(...values)=>group("arena-standing",...values.map(v=>node("span",v)));
      list.append(row("Jogador","Faixa","Vitórias","MVPs"));
      d.ranking.forEach((p,i)=>list.append(row((i+1)+". "+p.nick,p.band,p.wins,p.mvps)));
    }
    return [heading("Ranking da comunidade","Só contam partidas oficiais validadas.",button("Jogar 5v5",()=>go("customs"))),list];
  }
  async function load(tab) {
    const root=$(tab+"Page");
    const current=++version;
    try {
      const d=await api("/api/customs?sort="+sort+"&page="+page);
      if (current===version) root.replaceChildren(...(tab==="ranking"?ranking(d):customs(d)));
    } catch(err) { root.replaceChildren(node("p",err.message),button("Tentar novamente",()=>load(tab))); }
  }


  let walletVersion=0;
  function ownProfile() {
    return $("tab-profile")?.classList.contains("on") && $("profileRoot")?.dataset.profileMode==="self" && !window.SocietyApi.isGuest();
  }
  async function wallet(n=1) {
    const root=$("coinWallet");
    const current=++walletVersion;
    if (!ownProfile()) { root.hidden=true; root.replaceChildren(); return; }
    root.hidden=false;
    try {
      const [ledger,rewards,mine]=await Promise.all([
        api("/api/coins?page="+n),api("/api/rewards"),api("/api/me/builds")
      ]);
      if (current!==walletVersion || !ownProfile()) return;
      window.Society.balance(ledger.balance);
      const list=panel("Extrato de moedas",node("strong",ledger.balance+" moedas disponíveis","positive"));
      if (!ledger.entries.length) list.append(node("p","Nenhuma movimentação nesta página."));
      for (const e of ledger.entries) {
        const item=rewards.items.find(i=>i.key===e.reason);
        const info=[date(e.created_at),e.actor_nick && "@"+e.actor_nick,e.note!==item?.label && e.note,
          e.reason==="ticket" && e.source_id,["boost","build_approved","custom_win","custom_loss","custom_mvp"].includes(e.reason) && "#"+e.source_id?.slice(0,8)];
        list.append(group("arena-row",group("",node("b",names[e.reason]||item?.label||e.reason),
          node("small",info.filter(Boolean).join(" · "))),node("strong",(e.amount>0?"+":"")+e.amount,e.amount>0?"positive":"")));
      }
      if (n>1) list.append(button("Anterior",()=>wallet(n-1)));
      if (ledger.entries.length===ledger.page_size) list.append(button("Próxima",()=>wallet(n+1)));
      const shop=panel("Usar moedas",node("p","Após 7 dias de conta, ganhe por resultados validados, quiz perfeito e builds aprovadas. Tetos semanais por fonte, de segunda a domingo, no horário de Brasília."),
        node("p","Vitórias 250 · derrotas 50 · MVPs 100 · builds 90 · quiz 25 · prêmios de torneio 1.000 · concessões da equipe 1.000."));
      for (const item of rewards.items) {
        const {key,price,quantity,equipped}=item;
        const owned=quantity>0 && ["frame","banner","title"].includes(key);
        const row=group("arena-row",node("b",item.label+(key==="ticket"?" · "+quantity:"")));
        if (key==="title") {
          const input=$("profileTitleInput");
          input.readOnly=!owned;
          input.placeholder=owned?"Seu título":"Desbloqueie no perfil por 500 moedas";
        }
        if (key==="title" && owned) {
          row.append(node("small","Liberado em Editar perfil"));
          shop.append(row);
          continue;
        }
        const build=key==="boost" && field("build","Minha build",mine.builds.filter(b=>b.status==="approved"&&!b.featured_until)
          .map(b=>[b.id,b.hero+" · "+date(b.created_at)]));
        if (build && build.querySelector("select").options.length===1) {
          row.append(node("small",price+" moedas · Requer uma build aprovada sem destaque ativo."));
          shop.append(row);
          continue;
        }
        if (build) row.append(build);
        const label=owned?(equipped?"Remover":"Equipar"):price+" moedas";
        const buy=button(label,async()=>{
          const body={key,requestId:crypto.randomUUID()};
          if (owned) body.equip=!equipped;
          if (build) {
            body.build=build.querySelector("select").value;
            if (!body.build) return window.Society.toast("Selecione uma build aprovada sem destaque ativo.");
          }
          if (!owned && !confirm(item.label+" por "+price+" moedas?")) return;
          await api("/api/rewards",{method:"POST",body});
          if (key==="frame" || key==="banner") {
            const flag=key==="frame"?"eclipse":"aurora";
            window.ProfileUI.updateCosmetic(flag,!equipped);
            window.SocietyApi.me()["equipped_"+key]=equipped?null:"society-"+key;
          }
          if (key==="boost") window.Society.send({t:"community_build_list",sort:"popular",period:"all"});
          window.Society.toast(owned?"Perfil atualizado.":"Compra registrada no extrato.");
          await wallet();
        });
        row.append(buy);
        shop.append(row);
      }
      root.replaceChildren(list,shop);
    } catch(err) {
      if (current===walletVersion) root.replaceChildren(node("p",err.message),button("Atualizar extrato",()=>wallet()));
    }
  }

  function init() {
    const form=$("quickWr");
    form.onsubmit=e=>{
      e.preventDefault();
      const {games,current,goal}=Object.fromEntries(new FormData(form));
      const wins=Math.ceil(games*(goal-current)/(100-goal)-1e-9);
      $("quickResult").textContent=+current>=+goal?"Você já atingiu a meta.":
        +goal===100?"Com derrotas no histórico, não é possível atingir 100%.":
        "Estimativa de "+wins+(wins===1?" vitória seguida.":" vitórias seguidas.");
    };
    new MutationObserver(()=>wallet()).observe($("profileRoot"),{attributes:true,attributeFilter:["data-profile-mode"]});
    window.addEventListener("society:tab",({detail})=>{
      if (["ranking","customs"].includes(detail)) { page=1; load(detail); }
      if (detail==="profile") wallet();
    });
    const current=document.querySelector(".tab.on")?.id.slice(4);
    if (["ranking","customs"].includes(current)) load(current);
  }
  return {init};
})();