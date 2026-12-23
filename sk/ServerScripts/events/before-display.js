/*
 * 変更履歴
 * 2026/12/23
 * ・一覧表示時に通知先ユーザの所属チェックを追加
 * 2026/11/26
 * ・storeTenshoDeptIdsを追加
 * 2026/09/04
 * ・スクリプトログのサイトIDを指定
 */
function onBeforeDisplay() {
    const steps = [
        {
            name: 'checkGMUser',
            label: 'ログインユーザが店所コードに紐づくGMユーザかチェック',
            action: checkGMUser
        },
        {
            name: 'storeTenshoDeptIds',
            label: 'ログインユーザが店所コードに紐づく組織ユーザかチェック',
            action: storeTenshoDeptIds
        }
    ];

    if (context.Action === 'index') {
        steps.push({
            name: 'checkNotificationDepartmentsOnGrid',
            label: '通知先ユーザの所属チェック',
            action: checkNotificationDepartmentsOnGrid
        });
    }

    runEvent(context, 'before-display', steps, {
        logSiteId: SCRIPT_LOG_SITE_ID,
        deferToClient: true
    });
}

onBeforeDisplay();
