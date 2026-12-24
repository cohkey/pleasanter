/**
 * 変更履歴
 * 2026/12/24
 * ・一覧の全支社表示を許可する組織コードとユーザIDを個別に設定
 * 2026/12/23
 * ・SKの環境別設定を集約。実値はPleasanter上だけで設定する
 */
const SCRIPT_LOG_SITE_ID = 0; // SSログの保存先サイトID
// 一覧の所属チェックで全支社を表示する対象（いずれかに一致）
const GROUP_CHECK_ALL_DEPT_CODES = []; // NSCなどの組織コード（文字列）
const GROUP_CHECK_ALL_USER_IDS = []; // 個別に許可するユーザID（数値）
const FIXED_ORGANIZATION_CODES = []; // 固定組織として許可する組織コードの文字列配列
const NOTIFICATION_TEST_MODE = true; // falseで実送信
const NOTIFICATION_DEBUG = false;

const EXPIRATION_VALUE = 1;
const EXPIRATION_UNIT = 'day'; // day, week, month, year
const EXPIRATION_PREVIEW_VIEW_ID = 0; // 0は確認用ビュー未使用
const DELETE_ENABLED = false; // trueで通常一覧から論理削除
