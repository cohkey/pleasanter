# 完了レコードの期限管理と論理削除

日本時間の記録テーブル用。初期値は候補抽出のみ。`DELETE_ENABLED = true` にすると、ビュー未選択の通常一覧を開くたびに、ログインユーザの権限で最大5件を論理削除する。物理削除は行わない。

## 有効にする前に

- [共通定数](../config/constants.js) を先に読み込む。
- `expiration-candidates.js` と [when-view-processing.js](../events/when-view-processing.js) をセットで差し替える。完了日設定の変更は不要。
- `EXPIRATION_VALUE` と `EXPIRATION_UNIT` は検証用の **1日** が初期値。運用の保存期間を先に確定する。1年なら `1` と `'year'` を指定する。
- `DELETE_ENABLED = false` のまま候補を確認し、削除する場合だけ `true` にする。文字列や数値では削除しない。対象は `context.SiteId` で取得する実行元テーブル。移植時は必ず `false` に戻してから配置する。確認用ビューIDとログサイトIDの設定は従来どおり。
- 一覧のURLを開く、戻る、再読み込みなどで通常GETが発生するたびに処理する。選択行や画面上のフィルタを削除範囲には使わない。既定ビューが常に選択される環境では削除しない。
- 削除前に対象サイト、ID、完了ステータス、完了日、ロック、サイトの削除権限を確認する。レコード権限は `items.Delete` が評価する。先頭1000件までの走査で最大5件を選定。再確認で対象外の行はスキップし、削除の拒否・例外では後続を中断する。成功時だけ件数を表示し、途中失敗時は成功分と中断を表示する。
- 同時実行の排他はない。再取得から削除までの間に更新される可能性がある。同じIDで複数の実行が成功を返すことがあるため表示件数は当該実行の成功応答数。厳密な監査件数として扱わない。並行更新、連動削除、通知、削除前後SS、復元手順を確認するまでは実データで有効にしない。

## 削除候補ビュー（任意）

「テーブルの管理」→「ビュー」で一覧用の「削除候補」を作り、ID、タイトル、ステータス（小項目）、完了日を表示する。絞り込みは空にして、保存したビューの正のIDを `EXPIRATION_PREVIEW_VIEW_ID` に設定する。0なら機能は無効。

「ビュー処理時」のSSが選択中の `view.Id` を確認し、対象ビューだけにステータスと期限の条件を反映する。追加のフィルタは表示件数にのみ影響する。候補にはロック中など削除できない行も含み得る。このビューへの切り替えや再読み込みでは自動削除しない。通常一覧を経由してからビューを切り替える場合、最初の一覧GETで削除が走り得るので、事前確認中は`DELETE_ENABLED = false` にする。

## 2026/12/22 検証結果

- 別の専用テーブルで、falseと文字列の"true"では2件とも保持し、真偽値のtrueでのみ期限切れ1件を論理削除。当日分の保持と1件の削除メッセージを確認。

- Docker版Pleasanter 1.4.23.3の新しい専用記録テーブルで一般ユーザとして操作。Chromeで4件削除のメッセージを確認し、削除済みテーブルと照合。当日・空欄・未完了を保持。
- 続いて7件中5件を削除し、残り2件を候補ビューで確認。ビュー再読み込みでも2件を保持。削除前SSによる拒否では一覧がHTTP 200、ログがerror、削除数は0。拒否解除後に2件を削除し、0件では成功表示なし。検証後は削除を無効化。
- `node --test sk/ServerScripts/expiration/expiration.test.cjs` で16件成功。権限喪失・競合による再取得時の変更・部分失敗はモックで検証。

## 設定

1. ステータス（小項目）を分類B、完了の保存値を `090` にする。日付Vを完了日として有効化し、時刻なし、必須なし、既定値なしとする。一般利用者による書き換えを避け、同じ項目に別の計算や転記を設定しない。
2. 旧版の即時実行SSを置き換える。各イベントで [serverScriptLogger.js](../../../scripts-log/serverScriptLogger.js) と既存の `SCRIPT_LOG_SITE_ID`（ログテーブルのサイトID）を先に読み込む。同一イベントでロガーを二重定義しない。関数定義と呼び出し側は同じスコープに置く。
3. 「作成前」「更新前」で `completion-date.js` を読み込み、各イベントの既存の `runEvent` の配列に次のステップを1回追加する。ステータス確定処理の後に置き、既存のログ設定は維持する。新規完了・再完了は当日、完了継続は保存済みの日付、未完了は空欄。既存の完了日不明データは補完しない。

```javascript
{
    name: 'setCompletionDate',
    label: '完了日の設定',
    action: setCompletionDate
},
```

4. 「ビュー処理時」で `expiration-candidates.js`、[when-view-processing.js](../events/when-view-processing.js) の順に読み込む。前者は関数定義のみ。後者は候補ビューの表示と通常一覧GETの処理を振り分ける。既存のビュー処理がある場合は、候補用の条件で他の処理を止めない。ログ側は [serverScriptLogReceiver.js](../../../scripts-log/serverScriptLogReceiver.js) を「サイト設定の読み込み時」に設定する。ログ作成権限と閲覧範囲を確認する。一覧の既定値は `deferToClient: true`、`enableConsoleLog: true`。通常の候補ログはコンソールに出力し、一覧CSの `on_grid_load` で `runClientEvent` に `includeServerLog: true` とログサイトIDを指定してまとめて保存する。既存の呼び出しがあれば追加不要。CSで取り込まない場合は `deferToClient: false` にしてSSで保存する。
5. 経過期間は EXPIRATION_VALUE（正の整数）と EXPIRATION_UNIT（day、week、month、year）で指定。初期値は1日。月・年は応当日がなければ月末に満了する。例として1月31日完了の1か月後は2月末。

## runEvent移行後の確認（2026/12/21）

- Pleasanter 1.4.23.3で新規完了、解除、再完了を確認。新規・編集画面のGETでは候補ログなし。一覧表示では候補216件のIDと完了日がSQL集計と一致し、0件でもinfoが1件保存された。
- 旧設定の「ビュー処理時」が作成・更新用SSにも残り、共通ロガーの二重定義でエラーになった。実行条件の重複を解消して再検証した。
- `node --test sk/ServerScripts/expiration/expiration.test.cjs` で日付境界、読み込み時の副作用、イベント条件を含む10件が合格。

## 初版の検証結果（2026/12/18）

Docker版 Pleasanter 1.4.23.3 / PostgreSQL 16。専用の記録テーブル 848271、ログ 848272、テストユーザを使用。削除禁止のため検証データは残している。登録・更新はローカル検証用API、一覧は一般ユーザのログインセッションでHTTP GET、保存結果はAPIとDBで確認。SS自体にAPIキーは不要。

- 作成前・更新前で日本時間の当日0時を保存。過去の完了日時を維持し、完了解除時はDBでNULL、再完了時は当日に再設定。空欄がAPIで1899-12-30として見えるため、検索・再確認で除外した。
- 一覧のビュー処理時に実行。新規・編集画面のGETでは候補ログが増えなかった。専用ビューは不要。検索は分類の配列と日付範囲をそれぞれJSON文字列にしてAND指定。日付のみの上限だと当日の深夜以降が漏れるため、翌日0時を上限とし、SSでも日本日付を再確認。検索時の利用者タイムゾーンは日本時間を前提とする。
- 2026/12/18の1日設定で12/17 23時59分59秒を含み、当日・未完了・空欄を除外。100年設定で0件、ログのClassBはinfo、警告なし。1日設定で221件中210件を100件ずつ3回取得。ログのDescriptionB内のIDと完了日の全組が独立したSQL集計と一致。
- 一覧のHTTP応答は各1回の予熱後5回、候補処理なしで15、15、15、15、14ms、ありで122、133、123、126、140ms。ブラウザ描画、同時操作、本番規模は未測定。候補の件数に応じて同期処理とログ容量が増える。
- 取得は一覧1回につき先頭1000件まで。上限到達はinfoに明記。自動継続なし。サーバの取得上限が100件未満ならpageSizeも合わせて下げる。並行更新中のページ間の一貫性は保証しない。1000件でのログ欄の長さ・処理時間は未検証。
- Node.jsで `node --test sk/ServerScripts/expiration/expiration.test.cjs` を実行し8件合格。週・月・年、月末・うるう年と日本時間の境界は模擬時計による確認。

## 公式資料

[実行条件](https://pleasanter.org/ja/manual/developers-guide/server-script/basics/server-script-conditions/)、
[items.Get](https://www.pleasanter.org/ja/manual/developers-guide/server-script/items/server-script-items-get/)、
[ColumnFilterHash](https://www.pleasanter.org/ja/manual/developers-guide/json-data-layout/api-view/api-view-columnfilter/)
