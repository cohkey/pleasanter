/*
 * 変更履歴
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
function run(rows = settings, context = {}, code = 'ALL') {
    const logs = [], calls = [];
    let result;
    vm.runInNewContext(source.replace("NSC_DEPT_CODE = ''", 'NSC_DEPT_CODE = ' + JSON.stringify(code)) + '\ncheckNotificationDepartmentsOnGrid(logger)', {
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
test('一般は自支社のみ。個人名はログだけで設定単位に表示', () => {
    const { result, calls, logs } = run();
    assert.deepEqual(result, { incomplete: false, hasMismatch: true, records: [{ id: 81, name: '東_甲_設備' }] });
    assert.deepEqual(calls, [11, 12]);
    assert.match(logs.join(), /test-user-11/);
    assert.doesNotMatch(logs.join(), /test-user-13/);
});
test('NSCだけが全支社を確認。判定不能なら組織を返さない', () => {
    assert.deepEqual(run(settings, { DeptId: 4 }).result.records.map(r => r.id), [81, 82]);
    assert.deepEqual(run(settings, { DeptId: 4 }, '').result, { incomplete: true, records: [] });
    assert.deepEqual(run(settings, { DeptId: 9 }).calls, []);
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
