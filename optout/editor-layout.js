/*
変更履歴
2026/12/07
・編集画面の既存項目をセクション内で業務別にまとめる。
・対象テーブルのサイトIDを設定箇所にまとめる。
*/
(() => {
    'use strict';

    const targetSiteId = '848090';
    const rootSelector = '#FieldSetGeneral';
    const layout = [
        ['SectionFields1', [
            ['契約情報', 'mado-subsection-full mado-subsection-three-columns', ['Status', 'ClassC', 'ClassA']],
            ['需要者・地点情報', '', ['ClassB', 'ClassD', 'ClassF', 'ClassE', 'ClassG']],
            ['請求先情報', '', ['ClassH', 'ClassI', 'ClassJ', 'ClassK']],
            ['工事・その他情報', 'mado-subsection-full mado-subsection-three-columns', ['ClassL', 'DateA', 'ClassM', 'ClassN', 'ClassO', 'DateB']]
        ]],
        ['SectionFields2', [
            ['契約確認', 'mado-subsection-contract', ['ClassP', 'ClassQ', 'ClassR', 'ClassS']],
            ['受付・不備確認', '', ['DateC', 'ClassV', 'ClassW']]
        ]],
        ['SectionFields3', [
            ['小売事業者確認', 'mado-subsection-checks', ['ClassT', 'CheckA', 'CheckB']],
            ['申込・連絡状況', 'mado-subsection-checks', ['ClassU', 'CheckC']]
        ]],
        ['SectionFields4', [
            ['請求処理', 'mado-subsection-checks', ['CheckD', 'CheckE', 'CheckG']],
            ['入金・領収書処理', 'mado-subsection-checks', ['CheckF', 'CheckH', 'CheckI', 'CheckJ']]
        ]]
    ];

    function arrangeEditor() {
        const root = document.querySelector(rootSelector);
        if (!root || document.getElementById('SiteId')?.value !== targetSiteId) return;
        root.classList.add('mado-demand-editor');

        for (const [sectionId, definitions] of layout) {
            const section = root.querySelector('#' + sectionId);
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

            definitions.forEach(([, , columns], index) => {
                const group = container.children[index];
                const fields = columns.map(column => section.querySelector('#Results_' + column + 'Field')).filter(Boolean);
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
