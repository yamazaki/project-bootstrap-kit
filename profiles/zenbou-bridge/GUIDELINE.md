# ZenBou 進捗連携 1.0.0

development の任意機能。未選択なら Bridge の探索や端末登録は不要。配置後も本人の同意までは送信しない。対応は ZenBou CLI 契約2、イベント schema 1。macOS・Node 25.8.2 で確認。進捗のみで許可できるのは progress.changed。受付は端末内に限る。本人用ホームへの同期や外部配送は行わない。

## 接続先を確認する

同じ PC でも Git ルートごとに異なる接続先を選べる。共通の Bridge を1本使い、接続先の登録 ID と案件の登録 ID を両方固定する。名前が同じでも再登録には再同意が必要。同一 OS ユーザー内での論理分離であり、端末の利用規程に従う。

1. 本人が ZenBou 側で登録先を確認し、その登録に対象の Git ルートを紐付ける。所属や接続先は ZenBou の inspect で確認。Kit は登録・共有・権限付与・常駐・MCP設定を行わない。
2. 本人専用のリポジトリ外ファイルに次の空欄を補う。instance と project は登録済みの匿名別名（英小文字始まりで英小文字・数字・ハイフン2〜32字）。node と bridge は信頼済みのリポジトリ外の実体の絶対パス。鍵や URL は書かない。
3. Git ルートでプレビューを実行する。Codex は .agents、Claude は .claude 側の同じコマンドを使用する。両方を配置しても同じルートの端末設定を共有する。

```json
{"instance":"","project":"","node":"","bridge":"","events":["progress.changed"]}
```

```sh
H=.agents/skills/zenbou-handoff/handoff.mjs
node "$H" preview-progress < "$PRIVATE_CONFIG"
```

出力の root、instance、project、instanceId、bindingId を本人が登録内容と照合する。events が選択範囲、allowed が実際に許可する種別。localRecordOnly は端末台帳のみ。previous に旧設定があれば差を確認する。出力は端末専用で、チャットや公開資料に貼らない。本人が同意した場合だけ、表示された confirm を10分以内に1回使う。自動で連結しない。

```sh
node "$H" enable "$CONFIRM"
node "$H" status          # 保存済みの同意
node "$H" capabilities    # 現在の登録を再照合
```

能力が増えても allowed は増えない。追加したいときは stop 後に再びプレビューする。旧設定、未登録、旧 Bridge、ID 不一致、停止中、能力照会不能時は発行できない。別の接続先に切り替えない。

## 節目を記録する

確定版反映や作業状態の変更時に明示的に実行する。例は合成データ。匿名の作業IDは128文字以内。文字・数字・ハイフン・下線をピリオドやスラッシュで区切れる。state は planned / active / blocked / done / applied。

```sh
node "$H" emit <<EOF_EVENT
{"event":"progress.changed","id":"demo-001","task":"開発/1.2.03-A","revision":"$(git rev-parse HEAD)","observedAt":"$(date -u +%FT%TZ)","payload":{"state":"done"}}
EOF_EVENT
node "$H" lookup demo-001
node "$H" remote-lookup demo-001
```

lookup は Kit 台帳、remote-lookup は同じ登録の Bridge に元イベントIDで照会する。localRecord は台帳、delivery は配送結果、retryScheduled は自動再送予定。終了コード0だけで配達済みと判断しない。bridge_registered は端末の受付まで。対応外の例は以下のとおり。

```json
{"status":"unsupported","localRecord":"recorded","delivery":"not_sent","retryScheduled":false}
```

unknown は結果不明。元の ID で照合し、時刻や ID を作り直して再送しない。rejected は照合失敗等による拒否、conflict は同じ ID の内容差。通常作業と必須検査は継続する。

## 停止・変更・解除

```sh
node "$H" stop
node "$H" remote-lookup demo-001
# 以下は必要な場合だけ、現登録と未確認の受付を確認してから実行
node "$H" invalidate
node "$H" remove
```

stop は新規発行停止、invalidate は現在の登録に限った Kit 台帳の一括失効、remove は端末の同意設定とプレビューの削除。履歴や検査資料を消さない。revocation.zenbou が unconfirmed の場合は受付が残り得る。停止中も設定削除前は照会可能。進捗のみの場合の取消や全件の失効は本人が ZenBou 側で対象を確認して行う。ホーム共有解除も別操作。

変更時は旧登録で結果不明分を確認後、本人が ZenBou 側の登録を切り替え、プレビューからやり直す。過去の処理は移さない。端末の台帳は ~/.kit-zenbou 配下。異常終了で busy が残った場合は同じ Git ルートで稼働中の操作がないことを確認し、対応する空の busy だけを取り除く。
