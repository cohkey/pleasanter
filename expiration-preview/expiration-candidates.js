/*
 * 変更履歴
 * 2026/12/18
 * ・一覧初回表示時に期限を迎えた完了レコードをログに記録
 */
(function previewExpiration() {
    const EXPIRATION_VALUE = 1;
    const EXPIRATION_UNIT = 'day'; // day, week, month, year
    const status = 'ClassB';
    const completedOn = 'DateV';
    const completed = '090';
    const pageSize = 100;
    const maxPages = 10;

    if (context.Controller !== 'items' || context.Action !== 'index' ||
        context.HttpMethod !== 'GET' || context.Ajax || Number(context.Id) !== Number(context.SiteId)) return;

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

    try {
        const logger = new ScriptLogger(context, { processName: '削除候補確認', enableConsoleLog: false });
        try {
            const cutoff = cutoffDate(japanDate(new Date()), EXPIRATION_VALUE, EXPIRATION_UNIT);
            const next = new Date(cutoff + 'T00:00:00Z');
            next.setUTCDate(next.getUTCDate() + 1);
            const upper = next.toISOString().slice(0, 10).replace(/-/g, '/');
            const view = {
                ColumnFilterHash: {
                    [status]: JSON.stringify([completed]),
                    [completedOn]: JSON.stringify(['1900/01/01 00:00:00,' + upper + ' 00:00:00'])
                },
                ColumnSorterHash: { ResultId: 'asc' }
            };
            let count = 0;
            let lastId = 0;
            for (let page = 0; page < maxPages; page++) {
                const rows = Array.from(items.Get(context.SiteId, JSON.stringify({
                    View: view, Offset: page * pageSize, PageSize: pageSize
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
                }
                if (rows.length < pageSize) break;
                if (page === maxPages - 1) logger.info('取得上限に到達。続きは未確認');
            }
            logger.info('完了日 ' + cutoff + ' まで / 削除候補 ' + count + '件');
        } catch (error) {
            logger.error('削除候補の抽出中断 ' + (error.stack || String(error)));
        }
        logger.save();
    } catch (error) {
        context.Log('削除候補のログ保存失敗 ' + String(error));
    }
})();
