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
    await loadCustoms();
  }
  let stagedGuests=[];
  function avatarTile(person,sub,onRemove) {
    const tile=node("div",null,"customs-tile");
    const av=node("span",(person.nick||"?").trim().charAt(0).toUpperCase()||"?","customs-avatar");
    if (person.avatar_url) {
      const img=document.createElement("img");
      img.src=person.avatar_url; img.alt=""; img.loading="lazy";
      img.onerror=()=>img.remove();
      av.prepend(img);
    }
    tile.append(av,node("b",person.nick),node("small",sub));
    if (onRemove) {
      const x=button("×",onRemove,"customs-remove");
      x.setAttribute("aria-label","Remover "+person.nick);
      tile.append(x);
    }
    return tile;
  }
  function openPanel(d) {
    const mine=d.queue.find(p=>p.id===d.me);
    const total=d.queue.length+stagedGuests.length;
    const box=panel("Lista · "+d.queue.length+"/10");
    const grid=node("div",null,"customs-grid");
    for (const p of d.queue)
      grid.append(avatarTile(p,p.rank,d.staff?()=>play("leave",{user_id:p.id}):null));
    stagedGuests.forEach((g,i)=>grid.append(avatarTile(g,g.rank+" · convidado",
      d.staff?()=>{ stagedGuests.splice(i,1); return loadCustoms(); }:null)));
    if (!d.queue.length && !stagedGuests.length) grid.append(node("p","Lista aberta. Seja o primeiro a entrar."));
    const meter=node("progress");
    meter.max=10; meter.value=total;
    meter.setAttribute("aria-label",total+" de 10");
    box.append(group("",node("strong",total+"/10"),meter),grid);
    if (!d.me) {
      const entrar=node("a","Entrar para jogar");
      entrar.href="entrar.html";
      box.append(entrar);
    } else if (mine) {
      box.append(group("arena-actions",
        node("small",mine.rank+" · "+mine.main+" / "+mine.alt),
        button("Sair da lista",()=>play("leave"))));
    } else if (d.queue.length>=10) {
      box.append(node("p","Lista cheia (10/10)."));
    } else {
      const me=window.SocietyApi.me();
      if (me?.rank && me?.lane && me?.alt_lane) {
        box.append(group("arena-actions",
          node("small",me.rank+" · "+me.lane+" / "+me.alt_lane),
          button("Entrar na lista",()=>play("join"),"arena-gold")));
      } else {
        const form=node("form");
        form.append(field("rank","Elo",d.ranks,me?.rank),field("main","Rota principal",d.lanes,me?.lane),
          field("alt","Rota secundária",d.lanes,me?.alt_lane),node("button","Entrar na lista","arena-gold"));
        form.onsubmit=async e=>{
          e.preventDefault();
          const data=Object.fromEntries(new FormData(form));
          if (data.main===data.alt) return window.Society.toast("Escolha duas rotas diferentes.");
          try { await play("join",data); } catch(err) { window.Society.toast(err.message); }
        };
        box.append(node("p","Complete seu elo e suas rotas uma vez."),form);
      }
    }
    if (d.staff) {
      if (d.queue.length<10) {
        const form=node("form",null,"customs-guest-form");
        const nome=node("label","Convidado");
        const input=node("input");
        input.name="name"; input.maxLength=30; input.required=true;
        input.placeholder="Nome de quem vai jogar";
        nome.append(input);
        form.append(nome,field("rank","Elo do convidado",d.ranks),node("button","Adicionar convidado"));
        form.onsubmit=e=>{
          e.preventDefault();
          const data=Object.fromEntries(new FormData(form));
          if (!data.name.trim() || !data.rank) return window.Society.toast("Informe nome e elo do convidado.");
          stagedGuests.push({nick:data.name.trim(),rank:data.rank});
          return loadCustoms();
        };
        box.append(form);
      }
      const draftBtn=button("Montar times",async()=>{
        const guests=stagedGuests.map(g=>({name:g.nick,rank:g.rank}));
        stagedGuests=[];
        await play("draft",{guests});
      },"arena-gold");
      draftBtn.disabled=total!==10;
      box.append(group("arena-actions",draftBtn,button("Fechar lista",()=>play("close"))));
    }
    return box;
  }

  function match(m,staff) {
    const result=m.result;
    const title=result?"Vitória da equipe "+result.winner+" · MVP "+m.roster.find(p=>p.id===result.mvp).nick:"Partida em andamento";
    const box=panel(title,node("p",date(m.created)+" · "+({playing:"Draft concluído",reported:"Em revisão",validated:"Resultado validado"})[m.state]));
    box.append(group("arena-grid",...["A","B"].map(team=>{
      const side=group("arena-team",node("h4","Equipe "+team));
      m.roster.forEach((p,i)=>{
        if (p.team!==team) return;
        const tags=[p.captain?"Capitão":"",p.guest?"Convidado":"",p.band,result?.left.includes(p.id)?"Abandono":""].filter(Boolean);
        const lane=p.lane+(![p.main,p.alt].includes(p.lane)?" · ajuste":"");
        side.append(group("arena-row",group("",node("b",(i+1)+". "+p.nick),node("small",tags.join(" · "))),node("strong",lane)));
      });
      return side;
    })));
    const id=m.id;
    if (m.canReport) {
      const form=node("form");
      form.append(field("winner","Equipe vencedora",["A","B"]),field("mvp","MVP",m.roster.map(p=>[p.id,p.nick+(p.guest?" (convidado)":"")])));
      const left=node("details");
      left.append(node("summary","Quem abandonou a partida?"));
      for (const p of m.roster) {
        const label=node("label",p.nick+(p.guest?" (convidado)":""));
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
  function customsPanel(d) {
    const parts=[heading("Personalizadas","Entrou na lista, joga.",button("Ver ranking",()=>go("ranking")))];
    if (d.match) parts.push(match(d.match,d.staff));
    else if (!d.open) {
      const box=panel("Personalizadas");
      box.append(node("p","Nenhuma personalizada aberta agora."));
      if (!d.me) {
        const entrar=node("a","Entrar para jogar");
        entrar.href="entrar.html";
        box.append(entrar);
      }
      if (d.staff) box.append(button("Iniciar personalizada",()=>play("open"),"arena-gold"));
      parts.push(box);
    } else parts.push(openPanel(d));
    const rules=node("details",null,"arena-panel");
    rules.append(node("summary","Como funciona?"),
      node("p","Fecha 10, a moderação monta os times. Capitão registra, moderação valida. Vitória +25 · MVP +10."));
    parts.push(rules);
    const history=group("arena-list",node("h3","Histórico"));
    if (!d.history.length) history.append(node("p","As partidas aparecem aqui depois da validação."));
    d.history.forEach(m=>history.append(match(m,false)));
    if (page>1) history.append(button("Mais recentes",()=>{page--;return loadCustoms();}));
    if (d.more) history.append(button("Mais antigas",()=>{page++;return loadCustoms();}));
    parts.push(history);
    return parts;
  }
  function ranking(d) {
    const controls=group("arena-actions");
    for (const [key,label] of [["rating","Faixa"],["wins","Vitórias"],["mvps","MVPs"]]) {
      const action=button(label,()=>{sort=key;return loadRanking();},sort===key?"arena-gold":"");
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
    return [heading("Ranking da comunidade","Só contam partidas oficiais validadas.",button("Jogar 5v5",()=>go("tournaments"))),list];
  }
  async function loadCustoms() {
    const root=$("customsPanel");
    if (!root) return;
    const current=++version;
    try {
      const d=await api("/api/customs?sort="+sort+"&page="+page);
      if (current===version) $("customsPanel")?.replaceChildren(...customsPanel(d));
    } catch(err) { root.replaceChildren(node("p",err.message),button("Tentar novamente",()=>loadCustoms())); }
  }
  async function loadRanking() {
    const root=$("rankingPage");
    const current=++version;
    try {
      const d=await api("/api/customs?sort="+sort+"&page="+page);
      if (current===version) root.replaceChildren(...ranking(d));
    } catch(err) { root.replaceChildren(node("p",err.message),button("Tentar novamente",()=>loadRanking())); }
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
        node("p","Vitórias 100 · derrotas 0 · MVPs 40 · builds 45 · quiz 10 · prêmios de torneio 1.000 · concessões da equipe 1.000."));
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
      if (detail==="tournaments") loadCustoms();
      if (detail==="ranking") { page=1; loadRanking(); }
      if (detail==="profile") wallet();
    });
    const current=document.querySelector(".tab.on")?.id.slice(4);
    if (current==="tournaments") loadCustoms();
    if (current==="ranking") loadRanking();
  }
  return {init};
})();