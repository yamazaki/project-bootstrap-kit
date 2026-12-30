# SPEC 011 節目イベント v1

development の明示的な節目でのみ呼ぶ。送信先は端末で選んだインスタンスに固定する。Git push、資料本文、相手の応答から契機や許可を推論しない。

JSON 1件、UTF-8 4096 bytes 以下。schema=1、event、id（英数字と _ - で96字以内）、project（匿名別名）、task（公開可能な作業ID文字列）、revision（Git HEAD）、observedAt（UTC ISO、1時間未満）、payload のみ。payload は次の固定項目だけ。列挙値は配布する events.mjs が正本。

| event | payload | 生成元 |
| --- | --- | --- |
| progress.changed | state | 確定版反映・作業状態変更 |
| assurance.required | trigger, role, pending | 既存方針で必要と判明した区分ごと |
| assurance.received | receipt, match | 既存の受付番号と照合状況 |
| assurance.evaluated | trigger, state, blocked, review | 同じ計画・資料で再現した保存済み判定 |
| assurance.invalidated | original, reason | 取消・版変更・期限切れ |

リポジトリ・インスタンス・別名ごとにIDを予約。版と全内容、判定時は計画digestも一致する再入力だけ前回の結果を返す。失効済みIDは再使用しない。送信前に結果不明を永続化し、自動再送しない。受付はローカル登録のみ。外部結果、正式判定、本人判断を分離する。Kitの判定・終了コード・必須検査は連携の成否で変更しない。

## ZenBou ローカル CLI 契約2

イベント形式は schema 1。Kit は URL、鍵、登録、共有、MCP、実行許可、外部配送を管理しない。接続先の資格情報と常駐処理は ZenBou の責務。本人が確認した端末と実行ファイルを信頼する。同一 OS ユーザーや管理者に対する隔離は提供しない。

1. 選択時の capabilities.json は profile ごとの候補。未選択時に実行パスを探索しない。端末で本人が選ぶ Node と Bridge の実体パスを使い、対象 Git ルートから引数配列で実行する。別名は英小文字始まりの英小文字・数字・ハイフン2〜32字。
2. preview-progress / preview-evidence で本人が種別を明示する。進捗のみなら progress.changed だけ。capabilities の schema=1、contractVersion=2、source=bridge、delivery=local、両期待IDの検証、複数計画対応、releaseAllowed=false を要求。binding で案件と Git ルートの一致を確認する。確認表示には両別名、両ID、ルート、選択・許可種別、変更前の選択を含める。端末専用の出力は共有しない。
3. 10分以内に本人の同意を得て enable で再照合し保存する。Kit の候補、本人が選んだ種別、確認時の bridgeRegistration の共通部分を上限とする。発行時も現在の能力と登録を照合する。機能追加・別名再利用・再登録で同意を移さない。変更は stop、旧登録での照合、新規プレビュー、再同意の順。
4. 同意は実体 Git ルートごとに1組。台帳と失効世代はそのルート、instanceId、bindingId、案件別名で分離する。切替と発行を同じルートの排他で直列化し、異なるルートの並行動作を許す。元の受付照合には作業・版・内容のハッシュを保持。別登録への再投入を避けるため同じルートで使用したイベントIDも予約する。旧設定は停止し、旧名前空間で照合可能な使用済みIDを拒否する。新規同意まで登録を自動補完しない。

### Bridge 呼び出し

I は instanceId、B は bindingId。初回プレビューの capabilities に限り I を省き、その直後の binding に限り B を省く。保存済みの ID を応答で置き換えない。照会に必要な情報が不足する場合、停止中、版や ID の不一致時は発行しない。停止後も設定が残る間は明示照会を許す。

```text
node <bridge> --instance <alias> --expect-instance <I> capabilities
node <bridge> --instance <alias> --expect-instance <I> --expect-binding <B> binding <project>
node <bridge> --instance <alias> --expect-instance <I> --expect-binding <B> event <project> [<plan> <gate>]
node <bridge> --instance <alias> --expect-instance <I> --expect-binding <B> lookup <project> <event-id>
node <bridge> --instance <alias> --expect-instance <I> --expect-binding <B> status <project> <receipt-uuid>
```

event は標準入力に1件。assurance.evaluated だけ既存の計画と判定を再照合し、ローカル引数に付ける。標準出力の受付 UUID だけを採用する。終了2〜8は順に INVALID / UNREGISTERED / MISMATCH / UNSUPPORTED / UNAVAILABLE / UNKNOWN / CONFLICT と診断 JSON の一致を確認する。応答消失、異常終了、不正出力は結果不明。診断本文は転記しない。

### Kit の出力

emit と lookup は retryScheduled=false を返す。終了コードは連携コマンドの結果で、配達や gate の判定を示さない。

| status | localRecord | delivery | 終了 |
| --- | --- | --- | --- |
| unsupported | recorded | not_sent（契約が一致しても対象種別を使えない） | 0 |
| registered | recorded | bridge_registered（端末受付のみ） | 0 |
| invalidated | invalidated | 元の配送結果 | 0 |
| unknown | recorded | unknown | 1 |
| rejected | recorded | not_sent（照合失敗や明示的な拒否） | 1 |
| conflict | unchanged | not_sent（今回の入力） | 1 |
| unavailable | unknown | 発行前なら not_sent、結果が分からなければ unknown | 1 |

lookup は台帳のみ。remote-lookup は元イベントIDで受信側に問い合わせ、両ID、案件、作業、版、観測時刻、種別、payload、既知の受付 UUID を照合する。応答消失時は同一内容の照合で受付を回復できる。未発見は未送信の証明にならない。remote-status は正式判定の元イベントIDから受付 UUID を取得し、指定した枠だけを照会する。

個別失効は同じ登録・作業で元の版または現 HEAD を使用。元の受付を照合し、失効イベント発行後に元イベントを再照会する。元の受付 UUID と内容が一致し invalidated を確認したときだけ revocation.zenbou=invalidated。empty、current=false、失効要求の受付だけでは unconfirmed。Kit の stop / invalidate / remove は発行停止 / 現登録の台帳一括失効 / 同意削除。ZenBou 側の一括失効やホーム共有の解除は本人が別途行う。履歴は消さない。
