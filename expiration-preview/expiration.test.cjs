/*
 * 変更履歴
 * 2026/12/21
 * ・関数定義時の副作用と一覧イベントの呼び出し条件を検証
 * 2026/12/18
 * ・日本時間の境界と月末、うるう年の抽出を確認
 */
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const source = require('node:fs').readFileSync(__dirname + '/expiration-candidates.js', 'utf8');

for (const [today, value, unit, expected] of [
    ['2026-01-01', 1, 'day', '2025-12-31'],
    ['2026-12-18', 2, 'week', '2026-12-04'],
    ['2026-02-28', 1, 'month', '2026-01-31'],
    ['2024-02-29', 1, 'month', '2024-01-31'],
    ['2024-03-30', 1, 'month', '2024-02-29'],
    ['2026-03-01', 2, 'month', '2026-01-01'],
    ['2025-02-28', 1, 'year', '2024-02-29'],
    ['2025-02-27', 1, 'year', '2024-02-27']
]) {
    test([today, value, unit].join(' '), () => {
        const lines = [];
        class Clock extends Date {
            constructor(...args) { super(...(args.length ? args : [today + 'T00:00:00+09:00'])); }
        }
        const end = new Date(expected + 'T23:59:59.999+09:00');
        vm.runInNewContext(source.replace('VALUE = 1;', 'VALUE = ' + value + ';')
            .replace("UNIT = 'day'", "UNIT = '" + unit + "'") + "\ngetExpirationCandidates(logger);", {
            Date: Clock,
            context: { Controller: 'items', Action: 'index', HttpMethod: 'GET', Id: 1, SiteId: 1 },
            logger: { info(line) { lines.push(line); } },
            items: { Get: () => [
                { ResultId: 1, ClassB: '090', DateV: end },
                { ResultId: 2, ClassB: '090', DateV: new Date(+end + 1) },
                { ResultId: 3, ClassB: '010', DateV: end },
                { ResultId: 4, ClassB: '090', DateV: new Date('1899-12-30') }
            ] }
        });
        assert.deepEqual(lines, ['削除候補 ID=1 完了日=' + expected, '完了日 ' + expected + ' まで / 削除候補 1件']);
    });
}

const read = name => require('node:fs').readFileSync(__dirname + '/' + name, 'utf8');
const stamp = read('completion-date.js');
const runner = read('when-view-processing.js');

test('読み込みだけでは処理せず、完了日を作成・維持・解除できる', () => {
    const ss = { model: { ClassB: '090' }, context: { Condition: 'BeforeCreate' } };
    vm.runInNewContext(stamp + '\n' + source, ss);
    assert.equal(ss.model.DateV, undefined);
    ss.setCompletionDate({});
    assert.equal(ss.model.DateV.toISOString().slice(11), '15:00:00.000Z');
    ss.context.Condition = 'BeforeUpdate';
    ss.saved = { ClassB: '090', DateV: new Date('2020-01-01') };
    ss.setCompletionDate({});
    assert.equal(ss.model.DateV, ss.saved.DateV);
    ss.model.ClassB = '010';
    ss.setCompletionDate({});
    assert.equal(ss.model.DateV, null);
    ss.saved.ClassB = '010';
    ss.model.ClassB = '090';
    ss.setCompletionDate({});
    assert.ok(ss.model.DateV);
});

test('一覧GETだけで1回起動し、0件でもSSでログを保存する', () => {
    const calls = [];
    const lines = [];
    const ss = {
        SCRIPT_LOG_SITE_ID: 2,
        context: { Controller: 'items', Action: 'index', HttpMethod: 'GET', Id: 1, SiteId: 1 },
        items: { Get: () => [] },
        runEvent(ctx, event, steps, options) {
            calls.push([event, options.logSiteId, options.deferToClient]);
            steps[0].action({ info(line) { lines.push(line); } });
        }
    };
    vm.runInNewContext(source + '\n' + runner, ss);
    const initial = ss.context;
    for (const change of [{ Ajax: true }, { Action: 'edit' }, { Action: 'new' },
        { HttpMethod: 'POST' }, { Id: 3 }, { Controller: 'users' }]) {
        ss.context = { ...initial, ...change };
        ss.onWhenViewProcessing();
    }
    assert.deepEqual(calls, [['when-view-processing', 2, false]]);
    assert.equal(lines.length, 1);
    assert.match(lines[0], /削除候補 0件/);
});
