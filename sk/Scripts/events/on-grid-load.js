/*
 * 変更履歴
 * 2026/12/23
 * ・一覧の読み込み時に通知先ユーザの所属チェック結果を表示
 * 2026/12/21
 * ・on_grid_loadを追加
 */
$p.events.on_grid_load = function () {
    runClientEvent('on_grid_load', [
        {
            name: 'displayNotificationDepartmentsOnGrid',
            label: '通知先ユーザの所属チェック結果を表示',
            action: displayNotificationDepartmentsOnGrid
        }
    ], {
        logSiteId: SCRIPT_LOG_SITE_ID,
        includeServerLog: true,
        operationName: 'grid-open'
    });
};
