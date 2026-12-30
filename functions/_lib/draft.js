export const LANES = ["EXP","Jungle","Mid","Gold","Roam"];
export const RANKS = ["Guerreiro","Elite","Mestre","Grande Mestre","Épico","Lenda","Mítico","Honra Mítica","Glória Mítica","Imortal"];

export function band(rating) {
  if (rating == null) return "Em classificação";
  return rating < 900 ? "Bronze" : rating < 1000 ? "Prata" : rating < 1100 ? "Ouro" :
    rating < 1200 ? "Platina" : "Diamante";
}

// Distribui por força em serpente. Cada dupla consecutiva de escolhas
// pode inverter a ordem se isso melhorar a cobertura das rotas ou o equilíbrio.
// Programação dinâmica: máscaras das dez posições já ocupadas.
export function draft(players) {
  if (players.length !== 10) throw new Error("O draft exige dez jogadores.");
  const pool = [...players].sort((a,b) => b.strength-a.strength);
  const turns = [0,1,1,0,0,1,1,0,0,1];
  let best;
  for (let swaps=0; swaps<32; swaps++) {
    const picks = pool.map((p,i)=>pool[(swaps & (1 << (i>>1))) ? i^1 : i]);
    const gap = picks.reduce((sum,p,i)=>sum+(turns[i] ? -1 : 1)*p.strength,0);
    let states = new Map([[0,{ cost:Math.abs(gap), slots:[] }]]);
    picks.forEach((p,i)=>{
      const next = new Map();
      for (const [mask,state] of states) {
        LANES.forEach((lane,j)=>{
          const bit = 1 << (turns[i]*5+j);
          if (mask & bit) return;
          const cost = state.cost + (lane===p.main ? 0 : lane===p.alt ? 20 : 10000);
          if (next.has(mask|bit) && next.get(mask|bit).cost<=cost) return;
          next.set(mask|bit,{ cost, slots:[...state.slots,lane] });
        });
      }
      states = next;
    });
    const result = states.get(1023);
    if (!best || result.cost < best.cost) best = {...result,picks};
  }
  const captains = [0,1].map(team=>{
    const choices = best.picks.filter((_,i)=>turns[i]===team);
    return choices[Math.floor(Math.random()*5)].id;
  });
  return best.picks.map(({id,nick,main,alt,rank,strength,guest},i)=>({
    id,nick,main,alt,rank,strength,guest:Boolean(guest),lane:best.slots[i],team:turns[i]?"B":"A",captain:captains.includes(id)
  }));
}
