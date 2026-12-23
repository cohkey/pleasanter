/**
 * 変更履歴
 * 2026/12/23
 * ・通知先ユーザの所属を宛先生成時と任意の一覧チェックで照合
 * 2026/12/07
 * ・NOT_INで空欄を除外できるようにする
 * ・関数コメントの行末の句点を整理
 * 2026/12/04
 * ・通知先未設定の画面表示は、未送信の理由だけを案内
 * ・成立ルールの通知対象未設定をSSログにエラーとして記録
 * ・通知エラーを更新後イベント内で処理し、画面通知と詳細ログを分ける
 * 2026/12/03
 * ・候補ごとに繰り返される条件判定関数名のログを削除
 * ・固定組織の宛先をグループ名の保存値で絞り込み
 * 2026/12/02
 * ・主要な通知関数の入口を共通SSログに記録
 * ・通知の実行結果と警告を更新後イベントの共通SSログに記録
 * ・送信モードを真偽値にし、通知関連のサイトIDを共通サイトIDマップから取得
 * 2026/12/01
 * ・本文の[店所]だけ参照先DescriptionBを使い、他のリンク項目はTitleを維持
 * 2026/11/30
 * ・本文の[表示名]を更新後の項目値へ、{URL}を対象レコードURLへ置換
 * 2026/11/10
 * ・固定組織の許可4コードを登録し、店所連動の宛先名に「店所に紐づく」を付加
 * ・TEST／PRODUCTION送信モードと通知対象の表示名を使う受付・送信結果メッセージを追加
 * 2026/11/09
 * ・通知対象区分を追加し、店所連動GMと固定組織の宛先解決に対応
 * ・成立したルールの詳細だけを通常出力し、デバッグフラグ・終了件数・常時エラー出力を追加
 * 2026/11/06
 * ・お客さまサービスグループ指定時に同店所の第一・第二・第三グループも検索し、組織コードを重複排除
 * ・通知対象・組織検索の分類フィルタを配列形式に修正し、組織未取得時の件数を記録
 * ・通知ログの空行と区切り線前の余分な改行を削除
 * ・通知IDごとの区切りと条件一覧を整え、重複するデバッグログを削除
 * 2026/11/05
 * ・複数値を文字列比較するIN・NOT_IN演算子と比較値の設定検証を追加
 * ・通知条件を親ルールIDで絞り込み、別通知IDの条件が混在する問題を修正
 */

function getNotificationSiteId(siteKey) {
    if (typeof getSiteIdMap !== "function") {
        throw new Error("共通の getSiteIdMap(context) が読み込まれていません");
    }

    const siteId = getSiteIdMap(context)[siteKey];
    if (!Number.isSafeInteger(siteId) || siteId <= 0) {
        throw new NotificationConfigurationError(`通知のサイトIDが未設定または不正です: ${siteKey}`, "通知に必要なテーブルが設定されていません。");
    }
    return siteId;
}

// 通知対象ClassDの保存値。ClassBは区分に応じてグループ区分／組織コードを共用する。
const NOTIFICATION_TARGET_TYPES = ["ORGANIZATION", "GM", "FIXED_ORGANIZATION"];
const GM_MAPPING_FIELDS = {
    store: "ClassA",
    category: "ClassC",
    groupId: "NumA",
    groupCode: "DescriptionA",
    groupName: "ClassD"
};
// キーは通知対象ClassB、値はGM対応表ClassCの保存値。
const NOTIFICATION_GM_CATEGORIES = {
    "グリサGM": "グリサ",
    "客サGM": "客サ"
};
// 固定組織として指定できる組織コード（保存値）。
const FIXED_ORGANIZATION_CODES = ["1014797", "1015247", "1015246", "TTA"];

// trueは受付表示のみ、falseはメールを送信する。
const NOTIFICATION_TEST_MODE = true;

function getNotificationTestMode() {
    if (typeof NOTIFICATION_TEST_MODE !== "boolean") {
        throw new NotificationConfigurationError("通知送信モードが不正です。NOTIFICATION_TEST_MODE に true または false を設定してください", "通知の送信モードが正しく設定されていません。");
    }
    return NOTIFICATION_TEST_MODE;
}

// trueにすると、不成立ルールも含む条件一覧・評価JSONを出力する。
const NOTIFICATION_DEBUG = false;
let notificationConditionLogBuffer = null;

const NOTIFICATION_ERROR_MESSAGE = "通知処理でエラーが発生しました。システム担当者に連絡してください。";
const NOTIFICATION_SETTINGS_CONTACT = "システム担当者に確認してください。";
const NOTIFICATION_RECIPIENT_NOT_CONFIGURED = "通知先が設定されていないため、依頼メールを送信できませんでした。";

class NotificationConfigurationError extends Error {
    constructor(detail, userMessage, { contactRequired = true } = {}) {
        super(detail);
        this.name = "NotificationConfigurationError";
        this.userMessage = contactRequired ? userMessage + NOTIFICATION_SETTINGS_CONTACT : userMessage;
    }
}

function showNotificationError(state, message, logger) {
    if (state.shownErrors.has(message)) return;
    state.shownErrors.add(message);
    try {
        context.AddMessage(message, "alert-error");
    } catch (error) {
        logNotificationResult(logger, "error", `通知エラーメッセージの表示に失敗: ${error?.stack || error}`);
    }
}

function logNotificationResult(logger, level, message) {
    if (logger) {
        try {
            logger[level](message);
            return;
        } catch (error) {
            message += `\n通知ログの記録に失敗: ${error?.stack || error}`;
        }
    }
    try {
        context.Log(message);
    } catch {
        // 診断出力の失敗で更新後の業務処理を中断しない。
    }
}

function logNotificationDebug(message) {
    if (NOTIFICATION_DEBUG) {
        context.Log(message);
    }
}

function logNotificationCondition(message) {
    if (notificationConditionLogBuffer !== null) {
        notificationConditionLogBuffer.push(message);
    } else {
        logNotificationDebug(message);
    }
}


function getNotificationFields() {
    const NOTIFICATION_FIELDS = {
        status: "ClassB", // ステータス小項目
        tenshoCode: "ClassD", // 店所コード
        denatsu: "ClassE", // 電圧
    }

    function getChangedFields() {
        const changedFields = {};

        for (const [fieldName, columnName] of Object.entries(NOTIFICATION_FIELDS)) {
            const oldValue = saved[columnName];
            const newValue = model[columnName];

            if (String(oldValue ?? "") != String(newValue ?? "")) {
                changedFields[fieldName] = {
                    oldValue,
                    newValue
                };
            }
        }

        return changedFields;
    }

    context.UserData.notificationData = JSON.stringify({
        changedFields: getChangedFields()
    });
}

function getNotificationRules(notificationRuleIds, logger) {
    const notificationRules = [];

    for (const ruleId of notificationRuleIds) {
        const records = Array.from(items.Get(Number(ruleId)));

        if (records.length === 0) {
            logNotificationResult(logger, "warn", `通知ルールが見つかりません: ${ruleId}`);
            continue;
        }

        const rule = records[0];

        // 無効な通知ルールは除外
        if (rule.CheckA !== true) {
            continue;
        }

        notificationRules.push(rule);
    }

    return notificationRules;
}

function getRelatedConditions(changedFieldNames) {
    if (changedFieldNames.length === 0) {
        return [];
    }

    const data = {
        View: {
            ColumnFilterHash: {
                ClassC: JSON.stringify(changedFieldNames)
            },
            ColumnFilterSearchTypes: {
                ClassC: "ExactMatchMultiple"
            }
        }
    };

    const records = Array.from(items.Get(
        getNotificationSiteId("notifyConditions"),
        JSON.stringify(data)
    ));

    // 通知の基点となる判定方法
    const triggerOperators = ["CHANGED", "TO", "FROM_TO"];

    return records.filter(record => {
        return (
            changedFieldNames.includes(String(record.ClassC)) &&
            triggerOperators.includes(String(record.ClassD))
        );
    });
}

function getNotificationConditions(ruleId) {
    const data = {
        View: {
            ColumnFilterHash: {
                ClassA: JSON.stringify([String(ruleId)])
            },
            ColumnFilterSearchTypes: {
                ClassA: "ExactMatchMultiple"
            }
        }
    };

    return Array.from(items.Get(
        getNotificationSiteId("notifyConditions"),
        JSON.stringify(data)
    )).filter(condition =>
        String(condition.ClassA) === String(ruleId)
    );
}

/**
 * FROM_TOの比較値を変更前・変更後の文字列に分解する
 * 空値・区切り不足・区切り過多は通知条件の設定エラーとする
 */
function parseFromToComparison(value) {
    const values = value.split(",").map(part => part.trim());

    if (values.length !== 2 || values.some(part => part === "")) {
        throw new NotificationConfigurationError(`FROM_TOの比較値が不正です（変更前,変更後を指定）: ${value}`, "通知条件の比較値が正しく設定されていません。");
    }

    return values;
}

/**
 * IN・NOT_INの比較値を検証し、NOT_INでは明示指定の "" を空欄として扱う
 */
function parseMultipleComparisonValues(value, operator) {
    const values = value.split(",").map(part => part.trim());

    if (values.length < 2 || values.some(part => part === "")) {
        throw new NotificationConfigurationError(`${operator}の比較値が不正です（カンマ区切りで2個以上の値を指定）: ${value}`, "通知条件の比較値が正しく設定されていません。");
    }

    return operator === "NOT_IN" ? values.map(part => part === '""' ? "" : part) : values;
}

function evaluateCondition(condition, changedFields) {
    const field = String(condition.ClassC);
    const operator = String(condition.ClassD);
    const value = String(condition.DescriptionB ?? "");

    const fieldMap = {
        status: "ClassB",
        tenshoCode: "ClassD",
        denatsu: "ClassE"
    };

    const columnName = fieldMap[field];

    if (!columnName) {
        throw new NotificationConfigurationError(`未対応の対象項目: ${field}`, "通知条件の対象項目が正しく設定されていません。");
    }

    const change = changedFields[field];
    const newValue = String(model[columnName] ?? "");

    logNotificationCondition(JSON.stringify({
        field,
        operator,
        value,
        columnName,
        modelValue: newValue,
        changedValue: change?.newValue,
        hasChange: change !== undefined
    }));

    switch (operator) {
        case "CHANGED":
            return change !== undefined;

        case "TO":
            return change !== undefined &&
                String(change.newValue ?? "") === value;

        case "FROM_TO": {
            const [fromValue, toValue] = parseFromToComparison(value);

            return change !== undefined &&
                String(change.oldValue ?? "") === fromValue &&
                String(change.newValue ?? "") === toValue &&
                fromValue !== toValue;
        }

        case "EQ":
            return newValue === value;

        case "NE":
            return newValue !== value;

        case "IN":
        case "NOT_IN": {
            const values = parseMultipleComparisonValues(value, operator);
            const included = values.includes(newValue);

            return operator === "IN" ? included : !included;
        }

        case "GE":
            return newValue !== "" &&
                value !== "" &&
                Number.isFinite(Number(newValue)) &&
                Number.isFinite(Number(value)) &&
                Number(newValue) >= Number(value);

        case "LE":
            return newValue !== "" &&
                value !== "" &&
                Number.isFinite(Number(newValue)) &&
                Number.isFinite(Number(value)) &&
                Number(newValue) <= Number(value);

        default:
            throw new NotificationConfigurationError(`未対応の判定方法: ${operator}`, "通知条件の判定方法が正しく設定されていません。");
    }
}

function evaluateConditions(conditions, changedFields) {
    if (conditions.length === 0) {
        return false;
    }

    const patterns = {};

    for (const condition of conditions) {
        // AND/ORの短絡評価で比較値の設定エラーが隠れないよう事前検証する。
        const operator = String(condition.ClassD);
        if (operator === "FROM_TO") {
            parseFromToComparison(String(condition.DescriptionB ?? ""));
        } else if (operator === "IN" || operator === "NOT_IN") {
            parseMultipleComparisonValues(String(condition.DescriptionB ?? ""), operator);
        }

        const pattern = String(condition.ClassB || "1");

        if (!patterns[pattern]) {
            patterns[pattern] = [];
        }

        patterns[pattern].push(condition);
    }

    return Object.values(patterns).some(conditionsInPattern =>
        conditionsInPattern.every(condition =>
            evaluateCondition(condition, changedFields)
        )
    );
}

function getNotificationTargets(ruleId, logger) {
    logger?.info("getNotificationTargets");
    const data = {
        View: {
            ColumnFilterHash: {
                ClassA: JSON.stringify([String(ruleId)])
            },
            ColumnFilterSearchTypes: {
                ClassA: "ExactMatchMultiple"
            }
        }
    };

    const records = Array.from(items.Get(
        getNotificationSiteId("notifyTargets"),
        JSON.stringify(data)
    ));

    // 親レコードIDが一致するものだけ取得
    return records
        .filter(record =>
            String(record.ClassA) === String(ruleId)
        )
        .map(record => ({
            group: String(record.ClassB ?? ""),
            addressType: String(record.ClassC ?? ""),
            targetType: String(record.ClassD ?? ""),
            fixedGroup: String(record.ClassE ?? "")
        }));
}

// 親グループを指定した場合だけ、明示したグループへ検索を展開する。
const NOTIFICATION_GROUP_EXPANSIONS = {
    "お客さまサービスグループ": [
        "お客さまサービスグループ",
        "お客さまサービス第一グループ",
        "お客さまサービス第二グループ",
        "お客さまサービス第三グループ"
    ]
};

function getOrganizationCodes(tenshoCode, groupCode) {
    const groupName = String(groupCode);
    const groupCodes = Object.prototype.hasOwnProperty.call(NOTIFICATION_GROUP_EXPANSIONS, groupName)
        ? NOTIFICATION_GROUP_EXPANSIONS[groupName]
        : [groupName];
    const data = {
        View: {
            ColumnFilterHash: {
                ClassA: JSON.stringify([String(tenshoCode)]),
                ClassC: JSON.stringify(groupCodes)
            },
            ColumnFilterSearchTypes: {
                ClassA: "ExactMatchMultiple",
                ClassC: "ExactMatchMultiple"
            }
        }
    };

    const records = Array.from(items.Get(
        getNotificationSiteId("tenshoDeptMaps"),
        JSON.stringify(data)
    ));

    const matchedRecords = records
        .filter(record =>
            String(record.ClassA) === String(tenshoCode) &&
            groupCodes.includes(String(record.ClassC))
        );
    const organizationCodes = [...new Set(matchedRecords
        .map(record => String(record.DescriptionA ?? ""))
        .filter(Boolean))];

    if (organizationCodes.length === 0) {
        context.Log(`組織検索: 取得${records.length}件 / 条件一致${matchedRecords.length}件 / 組織コードあり0件`);
    }

    return organizationCodes;
}

/**
 * 同じ店所・GM区分の全対応を取得する。客サの第一〜第三も区分「客サ」で登録する
 */
function getGmGroupAddresses(tenshoCode, category) {
    const store = String(tenshoCode ?? "");
    if (!store) {
        throw new NotificationConfigurationError("GM検索の店所コードが未設定です", "店所が設定されていません。");
    }

    const fields = GM_MAPPING_FIELDS;
    const data = {
        View: {
            ColumnFilterHash: {
                [fields.store]: JSON.stringify([store]),
                [fields.category]: JSON.stringify([category])
            },
            ColumnFilterSearchTypes: {
                [fields.store]: "ExactMatchMultiple",
                [fields.category]: "ExactMatchMultiple"
            }
        }
    };
    const records = Array.from(items.Get(getNotificationSiteId("tenshoGmMaps"), JSON.stringify(data)));
    const matched = records.filter(record =>
        String(record[fields.store]) === store &&
        String(record[fields.category]) === category
    );
    if (matched.length === 0) {
        throw new NotificationConfigurationError(`GM対応がありません（店所: ${store} / 区分: ${category}）`, "店所に対応するGM通知先が見つかりません。");
    }

    const addresses = matched.map(record => {
        const rawId = record[fields.groupId];
        const groupId = Number(rawId);
        // GroupIdはPleasanterの正のInt32。NumAの小数・負数・空値を宛先へ流さない。
        if (!["string", "number"].includes(typeof rawId) ||
            !/^\d+(?:\.0+)?$/.test(String(rawId).trim()) || !Number.isInteger(groupId) ||
            groupId <= 0 || groupId > 2147483647) {
            throw new NotificationConfigurationError(`GMグループIDが不正です: ${rawId}`, "GM通知先が正しく設定されていません。");
        }
        const groupCode = String(record[fields.groupCode] ?? "");
        if (!/^GM[^\s,;\[\]]+$/.test(groupCode)) {
            throw new NotificationConfigurationError(`GMグループコードが不正です: ${groupCode}`, "GM通知先が正しく設定されていません。");
        }
        logNotificationDebug(
            `GM: ${record[fields.groupName] ?? ""} / コード: ${groupCode} / GroupId: ${groupId}`
        );
        return `[Group${groupId}]`;
    });
    return [...new Set(addresses)];
}

const MAIL_SETTING_FIELDS = {
    organizationCode: "DescriptionB",
    departmentId: "ClassE",
    notificationUsers: "ClassZ",
    emailAddresses: "DescriptionA"
};

// グループ名の物理項目は環境ごとのテーブル設定から特定する。
function getMailGroupField(siteId) {
    const site = Array.from(items.GetSite(siteId))[0];
    const columns = Array.from(site?.SiteSettings?.Columns ?? [])
        .filter(column => column.LabelText === "グループ名");
    if (columns.length !== 1 || !/^Class[A-Z]$/.test(columns[0].ColumnName)) {
        throw new NotificationConfigurationError("メール通知設定の「グループ名」を分類項目として1つ設定してください", "メール通知設定のグループ名が正しく設定されていません。");
    }
    return columns[0].ColumnName;
}

// グループ指定がある固定組織だけ、分類項目の保存値も検索条件にする。
function getMailRecipients(organizationCode, fixedGroup = "") {
    const field = MAIL_SETTING_FIELDS.organizationCode;
    const siteId = getNotificationSiteId("notifyRecipients");
    const groupField = fixedGroup === "" ? null : getMailGroupField(siteId);

    const data = {
        View: {
            ColumnFilterHash: {
                [field]: String(organizationCode)
            },
            ColumnFilterSearchTypes: {
                [field]: "ExactMatch"
            }
        }
    };
    if (groupField) {
        data.View.ColumnFilterHash[groupField] = JSON.stringify([fixedGroup]);
        data.View.ColumnFilterSearchTypes[groupField] = "ExactMatchMultiple";
    }

    // 分類フィルターに加え、取得結果も保存値で照合する。
    const records = Array.from(items.Get(siteId, JSON.stringify(data)))
        .filter(record =>
            String(record[field] ?? "") === String(organizationCode) &&
            (!groupField || String(record[groupField] ?? "") === fixedGroup)
        );

    if (groupField && records.length === 0) {
        throw new NotificationConfigurationError(`固定組織の指定グループに一致するメール通知設定が見つかりません（組織コード: ${organizationCode}、グループ: ${fixedGroup}）`, "指定したグループのメール通知設定が見つかりません。");
    }

    return records.map(record => ({
        organizationCode: String(record[field] ?? ""),
        settingId: record.ResultId,
        departmentId: record[MAIL_SETTING_FIELDS.departmentId],
        notificationUsers: String(record[MAIL_SETTING_FIELDS.notificationUsers] ?? ""),
        emailAddresses: String(record[MAIL_SETTING_FIELDS.emailAddresses] ?? "")
    }));
}

function parseNotificationUsers(value) {
    if (!value) {
        return [];
    }

    const userIds = JSON.parse(String(value));

    if (!Array.isArray(userIds)) {
        throw new NotificationConfigurationError("通知先ユーザの形式が不正です", "通知先ユーザが正しく設定されていません。");
    }

    return userIds.map(id => String(id).trim())
        .filter(id => /^\d+$/.test(id));
}

function parseMailAddresses(value) {
    if (!value) {
        return [];
    }

    const addresses = String(value)
        .split(/[,;\r\n]+/)
        .map(address => address.trim())
        .filter(Boolean);

    // 明らかに不正なアドレスを検出
    for (const address of addresses) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
            context.Log(`不正なメールアドレス: ${JSON.stringify(address)}`);
            throw new NotificationConfigurationError("メールアドレスの形式が不正です。", "通知先のメールアドレスが正しく設定されていません。");
        }
    }

    return addresses;
}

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

function createRecipientAddresses(mailRecipients) {
    const addresses = [];

    for (const recipient of mailRecipients) {
        const userIds = parseNotificationUsers(recipient.notificationUsers);

        // Pleasanterのユーザ宛先形式
        for (const userId of userIds) {
            validateRecipientDepartment(recipient.settingId, recipient.departmentId, userId);
            addresses.push(`[User${userId}]`);
        }

        // 直接指定されたメールアドレス
        const mailAddresses = parseMailAddresses(recipient.emailAddresses);

        addresses.push(...mailAddresses);
    }

    return addresses;
}

function removeDuplicateRecipients(recipients) {
    const used = new Set();

    for (const type of ["To", "Cc", "Bcc"]) {
        recipients[type] = recipients[type].filter(address => {
            const key = address.toLowerCase();

            if (used.has(key)) {
                return false;
            }

            used.add(key);
            return true;
        });
    }

    return recipients;
}

/**
 * 更新前に保存した変更情報を読み取る
 * 引き継ぎデータがない場合はnullを返す
 */
function readNotificationChanges(logger) {
    logger?.info("readNotificationChanges");
    const notificationDataJson = context.UserData.notificationData;

    if (!notificationDataJson) {
        return null;
    }

    const notificationData = JSON.parse(notificationDataJson);
    const changedFields = notificationData.changedFields || {};

    logNotificationDebug(`changedFields: ${JSON.stringify(changedFields)}`);

    return changedFields;
}

/**
 * 変更された項目を起点に、有効な候補ルールを取得する
 */
function getCandidateNotificationRules(changedFieldNames, logger) {
    logger?.info("getCandidateNotificationRules");
    const relatedConditions = getRelatedConditions(changedFieldNames);
    const notificationRuleIds = [
        ...new Set(
            relatedConditions.map(condition =>
                String(condition.ClassA)
            )
        )
    ];

    if (notificationRuleIds.length === 0) {
        logNotificationDebug("通知候補: なし");
        return [];
    }

    const notificationRules = getNotificationRules(notificationRuleIds, logger);

    logNotificationDebug(`通知候補: ${notificationRules.map(rule => rule.Title).join(", ") || "なし"}`);

    return notificationRules;
}

/**
 * ルールに紐づく条件を取得し、判定結果を記録する
 */
function matchesNotificationRule(rule, changedFields) {
    const previousBuffer = notificationConditionLogBuffer;
    const messages = [];
    notificationConditionLogBuffer = messages;

    try {
        const ruleName = String(rule.DescriptionA ?? "");
        logNotificationCondition(`----- 通知ID: ${rule.Title}${ruleName ? `（${ruleName}）` : ""} -----`);

        const conditions = getNotificationConditions(rule.ResultId);
        logNotificationCondition(`通知条件: ${conditions.length}件`);

        for (const condition of conditions) {
            logNotificationCondition(
                `パターン${condition.ClassB || "1"} / ${condition.ClassC} / ` +
                `${condition.ClassD} / 比較値: ${condition.DescriptionB}`
            );
        }

        const matched = evaluateConditions(conditions, changedFields);
        logNotificationCondition(`条件成立: ${matched}`);

        if (matched || NOTIFICATION_DEBUG) {
            for (const message of messages) {
                context.Log(message);
            }
        }

        return matched;
    } catch (error) {
        // 判定中のエラーは、不成立の詳細非表示とは区別して常に状況を残す。
        for (const message of messages) {
            context.Log(message);
        }
        throw error;
    } finally {
        notificationConditionLogBuffer = previousBuffer;
    }
}

/**
 * 通知対象のグループから、組織ごとの送信先を解決する
 */
function getTargetRecipientAddresses(rule, tenshoCode, target, missingToSettings) {
    const groupCode = target.group;
    const addressType = target.addressType;

    if (!["To", "Cc", "Bcc"].includes(addressType)) {
        throw new NotificationConfigurationError(`宛先区分が不正です: ${addressType}`, "通知先の宛先区分が正しく設定されていません。");
    }

    const targetType = target.targetType;
    if (!NOTIFICATION_TARGET_TYPES.includes(targetType)) {
        throw new NotificationConfigurationError(`通知対象区分が不正です: ${targetType ?? ""}`, "通知先の区分が正しく設定されていません。");
    }
    if (!groupCode) {
        throw new NotificationConfigurationError("通知対象グループが未設定です",
            NOTIFICATION_RECIPIENT_NOT_CONFIGURED, { contactRequired: false });
    }

    const isGm = Object.prototype.hasOwnProperty.call(NOTIFICATION_GM_CATEGORIES, groupCode);
    const isFixed = FIXED_ORGANIZATION_CODES.includes(groupCode);
    if (targetType === "GM") {
        if (!isGm || isFixed) {
            throw new NotificationConfigurationError(`GMの対象グループが不正です: ${groupCode}`, "GMの通知先グループが正しく設定されていません。");
        }
        const addresses = getGmGroupAddresses(tenshoCode, NOTIFICATION_GM_CATEGORIES[groupCode]);
        context.Log(`店所: ${tenshoCode} / GM: ${groupCode} / 宛先: ${JSON.stringify(addresses)}`);
        return addresses;
    }

    let organizationCodes;
    if (targetType === "FIXED_ORGANIZATION") {
        if (!isFixed || isGm) {
            throw new NotificationConfigurationError(`固定組織の許可コードにありません: ${groupCode}`, "固定組織の通知先が正しく設定されていません。");
        }
        organizationCodes = [groupCode];
        context.Log(`固定組織: ${groupCode} / 宛先区分: ${addressType}`);
    } else {
        if (isGm || isFixed) {
            throw new NotificationConfigurationError(`店所連動組織の対象グループが不正です: ${groupCode}`, "店所連動組織の通知先が正しく設定されていません。");
        }
        organizationCodes = getOrganizationCodes(tenshoCode, groupCode);
        context.Log(
            `店所: ${tenshoCode} / グループ: ${groupCode} / ` +
            `組織: ${JSON.stringify(organizationCodes)}`
        );
    }

    const addresses = [];

    if (addressType === "To" && organizationCodes.length === 0) {
        missingToSettings.add("店所に対応する通知先組織が見つかりません。");
    }
    const fixedGroup = targetType === "FIXED_ORGANIZATION" ? target.fixedGroup : "";
    for (const organizationCode of organizationCodes) {
        const mailRecipients = getMailRecipients(organizationCode, fixedGroup);
        if (addressType === "To" && mailRecipients.length === 0) {
            missingToSettings.add("メール通知設定が見つかりません。");
        }

        context.Log(
            `組織: ${organizationCode} / 宛先区分: ${addressType} / ` +
            `メール通知設定: ${mailRecipients.length}件`
        );

        addresses.push(...createRecipientAddresses(mailRecipients));
    }

    return addresses;
}

/**
 * To・Cc・Bccを作成し、重複排除とToの必須チェックを行う
 */
function createNotificationRecipients(rule, tenshoCode, notificationTargets, logger) {
    logger?.info("createNotificationRecipients");
    const recipients = {
        To: [],
        Cc: [],
        Bcc: []
    };

    const missingToSettings = new Set();
    for (const target of notificationTargets) {
        const addresses = getTargetRecipientAddresses(rule, tenshoCode, target, missingToSettings);
        recipients[target.addressType].push(...addresses);
    }

    removeDuplicateRecipients(recipients);

    if (recipients.To.length === 0) {
        const missingSettings = [...missingToSettings].join("");
        throw new NotificationConfigurationError("Toの通知先がありません",
            missingSettings || NOTIFICATION_RECIPIENT_NOT_CONFIGURED,
            { contactRequired: Boolean(missingSettings) });
    }

    return recipients;
}

/**
 * 更新API等のリクエストURLを流用せず、アプリ配下のレコード編集URLを作る
 */
function getNotificationRecordUrl() {
    const contextRecordId = String(context.Id) !== String(context.SiteId) ? context.Id : "";
    const recordId = String(model.ResultId || model.IssueId || contextRecordId || "");
    const origin = String(context.AbsoluteUri ?? "").match(/^(https?:\/\/[^/?#]+)/i)?.[1];
    if (!/^\d+$/.test(recordId) || /^0+$/.test(recordId) || !origin) {
        throw new Error("通知用のレコードURLを取得できません");
    }
    const applicationPath = String(context.ApplicationPath || "/").replace(/\/?$/, "/");
    return `${origin}${applicationPath}items/${recordId}/edit`;
}

/**
 * 選択項目は保存コードではなく表示名にする。リンク先は参照権限と所属サイトも確認する
 */
function getNotificationFieldText(column) {
    const rawValue = model[column.ColumnName];
    if (rawValue === null || rawValue === undefined || rawValue === "") return "";
    const choices = String(column.ChoicesText ?? "").trim();
    if (!choices) return String(rawValue);

    const values = column.MultipleSelections === true ? JSON.parse(String(rawValue)) : [rawValue];
    if (!Array.isArray(values)) throw new Error(`複数選択の値が不正です: ${column.LabelText}`);

    if (["[[Users]]", "[[Depts]]", "[[Groups]]"].includes(choices)) {
        const source = choices === "[[Users]]" ? users : choices === "[[Depts]]" ? depts : groups;
        const nameField = { "[[Users]]": "Name", "[[Depts]]": "DeptName", "[[Groups]]": "GroupName" }[choices];
        return values.map(value => {
            if (String(value) === "0") return "";
            const record = source.Get(Number(value));
            if (!record) throw new Error(`通知本文の表示値を取得できません: ${column.LabelText}`);
            return String(record[nameField] ?? "");
        }).filter(Boolean).join(", ");
    }

    if (choices.startsWith("[")) {
        const legacyLink = choices.match(/^\[\[(\d+)(?:,[^\]]*)?\]\]$/);
        const links = legacyLink ? [{ SiteId: legacyLink[1] }] : JSON.parse(choices);
        if (!Array.isArray(links) || !links.length || links.some(link => !/^\d+$/.test(String(link.SiteId)))) {
            throw new Error(`リンクの設定が不正です: ${column.LabelText}`);
        }
        const siteIds = links.map(link => String(link.SiteId));
        return values.map(value => {
            const id = String(value);
            if (!/^\d+$/.test(id) || /^0+$/.test(id)) {
                throw new Error(`リンクの値が不正です: ${column.LabelText}`);
            }
            const record = Array.from(items.Get(id)).find(record =>
                String(record.ResultId || record.IssueId) === id && siteIds.includes(String(record.SiteId))
            );
            if (!record) throw new Error(`リンク先を取得できません: ${column.LabelText}`);
            // 店所マスターの表示値はTitleではなくDescriptionBに保存されている。
            const textField = column.LabelText === "店所" ? "DescriptionB" : "Title";
            return String(record[textField] ?? "");
        }).join(", ");
    }

    const labels = new Map();
    for (const line of choices.split(/\r\n|\n|\r/)) {
        const parts = line.split(/(?<!\\),/).map(value => value.replace(/\\,/g, ","));
        if (!labels.has(parts[0])) labels.set(parts[0], parts[1] || parts[0]);
    }
    return values.map(value => labels.get(String(value)) ?? String(value)).join(", ");
}

/**
 * 表示名と物理名の対応はメインテーブルから読む。存在しない括弧書きは本文に残す
 */
function getNotificationBodyFields(template) {
    const labels = [...new Set((String(template ?? "").match(/\[[^\[\]{}\r\n]+\]/g) || [])
        .map(token => token.slice(1, -1)))];
    const values = new Map();
    if (!labels.length) return values;

    const site = Array.from(items.GetSite(context.SiteId))[0];
    if (!site?.SiteSettings?.Columns) throw new Error("メインテーブルの項目設定を取得できません");
    const columns = Array.from(site.SiteSettings.Columns);
    for (const label of labels) {
        const matching = columns.filter(column => column.LabelText === label);
        if (matching.length > 1) throw new NotificationConfigurationError(`通知本文の項目表示名が重複しています: ${label}`, "通知本文で指定した項目名が重複しています。");
        if (matching.length === 1) values.set(label, getNotificationFieldText(matching[0]));
    }
    return values;
}

/**
 * 元のテンプレートを一度だけ走査し、埋め込んだ項目値を再解釈しない
 */
function renderNotificationTemplate(template, templateValues, bodyFields) {
    const pattern = bodyFields ? /\{([^{}]+)\}|\[([^\[\]{}\r\n]+)\]/g : /\{([^{}]+)\}/g;
    return String(template ?? "").replace(pattern, (match, key, label) => {
        if (bodyFields && label !== undefined) return bodyFields.has(label) ? bodyFields.get(label) : match;
        if (!Object.prototype.hasOwnProperty.call(templateValues, key)) {
            throw new NotificationConfigurationError(`未定義の置換項目: ${key}`, "通知文面に未設定の置換項目があります。");
        }
        return templateValues[key];
    });
}

/**
 * 更新後のレコードからメールの件名・本文を作成する
 */
function createNotificationMessage(rule, tenshoCode, logger) {
    logger?.info("createNotificationMessage");
    const templateValues = {
        "件名": String(model.Title ?? ""),
        "店所コード": tenshoCode,
        "ステータス": String(model.ClassB ?? ""),
        "電圧": String(model.ClassF ?? "")
    };
    if ([rule.DescriptionB, rule.DescriptionC].some(template => /\{URL\}/.test(String(template ?? "")))) {
        templateValues.URL = getNotificationRecordUrl();
    }
    const bodyFields = getNotificationBodyFields(rule.DescriptionC);
    return {
        subject: renderNotificationTemplate(rule.DescriptionB, templateValues),
        body: renderNotificationTemplate(rule.DescriptionC, templateValues, bodyFields)
    };
}

/**
 * 店所連動は指定の名称に接頭語を付け、固定組織はClassBの表示名を使う
 * 取得不能時は保存コードを対象名と推測せず、対象全体を表す文言にする
 */
function getNotificationTargetLabel(targets) {
    const uniqueTargets = [...new Map(targets.map(target =>
        [JSON.stringify([target.targetType, target.group]), target]
    )).values()];
    const fallback = uniqueTargets.length > 1
        ? `指定された通知対象（${uniqueTargets.length}件）`
        : "指定された通知対象";

    // 表示専用。宛先検索に使う保存値・グループ対応は変更しない。
    const storeLabels = {
        ORGANIZATION: {
            "客サ": "お客さまサービスG",
            "お客さまサービスグループ": "お客さまサービスG",
            "お客さまサービスG": "お客さまサービスG",
            "グリサ": "グリッドサービスG",
            "グリッドサービスG": "グリッドサービスG"
        },
        GM: {
            "客サGM": "お客さまサービスGM",
            "グリサGM": "グリッドサービスGM"
        }
    };
    const knownName = target => {
        const names = storeLabels[target.targetType];
        return names && Object.prototype.hasOwnProperty.call(names, target.group)
            ? names[target.group] : undefined;
    };
    let names = uniqueTargets.map(knownName);
    if (names.some(name => !name)) {
        try {
            const site = Array.from(items.GetSite(getNotificationSiteId("notifyTargets")))[0];
            const column = Array.from(site?.SiteSettings?.Columns || [])
                .find(column => column.ColumnName === "ClassB");
            const labels = new Map();
            // Pleasanter 1.4.23.3既定の選択肢形式：保存値,表示名,略称,...（\,はカンマ）。
            for (const line of String(column?.ChoicesText ?? "").split(/\r\n|\n|\r/)) {
                if (!line || line.startsWith("[")) continue;
                const parts = line.split(/(?<!\\),/).map(value => value.replace(/\\,/g, ","));
                if (!labels.has(parts[0])) labels.set(parts[0], parts[1] || parts[0]);
            }
            names = uniqueTargets.map(target => knownName(target) || labels.get(target.group));
        } catch (error) {
            context.Log(`通知対象の表示名を取得できません: ${error.message}`);
            return fallback;
        }
    }
    if (names.length === 0 || names.some(name => !name)) {
        context.Log("通知対象の表示名を取得できないため、対象名を省略して表示します");
        return fallback;
    }
    return [...new Set(names.map((name, index) =>
        uniqueTargets[index].targetType === "FIXED_ORGANIZATION" || name.startsWith("店所に紐づく")
            ? name : `店所に紐づく${name}`
    ))].join("、");
}

/**
 * TESTは受付表示のみ、PRODUCTIONは既存の通知APIで送信する
 */
function sendNotification(rule, recipients, message, targets, isTestMode, logger, state) {
    logger?.info("sendNotification");
    context.Log(`To: ${recipients.To}`);
    context.Log(`Cc: ${recipients.Cc}`);
    context.Log(`Bcc: ${recipients.Bcc}`);
    context.Log(`件名: ${message.subject}`);
    context.Log(`本文: ${message.body}`);

    // 呼出側の引数が不正でもPRODUCTION扱いにしない。
    if (typeof isTestMode !== "boolean") {
        throw new NotificationConfigurationError("通知送信モードが不正です。true または false を指定してください", "通知の送信モードが正しく設定されていません。");
    }
    const targetLabel = getNotificationTargetLabel(targets);
    if (isTestMode) {
        logNotificationResult(logger, "info", logger
            ? `TESTモードのため実際のメールは送信していません（通知ID: ${rule.Title}）`
            : "TESTモードのため実際のメールは送信していません");
        // 改行の実画面確認ができていないため、追加CSS不要の1行表示にする。
        context.AddMessage(
            `【テスト】${targetLabel}宛の依頼メールの送信を受け付けました。 ※実際のメールは送信していません。`,
            'alert-information'
        );
        return;
    }

    state.stage = "送信準備";
    const notification = notifications.New();

    notification.Type = 1;
    notification.Address = recipients.To.join(",");
    notification.CcAddress = recipients.Cc.join(",");
    notification.BccAddress = recipients.Bcc.join(",");
    notification.Title = message.subject;
    notification.Body = message.body;

    state.stage = "送信API呼び出し";
    const sent = notification.Send();
    state.stage = "送信結果通知";
    if (sent) {
        logNotificationResult(logger, "info", `リアルタイム通知の送信成功（通知ID: ${rule.Title}）`);
        context.AddMessage(`${targetLabel}宛に依頼メールを送信しました。`, 'alert-information');
    } else {
        logNotificationResult(logger, "error", `sendRealtimeNotification / リアルタイム通知の送信失敗（通知ID: ${rule.Title}、Send=false）`);
        showNotificationError(state, `${targetLabel}宛の依頼メールの送信に失敗しました。`, logger);
    }
}

/**
 * 条件が成立したルールの通知対象を取得し、通知を処理する
 */
function processNotificationRule(rule, isTestMode, logger, state) {
    state.stage = "通知対象取得";
    logger?.info("processNotificationRule");
    const notificationTargets = getNotificationTargets(rule.ResultId, logger);

    if (notificationTargets.length === 0) {
        logNotificationResult(logger, "error", logger
            ? `通知対象が未設定のためスキップ（通知ID: ${state.ruleId}、段階: ${state.stage}）`
            : "通知対象が未設定のためスキップ");
        showNotificationError(state, NOTIFICATION_RECIPIENT_NOT_CONFIGURED, logger);
        return;
    }

    context.Log(`通知対象: ${JSON.stringify(notificationTargets)}`);

    const tenshoCode = String(model.ClassD ?? "");
    state.stage = "宛先取得・生成";
    const recipients = createNotificationRecipients(rule, tenshoCode, notificationTargets, logger);
    state.stage = "件名・本文生成";
    const message = createNotificationMessage(rule, tenshoCode, logger);

    state.stage = "通知準備";
    sendNotification(rule, recipients, message, notificationTargets, isTestMode, logger, state);
}

/**
 * 変更情報を起点に候補ルールを判定し、成立した通知を処理する
 */
function sendRealtimeNotification(logger) {
    const state = { stage: "初期化", ruleId: "", shownErrors: new Set() };
    let candidateCount = 0;
    let matchedCount = 0;
    let unmatchedCount = 0;
    let interrupted = false;

    try {
        logger?.info("sendRealtimeNotification");
        const isTestMode = getNotificationTestMode();
        state.stage = "変更情報取得";
        const changedFields = readNotificationChanges(logger);

        if (!changedFields) {
            return;
        }

        const changedFieldNames = Object.keys(changedFields);

        if (changedFieldNames.length === 0) {
            return;
        }

        state.stage = "候補取得";
        const notificationRules = getCandidateNotificationRules(changedFieldNames, logger);
        candidateCount = notificationRules.length;

        for (const rule of notificationRules) {
            state.stage = "条件判定";
            state.ruleId = String(rule.Title || rule.ResultId || "");
            if (matchesNotificationRule(rule, changedFields)) {
                matchedCount++;
                if (logger) logger.info(`通知条件成立（通知ID: ${rule.Title}）`);
                processNotificationRule(rule, isTestMode, logger, state);
            } else {
                unmatchedCount++;
            }
        }
    } catch (error) {
        interrupted = true;
        const detail = error?.message || String(error);
        const resultUnknown = state.stage === "送信API呼び出し";
        logNotificationResult(logger, "error",
            `通知処理エラー: ${detail}\nsendRealtimeNotification / 段階: ${state.stage}` +
            (state.ruleId ? ` / 通知ID: ${state.ruleId}` : "") +
            (resultUnknown ? " / 送信結果: 不明" : "") +
            (error?.stack ? `\n${error.stack}` : "")
        );
        const userMessage = error instanceof NotificationConfigurationError
            ? error.userMessage : NOTIFICATION_ERROR_MESSAGE;
        showNotificationError(state, userMessage, logger);
        // 通知だけ中断し、更新後イベントの後続業務ステップに制御を返す。
    } finally {
        const pending = interrupted ? ` / 未完了${candidateCount - matchedCount - unmatchedCount}件` : "";
        logNotificationResult(logger, "info",
            `----- 通知処理${interrupted ? "中断" : "終了"}: ` +
            `候補${candidateCount}件 / 成立${matchedCount}件 / 不成立${unmatchedCount}件${pending} -----`
        );
    }
}
