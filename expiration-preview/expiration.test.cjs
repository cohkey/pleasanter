/*
 * 変更履歴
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
            .replace("UNIT = 'day'", "UNIT = '" + unit + "'"), {
            Date: Clock,
            context: { Controller: 'items', Action: 'index', HttpMethod: 'GET', Id: 1, SiteId: 1 },
            ScriptLogger: class { info(line) { lines.push(line); } save() {} },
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
