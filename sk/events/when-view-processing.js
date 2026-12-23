/*
 * 変更履歴
 * 2026/12/23
 * ・一覧イベントをeventsに移動し、所属チェックの読み込み時に同じイベントで実行
 * 2026/12/22
 * ・一覧の候補ログをCSに渡しコンソール出力を有効化
 * ・保存済みビューの除外判定を削除フラグに合わせる
 * ・確認用ビューを表示専用にし、削除は通常一覧のGETに限定
 * 2026/12/21
 * ・一覧表示の通常GETでのみ削除候補の抽出を実行
 */
function onWhenViewProcessing() {
    if (context.Controller !== 'items' || context.Action !== 'index' ||
        Number(context.Id) !== Number(context.SiteId)) return;

    try {
        // ビューの切り替え時にも絞り込みを反映する。ここでは削除しない
        if (EXPIRATION_PREVIEW_VIEW_ID > 0 && Number(view.Id) === EXPIRATION_PREVIEW_VIEW_ID) {
            getExpirationCandidates(null, true);
            return;
        }
        if (context.HttpMethod !== 'GET' || context.Ajax) return;
        if (DELETE_ENABLED === true && view.Id !== 0) return;
        const steps = [
            {
                name: 'getExpirationCandidates',
                label: '期限切れレコードの抽出',
                action: getExpirationCandidates
            }
        ];
        if (typeof checkNotificationDepartmentsOnGrid === 'function') {
            steps.push({
                name: 'checkNotificationDepartmentsOnGrid',
                label: '通知先ユーザの所属チェック',
                action: checkNotificationDepartmentsOnGrid
            });
        }
        runEvent(context, 'when-view-processing', steps, {
            logSiteId: SCRIPT_LOG_SITE_ID,
            deferToClient: true,
            enableConsoleLog: true
        });
    } catch (error) {
        // ログ保存やビュー設定に失敗しても一覧を表示する
        if (EXPIRATION_PREVIEW_VIEW_ID > 0 && Number(view.Id) === EXPIRATION_PREVIEW_VIEW_ID) {
            context.AddMessage('削除候補の絞り込みに失敗しました。', 'alert-error');
        }
        context.Log('削除候補のイベント実行失敗 ' + String(error));
    }
}

onWhenViewProcessing();
