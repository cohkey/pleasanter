# 完了日と削除候補の検証（2026/12/18）

対象は日本時間で運用する記録テーブル。候補は経過日数による参考情報で、削除権限の判定や削除は行わない。業務テーブルへの適用なし。

## 設定

1. ステータス（小項目）を分類B、完了の保存値を `090` にする。日付Vを完了日として有効化し、時刻なし、必須なし、既定値なしとする。一般利用者による書き換えを避け、同じ項目に別の計算や転記を設定しない。
2. `completion-date.js` を「作成前」「更新前」の両方に登録。ステータスを決める既存処理があればその後で実行する。新規完了・再完了は当日、完了継続は保存済みの日付、未完了は空欄。既存の完了日不明データは補完しない。
3. 業務側の「ビュー処理時」に既存の [serverScriptLogger.js](https://github.com/cohkey/pleasanter/blob/899dd8cb03e7a0aaf651c8002a0e4e2399f7c604/scripts-log/serverScriptLogger.js) とログサイト設定を読み込み、その後に `expiration-candidates.js` を置く。検証では同じSS内で順に連結した。既に読み込む環境では二重定義しない。既定の1234を使用せず、既存の設定または `setScriptLogConfig({ logSiteId: 実際のログサイトID })` を使用。
4. ログ側は [serverScriptLogReceiver.js](https://github.com/cohkey/pleasanter/blob/899dd8cb03e7a0aaf651c8002a0e4e2399f7c604/scripts-log/serverScriptLogReceiver.js) を「サイト設定の読み込み時」に設定する。閲覧者のログ作成権限と、ログ詳細の閲覧範囲を確認する。CS集約には渡さず、一覧の通常GETごとに1件保存する。再表示すれば同じ候補も再記録する。
5. 経過期間は EXPIRATION_VALUE（正の整数）と EXPIRATION_UNIT（day、week、month、year）で指定。初期値は1日。月・年は応当日がなければ月末に満了する。例として1月31日完了の1か月後は2月末。

## 検証結果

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
