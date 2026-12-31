# Security Assurance Operations

共通契約はSPEC_009、採用判断はADR_005。配布後の手順は`docs/SECURITY_ASSURANCE.md`と`security-gate` skillが正本。

新規developmentには共通gateが常に配布される。最初から両adapterを配置する場合は既存のinit CLIへ`--technology-profile security-audit-cloudflare --technology-profile security-dependencies-osv`を追加する。profileなしでも不足を検出して追加経路を案内する。

既存stateありprojectは共通assetの通常scan / plan、次いでEPIC-7の両profile選択登録→再scan→path受入を行う。stateなし旧adopterはadoptionを優先し、限定導入には`--feature security-assurance --ai-surface <surface> --dry-run --diff`をpreviewする。外部toolは別の承認付き工程で取得する。policyの独自編集は保全し、state JSONは直接書き換えない。

scope、owner、private出力先、network / DB、予算・時間を確定し、planを作る。実際に監査するagentのcapabilityを確認してから導入・実行を承認する。Mantisの未導入を通常の不足として出さず、追加調査として明示された時だけ別planへ進む。

動的検証の環境案内は共通skillの`references/execution-environments.md`へ集約する。現在の担当AIと受入済みの環境を確認し、Codex / Claude / その他の候補を使い分ける。Claudeのcloud sessionやローカルsandboxの公式仕様に基づく案内と、kitでの実動作受入を区別する。Cloud自動作成や他社契約の追加を通常upgradeに含めない。sourceと承認・実行先を結び付けて引き継ぎ、動的結果だけでfull auditを代用しない。

tool更新時はpin、取得origin、license、raw JSON / validator互換性を確認し、両profileの旧version snapshotとversionを更新する。runtime toolをbootstrap stateに登録しない。rollbackではkit側のfile / adoption / state / baselineを同じ退避点へ戻し、runtimeはplanで作った領域だけを扱う。未修正findingと履歴は保全する。

public配布前には更新したexact export manifestから生成したcandidateで自己検証・全公開testを行う。実監査の未確認条件は残riskとして受入記録へ残す。公開操作、tag、release、deployは別承認。

外部静的監査では受領側の plan --audit-role receive-static、preflight、実行側の plan --request を順に使う。各側で readiness を確認し、親の実測と別経路の識別値を保持する。役割を指定しない従来運用と混在させない。操作例は配布する commands.md の Delegating a static audit を参照する。

正式受領後の修正には、受領側で commands.md の Planned static follow-up を使う。inspect-static で修正全件を確認し、gate --static-base と --supplement で同じ資料を再検査する。原本欠落を補完票で埋めない。受領時点の complete・accepted と修正版の staticAudit.state、依存検査を含む全体判定は別々に記録する。

## 正式受領後の追加確認と資源判断

- 旧複製を保存し、修正版側で旧コミットと全明細、履歴を確認する。recover_evidence は完全な履歴の取得や作業領域の整理で再診断できる。invalid_original は旧計画、受領結果、親識別値、旧出力先と missingOrChanged を調べる。原本を作り直さない。復元不能なら全体監査。判定の変更も独立レビューに含める。
- 旧上限と実測が1800秒・32回と1616秒・28回なら、残りは184秒・4回。実際の小数秒は切り捨て前に差し引く。準備・梱包込みの1680秒は運営上の別指標。総経過上限は親の起動以降に適用する。事前承認待ちを含めない。
- 追加確認の予算は親の測定開始前に inspect-static --budget で確認する。estimate は予定、limits は実行許可の上限。例示の600秒・8回を案件の既定値にしない。差分46件でも権限境界や依存変更の影響、回帰・検証・報告の分量から見積もる。詳細は配布版 commands.md の Planned static follow-up、Subsequent rounds を参照。
- 独立性と作業停止の実態は親の外でも確認する。通知未着時は progress の pendingIds と担当側の原記録を照合する。サービス制限の復旧待ちを人間待ちへ置き換えない。課金停止や担当のキャンセルは実行側の責務。端末スリープ、親の喪失、未完了、履歴不整合時は証跡を保全して止める。

開始前の timeWindow は全体なら readiness、追加なら inspect-static --budget の resources で確認する。例として残り300秒・見積900秒なら renew_plan_and_reapprove で開始不可。新計画で差分と承認を結び直す。委託元の期限なら依頼票を更新し直す。旧上限1800秒・実測1616.043秒なら残り183.957秒、共有予算として承認できるのは183秒。待機の前後も絶対期限は固定する。

## 旧保管先が存在しない場合

事前依頼して正式受領した監査では security-gate/references/commands.md「Relocate accepted static evidence」に従う。旧出力先と同じ相対配置を持つ現在の場所を --archive-root に渡し、比較計画の出力先で履歴を管理する。保管領域は正規の絶対パスを使い、端末移行時も元のパス形式を解釈できる環境と Git のモード・履歴を維持する。移設前の処理は不要。実際の移動日と権限確認者は運営台帳に、照合時刻は移設記録に残す。

- 追加確認なしなら --history-head は正式結果の integrity。既に追加確認済みなら別途保管した最終回の runDigest を使い、history の各回に decision と必要な decisions を指定する。--run-digest は当初の実行側親の別送値。前回の移設記録も全件引き継ぐ。
- confirm_latest_relocation は台帳と最新記録、invalid_archive_chain は順序・末尾・過去の履歴、invalid_follow_up_history は予約・計測・判断・未計上回を照合する。終了した親の再開や予約の削除はしない。全体を復元できなければ補完を打ち切る。
- EPIC-29 の事後受領は旧票・初回の保管先を読み、同じコードのまま OSV と今回の判断を更新する。事前依頼の移設は旧保管先へのアクセスを必要とせず、移設後の差分に新たな独立確認と承認を求める。

## 実施担当の確認

security-gate の references/commands.md「Executor qualification」を参照。実施側の readiness で checks の status、owner、permission、action を確認し、failed は是正後に再試験、unverified は権限または証拠の不足を解消する。対象の実行や課金操作は合成確認に含めない。実施側の承認記録は手元に保持し、受領側には従来どおり正式原本と別送値を渡す。

## 差分補完の実行と受領を分ける場合

security-gate/references/commands.md の「Delegated follow-up with a separate controller」を参照する。受領側の issue-followup と import-followup の間は実施側の start-external-followup と check-followup が担当する。受領側の権限や署名鍵を AI に渡さない。既存の start-followup に全体監査の external-static を指定する方法は使えない。

別経路で確認する値は依頼票 integrity と実行側 runDigest。履歴へ追加するのは受領側 run.runDigest。measurement_received 後も inspection.reasons を読み、未解決なら次回の履歴へ回す。正式な gate で今回の承認と依存検査まで確認する。監視が障害時に通過する場合、プラットフォームの全派遣を確認できない場合、署名・予算・予約を信頼できない場合は実行しない。

v0.36.0 では外部委託の予約前に署名付き qualification を確認する。発行可否は inspect-static の resources.canStart と action で判別する。qualification_unverified は監視者の確認不足、external_max_tokens_unsupported は上限付き親子派遣の未対応を示す。通信断後は lookup-followup の receipt_verified を履歴照合にのみ利用し、receipt_unknown と receipt_mismatch は未精算のまま保留する。詳細は commands.md の Recover a lost import response を参照する。

## 同一候補と再試行

commands.md の Runtime evidence for unchanged candidates を参照。通常の no_verifiable_change は維持。明示した runtime のみ別判定し、同じ親計測、外部署名、予約、累積予算、本人判断を利用する。配備対応、観測者本人性、承認原本の真正性は別経路で確認。許可根拠のない旧再送は追認不可。

## 事後受領資料の再照合（v0.38.0）

旧保存先がなく original_evidence_mismatch が出たときは、最初の票と計画、本人が確認した移転先の来歴、相対配置、全証拠を点検する。未確認行は candidate.unverifiedRows で特定し、commands.md の Refresh OSV に沿って本人判断を取得する。新しい対象外判断も別途必要。refresh_rows は各行の根拠・分類と影響範囲を見直す。実測重複は inspect-external 専用で、正式 gate では未解決が残る。各回の追補・本人確認・reconciliation.refreshDigest を保存する。

## 事後受領後の限定試験（v0.39.0）

SPEC_009 末尾と配布用 SECURITY_ASSURANCE.md「事後受領後に証拠を取得する限定試験」を参照する。旧版の「許可しない」は kit が権限を付与しないことを指す。v0.39.0 では別途実施できる条件を追加した。監査充足の判定は変えない。固定した v0.38.0 には UPGRADE_GUIDE の外部採用手順を使う。
