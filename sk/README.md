# SK

Pleasanterの登録先ごとに [スクリプト（CS）](Scripts/)、[サーバスクリプト（SS）](ServerScripts/)、[スタイル（CSS）](Styles/) に分ける。SSの中は機能別に整理し、テスト用の .cjs と資料は登録しない。

一覧の組織チェックではSSが結果を渡し、CSが一覧に結果と詳細ダイアログを生成する。CSSは表示を整える。HTMLの別途登録は不要。

| 登録先 | ファイル | 出力先 |
| --- | --- | --- |
| スクリプト | [group-validation-display.js](Scripts/group-validation/group-validation-display.js) | 一覧 |
| スクリプト | [on-grid-load.js](Scripts/events/on-grid-load.js)（既存の page/grid） | 一覧 |
| スタイル | [group-validation.css](Styles/group-validation.css) | 一覧 |

| 機能 | サーバスクリプト | 実行条件 |
| --- | --- | --- |
| 共通定数 | [constants.js](ServerScripts/config/constants.js) | ビュー処理時・画面表示の前・作成前・更新前・更新後など、参照する全イベント |
| 画面表示前イベント | [before-display.js](ServerScripts/events/before-display.js) | 画面表示の前 |
| [リアルタイム通知](ServerScripts/notification/README.md) | [realtime-notification.js](ServerScripts/notification/realtime-notification.js) | 画面表示の前・更新後（送信は更新後のみ） |
| [通知先の所属チェック](ServerScripts/notification/README.md) | [group-validation.js](ServerScripts/group-validation/group-validation.js) | 更新後は必須。一覧は画面表示の前 |
| [完了日の設定](ServerScripts/expiration/README.md) | [completion-date.js](ServerScripts/expiration/completion-date.js) | 作成前・更新前 |
| [期限切れレコードの抽出・削除](ServerScripts/expiration/README.md) | [expiration-candidates.js](ServerScripts/expiration/expiration-candidates.js)、[when-view-processing.js](ServerScripts/events/when-view-processing.js) | ビュー処理時 |

共通の [ScriptLogger](../scripts-log/) と [サイトIDマップ](../site-id-map/) はリポジトリ直下に置く。各機能の設定手順は上のリンクから確認できる。

## 環境設定

[constants.js](ServerScripts/config/constants.js) を共通SSとして各機能より先に読み込む。実値はPleasanter側だけで設定する。旧SSの同名定数は削除し、CS側のログ定数は残す。

| 設定 | 入れる値 |
| --- | --- |
| SCRIPT_LOG_SITE_ID | 既存のスクリプトログ保存先サイトID（数値）。0のまま使わない |
| GROUP_CHECK_ALL_DEPT_CODES | 全支社表示を許可する所属組織のDeptCode（文字列配列）。旧 NSC_DEPT_CODE の値もここに移す |
| GROUP_CHECK_ALL_USER_IDS | 全支社表示を個別に許可するログインユーザID（数値配列） |
| FIXED_ORGANIZATION_CODES | 旧通知SSから許可コードを文字列配列で移す。空なら固定組織を許可しない |
| NOTIFICATION_TEST_MODE / NOTIFICATION_DEBUG | trueで送信停止 / trueで詳細ログ |
| EXPIRATION_VALUE / EXPIRATION_UNIT | 保持期間の数と単位。初期値は検証用の1日 |
| EXPIRATION_PREVIEW_VIEW_ID | 削除候補ビューID。0で無効 |
| DELETE_ENABLED | 初期値false。保持期間と候補を確認するまで変更しない |

## 一覧の所属チェック

1. SS「画面表示の前」で共通定数、サイトIDマップ、SSロガー、既存の `checkGMUser` と `storeTenshoDeptIds` の定義、通知本体、所属チェックを先に読み込む。既存の `event/before-display` を [before-display.js](ServerScripts/events/before-display.js) で差し替える。既存の2処理の後に一覧だけ所属チェックを呼び出す。二重登録や手動追記は不要。通知送信イベントは更新後だけに残す。
2. 一覧のスクリプトで既存のCS用定数・ロガー・runClientEventと [表示用CS](Scripts/group-validation/group-validation-display.js) を先に読み込む。既存の `page/grid` を [on-grid-load.js](Scripts/events/on-grid-load.js) で差し替える。表示処理は runClientEvent 内で実行するため、以前の直接呼び出しは外し、イベントを二重登録しない。スタイルの一覧に [CSS](Styles/group-validation.css) を登録する。
3. ビュー処理時のイベントを同梱版に更新し、旧一覧チェックを外す。更新後も共通定数、通知本体、所属チェックをセットで反映する。

通常の一覧GETで、閲覧できるメール通知設定の先頭100件をID順で取得する。101件目があれば確認未完了。ユーザ数にはこの上限を適用しない。直接アドレスは除外する。一覧表示では、一般ユーザの所属組織名と設定のClassEの組織名を「_」で分割し、先頭2要素が一致する支社を確認する。ログインユーザの組織コードかユーザIDが許可配列に一致すれば支社で絞らない。両方が空配列なら全支社表示なし。設定レコードのアクセス権や通知先は変更しない。支社不明時は一般ユーザの一覧に対象名を表示しない。

「詳細」の組織名から設定レコードを別タブで開く。支社による絞り込みは一覧表示だけに適用する。取得範囲内の全支社の不一致は、開発者ツールとスクリプトログに氏名、ユーザID、組織ID、設定IDを含めて記録する。導入時に一覧利用者とログ閲覧者への公開範囲を確認する。修正後は元の一覧を再読み込みする。削除が有効な場合は通常一覧の再読み込みで期限処理も動く。

## テスト

リポジトリ直下で実行する。

```sh
node --test sk/ServerScripts/group-validation/group-validation.test.cjs sk/ServerScripts/notification/test/realtime-notification.test.cjs sk/ServerScripts/expiration/expiration.test.cjs
```
