/*
 * 変更履歴
 * 2026/12/23
 * ・共通設定を読み込み、ビュー処理では所属チェックを実行しないことを確認
 * ・一覧イベントの移動と任意の所属チェックの呼び出し順を検証
 * 2026/12/22
 * ・一覧のログ引き渡しとコンソール出力の既定値を検証
 * ・削除フラグの型と実行元サイトの切り替えを検証
 * ・削除上限、再確認、権限、失敗時の表示とビュー分離を検証
 * 2026/12/21
 * ・関数定義時の副作用と一覧イベントの呼び出し条件を検証
 * 2026/12/18
 * ・日本時間の境界と月末、うるう年の抽出を確認
 */
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const config = require('node:fs').readFileSync(__dirname + '/../config/constants.js', 'utf8');
const source = config.replace('SCRIPT_LOG_SITE_ID = 0', 'SCRIPT_LOG_SITE_ID = 2') + '\n' + require('node:fs').readFileSync(__dirname + '/expiration-candidates.js', 'utf8');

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
const runner = read('../events/when-view-processing.js');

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

test('一覧GETだけで1回起動し、0件でもCSへのログ引き渡しとコンソール出力を有効にする', () => {
    const calls = [];
    const lines = [];
    const ss = {
        SCRIPT_LOG_SITE_ID: 2,
        context: { Controller: 'items', Action: 'index', HttpMethod: 'GET', Id: 1, SiteId: 1 },
        items: { Get: () => [] },
        runEvent(ctx, event, steps, options) {
            calls.push([event, options.logSiteId, options.deferToClient, options.enableConsoleLog]);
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
    assert.deepEqual(calls, [['when-view-processing', 2, true, true]]);
    assert.equal(lines.length, 1);
    assert.match(lines[0], /削除候補 0件/);
});

function simulate({ enabled = true, site = 42, permission = () => 15, change = row => row,
    remove = () => true, viewId = 0, ajax = false } = {}) {
    const messages = [];
    const attempts = [];
    const errors = [];
    const rows = Array.from({ length: 8 }, (_, i) => ({
        ResultId: i + 1, SiteId: site, ClassB: '090', DateV: new Date('2020-01-01')
    }));
    let searches = 0;
    let checks = 0;
    const ss = {
        SCRIPT_LOG_SITE_ID: 7, view: { Id: viewId, Filters: {} },
        context: { Controller: 'items', Action: 'index', HttpMethod: 'GET', Ajax: ajax,
            Id: site, SiteId: site, UserId: 11, AddMessage: (...args) => messages.push(args) },
        items: {
            GetSite: () => [{ SiteSettings: { PermissionType: { ToString: () => permission(++checks) } } }],
            Get(id) {
                if (id === site) { searches++; return rows; }
                return [change({ ...rows[id - 1] })];
            },
            Delete(id) { attempts.push(id); return remove(id); }
        },
        runEvent(ctx, event, steps) {
            steps[0].action({ info() {}, error(message) { errors.push(message); } });
        }
    };
    const body = source.replace('DELETE_ENABLED = false', 'DELETE_ENABLED = ' + JSON.stringify(enabled))
        .replace('VIEW_ID = 0', 'VIEW_ID = 3');
    vm.runInNewContext(body + '\n' + runner, ss);
    return { messages, attempts, errors, searches, filters: ss.view.Filters };
}

test('無効値・不正なサイトID・別ビュー・Ajax・権限なしでは削除しない', () => {
    for (const options of [{ enabled: false }, { enabled: "true" }, { enabled: 1 }, { site: 0 }, { viewId: 4 }, { ajax: true }, { permission: () => 1 }]) {
        const result = simulate(options);
        assert.deepEqual(result.attempts, []);
        assert.deepEqual(result.messages, []);
    }
    assert.equal(simulate({ permission: () => 1 }).searches, 0);
});

test('候補ビューはリロードでもAjaxでも絞り込みのみ', () => {
    for (const ajax of [true, false]) {
        const result = simulate({ viewId: 3, ajax });
        assert.equal(result.filters.ClassB, '["090"]');
        assert.match(result.filters.DateV, /23:59:59.999/);
        assert.equal(result.searches, 0);
        assert.deepEqual(result.attempts, []);
    }
});

test('有効時は実行元サイトを使い、無効時も抽出する', () => {
    assert.equal(simulate({ enabled: false }).searches, 1);
    assert.deepEqual(simulate({ site: 99 }).attempts, [1, 2, 3, 4, 5]);
    assert.deepEqual(simulate({ site: 99, change: row => ({ ...row, SiteId: 42 }) }).attempts, []);
});

test('1回5件までで成功メッセージは1回', () => {
    const result = simulate();
    assert.deepEqual(result.attempts, [1, 2, 3, 4, 5]);
    assert.deepEqual(result.messages, [['期限切れの完了レコードを5件削除しました。', 'alert-success']]);
});

test('再取得時のステータス・日付・所属サイト・ロック・消失を確認', () => {
    const result = simulate({ change: row => [
        { ...row, ClassB: '010' }, { ...row, DateV: new Date('2021-01-01') },
        { ...row, SiteId: 43 }, { ...row, Locked: true }, undefined
    ][row.ResultId - 1] });
    assert.deepEqual(result.attempts, []);
    assert.deepEqual(result.messages, []);
});

test('処理途中の権限喪失・拒否・例外で中断し成功分だけを報告', () => {
    for (const options of [{ permission: n => n < 3 ? 15 : 1 },
        { remove: id => id === 1 }, { remove(id) { if (id === 2) throw Error('stop'); return true; } }]) {
        const result = simulate(options);
        assert.deepEqual(result.attempts, options.permission ? [1] : [1, 2]);
        assert.equal(result.errors.length, 1);
        assert.equal(result.messages[0][1], 'alert-error');
        assert.match(result.messages[0][0], /1件削除しました。.*中断/);
    }
});

test('ビュー処理時には所属チェックが読み込まれていても期限処理のみ実行', () => {
    for (const enabled of [false, true]) {
        const calls = [];
        const ss = {
            context: { Controller: 'items', Action: 'index', HttpMethod: 'GET', SiteId: 1, Id: 1 },
            SCRIPT_LOG_SITE_ID: 2, EXPIRATION_PREVIEW_VIEW_ID: 0, DELETE_ENABLED: false,
            getExpirationCandidates() { calls.push('expiration'); },
            runEvent(ctx, event, steps) { for (const step of steps) step.action(); }
        };
        if (enabled) ss.checkNotificationDepartmentsOnGrid = () => calls.push('validation');
        vm.runInNewContext(runner, ss);
        assert.deepEqual(calls, ['expiration']);
    }
});
