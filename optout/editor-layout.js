/*
変更履歴
2026/12/07
・編集画面の既存項目をセクション内で業務別にまとめる。
・対象テーブルのサイトIDを設定箇所にまとめる。
・セクション名と項目の表示名で配置し、物理名への依存をなくす。
・登録先のテーブルを画面から判定し、留意事項と支払期日の表示名に対応する。
*/
(() => {
    'use strict';

    // Ajax遷移後も、スクリプトを読み込んだテーブル内に適用する。
    const siteId = document.getElementById('SiteId')?.value;
    if (!siteId) return;
    const rootSelector = '#FieldSetGeneral';
    const layout = [
        ['基本情報', [
            ['契約情報', 'mado-subsection-full mado-subsection-three-columns', ['ステータス', '契約主体', '申込種別']],
            ['需要者・地点情報', '', ['地点番号', '需要者名（発電者名）', '住所', '電話番号', 'メールアドレス']],
            ['請求先情報', '', ['請求先', '請求先（カナ）', '請求先の電話番号', '請求先のメールアドレス']],
            ['工事・その他情報', 'mado-subsection-full mado-subsection-three-columns', ['工事希望', '工事希望年月日', '工事希望時間帯', '留意事項', '同意事項', '支払期日']]
        ]],
        ['申込受付', [
            ['契約確認', 'mado-subsection-contract', ['契約状態', '関連契約', '同一住所・同一名義', '関連契約申込']],
            ['受付・不備確認', '', ['申込受付年月日', '申込内容不備', '不備詳細']]
        ]],
        ['小売確認', [
            ['小売事業者確認', 'mado-subsection-checks', ['発電契約・送配電', '小売・発電契約者確認メール送付済み', '小売・発電契約者確認メール返信済み']],
            ['申込・連絡状況', 'mado-subsection-checks', ['申込受付状況', '受付時の需要者へメール送付済み']]
        ]],
        ['請求入金', [
            ['請求処理', 'mado-subsection-checks', ['請求書作成に必要な情報', 'COMPASSにて請求書発行・入金確認済み', 'オプトアウト 不要等を確認']],
            ['入金・領収書処理', 'mado-subsection-checks', ['COMPASSにて入金確認済み', '小売へ入金確認メール送付', '未収金確認済み', 'COMPASSにて領収書発行処理']]
        ]]
    ];

    const inputWidths = {
        'ステータス': 'status',
        '電話番号': 'compact',
        '請求先の電話番号': 'compact',
        '需要者名（発電者名）': 'wide',
        '住所': 'wide',
        'メールアドレス': 'wide',
        '請求先': 'wide',
        '請求先（カナ）': 'wide',
        '請求先のメールアドレス': 'wide',
        '不備詳細': 'wide'
    };

    function indexByLabel(elements, labelSelector) {
        const index = new Map();
        for (const element of elements) {
            const label = element.querySelector(labelSelector)?.textContent.trim();
            // 同じ範囲に同名の候補があれば、意図しない場所に移動させない。
            if (label) index.set(label, index.has(label) ? null : element);
        }
        return index;
    }

    function arrangeEditor() {
        const root = document.querySelector(rootSelector);
        if (!root || document.getElementById('SiteId')?.value !== siteId) return;
        root.classList.add('mado-demand-editor');

        const sectionIndex = indexByLabel(
            root.querySelectorAll(':scope > .tabs-panel-inner > .section-fields-container'),
            ':scope > div > .field-section'
        );
        sectionIndex.get('COMPASS入力・工事')?.querySelector(':scope > .section-fields')
            ?.classList.add('mado-construction-section');

        for (const [sectionLabel, definitions] of layout) {
            const section = sectionIndex.get(sectionLabel)?.querySelector(':scope > .section-fields');
            if (!section) continue;

            let container = section.querySelector(':scope > .mado-subsections');
            if (!container) {
                container = document.createElement('div');
                container.className = 'mado-subsections';
                for (const [title, className] of definitions) {
                    const group = document.createElement('div');
                    group.className = ['mado-subsection', className].filter(Boolean).join(' ');
                    const heading = document.createElement('h3');
                    heading.className = 'mado-subsection-title';
                    heading.textContent = title;
                    group.append(heading);
                    container.append(group);
                }
                section.prepend(container);
            }

            const fieldIndex = indexByLabel(
                section.querySelectorAll(':scope > [id$="Field"], .mado-subsection > [id$="Field"]'),
                ':scope > .field-label > label, :scope > .field-control .check-option .check-text'
            );
            definitions.forEach(([, , labels], index) => {
                const group = container.children[index];
                const fields = labels.flatMap(label => {
                    const field = fieldIndex.get(label);
                    if (!field) return [];
                    const width = inputWidths[label];
                    if (width) field.dataset.madoInputWidth = width;
                    return [field];
                });
                // 途中で表示名が変わった項目は標準のセクションに戻す。
                for (const field of Array.from(group.children).slice(1)) {
                    if (!fields.includes(field)) {
                        delete field.dataset.madoInputWidth;
                        section.append(field);
                    }
                }
                // 標準ラッパーごと移動し、入力要素と既存のイベントを維持する。
                if (fields.some((field, position) => field !== group.children[position + 1])) {
                    group.append(...fields);
                }
                const groupVisible = getComputedStyle(group).visibility === 'visible';
                const hidden = fields.every(field => {
                    const style = getComputedStyle(field);
                    return field.hidden || style.display === 'none' || (groupVisible && style.visibility === 'hidden');
                });
                if (group.hidden !== hidden) group.hidden = hidden;
            });
        }
    }

    // Ajaxによるセクションの差し替えと項目の表示切替を、標準イベントを上書きせずに反映する。
    const observerKey = 'madoDemandEditorObserver';
    document[observerKey]?.disconnect();
    const observer = new MutationObserver(records => {
        if (records.some(record => record.target instanceof Element && (
            (record.type === 'attributes' && record.target.matches(rootSelector + ' [id$="Field"]')) ||
            (record.type === 'childList' && (
                record.target.closest(rootSelector) ||
                Array.from(record.addedNodes).some(node =>
                    node instanceof Element && (node.matches(rootSelector) || node.querySelector(rootSelector)))
            ))
        ))) arrangeEditor();
    });
    observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'hidden']
    });
    document[observerKey] = observer;
    arrangeEditor();
})();
