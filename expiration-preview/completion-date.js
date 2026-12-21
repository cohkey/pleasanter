/*
 * 変更履歴
 * 2026/12/18
 * ・作成前と更新前に完了ステータスへの移行日を記録
 */
(function setCompletionDate() {
    const status = 'ClassB';
    const completedOn = 'DateV';
    const completed = '090';

    if (model[status] !== completed) {
        model[completedOn] = null;
    } else if (context.Condition === 'BeforeUpdate' && saved[status] === completed) {
        model[completedOn] = saved[completedOn];
    } else {
        const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
        model[completedOn] = new Date(today + 'T00:00:00+09:00');
    }
})();
