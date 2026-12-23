# SK

| 機能 | サーバスクリプト | 実行条件 |
| --- | --- | --- |
| [リアルタイム通知](notification/README.md) | [realtime-notification.js](notification/realtime-notification.js) | 更新後 |
| [通知先の所属チェック](notification/README.md) | [group-validation.js](group-validation/group-validation.js) | 更新後は必須。一覧は画面表示の前 |
| [完了日の設定](expiration/README.md) | [completion-date.js](expiration/completion-date.js) | 作成前・更新前 |
| [期限切れレコードの抽出・削除](expiration/README.md) | [expiration-candidates.js](expiration/expiration-candidates.js)、[when-view-processing.js](events/when-view-processing.js) | ビュー処理時 |

共通の [ScriptLogger](../scripts-log/) と [サイトIDマップ](../site-id-map/) はリポジトリ直下に置く。各機能の設定手順は上のリンクから確認できる。

## 環境設定

[constants.js](config/constants.js) を共通SSとして各機能より先に読み込む。実値はPleasanter側だけで設定する。旧SSの同名定数は削除し、CS側のログ定数は残す。

| 設定 | 入れる値 |
| --- | --- |
| SCRIPT_LOG_SITE_ID | 既存のスクリプトログ保存先サイトID（数値）。0のまま使わない |
| NSC_DEPT_CODE | 全支社を確認する組織のDeptCode（文字列）。空なら全支社表示なし |
| FIXED_ORGANIZATION_CODES | 旧通知SSから許可コードを文字列配列で移す。空なら固定組織を許可しない |
| NOTIFICATION_TEST_MODE / NOTIFICATION_DEBUG | trueで送信停止 / trueで詳細ログ |
| EXPIRATION_VALUE / EXPIRATION_UNIT | 保持期間の数と単位。初期値は検証用の1日 |
| EXPIRATION_PREVIEW_VIEW_ID | 削除候補ビューID。0で無効 |
| DELETE_ENABLED | 初期値false。保持期間と候補を確認するまで変更しない |

## 一覧の所属チェック

1. 「画面表示の前」で定数、既存のサイトIDマップとSSロガー、通知本体、所属チェックを読み込む。既存の before-display の runEvent の処理配列に次の要素を追加する。通知送信イベントは更新後だけに残す。

```js
{
    name: 'checkNotificationDepartmentsOnGrid',
    label: '通知先ユーザの所属チェック',
    action: checkNotificationDepartmentsOnGrid
}
```

2. 一覧のスクリプトに [表示用CS](group-validation/group-validation-display.js) を登録し、既存の `$p.events.on_grid_load` の先頭に `displayNotificationDepartmentsOnGrid();` を追加する。スタイルの一覧に [CSS](group-validation/group-validation.css) を登録する。
3. ビュー処理時のイベントを同梱版に更新し、旧一覧チェックを外す。更新後も共通定数、通知本体、所属チェックをセットで反映する。

通常の一覧GETで、閲覧できるメール通知設定の先頭100件をID順で取得する。101件目があれば確認未完了。ユーザ数にはこの上限を適用しない。直接アドレスは除外する。一般はログイン組織と設定のClassEの組織名を「_」で分割し、先頭2要素が一致する支社を確認する。NSCは支社で絞らない。支社不明時は一般に対象名を開示しない。

「詳細」の組織名から設定レコードを別タブで開く。氏名は不一致時の診断ログに含むため、ログ閲覧権限に注意する。修正後は元の一覧を再読み込みする。削除が有効な場合は通常一覧の再読み込みで期限処理も動く。

## テスト

リポジトリ直下で実行する。

```sh
node --test sk/group-validation/group-validation.test.cjs sk/notification/test/realtime-notification.test.cjs sk/expiration/expiration.test.cjs
```
