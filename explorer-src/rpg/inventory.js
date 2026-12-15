// ---------------------------------------------------------------- WORLD EXPLORER: 인벤토리(가방)와 장비
// 기록: RPG.data.inv = { items: {아이템 id: 개수}, equip: {칸 id: 아이템 id}, got: {아이템 id: 처음 얻은 날} }
// 장비는 가방 속 한 개를 그 칸에 끼워요(끼운 것도 가방 개수에 그대로 있어요). 효과는 5단계 생존 시스템에서 실제로 켜져요.
const RPGInv = window.RPGInv = (() => {
  const ITEM = Object.fromEntries(RPG_ITEMS.map((i) => [i.id, i]));
  const I = () => (RPG.data ? RPG.data.inv : null);

  const count = (id) => (I() ? I().items[id] || 0 : 0);
  const has = (id) => count(id) > 0;
  const equipped = (slot) => (I() ? I().equip[slot] || null : null);
  const isEquipped = (id) => !!I() && Object.values(I().equip).includes(id);

  // 장비는 한 개만 가지면 충분해요(두 번째부터는 보관하지 않아요). 소모품(stack)은 쌓여요
  function add(id, n = 1, why = '') {
    const inv = I(), it = ITEM[id]; if (!inv || !it || n <= 0) return 0;
    const before = inv.items[id] || 0;
    const after = it.stack ? before + n : Math.max(before, 1);
    if (after === before) return 0;
    inv.items[id] = after;
    const first = !inv.got[id]; if (first) inv.got[id] = RPG.today();
    // 처음 얻은 장비는 그 칸이 비어 있으면 바로 끼워요
    if (it.slot && !inv.equip[it.slot]) inv.equip[it.slot] = id;
    RPG.persist();
    RPG.emit('item', { id, n: after - before, why, first });
    RPG.emit('change');
    return after - before;
  }
  function remove(id, n = 1) {
    const inv = I(); if (!inv || !inv.items[id]) return false;
    inv.items[id] -= n;
    if (inv.items[id] <= 0) { delete inv.items[id]; for (const s of Object.keys(inv.equip)) if (inv.equip[s] === id) delete inv.equip[s]; }
    RPG.persist(); RPG.emit('change'); return true;
  }
  function equip(id) {
    const inv = I(), it = ITEM[id]; if (!inv || !it || !it.slot || !has(id)) return false;
    inv.equip[it.slot] = id; RPG.persist(); RPG.emit('change'); return true;
  }
  function unequip(slot) { const inv = I(); if (!inv || !inv.equip[slot]) return false; delete inv.equip[slot]; RPG.persist(); RPG.emit('change'); return true; }
  // 소모품 쓰기: 효과는 생존 시스템(5단계)이 'rpg:use' 소식을 받아 처리해요. 받아 줄 곳이 없으면 쓰지 않아요
  function use(id) {
    const it = ITEM[id]; if (!it || !it.use || !has(id)) return false;
    const ok = GE.first('rpg:use', it);
    if (!ok) return false;
    remove(id, 1); return true;
  }

  // ---------------------------------------------------------------- 얻는 곳
  RPG.on('created', () => {
    for (const [id, n] of RPG_START_ITEMS) add(id, n, '탐사대 지급품');
    // 캐릭터를 만들기 전에 모은 기후 카드의 보상 장비도 챙겨 줘요
    const cards = RPG.world.save().cards || {};
    for (const k of Object.keys(cards)) if (RPG_CARD_ITEMS[k]) add(RPG_CARD_ITEMS[k], 1, `기후 카드 ${k}`);
  });
  RPG.on('reward', (e) => add(e.id, 1, e.why));

  return { ITEM, count, has, equipped, isEquipped, add, remove, equip, unequip, use, get inv() { return I(); } };
})();
