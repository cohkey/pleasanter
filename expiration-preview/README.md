# 完了日と削除候補の検証（2026/12/18）

対象は日本時間で運用する記録テーブル。候補は経過日数による参考情報で、削除権限の判定や削除は行わない。業務テーブルへの適用なし。

## 設定

1. ステータス（小項目）を分類B、完了の保存値を `090` にする。日付Vを完了日として有効化し、時刻なし、必須なし、既定値なしとする。一般利用者による書き換えを避け、同じ項目に別の計算や転記を設定しない。
2. 旧版の即時実行SSを置き換える。各イベントで [serverScriptLogger.js](../scripts-log/serverScriptLogger.js) と既存の `SCRIPT_LOG_SITE_ID`（ログテーブルのサイトID）を先に読み込む。同一イベントでロガーを二重定義しない。関数定義と呼び出し側は同じスコープに置く。
3. 「作成前」「更新前」で `completion-date.js` を読み込み、各イベントの既存の `runEvent` の配列に次のステップを1回追加する。ステータス確定処理の後に置き、既存のログ設定は維持する。新規完了・再完了は当日、完了継続は保存済みの日付、未完了は空欄。既存の完了日不明データは補完しない。

```javascript
{
    name: 'setCompletionDate',
    label: '完了日の設定',
    action: setCompletionDate
},
```

4. 「ビュー処理時」で `expiration-candidates.js`、`when-view-processing.js` の順に読み込む。前者は関数定義のみ。後者は一覧の通常GETに限りイベントを呼び出す。既存のビュー処理がある場合は、候補用の条件で他の処理を止めない。ログ側は [serverScriptLogReceiver.js](../scripts-log/serverScriptLogReceiver.js) を「サイト設定の読み込み時」に設定する。ログ作成権限と閲覧範囲を確認する。候補は `deferToClient: false` で一覧表示ごとに1件のログにまとめる。再表示時は再記録する。
5. 経過期間は EXPIRATION_VALUE（正の整数）と EXPIRATION_UNIT（day、week、month、year）で指定。初期値は1日。月・年は応当日がなければ月末に満了する。例として1月31日完了の1か月後は2月末。

## runEvent移行後の確認（2026/12/21）

- Pleasanter 1.4.23.3で新規完了、解除、再完了を確認。新規・編集画面のGETでは候補ログなし。一覧表示では候補216件のIDと完了日がSQL集計と一致し、0件でもinfoが1件保存された。
- 旧設定の「ビュー処理時」が作成・更新用SSにも残り、共通ロガーの二重定義でエラーになった。実行条件の重複を解消して再検証した。
- `node --test expiration-preview/expiration.test.cjs` で日付境界、読み込み時の副作用、イベント条件を含む10件が合格。

## 初版の検証結果（2026/12/18）

Docker版 Pleasanter 1.4.23.3 / PostgreSQL 16。専用の記録テーブル 848271、ログ 848272、テストユーザを使用。削除禁止のため検証データは残している。登録・更新はローカル検証用API、一覧は一般ユーザのログインセッションでHTTP GET、保存結果はAPIとDBで確認。SS自体にAPIキーは不要。

- 作成前・更新前で日本時間の当日0時を保存。過去の完了日時を維持し、完了解除時はDBでNULL、再完了時は当日に再設定。空欄がAPIで1899-12-30として見えるため、検索・再確認で除外した。
- 一覧のビュー処理時に実行。新規・編集画面のGETでは候補ログが増えなかった。専用ビューは不要。検索は分類の配列と日付範囲をそれぞれJSON文字列にしてAND指定。日付のみの上限だと当日の深夜以降が漏れるため、翌日0時を上限とし、SSでも日本日付を再確認。検索時の利用者タイムゾーンは日本時間を前提とする。
- 2026/12/18の1日設定で12/17 23時59分59秒を含み、当日・未完了・空欄を除外。100年設定で0件、ログのClassBはinfo、警告なし。1日設定で221件中210件を100件ずつ3回取得。ログのDescriptionB内のIDと完了日の全組が独立したSQL集計と一致。
- 一覧のHTTP応答は各1回の予熱後5回、候補処理なしで15、15、15、15、14ms、ありで122、133、123、126、140ms。ブラウザ描画、同時操作、本番規模は未測定。候補の件数に応じて同期処理とログ容量が増える。
- 取得は一覧1回につき先頭1000件まで。上限到達はinfoに明記。自動継続なし。サーバの取得上限が100件未満ならpageSizeも合わせて下げる。並行更新中のページ間の一貫性は保証しない。1000件でのログ欄の長さ・処理時間は未検証。
- Node.jsで `node --test expiration-preview/expiration.test.cjs` を実行し8件合格。週・月・年、月末・うるう年と日本時間の境界は模擬時計による確認。

## 公式資料

[実行条件](https://pleasanter.org/ja/manual/developers-guide/server-script/basics/server-script-conditions/)、
[items.Get](https://www.pleasanter.org/ja/manual/developers-guide/server-script/items/server-script-items-get/)、
[ColumnFilterHash](https://www.pleasanter.org/ja/manual/developers-guide/json-data-layout/api-view/api-view-columnfilter/)
