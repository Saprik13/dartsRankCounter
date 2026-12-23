// Run: node tests/n01.test.js
const assert = require('assert');
const n01 = require('../js/n01.js');

function places(file){
    const result = n01.computePlaces(require('./fixtures/' + file));
    return { result, byName: Object.fromEntries(result.players.map(p => [p.name, p.place])) };
}

// 22.10.2026: 2 groups of 4, top 3 into the bracket, group winners get a bye.
const oct22 = places('2026-10-22.json');
assert.strictEqual(oct22.result.type, 'se');
assert.strictEqual(oct22.result.groupCount, 2);
assert.deepStrictEqual(oct22.byName, {
    'Форманюк':'winner', 'Чубатий':'finalist', 'Лажневський':'semi', 'Шевчук':'semi',
    'Юля':'quarter', 'Грицюк':'quarter', 'Іра':'group4', 'Богдана':'group4'
});

// 15.10.2026: 6 players, 2 groups of 3 — matches the 15.10 column in the rating sheet.
const oct15 = places('2026-10-15.json');
assert.deepStrictEqual(oct15.byName, {
    'Форманюк':'winner', 'Чубатий':'finalist', 'Лажневський':'semi', 'Шевчук':'semi',
    'Юля':'quarter', 'Грицюк':'quarter'
});

// Same tournament imported into n01 three times: entry_list holds every player three times
// under different tpids, and the playoff was seeded with the copies from an older import.
{
    const data = JSON.parse(JSON.stringify(require('./fixtures/2026-10-22.json')));
    const original = data.entry_list;
    const alias = {};
    original.forEach(e => { alias[e.tpid] = e.tpid + '_b'; });
    data.entry_list = [
        ...original.map(e => ({ tpid:e.tpid + '_a', name:e.name })),
        ...original.map(e => ({ tpid:alias[e.tpid], name:e.name })),
        ...original
    ];
    const swap = id => alias[id] || id;
    data.t_table = data.t_table.map(round => round.map(swap));
    data.t_result = data.t_result.map(r => Object.fromEntries(Object.entries(r).map(([a, opp]) =>
        [swap(a), Object.fromEntries(Object.entries(opp).map(([b, v]) => [swap(b), v]))])));
    const result = n01.computePlaces(data);
    assert.strictEqual(result.players.length, 8, 'one row per player');
    assert.deepStrictEqual(result.warnings, []);
    assert.deepStrictEqual(Object.fromEntries(result.players.map(p => [p.name, p.place])), oct22.byName);
}

// Group ties on wins and leg difference (n01 group of 5, first to 2 legs).
function groupOf(wins, averages){ // wins: [winner, loser, loserLegs]
    const ids = Object.keys(averages);
    const rr = {};
    const set = (x, y, r) => { (rr[x] = rr[x] || {})[y] = { r, a:averages[x] }; };
    wins.forEach(([w, l, legs]) => { set(w, l, 2); set(l, w, legs); });
    return { entry_list: ids.map(id => ({ tpid:id, name:'P' + id })), rr_table:[ids], rr_result:[rr] };
}
const ranks = data => n01.groupStandings(data, 0).map(s => s.id + s.rank).join(' ');
// B/C and D/E are level on wins and legs: head-to-head decides, even against a higher average.
assert.strictEqual(ranks(groupOf(
    [['A','B',0],['A','C',0],['A','D',0],['A','E',0],['B','D',1],['B','E',1],['C','B',1],['C','D',1],['E','C',1],['D','E',1]],
    { A:50, B:45, C:40, D:30, E:35 })), 'A1 C2 B3 D4 E5');
// C, D, E beat each other in a circle with equal legs: the group average decides.
assert.strictEqual(ranks(groupOf(
    [['A','B',0],['A','C',0],['A','D',0],['A','E',0],['B','C',0],['B','D',0],['B','E',0],['C','D',1],['D','E',1],['E','C',1]],
    { A:50, B:45, C:35, D:30, E:40 })), 'A1 B2 E3 C4 D5');

// 3rd-place match: its loser gets 'fourth', its winner keeps 'semi'.
{
    const data = JSON.parse(JSON.stringify(require('./fixtures/2026-10-22.json')));
    data.t3_table = [['2kbd', 'hudi'], ['hudi']];
    const byName = Object.fromEntries(n01.computePlaces(data).players.map(p => [p.name, p.place]));
    const names = Object.fromEntries(data.entry_list.map(e => [e.tpid, e.name]));
    assert.strictEqual(byName[names.hudi], 'semi');
    assert.strictEqual(byName[names['2kbd']], 'fourth');
    // Winner only in t3_result.
    data.t3_table = [['2kbd', 'hudi']];
    data.t3_result = [{ '2kbd':{ hudi:{ r:2 } }, hudi:{ '2kbd':{ r:1 } } }];
    const byResult = Object.fromEntries(n01.computePlaces(data).players.map(p => [p.name, p.place]));
    assert.strictEqual(byResult[names['2kbd']], 'semi');
    assert.strictEqual(byResult[names.hudi], 'fourth');
}

// Last 16 / last 32 losers get their own places instead of a manual pick.
{
    const r32 = Array.from({ length:32 }, (_, i) => 'p' + i);
    const rounds = [r32];
    while(rounds[rounds.length - 1].length > 1) rounds.push(rounds[rounds.length - 1].filter((_, i) => i % 2 === 0));
    const stages = n01.bracketPlaces({ t_table:rounds });
    assert.strictEqual(stages.p1.stage, 'r32');
    assert.strictEqual(stages.p2.stage, 'r16');
    assert.strictEqual(stages.p4.stage, 'quarter');
    assert.strictEqual(stages.p8.stage, 'semi');
    assert.strictEqual(stages.p16.stage, 'finalist');
    assert.strictEqual(stages.p0.stage, 'winner');
}

const sheet = ['Матвійчук Олександр','Форманюк Андрій','Лажнєвський Андрій','Софлюк Юлія','Іра','Корпусов Андрій'];
assert.deepStrictEqual(n01.matchName('Форманюк', sheet, {}), { status:'token', name:'Форманюк Андрій' });
assert.deepStrictEqual(n01.matchName('Лажневський', sheet, {}), { status:'token', name:'Лажнєвський Андрій' }, 'є/е spelling');
assert.deepStrictEqual(n01.matchName('Іра', sheet, {}), { status:'exact', name:'Іра' });
assert.deepStrictEqual(n01.matchName('Чубатий', sheet, {}), { status:'none' });
assert.deepStrictEqual(n01.matchName('Чубатий', sheet, { 'чубатий':'Матвійчук Олександр' }), { status:'alias', name:'Матвійчук Олександр' });
assert.strictEqual(n01.matchName('Андрій', sheet, {}).status, 'ambiguous');
assert.strictEqual(n01.parseTournamentDate({ title:'Lutsk Pub Darts 8.11.2025' }), '2025-11-08');

console.log('n01 tests passed');

// 24.12.2026: n01 sends t3_table / t3_result as objects keyed "0", "1", not arrays.
{
    const dec24 = places('2026-12-24.json');
    assert.strictEqual(dec24.byName['Форманюк'], 'winner');
    assert.strictEqual(dec24.byName['Elvis'], 'finalist');
    assert.strictEqual(dec24.byName['Томчук'], 'semi');
    assert.strictEqual(dec24.byName['Яворський'], 'fourth');
    // Same match, winner only in the object-shaped t3_result.
    const data = JSON.parse(JSON.stringify(require('./fixtures/2026-12-24.json')));
    data.t3_table = { '0':{ '0':'6iVb', '1':'zMH9' } };
    const byName = Object.fromEntries(n01.computePlaces(data).players.map(p => [p.name, p.place]));
    assert.strictEqual(byName['Томчук'], 'semi');
    assert.strictEqual(byName['Яворський'], 'fourth');
}
