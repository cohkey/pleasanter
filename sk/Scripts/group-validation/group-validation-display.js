/*
 * 変更履歴
 * 2026/12/23
 * ・一覧の集計下に所属チェック結果とメール通知設定へのリンクを表示
 */
// 一覧の既存on_grid_loadから呼び出す
function displayNotificationDepartmentsOnGrid() {
    const container = document.getElementById('ViewModeContainer');
    if (!container) return;
    const panel = document.getElementById('mado-department-check') || document.createElement('div');
    panel.id = 'mado-department-check';
    panel.dataset.status = 'warning';
    panel.replaceChildren();
    container.before(panel);

    let result;
    try {
        result = JSON.parse(document.getElementById('skDepartmentCheck')?.value || 'null');
    } catch {
        result = null;
    }
    if (!Array.isArray(result?.records) || typeof result.incomplete !== 'boolean') {
        panel.textContent = '通知先チェック結果　確認未完了';
        return;
    }

    const count = result.records.length;
    panel.dataset.status = count ? 'error' : result.incomplete ? 'warning' : 'ok';
    const status = count ? `要確認（${count}件）` : result.incomplete ? '' : '正常';
    panel.textContent = '通知先チェック結果　' + status + (result.incomplete ? ' 確認未完了' : '');
    if (!count) return;

    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '詳細';
    const dialog = document.createElement('dialog');
    const heading = document.createElement('h2');
    heading.id = 'mado-department-heading';
    heading.textContent = '通知先の所属組織を確認してください';
    dialog.setAttribute('aria-labelledby', heading.id);
    const list = document.createElement('ul');
    for (const record of result.records) {
        if (!Number.isSafeInteger(record.id) || record.id <= 0) continue;
        const li = document.createElement('li');
        const link = document.createElement('a');
        link.textContent = record.name;
        const editUrl = new URL(location.href);
        editUrl.pathname = location.pathname.replace(/\/items\/.*$/i, '/items/' + record.id + '/edit');
        link.href = editUrl.pathname;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        li.append(link);
        list.append(li);
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '閉じる';
    close.addEventListener('click', () => dialog.close());
    button.addEventListener('click', () => dialog.showModal());
    dialog.append(heading, list, close);
    panel.append(button, dialog);
}
