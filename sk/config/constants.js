/**
 * 変更履歴
 * 2026/12/23
 * ・SKの環境別設定を集約。実値はPleasanter上だけで設定する
 */
const SCRIPT_LOG_SITE_ID = 0; // SSログの保存先サイトID
const NSC_DEPT_CODE = ''; // 空なら全支社表示を許可しない
const FIXED_ORGANIZATION_CODES = []; // 固定組織として許可する組織コードの文字列配列
const NOTIFICATION_TEST_MODE = true; // falseで実送信
const NOTIFICATION_DEBUG = false;

const EXPIRATION_VALUE = 1;
const EXPIRATION_UNIT = 'day'; // day, week, month, year
const EXPIRATION_PREVIEW_VIEW_ID = 0; // 0は確認用ビュー未使用
const DELETE_ENABLED = false; // trueで通常一覧から論理削除
