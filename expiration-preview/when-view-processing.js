/*
 * 変更履歴
 * 2026/12/21
 * ・一覧表示の通常GETでのみ削除候補の抽出を実行
 */
function onWhenViewProcessing() {
    if (context.Controller !== 'items' || context.Action !== 'index' ||
        context.HttpMethod !== 'GET' || context.Ajax || Number(context.Id) !== Number(context.SiteId)) return;

    try {
        runEvent(context, 'when-view-processing', [
            {
                name: 'getExpirationCandidates',
                label: '期限切れレコードの抽出',
                action: getExpirationCandidates
            }
        ], {
            logSiteId: SCRIPT_LOG_SITE_ID,
            deferToClient: false,
            enableConsoleLog: false
        });
    } catch (error) {
        // runEventのfinallyでログ保存に失敗しても一覧を表示する
        context.Log('削除候補のイベント実行失敗 ' + String(error));
    }
}

onWhenViewProcessing();
