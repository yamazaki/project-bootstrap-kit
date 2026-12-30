# ZenBou 検査証跡連携 1.0.0

zenbou-bridge と同じ Git ルートで使用。security-gate v0.31.0 相当と ZenBou CLI 契約2 が前提。進捗プロファイルの端末登録・実行パス確認手順に従う。設定例の events から本人が許可しない種別を除く。判定だけなら assurance.evaluated のみを選ぶ。個別失効には元の種別と assurance.invalidated の両方が必要。

```json
{"project":"","instance":"","node":"","bridge":"","events":["progress.changed","assurance.required","assurance.received","assurance.evaluated","assurance.invalidated"]}
```

```sh
H=.agents/skills/zenbou-handoff/handoff.mjs
# 既に有効な場合は先に stop し、旧登録の未確認分を照合する
node "$H" preview-evidence < "$PRIVATE_CONFIG"
# 本人が登録先、両ID、Gitルート、許可範囲を照合して同意した場合だけ
node "$H" enable "$CONFIRM"
node "$H" capabilities
```

複数の判定を並行して保持できる。新しい計画の登録で旧受付は閉じない。外部資料の受領には既存の review-external を使う。必須の Cloudflare と OSV は別々に確認する。既存の gate を保存した直後に下記を呼ぶ。実行許可の付与や検査の起動は行わない。git status が空で、同じ HEAD・範囲・方針・資料で再評価できる場合のみ。計画作成から24時間、gate 保存・観測から各1時間以内に限る。

```sh
# gate の終了コードを直後に退避した例。0 と 2 以外では連携しない
gate_rc=$?
if [ "$gate_rc" = 0 ] || [ "$gate_rc" = 2 ]; then
  node "$H" emit < "$PRIVATE_EVENT" || echo '連携結果を確認' >&2
fi
exit "$gate_rc"
```

PRIVATE_EVENT は端末内の入力。下例の空欄に HEAD、UTC時刻、保存済み計画と判定の絶対パスを設定する。files は元の gate と同じ全入力を渡す。使用した場合は cloudflare、osv、receipt、decisions に絶対パス、materials に全 external-material の絶対パス配列を追加。externalAudit、staticBase、supplement は元の gate と同じく計画の outputRoot からの相対パス。plan と gate はその outputRoot 内に保存する。JSON は専用ディレクトリ（0700）内の本人所有ファイル（0600）。原資料の網羅性・実施者は担当者が別途確認する。

```json
{"event":"assurance.evaluated","id":"demo-002","task":"MIG-302-L","revision":"","observedAt":"","files":{"plan":"","gate":""}}
```

bridge event には計画と判定の場所をローカル引数で、最小限の集計を標準入力で渡す。registered はローカル受付。unknown では元イベントIDで remote-lookup し、再送しない。相手の CHECKED 等は本人判断や Kit 判定を変更しない。READY でも公開・支出を許可しない。

他の節目は files を次の payload に置き換える。選択と同意、Bridge の受信能力が揃う場合だけローカル受付に渡す。

- assurance.required は {"trigger":"milestone","role":"osv","pending":true}。role は cloudflare または osv。trigger は既存方針に従う。
- assurance.received は {"receipt":"demo-003","match":"pending"}。既存の匿名受付番号のみ。pending / matched / mismatch。
- assurance.invalidated は {"original":"demo-002","reason":"expired"}。cancelled / revision / expired。

## 解除と確認

取消イベントには新しいイベントID、元の task、元の版または現 HEAD、payload.original に元イベントIDを指定する。Kit は元の受付を照合してから個別失効を発行し、再度元イベントを照会する。元の受付UUID・作業・版・内容と両登録IDが一致し invalidated が返った場合だけ revocation.zenbou が invalidated になる。

```sh
node "$H" remote-lookup demo-002
node "$H" remote-status demo-002
```

どちらも引数は Kit イベントID。remote-status は正式判定専用で、内部では保存した受付UUIDを指定する。empty、current=false、取消イベント自身の受付だけでは元の失効は未確認。stop 後も remove 前は照会できる。

Kit の invalidate は Kit 台帳だけに作用する。本人が ZenBou 側で全件を失効させる場合、両IDを指定して preview-all で対象を確認し、明示的に invalidate-all を行う。共有や既に届いた情報の消去は別途確認する。Kit は close や一括失効を Bridge に送らない。
