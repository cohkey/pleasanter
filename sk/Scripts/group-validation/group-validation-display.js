/*
 * 変更履歴
 * 2026/12/23
 * ・一覧の案内を簡潔にし、詳細には組織名のみを表示
 * ・所属の問題と確認未完了を区別し、組織別の設定への案内を追加
 * ・一覧の集計下に所属チェック結果とメール通知設定へのリンクを表示
 */
// 一覧の既存on_grid_loadから呼び出す
function displayNotificationDepartmentsOnGrid() {
    const container = document.getElementById('ViewModeContainer');
    if (!container) return;
    const panel = document.getElementById('mado-department-check') || document.createElement('div');
    panel.id = 'mado-department-check';
    panel.setAttribute('role', 'status');
    panel.replaceChildren();
    container.before(panel);

    let result;
    try {
        result = JSON.parse(document.getElementById('skDepartmentCheck')?.value || 'null');
    } catch {
        result = null;
    }

    const valid = Array.isArray(result?.records) && typeof result.incomplete === 'boolean';
    const records = valid ? result.records.filter(record =>
        Number.isSafeInteger(record?.id) && record.id > 0 && typeof record.name === 'string') : [];
    const incomplete = !valid || result.incomplete || records.length !== result.records.length;
    const count = records.length;
    panel.dataset.status = count ? 'error' : incomplete ? 'warning' : 'ok';

    const message = document.createElement('div');
    const title = document.createElement('strong');
    message.append(title);
    panel.append(message);
    if (!count) {
        title.textContent = incomplete
            ? '通知先ユーザの所属を確認できませんでした。'
            : '通知先ユーザの所属に問題はありません。';
        return;
    }

    title.textContent = result.hasMismatch
        ? '通知先ユーザの所属がメール通知設定の「組織」と一致しません。メール通知設定を確認してください。'
        : '通知先ユーザの所属を確認できません。メール通知設定を確認してください。';
    if (incomplete) {
        const note = document.createElement('p');
        note.textContent = '未確認の設定もあります。';
        message.append(note);
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `詳細を確認（${count}件）`;
    button.setAttribute('aria-haspopup', 'dialog');
    const dialog = document.createElement('dialog');
    const heading = document.createElement('h2');
    heading.id = 'mado-department-heading';
    heading.textContent = `確認が必要なメール通知設定（${count}件）`;
    dialog.setAttribute('aria-labelledby', heading.id);
    const help = document.createElement('p');
    help.id = 'mado-department-help';
    help.textContent = '組織名を選ぶと、メール通知設定が別タブで開きます。';
    dialog.setAttribute('aria-describedby', help.id);
    const list = document.createElement('ul');
    for (const record of records) {
        const li = document.createElement('li');
        const link = document.createElement('a');
        link.textContent = record.name || '組織未設定';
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
    dialog.append(heading, help, list, close);
    panel.append(button, dialog);
}
