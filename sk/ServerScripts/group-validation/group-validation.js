/**
 * 変更履歴
 * 2026/12/24
 * ・全支社の所属エラーを記録し、一覧に渡す結果だけを支社で絞り込む
 * ・一覧の全支社表示をログインユーザのIDまたは所属組織コードで判定
 * 2026/12/23
 * ・一覧に所属不一致と確認不能の区別を渡す
 * ・一覧用の所属判定を支社別に行い、組織名と設定IDだけを画面へ渡す
 * ・リアルタイム通知から送信前と一覧表示時の所属チェックを分離
 */
// 組織コードは宛先検索用。所属はメール通知設定の「組織」の保存値で照合する
function validateRecipientDepartment(settingId, departmentId, userId, userCache) {
    const expected = String(departmentId ?? "").trim();
    const detail = `メール通知設定ID=${settingId} ユーザID=${userId}`;
    if (!/^[1-9]\d*$/.test(expected)) {
        throw new NotificationConfigurationError(`組織未設定または不正 ${detail}`,
            "メール通知設定の「組織」を確認してください。", { contactRequired: false });
    }
    if (userCache && !userCache.has(userId)) userCache.set(userId, users.Get(Number(userId)));
    const user = userCache ? userCache.get(userId) : users.Get(Number(userId));
    const actual = String(user?.DeptId ?? "").trim();
    if (!/^[1-9]\d*$/.test(actual)) {
        throw new NotificationConfigurationError(`所属取得不可 ${detail}`,
            "通知先ユーザの所属を確認できません。メール通知設定を確認してください。", { contactRequired: false });
    }
    if (expected !== actual) {
        const error = new NotificationConfigurationError(`所属不一致 ${detail} 設定組織ID=${expected} 所属組織ID=${actual}`,
            "通知先ユーザの所属がメール通知設定の「組織」と一致しません。メール通知設定を確認してください。", { contactRequired: false });
        error.departmentMismatch = true;
        throw error;
    }
}

// 区切りを残し、地域と支社の境界が異なる組織を同一視しない
function notificationBranchKey(name) {
    const [area, branch] = String(name ?? "").split("_").map(part => part.trim());
    return area && branch ? area + "_" + branch : "";
}

// 「画面表示の前」で既存のrunEventから呼ぶ
function checkNotificationDepartmentsOnGrid(logger) {
    if (context.Controller !== "items" || context.Action !== "index" ||
        context.HttpMethod !== "GET" || context.Ajax || Number(context.Id) !== Number(context.SiteId)) return;

    const result = { incomplete: false, records: [] };
    const departments = new Map();
    const userCache = new Map();
    function department(id) {
        const key = String(id ?? "").trim();
        if (!/^[1-9]\d*$/.test(key)) return null;
        if (!departments.has(key)) departments.set(key, depts.Get(Number(key)));
        return departments.get(key);
    }

    try {
        const loginUserId = Number(context.UserId);
        const allowedUser = Number.isSafeInteger(loginUserId) && loginUserId > 0 &&
            Array.isArray(GROUP_CHECK_ALL_USER_IDS) && GROUP_CHECK_ALL_USER_IDS.includes(loginUserId);
        const mine = allowedUser ? null : department(context.DeptId);
        const deptCode = String(mine?.DeptCode ?? "").trim();
        const allBranches = allowedUser || (deptCode !== "" &&
            Array.isArray(GROUP_CHECK_ALL_DEPT_CODES) && GROUP_CHECK_ALL_DEPT_CODES.includes(deptCode));
        const branch = notificationBranchKey(mine?.DeptName);
        if (!allBranches && !branch) {
            result.incomplete = true;
            logNotificationResult(logger, "error", "ログインユーザの支社を特定できません");
        }

        const siteId = getNotificationSiteId("notifyRecipients");
        const limit = 100;
        // 余分な1件で上限超過を判別。サーバ側の取得上限が小さくても続きから読む
        let offset = 0;
        let lastId = 0;
        pages: while (offset <= limit) {
            const rows = Array.from(items.Get(siteId, JSON.stringify({
                View: { ColumnSorterHash: { ResultId: "asc" } },
                Offset: offset, PageSize: limit + 1 - offset
            })));
            if (!rows.length) {
                if (!offset) throw new Error("閲覧可能なメール通知設定がありません");
                break;
            }
            for (const row of rows) {
                if (offset >= limit) {
                    result.incomplete = true;
                    logNotificationResult(logger, "warn", "メール通知設定が100件を超えたため一部未確認です");
                    break pages;
                }
                const id = Number(row.ResultId);
                if (!Number.isSafeInteger(id) || id <= lastId) throw new Error("メール通知設定の取得順が不正です");
                lastId = id;
                offset++;
                const raw = row[MAIL_SETTING_FIELDS.notificationUsers];
                if (!raw || String(raw).trim() === "[]") continue;
                const expected = row[MAIL_SETTING_FIELDS.departmentId];
                const name = String(department(expected)?.DeptName ?? "").trim();
                const key = notificationBranchKey(name);
                // 支社の制限は画面表示だけに適用し、照合とログ出力は全支社で行う。
                const visible = allBranches || (branch !== "" && key === branch);
                if (!allBranches && !key) result.incomplete = true;
                let invalid = false;
                try {
                    const ids = parseNotificationUsers(raw);
                    if (!ids.length) throw new Error("通知先ユーザを読み取れません");
                    for (const userId of new Set(ids)) {
                        try {
                            validateRecipientDepartment(id, expected, userId, userCache);
                        } catch (error) {
                            if (!(error instanceof NotificationConfigurationError)) throw error;
                            invalid = true;
                            if (visible && error.departmentMismatch) result.hasMismatch = true;
                            const userName = userCache.get(userId)?.Name ?? "";
                            logNotificationResult(logger, "error", `一覧の所属チェック: ${error.message} 氏名=${userName}`);
                        }
                    }
                } catch (error) {
                    if (visible) result.incomplete = true;
                    logNotificationResult(logger, "error", `メール通知設定ID=${id} 照合失敗: ${error?.message || error}`);
                }
                if (visible && invalid) result.records.push({ id, name: name || "組織未設定" });
            }
        }
    } catch (error) {
        result.incomplete = true;
        logNotificationResult(logger, "error", `一覧の所属チェック: ${error?.stack || error}`);
    }
    try {
        hidden.Add("skDepartmentCheck", JSON.stringify(result));
    } catch (error) {
        logNotificationResult(logger, "error", `所属チェック結果の表示失敗: ${error}`);
    }
}
