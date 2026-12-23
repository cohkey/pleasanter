/**
 * 変更履歴
 * 2026/12/23
 * ・リアルタイム通知から送信前と一覧表示時の所属チェックを分離
 */
// 組織コードは宛先検索用。所属はメール通知設定の「組織」の保存値で照合する
function validateRecipientDepartment(settingId, departmentId, userId) {
    const expected = String(departmentId ?? "").trim();
    const detail = `メール通知設定ID=${settingId} ユーザID=${userId}`;
    if (!/^[1-9]\d*$/.test(expected)) {
        throw new NotificationConfigurationError(`組織未設定または不正 ${detail}`,
            "メール通知設定の「組織」を確認してください。", { contactRequired: false });
    }
    const user = users.Get(Number(userId));
    const actual = String(user?.DeptId ?? "").trim();
    if (!/^[1-9]\d*$/.test(actual)) {
        throw new NotificationConfigurationError(`所属取得不可 ${detail}`,
            "通知先ユーザの所属を確認できません。メール通知設定を確認してください。", { contactRequired: false });
    }
    if (expected !== actual) {
        throw new NotificationConfigurationError(`所属不一致 ${detail} 設定組織ID=${expected} 所属組織ID=${actual}`,
            "通知先ユーザの所属がメール通知設定の「組織」と一致しません。メール通知設定を確認してください。", { contactRequired: false });
    }
}

// 一覧の応答時間を抑えるため最初の問題で終了し、確認しきれない場合も明示する
function checkNotificationDepartmentsOnGrid(logger) {
    if (context.Controller !== "items" || context.Action !== "index" ||
        context.HttpMethod !== "GET" || context.Ajax || Number(context.Id) !== Number(context.SiteId)) return;

    try {
        const siteId = getNotificationSiteId("notifyRecipients");
        const limit = 100;
        let checked = 0;
        const rows = Array.from(items.Get(siteId, JSON.stringify({ View: { ColumnSorterHash: { ResultId: "asc" } }, PageSize: limit })));
        for (const row of rows.slice(0, limit)) {
            if (checked >= limit) break;
            for (const id of parseNotificationUsers(row[MAIL_SETTING_FIELDS.notificationUsers])) {
                if (checked >= limit) break;
                validateRecipientDepartment(row.ResultId, row[MAIL_SETTING_FIELDS.departmentId], id);
                checked++;
            }
        }
        if (rows.length >= limit || checked >= limit) {
            context.AddMessage("メール通知設定の一覧チェックが上限に達しました。送信時にも所属を確認します。", "alert-warning");
        }
    } catch (error) {
        logNotificationResult(logger, "error", `一覧の通知先所属チェック: ${error?.stack || error}`);
        showNotificationError({ shownErrors: new Set() }, error instanceof NotificationConfigurationError
            ? error.userMessage : "通知先ユーザの所属チェックに失敗しました。", logger);
    }
}
