/*
変更履歴
2026/12/09
・電話番号の入力幅をメールアドレスと同じミディアムに揃える。
・契約情報の申込種別の下に担当者を配置する。
・添付欄を工事の直後に独立して表示する配置に戻す。

2026/12/08
・工事セクションと添付欄の配置を追加する。
・契約情報の配置と、申込受付・小売確認・請求入金の表示名を更新する。
・項目の照合方法と再描画時の処理にコメントを追加する。
・ステータスと工事の日付欄の幅を揃え、申込受付の項目構成を修正する。
・入力幅を3段階で指定できるようにし、広い画面では編集領域を中央に寄せる。
・添付ファイル欄を工事セクションの外に配置する。
・契約情報を3列にし、右列にエリア・支社名・店所を追加する。
・工事・その他情報を工事希望、留意・同意事項、支払期日の3列に分ける。
・項目の列と順番をレイアウト定義に直接記載する。
・添付ファイルの標準セクション追加に合わせ、添付欄を移動する処理を削除する。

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
    const fieldLabelSelector = ':scope > .field-label > label, :scope > .field-control .check-option .check-text';

    // 各グループの項目を左の列から並べ、各列には表示名を上から順に書く
    const layout = [
        ['基本情報', [
            ['契約情報', 'mado-subsection-full mado-subsection-three-columns', [
                ['ステータス', '申込種別', '担当者'],
                ['地点番号', '契約主体'],
                ['エリア', '支社名', '店所']
            ]],
            ['需要者情報', '', [['需要者名（発電者名）', '住所', '電話番号', 'メールアドレス']]],
            ['請求先情報', '', [['請求先', '請求先（カナ）', '請求先の電話番号', '請求先のメールアドレス']]],
            ['工事・その他情報', 'mado-subsection-full mado-subsection-three-columns', [
                ['工事希望', '工事希望年月日', '工事希望時間帯'],
                ['留意事項', '同意事項'],
                ['支払期日']
            ]]
        ]],
        ['申込受付', [
            ['契約確認', 'mado-subsection-contract', [[
                '契約状態', '関連契約', '関連契約申込', '同一住所・同一名義の需要家・発電契約', '申込関連付け実施'
            ]]],
            ['受付・不備確認', '', [['申込内容不備', '不備詳細']]]
        ]],
        ['小売確認', [
            ['小売事業者確認', 'mado-subsection-checks', [['発電契約・送配電', '小売・発電契約者確認メール送付済み', '小売・発電契約者確認メール返信済み']]],
            ['申込・連絡状況', 'mado-subsection-checks', [['申込受付可否', '受付否の需要者へメール送付済み']]]
        ]],
        ['請求入金', [
            ['請求・入金確認', 'mado-subsection-checks', [[
                '請求書作成に必要な情報をCOMPASSに入力', 'COMPASSにて請求書を需要家へ連絡済み',
                'COMPASSにて入金を確認済み', 'オプトアウト不成立を確認'
            ]]],
            ['取消・回収・計上', 'mado-subsection-checks', [[
                '小売へ申込取消メール送付済み', '小売（需要家？）へ申込取消メール送付済み',
                '未収取込を実施済み', 'COMPASSにて収益計上登録実施済み'
            ]]]
        ]],
        ['工事', [
            ['工事日程調整', 'mado-subsection-checks', [[
                '工事希望日の確認', '希望日での工事実施可否', '工事日調整済', '小売事業者に工事予定日を連絡完了'
            ]]],
            ['工事手配・登録', 'mado-subsection-checks', [[
                '計器取替工事', 'RSにて出向登録が完了', '異動登録完了'
            ]]]
        ]]
    ];

    // 幅を指定した項目だけ、所属グループの基準幅を上書きする
    const inputWidths = {
        'ステータス': 'medium',
        '地点番号': 'medium',
        '契約主体': 'medium',
        '申込種別': 'medium',
        '担当者': 'medium',
        'エリア': 'medium',
        '支社名': 'medium',
        '店所': 'medium',
        '電話番号': 'medium',
        '請求先の電話番号': 'medium',
        'メールアドレス': 'medium',
        '請求先のメールアドレス': 'medium',
        '需要者名（発電者名）': 'large',
        '住所': 'large',
        '請求先': 'large',
        '請求先（カナ）': 'large',
        '不備詳細': 'large'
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
        const panel = root?.querySelector(':scope > .tabs-panel-inner');
        if (!panel || document.getElementById('SiteId')?.value !== siteId) return;
        root.classList.add('mado-demand-editor');

        const sectionIndex = indexByLabel(
            panel.querySelectorAll(':scope > .section-fields-container'),
            ':scope > div > .field-section'
        );

        for (const [sectionLabel, definitions] of layout) {
            const section = sectionIndex.get(sectionLabel)?.querySelector(':scope > .section-fields');
            if (!section) continue;

            // Ajax後も既存のグループを再利用し、見出しの重複を防ぐ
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

            // グループ内の項目と、Ajaxで標準セクション側に追加された項目の両方を照合する
            const fieldIndex = indexByLabel(
                section.querySelectorAll(':scope > [id$="Field"], .mado-subsection > [id$="Field"]'),
                fieldLabelSelector
            );
            definitions.forEach(([, , columns], index) => {
                const group = container.children[index];
                const fields = [];
                for (const [columnIndex, labels] of columns.entries()) {
                    for (const label of labels) {
                        const field = fieldIndex.get(label);
                        if (!field) continue;
                        const width = inputWidths[label];
                        if (width) field.dataset.madoInputWidth = width;
                        // 未設定や非表示の項目があっても、指定した列を維持する
                        if (columns.length > 1) field.dataset.madoSubsectionColumn = columnIndex + 1;
                        fields.push(field);
                    }
                }
                // 途中で表示名が変わった項目は標準のセクションに戻す。
                const groupedFields = Array.from(group.querySelectorAll(':scope > [id$="Field"]'));
                for (const field of groupedFields) {
                    if (!fields.includes(field)) {
                        delete field.dataset.madoInputWidth;
                        delete field.dataset.madoSubsectionColumn;
                        section.append(field);
                    }
                }
                // 標準ラッパーごと移動し、入力要素と既存のイベントを維持する。
                if (fields.some((field, position) => field !== groupedFields[position])) {
                    group.append(...fields);
                }
                // 初期描画で画面全体が非表示の場合は、継承された非表示を項目固有の状態と区別する
                const groupVisible = getComputedStyle(group).visibility === 'visible';
                const hidden = fields.every(field => {
                    const style = getComputedStyle(field);
                    return field.hidden || style.display === 'none' || (groupVisible && style.visibility === 'hidden');
                });
                if (group.hidden !== hidden) group.hidden = hidden;
            });
        }

        const construction = sectionIndex.get('工事');
        const attachment = indexByLabel(
            panel.querySelectorAll(':scope > [id$="Field"]'),
            fieldLabelSelector
        ).get('添付ファイルA');
        // セクション外に設定した標準の添付欄を、工事の直後に表示する
        if (construction && attachment && construction.nextElementSibling !== attachment) {
            construction.after(attachment);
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
