/*
 * 変更履歴
 * 2026/12/24
 * ・他支社の不一致や照合失敗がログだけに残ることを検証
 * ・全支社表示の個別許可、組織単位の許可、未設定時の範囲を検証
 * 2026/12/23
 * ・ユーザの所属取得不可と不一致を区別して検証
 * ・支社別の表示範囲と通知設定の取得上限を検証
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = ['../config/constants.js', '../notification/realtime-notification.js', 'group-validation.js']
    .map(file => fs.readFileSync(path.join(__dirname, file), 'utf8')).join('\n');
const departments = {
    1: { DeptName: '東_甲_営業' },
    2: { DeptName: '東_甲_設備' },
    3: { DeptName: '東_乙_設備' },
    4: { DeptName: '本部', DeptCode: 'ALL' }
};
const settings = [
    { ResultId: 81, ClassE: '2', ClassZ: '[11,12]' },
    { ResultId: 82, ClassE: '3', ClassZ: '[13]' },
    { ResultId: 83, DescriptionA: 'example@example.invalid' }
];
function run(rows = settings, context = {}, deptCodes = [], userIds = []) {
    const logs = [], calls = [];
    let result;
    const configured = source
        .replace('GROUP_CHECK_ALL_DEPT_CODES = []', 'GROUP_CHECK_ALL_DEPT_CODES = ' + JSON.stringify(deptCodes))
        .replace('GROUP_CHECK_ALL_USER_IDS = []', 'GROUP_CHECK_ALL_USER_IDS = ' + JSON.stringify(userIds));
    vm.runInNewContext(configured + '\ncheckNotificationDepartmentsOnGrid(logger)', {
        context: { Controller: 'items', Action: 'index', HttpMethod: 'GET', SiteId: 5, Id: 5, DeptId: 1, ...context },
        getSiteIdMap: () => ({ notifyRecipients: 42 }),
        depts: { Get: id => departments[id] },
        users: { Get(id) {
            calls.push(id);
            if (id === 999) return null;
            return { DeptId: 1, Name: 'test-user-' + id };
        } },
        items: { Get(site, query) {
            assert.equal(site, 42);
            const { Offset, PageSize } = JSON.parse(query);
            return rows.slice(Offset, Offset + Math.min(20, PageSize));
        } },
        hidden: { Add(key, value) {
            assert.equal(key, 'skDepartmentCheck');
            result = JSON.parse(value);
        } },
        logger: { warn: message => logs.push(message), error: message => logs.push(message) }
    });
    return { result, calls, logs };
}
test('一般の一覧は自支社だけ、ログには全支社の不一致を記録', () => {
    const { result, calls, logs } = run();
    assert.deepEqual(result, { incomplete: false, hasMismatch: true, records: [{ id: 81, name: '東_甲_設備' }] });
    assert.deepEqual(calls, [11, 12, 13]);
    assert.match(logs.join(), /test-user-11/);
    assert.match(logs.join(), /メール通知設定ID=82.*test-user-13/);
});
test('組織コードのいずれかに一致すると他支社も表示する', () => {
    const { result } = run(settings, { DeptId: 4, UserId: 7 }, ['OTHER', 'ALL'], [8]);
    assert.deepEqual(result.records.map(r => r.id), [81, 82]);
});
test('個別許可は同じ支社の別ユーザに波及しない', () => {
    const check = UserId => run(settings, { UserId }, ['OTHER'], [7, 8]).result.records.map(r => r.id);
    assert.deepEqual(check('8'), [81, 82]);
    assert.deepEqual(check(9), [81]);
});
test('支社不明でも個別許可は有効。空のコードや無効なIDでは許可しない', () => {
    assert.deepEqual(run(settings, { DeptId: 9, UserId: 7 }, [], [7]).result.records.map(r => r.id), [81, 82]);
    assert.deepEqual(run(settings, { DeptId: 4 }).result, { incomplete: true, records: [] });
    const { result, logs } = run(settings, { DeptId: 9, UserId: 0 }, [''], [0]);
    assert.deepEqual(result, { incomplete: true, records: [] });
    assert.match(logs.join(), /test-user-13/);
});
test('100件は完了、101件は未完了。ユーザ取得を共有', () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({ ResultId: i+1, ClassE: 1, ClassZ: '[11]' }));
    assert.deepEqual(run(rows.slice(0, 100)).result, { incomplete: false, records: [] });
    const { result, calls } = run(rows);
    assert.equal(result.incomplete, true);
    assert.deepEqual(calls, [11]);
});
test('ユーザ数は100人を超えても照合', () => {
    const ids = Array.from({ length: 105 }, (_, i) => i+1);
    assert.deepEqual(run([{ ResultId: 1, ClassE: 1, ClassZ: JSON.stringify(ids) }]).calls, ids);
});
test('解析失敗は未完了。Ajaxと編集は対象外', () => {
    assert.equal(run([{ ...settings[0], ClassZ: '{' }]).result.incomplete, true);
    assert.equal(run([]).result.incomplete, true);
    assert.equal(run(settings, { Ajax: true }).result, undefined);
    assert.equal(run(settings, { Action: 'edit' }).result, undefined);
});
test('所属取得不可だけなら不一致扱いにせず設定リンクを残す', () => {
    const { result } = run([{ ...settings[0], ClassZ: '[999]' }]);
    assert.deepEqual(result, { incomplete: false, records: [{ id: 81, name: '東_甲_設備' }] });
});
test('他支社だけの不一致と解析エラーは画面の状態を変えない', () => {
    const { result, logs } = run([settings[1], { ResultId: 84, ClassE: 3, ClassZ: '{' }]);
    assert.deepEqual(result, { incomplete: false, records: [] });
    assert.match(logs.join(), /test-user-13/);
    assert.match(logs.join(), /メール通知設定ID=84 照合失敗/);
});
test('他支社の不一致で自支社の取得不可を不一致扱いにしない', () => {
    const { result } = run([{ ...settings[0], ClassZ: '[999]' }, settings[1]]);
    assert.deepEqual(result, { incomplete: false, records: [{ id: 81, name: '東_甲_設備' }] });
});
test('他支社のみの不一致も実際の画面表示前イベントでコンソールと保存要求に渡る', () => {
    const lines = [];
    const saves = [];
    let grid;
    const context = {
        Controller: 'items', Action: 'index', HttpMethod: 'GET', SiteId: 5, Id: 5,
        UserId: 7, DeptId: 1, UserData: {}, Log: line => lines.push(line)
    };
    const logger = fs.readFileSync(path.join(__dirname, '../../../scripts-log/serverScriptLogger.js'), 'utf8');
    const event = fs.readFileSync(path.join(__dirname, '../events/before-display.js'), 'utf8');
    vm.runInNewContext([logger, source.replace('SCRIPT_LOG_SITE_ID = 0', 'SCRIPT_LOG_SITE_ID = 77'), event].join('\n'), {
        context, checkGMUser() {}, storeTenshoDeptIds() {},
        getSiteIdMap: () => ({ notifyRecipients: 42 }),
        depts: { Get: id => departments[id] },
        users: { Get: () => ({ DeptId: 1, Name: 'test-user-13' }) },
        items: {
            Get: (site, query) => JSON.parse(query).Offset ? [] : [settings[1]],
            GetSite: site => saves.push({ site, ...context.UserData.ScriptLogRequest })
        },
        hidden: { Add: (key, value) => { grid = JSON.parse(value); } }
    });
    assert.deepEqual(grid, { incomplete: false, records: [] });
    assert.match(lines.join(), /メール通知設定ID=82.*test-user-13/);
    assert.equal(saves.length, 1);
    assert.equal(saves[0].site, 77);
    assert.match(saves[0].detail, /メール通知設定ID=82.*test-user-13/);
});
