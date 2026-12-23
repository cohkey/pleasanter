# SK

| 機能 | サーバスクリプト | 実行条件 |
| --- | --- | --- |
| [リアルタイム通知](notification/README.md) | [realtime-notification.js](notification/realtime-notification.js) | 更新後 |
| [通知先の所属チェック](notification/README.md) | [group-validation.js](group-validation/group-validation.js) | 更新後は必須。ビュー処理時は任意 |
| [完了日の設定](expiration/README.md) | [completion-date.js](expiration/completion-date.js) | 作成前・更新前 |
| [期限切れレコードの抽出・削除](expiration/README.md) | [expiration-candidates.js](expiration/expiration-candidates.js)、[when-view-processing.js](events/when-view-processing.js) | ビュー処理時 |

共通の [ScriptLogger](../scripts-log/) と [サイトIDマップ](../site-id-map/) はリポジトリ直下に置く。各機能の設定手順は上のリンクから確認できる。

## テスト

リポジトリ直下で実行する。

```sh
node --test sk/notification/test/realtime-notification.test.cjs sk/expiration/expiration.test.cjs
```
