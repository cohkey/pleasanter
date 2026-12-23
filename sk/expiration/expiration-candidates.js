/*
 * 変更履歴
 * 2026/12/22
 * ・実行元テーブルの削除を真偽値で切り替える
 * ・候補ビューと、権限と期限を再確認してからの論理削除を追加
 * 2026/12/21
 * ・一覧イベントからloggerを受け取って候補を記録
 * 2026/12/18
 * ・一覧初回表示時に期限を迎えた完了レコードをログに記録
 */
const DELETE_ENABLED = false; // trueで実行元テーブルの論理削除を有効化
const EXPIRATION_PREVIEW_VIEW_ID = 0; // 確認用ビューのID。0は未使用

function getExpirationCandidates(logger, previewOnly = false) {
    const EXPIRATION_VALUE = 1;
    const EXPIRATION_UNIT = 'day'; // day, week, month, year
    const status = 'ClassB';
    const completedOn = 'DateV';
    const completed = '090';
    const pageSize = 100;
    const maxPages = 10;
    const deleteLimit = 5;
    const siteId = Number(context.SiteId);
    const deleting = !previewOnly && DELETE_ENABLED === true;

    // 既存のイベントから直接呼ばれても内部検索や別ビューでは削除しない
    if (deleting && (!Number.isSafeInteger(siteId) || siteId <= 0 ||
        context.Controller !== 'items' || context.Action !== 'index' ||
        context.HttpMethod !== 'GET' || context.Ajax || Number(context.Id) !== siteId ||
        typeof view === 'undefined' || view.Id !== 0)) return;

    function canDelete() {
        const site = Array.from(items.GetSite(siteId))[0];
        const mask = Number(site?.SiteSettings?.PermissionType?.ToString('D'));
        return Number(context.UserId) > 0 && Number.isSafeInteger(mask) && (mask & 8) !== 0;
    }

    if (deleting && !canDelete()) {
        logger.info('サイトの削除権限がないため終了');
        return;
    }

    function japanDate(date) {
        return new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10);
    }

    // UTCの年月日を暦計算専用に使う
    function cutoffDate(today, value, unit) {
        if (!Number.isSafeInteger(value) || value < 1) throw new Error('経過期間は正の整数で指定してください');
        const date = new Date(today + 'T00:00:00Z');
        if (unit === 'day' || unit === 'week') {
            date.setUTCDate(date.getUTCDate() - value * (unit === 'week' ? 7 : 1));
        } else if (unit === 'month' || unit === 'year') {
            const year = date.getUTCFullYear();
            const month = date.getUTCMonth();
            const day = date.getUTCDate();
            const isLast = day === new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
            const targetMonth = month - value * (unit === 'year' ? 12 : 1);
            const last = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate();
            // 2月末には、1月29〜31日完了分も1か月経過となる
            date.setUTCFullYear(year, targetMonth, isLast ? last : Math.min(day, last));
        } else {
            throw new Error('経過期間の単位が不正です');
        }
        return date.toISOString().slice(0, 10);
    }

    const cutoff = cutoffDate(japanDate(new Date()), EXPIRATION_VALUE, EXPIRATION_UNIT);
    const filters = {
        [status]: JSON.stringify([completed]),
        [completedOn]: JSON.stringify(['1900/01/01 00:00:00,' + cutoff.replace(/-/g, '/') + ' 23:59:59.999'])
    };
    if (previewOnly) {
        view.Filters[status] = filters[status];
        view.Filters[completedOn] = filters[completedOn];
        return;
    }

    const queryView = { ColumnFilterHash: filters, ColumnSorterHash: { ResultId: 'asc' } };
    const candidates = [];
    let count = 0;
    let lastId = 0;
    for (let page = 0; page < maxPages; page++) {
        const rows = Array.from(items.Get(context.SiteId, JSON.stringify({
            View: queryView, Offset: page * pageSize, PageSize: pageSize
        })));
        for (const row of rows) {
            const id = Number(row.ResultId);
            if (!(id > lastId)) throw new Error('候補の取得順を確認してください');
            lastId = id;
            if (row[status] !== completed || !row[completedOn]) continue;
            const day = japanDate(row[completedOn]);
            if (day < '1900-01-01' || day > cutoff) continue;
            logger.info('削除候補 ID=' + id + ' 完了日=' + day);
            count++;
            if (deleting && row.Locked !== true && row.ReadOnly !== true) {
                candidates.push({ id, day });
                if (candidates.length === deleteLimit) break;
            }
        }
        if (candidates.length === deleteLimit || rows.length < pageSize) break;
        if (page === maxPages - 1) logger.info('取得上限に到達。続きは未確認');
    }
    if (candidates.length === deleteLimit) logger.info('削除候補の選定上限に到達');
    logger.info('完了日 ' + cutoff + ' まで / 削除候補 ' + count + '件');

    // 削除中のページずれを避けるため、取得が終わってから処理する
    if (!deleting || candidates.length === 0) return;
    let deleted = 0;
    let interrupted = false;
    try {
        for (const { id, day } of candidates) {
            if (!Number.isSafeInteger(id) || id <= 0 || !canDelete()) {
                throw new Error('対象IDまたは削除権限の確認に失敗');
            }
            const current = Array.from(items.Get(id))[0];
            if (!current || Number(current.SiteId) !== siteId || Number(current.ResultId) !== id ||
                current[status] !== completed || !current[completedOn] ||
                japanDate(current[completedOn]) !== day || day > cutoff ||
                current.Locked === true || current.ReadOnly === true) {
                logger.info('削除対象外 ID=' + id);
                continue;
            }
            // レコードの削除権限はログインユーザの権限でitems.Deleteが判定する
            logger.info('削除実行 ID=' + id);
            if (items.Delete(id) !== true) throw new Error('削除に失敗 ID=' + id);
            deleted++;
            logger.info('削除成功 ID=' + id);
        }
    } catch (error) {
        interrupted = true;
        logger.error('削除中断 ' + (error.stack || String(error)));
    }
    logger.info('削除成功 ' + deleted + '件');
    const message = deleted ? '期限切れの完了レコードを' + deleted + '件削除しました。' : '';
    if (interrupted) {
        context.AddMessage(message + '削除処理を途中で中断しました。', 'alert-error');
    } else if (deleted) {
        context.AddMessage(message, 'alert-success');
    }
}
