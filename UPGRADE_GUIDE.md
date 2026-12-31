# UPGRADE GUIDE

## 目的

`project-bootstrap-kit` の更新を、既存プロジェクトへ取り込む際の判断材料と手順を記録する。

## v0.39.0 監査判定と事後受領後の限定試験

従来未規定だった限定試験の実施条件を追加する運用契約の変更。判定プログラム、入出力、監査基準、公開条件の変更はない。採用前の試験を遡って承認しない。

**v0.38.0 の固定候補**　候補の外で正規の v0.39.0 配布版を確認し、boilerplate/docs/SECURITY_ASSURANCE.md の限定試験の節と security-gate の手順を一緒に参照する。責任者が既存の運用記録に適用版・対象・採用範囲を記す。より厳しい既存制限を維持し、矛盾があれば実施前に解消する。規約の採用だけで試験を承認したことにはならない。

候補内のコード・文書・方針・ツール・原本を変更せず、v0.38.0 の inspect-external で全資料を再照合する。対象、明細、方針、固定ツールが一致し、原本・独立性・差分補完・回帰証跡、現行の依存検査、必要な判断と期限が有効なら既存証跡を再利用できる。この外部採用だけを理由とするプログラム更新や全面再監査は不要。不足・失効・不一致なら停止し、所定の再検査や差分・全体の再評価を行う。結果と残件も候補外に保全する。

**通常の文書更新**　development の state scan・plan で docs/SECURITY_ASSURANCE.md、docs/DEVELOPMENT_GUIDELINE.md、各利用面の security-gate/SKILL.md と references/commands.md を確認して apply・再 scan する。state がなければ固有差分を保ち手動統合する。追加 profile 不要。監査対象内の更新は差分として再評価する。復旧は証跡を残して配布物・state・baseline を一緒に戻す。外部採用の撤回時は既存記録に残し、この経路での試験を止める。

## v0.38.0 事後受領資料の移転と追補

development の state scan・plan で docs/SECURITY_ASSURANCE.md と各利用面の security-gate の SKILL.md、references/commands.md、scripts/security-gate.mjs、scripts/security-lib.mjs を確認し、まとめて apply・再 scan する。旧版からの途中の追加ファイルも含める。state がなければ固有差分を保ち手動統合する。profile 追加不要。復旧は原本・追補を保全し、配布物・state・baseline を同時に戻す。

監査済みの固定候補は更新せず、別に取得し検証した v0.38.0 の boilerplate/skills/security-gate/scripts/security-gate.mjs を外から実行する。元の target と方針・ツールを維持し、commands.md の Refresh OSV に従い再計画・再受領後に --external-refresh を指定する。旧版で追補を読み替えない。原本や来歴を確認できない場合は再監査する。

## v0.37.0 同一候補への運用証跡追加

development の通常の state scan・plan で docs/SECURITY_ASSURANCE.md と利用面ごとの security-gate の SKILL.md、references/commands.md、scripts の security-lib.mjs、audit-run.mjs、external-followup.mjs を確認し、一緒に apply・再 scan する。旧版からは途中の追加モジュールも含める。state がない場合は固有変更を残し手動統合する。profile 追加不要。復旧は配布物、state、baseline を同時に戻し、監査原本・台帳・予約を保全する。旧版で新証跡を再解釈しない。

既存案件では監査済みのコピー内を更新しない。更新済み受領ツールから保存された同じ全体候補を target として再計画する。元の正式取込、全原本、親計測、別送値、承認、履歴、期限、方針、ツールと完全な Git 明細が検証できる場合だけ commands.md の Runtime evidence for unchanged candidates を使う。計測だけで許可根拠のない旧再送、未完走、抜粋や由来不明の出力を事後補記で救済しない。元資料を回復できない場合は完全な候補で再監査する。変更がある場合は従来の差分補完を先に診断する。

## v0.36.0 差分補完の外部委託

development の通常の state scan・plan で各利用面の security-gate/SKILL.md、references/commands.md、scripts 配下の security-gate.mjs・security-lib.mjs・audit-run.mjs・resource-control.mjs と新規 external-followup.mjs、共通の docs/SECURITY_ASSURANCE.md を一緒に確認し、apply・再 scan。state がなければ固有編集を保って手動統合する。旧版からまとめて更新する場合は resource-control.mjs 等の既存の依存ファイルも含める。profile 追加は不要。旧版へ戻す場合は配布物、state、baseline を一緒に復旧し、外部予約と履歴を保全する。旧版で外部受領した履歴の継続や予約のやり直しはできない。

従来の受領側実行はそのまま使える。v0.29.0 で受領し v0.34.0 で移設した案件では最新の relocation を維持し、候補内の更新も含めて再計画する。新経路は独立した監視・署名、全派遣を事前に制御できる実行環境、単一使用の台帳と隔離テストを用意できる場合だけ選ぶ。security-gate/references/commands.md「Delegated follow-up with a separate controller」に従う。

委託する場合は、発行前に監視者の署名付き qualification を budget に追加する。全派遣と実費の独立計測、権限と鍵の分離が確認できない環境は対象外。監視サービスや各 AI の適合認定は同梱しない。auditResources.maxTokens を設定した案件は外部委託に未対応。上限を外さず従来の受領側主導を使う。受領応答が失われた場合は lookup-followup で照合し、自動再実行しない。

## v0.35.0 外部静的監査の実施環境

通常の state scan・plan で採用面の security-gate の SKILL.md、references/commands.md、scripts/{security-lib,security-gate,audit-run,resource-control}.mjs と docs/SECURITY_ASSURANCE.md を確認し、apply 後に再 scan。state がなければ固有編集を保って手動統合する。既存の .agents/skills 配置を利用できる。初期化 CLI の選択肢は変わらない。

旧原本を保存し、外部実施側では製品名で再計画する。both は配置専用。全製品で references/commands.md の Executor qualification に従い、実施側の authorization に qualification と costConfirmation を追加する。所有者による費用確認を使う場合のみ双方の方針で allowOwnerCostConfirmation を true にして依頼票から再作成する。復旧は旧配布物・state・baseline と変更した方針を一緒に戻し、新記録を旧ツールで流用しない。

## v0.34.0 事前依頼型の監査証跡移設

development の通常の state scan・plan で採用面ごとの security-gate/SKILL.md、scripts/{security-lib,security-gate,audit-run}.mjs、references/commands.md と共通の docs/SECURITY_ASSURANCE.md を一緒に確認し、apply・再 scan。state がなければ固有編集を保って手動統合する。profile と設定変更は不要。復旧時は配布ファイル・state・baseline を一緒に戻し、監査資料と移設履歴は維持する。旧ツールでは移設後の補完を続けない。

既存の旧パス利用は変更不要。v0.29.0 以降の正式受領後に旧パスを失った場合は、原本を変更せず更新版の security-gate/references/commands.md「Relocate accepted static evidence」に従う。候補内のツール更新も差分に含める。旧計画の outputRoot に対応する現在の場所と、追加確認の全履歴を持つ専用の出力先を指定する。別送値や履歴の一意性が確認できなければ補完を止める。事後受領の初回保管先要件は従来どおり。

## v0.33.0 事後受領と依存DBの鮮度

development の通常の state scan・plan で両利用面の security-gate/scripts/security-lib.mjs、security-gate.mjs、references/commands.md と docs/SECURITY_ASSURANCE.md の差分を確認し、apply・再 scan する。state がなければ手動統合。profile 更新は不要。復旧時はファイルと state・baseline を一緒に戻し、履歴に追記する。

v0.30.0 以降の初回計画・受領票と証拠原本を保全する。対象内の判定処理まで更新した場合は、その変更を含む独立確認を一度行う。凍結した旧対象は別置きの新版 CLI の互換性を先に確認する。日常の DB 更新では security-gate の `references/commands.md` にある照合手順 に従い、初回の組を指定し、OSV を再実行して新票と今回の本人判断を用意する。

## v0.32.0 任意の ZenBou 連携

v0.32.0 の clean な kit で実行する。development 専用。未指定なら現在の選択を維持し、導入も端末設定も行わない。新規は通常の init-project.mjs に進捗だけなら `--technology-profile zenbou-bridge`、検査証跡も扱うならさらに `--technology-profile zenbou-assurance` を指定する。

**端末での再同意が必要。** ZenBou CLI 契約2（8.09r〜u）、イベント schema 1 を使用する。進捗は progress.changed、証跡を追加すると要求・受領・正式判定・個別失効も選べる。受信能力と本人の許可の共通部分だけを端末の Bridge に渡す。外部同期を有効にしない。未選択なら Bridge を起動しない。

### 旧開発版からの移行

1. 旧発行、旧MCP、常駐、ホーム共有を別々に停止。未確認の受付を照合し、旧台帳と同意を保護領域へバックアップする。同じ対象で両版を並行稼働しない。
2. 本人が ZenBou 側で登録先を確認し、対象 Git ルートで案件を登録する。旧受信箱を保全する場合は ZenBou の legacy-preview と migrate の手順に従う。Kit は移行を自動実行しない。
3. 更新時は両 surface で profile の全ファイルと同名の独自編集を確認する。CLI だけの部分更新や旧コマンドとの混用を避ける。旧 instance 文字列から ID を推測しない。旧設定は発行停止となり、旧進捗設定にも実行パスの新規指定が必要。
4. 端末で stop、preview-progress または preview-evidence、本人確認、enable の順に進める。登録変更や再 clone も再確認する。旧同意、未配送分、結果不明分は引き継がず再送しない。照合不能時は通常開発と必須検査を継続し、連携は停止する。
5. 切戻しは両版の発行と常駐を停止し、未処理と両台帳を保全してから行う。旧版の同意やキューを復活させない。複数登録を識別できない版で連携を再開しない。

### プロファイルの追加

既存案件は schema 2 が前提。旧案件は先に通常の --scan と移行計画のレビューを済ませる。未適用の既存 Git は --adopt-existing を使う。従来の technology-profiles feature は共通スキルも更新するため、この連携には使わない。

専用ブランチなどに導入前の状態を保全する。次の例で PROJECT は対象 Git ルート、PRIVATE はリポジトリ外の専用ディレクトリ。先に進捗を導入し、証跡も選ぶときだけ ID を zenbou-assurance に変えて別の差分として繰り返す。

```sh
ID=zenbou-bridge
U=scripts/upgrade-project.mjs
node "$U" --target "$PROJECT" --update-technology-profiles --add "$ID" --reason "節目の記録" --dry-run
node "$U" --target "$PROJECT" --update-technology-profiles --add "$ID" --reason "節目の記録" --apply
node "$U" --target "$PROJECT" --scan --plan-output "$PRIVATE/$ID.json"
# 未配置の新規ファイルを確認して1件ずつ受け入れる例
node "$U" --accept-path-decision "$PRIVATE/$ID.json" --path "$REVIEWED_PATH" --decision add --reason "新規配置を確認" --confirm
# INDEX / ADOPTION 等も個別に判断した後
node "$U" --target "$PROJECT" --apply-plan "$PRIVATE/$ID.json"
node "$U" --target "$PROJECT" --scan --plan-output "$PRIVATE/$ID-check.json"
```

登録だけでは配置されない。独自編集は手元で統合して manual-merged を使い、保留や競合を一括承認しない。スキル本体・同名ファイル・security-gate の出所と差分を確認する。端末操作は[進捗](./profiles/zenbou-bridge/GUIDELINE.md)と[証跡](./profiles/zenbou-assurance/GUIDELINE.md)を参照。解除は stop、必要な受信枠の閉鎖、invalidate、remove の順。配布分も戻す場合は導入専用差分だけを state・baseline・履歴と一緒に逆適用する。以降の変更と競合したら自動で戻さず、端末停止を維持して別途統合する。state 単体の手編集や検査履歴の削除は禁止。

## v0.31.0 正式依頼後の差分補完と監査時間の管理

新規の委託監査では受領側と実行側を揃えて更新する。期限のない旧依頼票は新たに実行する前に再発行する。正式受領済みの旧結果には追記しない。開始前に readiness または inspect-static --budget で timeWindow を確認し、承認待ちからの再開時は残作業の秒数も確認する。

この変更を含むクリーンな kit で development の共通更新を行う。旧計画、発行した依頼票、受領済み結果、別経路の親識別値、原本ディレクトリと旧版 Git 履歴を保全する。v0.29.0 から直接更新できる。再受領や旧 JSON の書き換えは不要。更新前の配布ファイル、state、baseline、適用履歴を一緒に退避する。

```sh
node scripts/upgrade-project.mjs --target "$PROJECT" --scan --plan-output "$PRIVATE/update.json"
# UPSTREAM_CHANGED で safe-update が許され、差分を確認したパスごとに実行
node scripts/upgrade-project.mjs --accept-path-decision "$PRIVATE/update.json" --path "$REVIEWED_PATH" --decision safe-update --reason "$REASON" --confirm
# 固有変更は別途統合し、全対象の判断を記録してから適用
node scripts/upgrade-project.mjs --target "$PROJECT" --apply-plan "$PRIVATE/update.json"
node scripts/upgrade-project.mjs --target "$PROJECT" --scan --plan-output "$PRIVATE/check.json"
```

各利用面の security-gate 配下の SKILL.md、scripts/security-gate.mjs、scripts/security-lib.mjs、scripts/audit-run.mjs、scripts/providers.mjs、新規 scripts/resource-control.mjs、references/commands.md と共通 docs/SECURITY_ASSURANCE.md を確認する。state 未確立なら既存導入の手順で baseline を確立するか、同じファイルを手動統合する。profile や方針変更は不要。復旧時は配布ファイルと state・baseline を同じ時点へ戻し、履歴に記録する。

更新内容も監査差分に含め、修正・ビルド後にコミットを固定する。受領側で `security-gate/references/commands.md` の「Planned static follow-up」に従い、履歴を復元できる修正版の複製で全体の新計画を作る。旧明細がない場合や原本が揃わない場合、旧判断だけで進めない。

新規 resource-control.mjs は NEW_UPSTREAM_PATH の許可された判断を確認し、ローカルに同名ファイルがなければ --decision add で受け入れる。両利用面なら共通文書を含め15パスになる。新旧のスクリプトを混在させず、既存の監査プロセスが終了した後に更新する。

docs/SECURITY_ASSURANCE.json は自動変更しない。旧設定のままで shared / separate を利用できる。追加枠は毎回の事前承認が必要。全体上限や正式待機を変更する場合だけ配布ガイドの「実行資源と承認待ち」を参照し auditResources を統合する。旧版の評価には当時の方針を使い、新設定は新計画から適用する。対象外設定、責任者、監査期限、必須範囲、プロバイダー固定値の差を上限変更で吸収しない。開発中の旧補完票にあった自己申告の usage だけでは通らない。既に正式受領した全体監査のやり直しは不要だが、追加確認には親計測が必要。

## v0.30.0 事後受領の差分補完

development の通常 state scan・plan で両配布先の security-gate/scripts/security-lib.mjs、references/commands.md と docs/SECURITY_ASSURANCE.md の固有変更を確認し、apply・再 scan する。state がなければ手動統合する。profile 変更不要。復旧時は共通ファイルと state・baseline を戻し履歴に追記する。

旧原本・明細・受領票を保存する。更新した判定処理も独立確認の対象に含める。更新とビルドの後に候補を固定し、新計画で原本を再比較する。旧票や責任者判断は転用せず、commands.md の差分手順で新しい票と判断を得る。

## v0.29.0 事後受領の静的範囲と複数指摘

development の通常 state scan・plan で各配布先の security-gate/scripts/security-lib.mjs、security-gate/references/commands.md と docs/SECURITY_ASSURANCE.md を確認し、固有変更を保って apply・再 scan する。state がなければ同じファイルを手動統合する。profile と方針の変更は不要。復旧時は3ファイルと state・baseline を一緒に戻す。

同じ計画と受領票が再現できる場合、元の台帳と明細を保持して非公開の --decisions を追加できる。複数の未解決指摘で単位別の対応が不足すると診断が停止する。原本から判断できない対応は発行元に確認する。対象ファイルや方針が変われば新計画で再照合し、旧判断は引き継がない。事前指定漏れを過去の計画に追記しない。

## v0.28.0 監査中の照会と任意の練習

development の各配布先で通常の state scan・plan 後、security-gate の scripts/audit-run.mjs、scripts/security-gate.mjs、references/commands.md を固有変更を保ってまとめて apply し再 scan する。state がなければ同じ3ファイルを手動統合する。profile・設定変更は不要。旧版の実行中プロセスには progress を送らない。復旧時は skill・state・baseline を一緒に戻す。

## v0.27.1 監査対象の経路確認

development の各配布先で通常の state scan・plan 後、security-gate の scripts/security-lib.mjs と references/commands.md を固有変更を保って apply し再 scan する。state がない場合は同じ2ファイルを手動統合する。profile・設定変更は不要。復旧時は skill・state・baseline を一緒に戻す。

v0.13.0〜v0.27.0 の部分指定で途中のリンクを否定できない場合は、原本を保存し、承認した安定した作業領域で更新後に再計画・再照合する。範囲や明細に差がある場合、または当時の範囲を確認できない場合は再監査する。全体指定の結果は本件だけで無効にしない。

## v0.27.0 外部監査の採用前診断

development の各 surface で通常の state scan と plan を確認し、security-gate と SECURITY_ASSURANCE.md を固有変更を残して apply し再 scan する。state がない場合は同じ範囲を手動統合する。profile・設定の変更は不要。復旧は skill・文書・state・baseline をまとめて戻す。

既存の受理記録はそのまま使える。references/commands.md に従い inspect-external に原本・照合記録・受理記録の参照を渡す。診断は任意。実測の記録がなければ補完しない。

## v0.26.0 事後受領による必須コード監査の充足

development の各 surface で通常の state scan と plan を使い、共通 security-gate と SECURITY_ASSURANCE.md を確認する。固有変更を維持して apply 後に再 scan する。state がなければ同じ範囲を手動統合する。profile と方針 JSON の変更は不要。復旧時は skill・文書・state・baseline を一緒に戻す。

従来の事前計画型と補足資料の --external-material はそのまま使える。既存の受理記録は自動昇格しない。必須条件に使う場合は原本を保持し、現在の全体計画で references/commands.md の external-index と review-external を使って再照合する。今回のオーナー判断を --external-audit で指定し、同じ計画の OSV 結果と判定する。選んだ資料は二重指定せず、他の該当資料は引き続き指定する。事前手続きの欠如だけを理由に監査をやり直さない。

## v0.25.0 完成済み外部報告書の受領

development の利用中の各 surface について、通常の state scan と plan で security-gate 一式と SECURITY_ASSURANCE.md を確認する。固有変更を保持して apply し再 scan する。state がなければ同範囲を手動統合する。設定と profile の変更は不要。復旧は文書・skill・state・baseline を更新前に戻す。

従来の事前計画型は変更不要。事後資料を扱う場合は references/commands.md に従い、既存の gate 呼出しにも該当する全件の --external-material を追加する。自動探索はしない。以前の却下記録・原本は保存し、受理を必須監査の代替にしない。

## v0.24.0 短いコード監査依頼の受付

依頼側・実行側の development で各 surface の security-gate 一式と SECURITY_ASSURANCE.md を通常の state scan / plan で確認し、固有の案内を保持して apply、再 scan する。state なしの場合は同じ範囲を手動統合する。既存の方針 JSON、profile、明示的な単独利用や自動処理のコマンドは変更不要。

受領者が分かる場合は、従来の分担や許可を今回も使えるか区別して確認する。案件ごとの票・見積もり・承認は自動継承しない。新しい gate の assessment.progress と handoffIssues は補助表示。旧記録で完了申告を判別できない場合は unknown とし、原本に追記しない。復旧時は文書・skill・state・baseline を同じ退避点へ戻す。

## v0.23.0 外部受領の事前確認と個別判断

両側の development で各 surface の security-gate 一式と SECURITY_ASSURANCE.md を通常の state scan / plan、固有差分の確認、apply、再 scan で更新する。state がない場合は同範囲を手動統合する。既存の方針 JSON と profile は保持する。復旧する場合は文書、skill、state、baseline を同時に戻す。

外部監査の実行側は依頼票の到着前から readiness --intent external-static を使う。票を受け取ったら plan --intent external-static --request で実行計画を作成し、readiness と start-audit にも同じ意図と票を指定する。単独利用は従来どおり。旧記録の未実施工程は不明のまま保持する。

既存の個別受容は gate で再評価する。方針の責任者と一致しないもの、結果完了からの有効期間（コードは baselineMaxAgeHours、依存は dependencyMaxAgeHours）を超えるものは要再確認。修正または新たな明示判断が必要。旧原本や期限は変更しない。

## v0.22.0 外部静的監査の役割分担

development の依頼側・実行側で security-gate 一式と SECURITY_ASSURANCE.md を更新する。各 surface で通常の state scan / plan、固有変更の確認、apply、再 scan を行う。state なしの場合は同じ範囲を手動統合する。方針 JSON、provider、profile の変更は不要。

両側の更新後、受領専用なら plan --audit-role receive-static で新規計画を作り、承認済み preflight を実行側の plan --request に渡す。実行側の能力は実測して指定する。手順は security-gate の references/commands.md を参照。役割指定を省いた従来方式も利用できる。旧版と混在する場合は分担方式を開始しない。変更前の計画、判断、原本はそのまま保管し、新しい役割への書き換えやコード監査結果の転用をしない。復旧時は対応する文書・skill・state・baseline を同時に戻す。

## v0.21.0 コード監査の開始判定と実測

development の各 surface で security-gate 一式（新規 scripts/audit-run.mjs を含む）と SECURITY_ASSURANCE.md を通常の state scan / plan で確認し、固有変更を保持して apply、再 scan する。state なしの既導入先は同じ範囲を手動統合する。方針 JSON と profile の再導入は不要。

次のコード監査では依頼側と実行側をともに更新し、Git の依頼版を固定する。新計画と preflight を使い、親が初回送信前に start-audit を開始し、同一プロセスで終了まで計測する。親側の試行記録と実行記録の識別値を別途保存し、提出前に check-cloudflare、受領時に import-cloudflare で照合する。コマンド例は security-gate の references/commands.md を参照。準備と OSV だけの利用に実行票は不要。

旧計画・原本・判定をそのまま保管する。新しい照合に必要な証跡は次の実行から取得し、過去の記録に追加しない。復旧時は文書・skill・state・baseline を同じ退避点に戻し、新旧の証跡を分けて保持する。

## v0.20.0 コード監査の予算と実績

development の各 surface で security-gate 一式と SECURITY_ASSURANCE.md・JSON を通常の state scan / plan で確認し、独自設定を保って apply 後に再 scan する。state なしの既導入先は同じ範囲を手動統合する。profile の再導入は不要。既存の maxSeconds と maxAgentInvocations はそのまま使える。全体監査専用の codeAuditMaxSeconds は任意。maxAdditionalCostYen の省略時は0円。

次のコード監査から両環境で新しい手順を使う。plan に --estimate を渡して承認と preflight をやり直し、開始時から audit_plan_digest、attempts、additional_cost_yen を記録する。見積もりなしの新計画は準備・依存検査に使える。旧計画・原本・超過判定を保存し、新計画への書き換えや不足値の補完をしない。戻すときは設定・文書・skill・state・baseline を同じ退避点に復元する。

## v0.19.0 監査証跡の差分診断

development の各 surface の security-gate 一式と SECURITY_ASSURANCE.md を通常の state scan / plan で確認し、固有変更を保持して apply、再 scan する。state がない場合は同じ範囲を手動統合する。profile 再導入は不要。旧計画・結果を編集せず、更新後に新計画を作る。旧計画に明細がない場合は次回比較から内訳を利用できる。任意の diagnosticPaths は次の監査前に配布工程と照合して決める。復旧時は文書・skill・state を同じ退避点へ戻し、証跡は保全する。

## v0.18.0 監査除外の確認

development の各 surface で security-gate 一式と SECURITY_ASSURANCE.md を通常の state scan / plan で比較し、固有変更を保持して apply 後に再 scan する。state なしの既導入先は同じ範囲を手動統合する。profile の再導入は不要。方針 JSON の追加キーは任意。計画前に必須・対象外の単位を確認する。

旧 Cloudflare 結果の内訳は不明として扱う。旧計画と原本を保持し、同じ有効な計画で再取込する。計画・対象・証跡が照合できなければ再計画・再監査する。旧結果や原本に件数を追記しない。戻す場合は以前の文書・skill・state を揃えて復元し、除外を手動で確認する。

## v0.17.0 監査証跡の照合

development の state 管理先は通常の scan / plan で SECURITY_ASSURANCE.md と各 surface の security-gate 一式を確認し、ローカル編集を統合して apply 後に再 scan する。state なしの既導入先は同じ範囲を手動比較する。既存の owner・期限を維持し、必要な証拠の段階を JSON に追記する。profile の再導入は不要。更新後は計画を再生成し、照合できない旧証跡は再検査する。別環境の静的監査では両側の gate を更新し、監査開始時に source-identity.json を原本とひもづける。旧報告の値を変更しない。戻す場合は更新前の文書・skill・state を一緒に復元し、計画を作り直す。

## 基本方針

- 新規プロジェクトへの適用は `init-project.mjs` を使う
- 既存プロジェクトへの更新反映は、feature 単位の `upgrade-project.mjs` を優先して検討する
- `AGENTS.md`, `docs/DEVELOPMENT_GUIDELINE.md`, `docs/DOCUMENTATION.md` のような人手で調整されやすいファイルは、自動上書きしない
- 自動 patch が難しい場合は、dry-run の差分表示を確認した上で手動調整する
- dry-run で具体的な想定変更を確認したい場合は `--diff` を使う
- `--diff` の既定出力先である `.bootstrap-upgrade-diff/` は git 管理対象外とする

## Unreleased

## v0.16.2

- development の既存適用先は、通常の state scan / plan で `AGENTS.md` の §4.2.2・§4.2.4 と `docs/DEVELOPMENT_GUIDELINE.md` の §3.4 を確認する。固有の規則に「WBSの1タスクが終われば、承認済みの後続があっても停止できる」という記述があれば、該当箇所を依頼の成果・承認範囲に基づく停止条件に置き換える。費用、権限、本番操作、ユーザー受入などの固有条件を保持して `manual-merged` で受け入れる。state のない旧適用先と切り戻しは v0.16.1 と同じ経路を使う。

## v0.16.1

- development の既存適用先は、通常の state scan / plan で `AGENTS.md` の原則10・§4.2.2・§4.2.4と、`docs/DEVELOPMENT_GUIDELINE.md` の §3.4 を確認する。AIからの承認案と費用・影響範囲による停止条件を取り込むときは、既存の固有ルールを残して手動統合し、`manual-merged` で確認済みの内容を受け入れる。state のない旧適用先は既存の再 adoption 手順を使う。
- 切り戻しは、適用前に退避した対象文書・state・baseline・adoption 履歴を同じ時点へ戻してから再 scan する。

## v0.16.0

- development の既存適用先は通常の state scan / plan で、初期構想のチェックリスト、`docs/WORK/0.1/deferred_items.md`、計画テンプレートと関連ガイド・skill を確認する。旧適用先で state がなければ、既存の再 adoption 手順を使用する。
- 新規の台帳は `ADD` として確認する。記入済みのチェックリスト・計画に競合が出た場合は、追加項目だけを手動統合し、チェック結果や WBS を保持する。既存の台帳が別の場所にある場合は、既定パスが未作成なら `skip` を選び、計画とロードマップの参照を既存の台帳に合わせる。同じパスに台帳がある場合は既存の記録を保持し、`manual-merged` で受け入れる。完了済みフェーズへの遡及記入は不要。
- 適用前に対象文書、state、baseline、adoption 履歴の復元点を用意する。切り戻しは同じ時点へ一体で戻して再 scan する。

## v0.15.3

- knowledge-feedback の新規追加パス記法を使う場合は、適用先の skill（`SKILL.md`、export テンプレート、verifier）を通常の state scan / plan で更新し、受領側も更新済み kit の verifier を使う。旧適用先は既存の再 adoption 手順を使用する。従来記法の export はそのまま検査できる。

## v0.15.2

- developmentの既存適用先は通常のstate scan / planで、各AI surfaceの `security-gate/scripts/security-gate.mjs` と `security-gate/references/commands.md` を更新する。更新後は既存の `run-osv --save` ファイルを直接 `gate --osv-result` に渡せる。通常の証跡有効性の条件は引き続き適用される。OSVのprofile・ツールの再導入は不要。
- `docs/DEVELOPMENT_GUIDELINE.md` の3.3・3.4も通常のstate scan / planで確認する。独自の規約がある場合は該当節へ統合する。採番済みのWBS番号はそのまま使う。
- stateなしの旧適用先は既存の再adoption経路で差分を受け入れる。限定して手動統合する場合も、対象節やスクリプトの差分を確認し、固有編集を保持する。切り戻す場合は更新前のファイル・state・baseline・adoption履歴を一体で復元して再scanする。

## v0.15.1

- UIデザインの利用REFへ、新規・既存projectの開始手順、段階別プロンプト、細部の規則化と継続的な拡充の例を追加。機能・skill・state schemaは変更しない。
- v0.15.0のUI支援を受入済みなら、新たな移行や設定変更は不要。kit側の更新されたREFを参照する。v0.15.0未導入のprojectは同版の導入案内に従う。

## v0.15.0

- development Modelへ `docs/UI_DESIGN_BASELINE.md` と `project-bootstrap-kit-ui-design` / `project-bootstrap-kit-ui-review` / `project-bootstrap-kit-ui-guideline-maintenance` を追加。既存AGENTS・初期構想・文書分類・phase棚卸しの参照差分も確認する。
- stateありは新しいclean kitで通常scan / planを使う。stateなしは通常scanが案内する既存のlegacy state migration / adoption planを使い、ADD・CONFLICTをpathごとに判断する。専用feature・state schema変更・外部tool導入はない。
- project / brand / 対象別ガイドラインは必要時にskillの雛形から作る。既存DESIGN.md等を正本として参照でき、独自文書・同名skillは無断で上書きしない。雛形更新で育てた文書を再生成しない。
- rollbackは更新前のcontent・state・baseline・adoption履歴を一体で戻し、project固有文書を保持して再scanする。詳細は[UIデザイン運用](docs/REF/REF_reference_ui_design_lifecycle.md)。

## v0.14.1

- development ModelのAGENTSに4.2.4「作業継続と終話」を追加。タスク途中の進捗報告だけで停止せず、1タスクの区切りでは完了範囲・検証結果・次の行動を示して停止する。既存の確定操作の承認要件と、レビュー・受入前の `[>]` 維持は変更しない。
- stateありprojectは新しいclean kitで通常scan / planを作成し、AGENTSの差分をreviewする。固有規則と競合する場合は3-wayで統合して受け入れ、ファイル全体を上書きしない。stateなし旧projectは既存の再adoption経路で取り込む。専用upgrade featureやprofile更新は不要。
- rollbackは更新前のfile・state・baseline・人向け履歴を一体で退避した地点へ戻し、再scanする。kit自身のroot AGENTS変更に対する配布先の追加対応はない。

## v0.14.0

- 新しいclean kitで再scanし、allowedDecisionsを確認する。safe-updateはkit-managed / managed-merge / project-ownedのUPSTREAM_CHANGEDかつlocalが受入済みupstreamとhash / kind / mode一致する場合に`--confirm`付きで使える。ownershipは保持する。使えない判断は受入時に拒否される。
- scanのOWNERSHIP_RECOVERY候補は、管理方針を確認して`--update-path-state --path <path> --ownership kit-managed --reason "理由"`で戻せる。対象は受入済みupstreamと完全一致するmanaged-merge / project-ownedのみ。state更新後は再scanする。現行upstreamだけと一致する内容は通常planで受け入れる。
- manual-mergedは通常管理pathがU1と完全一致ならkit-managed、不一致ならmanaged-mergeとし、project-owned / mapped / intentionally-absentは保持する。変更前後はCLIと適用履歴で確認する。既存のownershipを自動で修復せず、state / baselineを手編集しない。
- adoption replaceはkit-managedとしてstateを確立する。旧移行の誤ownershipは上記復帰操作で修復する。state形式・profile versionは変更しない。共通案内とupgrade skillは通常state scanでreviewするため専用featureは不要。rollbackはファイル・state・baseline・人向け履歴を同じ退避点へ復元し再scanする。

## v0.13.0

### セキュリティ確認

- `security-gate`のSKILLと新しい`references/execution-environments.md`、`docs/SECURITY_ASSURANCE.md`を通常scan / planでreviewする。Claude専用projectでは`.claude/skills/`、bothでは両surfaceへ反映する。stateなしfeatureは不足referenceを追加するが既存skill本文を保持するため、旧skillの環境案内への参照は手動で統合する。独自referenceも上書きしない。Cloudアカウント・外部設定・policy JSON schema・profile versionの変更は不要。
- Cloudflare reportのmetadataには実際の監査完了ISO時刻`completed_at`を記録する。旧reportの実日時を確認できなければ再監査し、取込時刻を代入して新しく見せない。再取込でも証跡の古さを維持する。

- stateありdevelopmentは新しいclean kitから通常scan / planでsecurity-gate・policy・入口参照を受け入れる。独自security文書や設定はmanual merge等で保持する。
- `security-audit-cloudflare`と`security-dependencies-osv`は既存のprofile追加登録→scan→plan applyで後付けする。登録だけでは外部toolを導入しない。
- stateなしの限定導入は`--feature security-assurance --ai-surface <surface> --dry-run --diff`を確認し、承認後にapplyする。未導入toolの固定版取得と監査は共通gateの別planで承認後に行う。
- Mantisのinstallは通常案内に含めない。raw report・runtime tool・DBはstate baselineへ含めずprivateに保持する。rollbackは導入前のfile / adoption / state / baselineを一体で復元する。


- schema 2でprofileを後付けする場合は、`--target <project> --update-technology-profiles --add <id> --reason "理由"`をpreviewし、同じcommandへ`--apply`を付けて選択だけを登録する。複数追加は`--add`を繰り返す。
- 登録後に通常scanで新profileの文書・skillとTECHNOLOGY INDEX / ADOPTIONの差分をreviewし、path判断後に`--apply-plan`する。配置済みだが追跡外のprofileも同じ経路で修復できる。既存の独自編集は`NEW_UPSTREAM_PATH`でも`manual-merged`で保持できる。`add --confirm`はupstreamを配置するため既存内容との比較を先に行う。
- stateありの`--feature technology-profiles`はdry-run / applyとも停止する。stateありscanの`--technology-profile`も停止し、登録CLIへ案内する。schema 1は先にmetadata移行する。stateなしの旧projectは従来featureまたはprofileを指定したadoption planを使う。
- 登録前のplanは再生成する。state / integrityの手編集は行わない。登録だけでは文書・skillの配置や受入を完了しない。詳細は[profile追加・修復手順](docs/guides/upgrading.md#21-進行中projectへのtechnology-profile追加修復)を参照する。
- 新規案内と2つのskillは通常state upgradeでreviewする。state形式と各profile本体のversionは変更しない。rollbackは登録のみならstateを、plan適用後はstate / baseline / 対象ファイル / 人向け履歴を同じ退避点から復元する。

## v0.12.0

### schema 1に人向け名称を保存した既存project

- schema 1 -> 2のscanで旧`project.name`がslugとして拒否される場合は、`--project-name "確認済み名称" --project-slug confirmed-project`を明示する。初期slugはplanで確認してからmetadata-only migrationをapplyする。旧stateの名称やintegrityを手で変更しない。schema 2へ移行後のslug変更は引き続き拒否する。

### 知見captureとfeedback保存先

- captureの`type`へ`learning`を追加。既存captureを一括変換する必要はない。作業中に知見・条件・根拠を短く残し、タスク・マイルストーンのクローズ時に関連する`open / triaged`を回収する。
- internal/export knowledge feedbackの新規保存先を、時期・作業線によらず`docs/project-bootstrap-kit-feedback/`へ統一。directoryは初回作成時に用意する。
- stateful adopterは通常のstate scanでAGENTS、DEVELOPMENT_GUIDELINE、DOCUMENTATION、capture inbox README、capture-inbox / knowledge-feedback / phase-transition skillの差分をreviewする。独自編集は3-wayまたはmanual mergeで保持する。
- stateなし旧adopterは`node scripts/upgrade-project.mjs --target <project> --feature capture-inbox --ai-surface <surface> --dry-run --diff`と、同じ引数で`--feature technology-profiles`を指定したpreviewで差分を確認する。後者は広範な文書・skill更新を含むため、無関係な差分がある場合は上記対象だけを手動で統合する。`phase-transition`のfeedback保存先・capture棚卸し手順もreviewする。独自編集skillは一括上書きしない。
- 過去のfeedbackは自動移動しない。移動前に旧path、移動先、参照元、内容を一覧化し、同名ファイルは内容を確認して統合またはslugで区別する。固定directoryへ移動後、internal版内のexport参照・Evidence Mapの相対参照・索引・作業文書のリンクを更新し、参照切れと旧path残存を確認する。監査等で移動できない文書は旧pathを維持し、理由と新保存先を索引に残す。
- rollbackは移動前一覧とGit等の退避点からファイルと参照を戻す。kit側の受領先は変更しない。匿名化・ユーザー確認・final検査は引き続き必須。

## v0.11.0

- development Modelへ `project-bootstrap-kit-upgrade` skillを追加。既存stateful adopterは新しいclean kitで `--scan` し、skillのADDと既存規範・phase-transition差分をreviewして適用する。独自編集skillを一括同期で上書きしない。
- stateなし旧adopterはscan時に `--project-slug` を明示できる。stateありprojectのidentity変更には使わない。
- pending adoption planの判断は `--set-adoption-decisions <plan> --decisions <json>` でpreviewし、`--apply`でplanだけを保存できる。判断語彙と例は[adoption guide](docs/guides/existing-project-adoption.md)を参照する。
- manual mergeは1file編集→受入→次の順を維持する。旧planはkit commitが異なるため再scanし、既存編集と判断を保全して再確認する。完了後の確認scanもplan/bundleを生成する。[upgrade guide](docs/guides/upgrading.md)に経路・保管・順序を記載。

## v0.10.1

公開回帰testの期待値だけを現行Project Model manifestへ合わせたPATCH releaseである。配布内容、初期化、upgradeの挙動は変わらないため、既存プロジェクト側の対応は不要。

## v0.10.0

### Project Modelとstate schema 2

- fresh initは`--project-name`を人向け名称、`--project-slug`をlowercase kebab-case識別子として必須化する
- Model省略時は`development`。developmentの`--product-name`は任意で、省略時はProject Nameを使用する
- `task-workspace`はpreviewで、`--product-name`とTechnology Profileを受け付けない
- schema 1 adopterは`upgrade-project.mjs --scan --project-name "確認済み名称"`でmetadata-only migration planを作成し、review後に`--apply-plan`する
- schema 1 migrationはcontent fileを変更せず、stateとadoption metadataへname / slug / product / Model identityを追加する
- 既存upgrade featureはdevelopment専用。task-workspaceで実行するとnot-applicableとして停止する
- 全Modelで`.project-bootstrap/licenses/project-bootstrap-kit-MIT.txt`を生成し、project rootのlicenseは変更しない

## v0.9.0

### knowledge-feedback export再現性

- v0.8.0以降のstateful adopterは通常のupgrade scanでpath差分を確認し、`knowledge-feedback` skillの更新をproject固有差分と3-way reviewする
- feature単位で管理する旧adopterは`skills-sync`をdry-runし、更新差分を確認する
- export作成中は`--mode pre-review`、ユーザー確認後は`--mode final`を使用する
- mode未指定は後方互換のため`final`として扱う
- source project側ではKit Target Mapの形式、kit受付側ではtarget pathの実在を確認する

### 完了フェーズsession archive governance

- v0.8.0以降のstateful adopterは通常のupgrade scanを使い、mapped session rootを維持したpath単位planをreviewする
- feature単位で管理する旧adopterは、`phase-transition`の後に`phase-session-archive-governance`をdry-runする
- featureは文書とskillへcheckを追加するだけで、session fileを自動移動しない
- 適用後はmapped session root、reference scan、active rootの残存範囲、resume promptを利用者が確認する
- Phaseを持たないproject、immutable reference、監査要件があるprojectではnot-applicable理由または代替索引を記録する

## v0.8.3

### v0.8.2 synthetic timestamp訂正

- stateなしlegacy adopterは最新kitで`upgrade-project.mjs --scan`をやり直し、既存adoption historyの保持と`legacy-state-migration`を確認してからapplyする
- v0.8.2でstate生成済みかつhuman recordに`2000-01-01 00:00:00Z`があるprojectは、通常のstate scanに表示される`CORRECTION`を確認してapplyする
- 訂正時刻にはstate `history`の`mature-adoption.at`を使用し、Technology Profile record、`project.snapshotAppliedAt`、baselineを同時に更新する
- 訂正後に再scanし、全managed pathが`CURRENT`で`CORRECTION`が再表示されないことを確認する
- stateやbaseline objectを手動編集しない。scan後にadoption recordを変更した場合はstale planとして再scanする

## v0.8.2

### stateなし旧adopterのmigration routing

- `docs/BOOTSTRAP_ADOPTION.md`あり・`docs/BOOTSTRAP_STATE.json`なしのprojectでも`upgrade-project.mjs --scan`を使用できる
- Project Name、Product Name、AI surface、旧Technology/Platform Profileをadoption記録とskill配置から復元する
- CLIの`--ai-surface`、`--technology-profile`、`--project-name`、`--product-name`指定を優先する
- scanは通常upgradeではなく、state/baseline確立用adoption plan schema 2を生成する
- `upgrade-project.mjs --apply-plan <plan> --apply-safe-only`と`--accept-adoption-manual-merge`でmigrationを継続できる
- state確立後の次回scanは自動的に3-way upgradeへ切り替わる

## v0.8.1

### adoption manual merge受入修正

- v0.8.0 planはkit commit契約により再利用せず、v0.8.1で再生成する
- safe-only済みADDはtarget上で`SKIP(SAME)`として再評価されるため維持できる
- conflict/add/skip判断は旧planを参照して新planへ再設定する
- manual mergeは1pathずつtargetへ統合し、直後に`--accept-adoption-manual-merge`で受け入れる
- 指定path以外のmanaged pathも同時に変更するとstaleとして拒否される

## v0.8.0

### bootstrap stateと3-way upgrade

- fresh initとexisting adoptionで`docs/BOOTSTRAP_STATE.json`とupstream baselineを生成する
- v0.7.0以前のplan schema 1は再利用せず、最新kitでadoption planを再生成する
- stateがない適用先はupgrade scanではなく`--adopt-existing`で最初のbaselineを確立する
- state確立後はU0/U1/L0/L1から`CURRENT / UPSTREAM_CHANGED / LOCAL_CHANGED / DIVERGED`を判定する
- project-owned、mapped、intentionally-absentを自動上書きしない
- accepted-deviationはbaselineを進め、deferredは次回scanでも再表示する
- manual mergeとownership transitionは明示CLIでreason/hash/historyを記録する
- plan schema 2、bootstrap state schema 1を使用する。このstateはUnreleasedのschema 2 migration対象となる

## v0.7.0

### 既存projectの安全な初回adoption

既存ファイルを持つ未適用projectでは、通常initや`--force-overwrite`ではなく`init-project.mjs --adopt-existing`を使用する。

- plan生成ではproject fileを変更しない
- 同名fileの差異は`CONFLICT`として保持する
- `--apply-safe-only`は`ADD`だけを先行適用し、正式adoptionをpendingのままにする
- `keep`には理由、`replace`にはpath単位の確認を必須とする
- replace対象は`.bootstrap-upgrade-diff/adoption-backup/`へ退避する
- complete adoption後だけupgrade scanを利用できる

## v0.6.1

### upgrade scanの適用前提

`--scan` は、`docs/BOOTSTRAP_ADOPTION.md` に `Bootstrap Kit: project-bootstrap-kit` が記録された適用済みprojectだけを対象とする。

- 空フォルダ、空Gitリポジトリ、未適用projectではplanを生成せず停止する
- 新規の空Gitリポジトリには `init-project.mjs` の利用方法を表示する
- adoption記録が欠落した既存適用先は、推測で続行せず適用履歴を確認・修復する
- 既存ファイルを持つ未適用projectでは、`init-project.mjs --force-overwrite`が同名ファイルを上書きし得るため、バックアップと競合確認なしに実行しない

## v0.6.0

### 適用状態scanとplan確認型の一括upgrade

適用先の初回kit versionと全featureの現在状態を確認し、安全な更新候補を依存順でplanへ保存できる。

```bash
node scripts/upgrade-project.mjs \
  --target /path/to/repo \
  --scan
```

表示されたplan JSONを確認し、問題がなければ明示的に適用する。

```bash
node scripts/upgrade-project.mjs \
  --apply-plan /path/to/repo/.bootstrap-upgrade-diff/upgrade-plan_<timestamp>.json
```

- adoption記録があれば初回version、AI surface、Technology Profileを自動検出する
- 現在状態は各featureのdry-runとapply previewを照合して判定する
- `AVAILABLE` の安全な推奨featureだけが既定planに入る
- `REVIEW` は警告またはdry-run / apply preview不整合を示し、既定では適用しない
- destructiveなcleanup等のmanual featureは一括planへ自動追加しない
- scan後に対象が変わった場合は適用を拒否するため、再scanする
- 一時コピーへのpreflight完了後に実targetへ適用する
- 選択feature間の共通文書・skill更新は、選択済みfeatureだけをfollow-up passで収束させる
- apply前に対象projectでrollback可能なbranchまたはcommitを確保する

## v0.5.0

このreleaseには、配布先向けのChangeLog運用、Git commit guidance、作業線ルーティングと、kit自身の自己管理整備が含まれる。自己管理整備は既存適用先へ反映しない。

### versioning

既存プロジェクトへルート `CHANGELOG.md` と継続的な `Unreleased` 記録を追加し、version管理規則を更新する。

```bash
node scripts/upgrade-project.mjs \
  --target /path/to/repo \
  --feature versioning \
  --ai-surface codex \
  --diff
```

- 既存のversion正本とプロジェクト固有規則は保持する
- `CHANGELOG.md` がない場合は追加し、既存ファイルがある場合は安全に差分判定する
- dry-runとdiffを確認してからapplyする

### git-commit-guidance

既存プロジェクトに、Git commit の明示的承認を維持したまま、承認後の commit message を日本語で明確に記録する規約を導入する。

```bash
node scripts/upgrade-project.mjs \
  --target /path/to/repo \
  --feature git-commit-guidance \
  --diff
```

- 主な更新対象は `AGENTS.md` と `docs/DEVELOPMENT_GUIDELINE.md`
- ファイル変更の承認と commit の承認を分離する
- Conventional Commits 等の既存形式は維持し、変更の説明部分と本文を日本語にする
- 既存の独自記載は保持し、不足する節だけを追記する
- dry-run と diff を確認してから `--apply` で反映する

### work-line-routing

既存プロジェクトへ Epic / MNT / OPS / ADVの判別規則、MNT・OPS・ADVの記録場所とskillを一括導入する。

```bash
node scripts/upgrade-project.mjs \
  --target /path/to/repo \
  --feature work-line-routing \
  --ai-surface codex \
  --diff
```

- `--ai-surface` は `codex | rovo | claude | both` から指定する。省略時は既存の `.agents/skills/` と `.claude/skills/` を検出する
- 利用者によるskillの明示起動と、依頼内容からのAI判定は同じ手順へ収束する
- 同名の独自文書・skillは `WARN(KEEP)` として保全する
- 既存案件の分類や移行は自動で行わない
- dry-runとdiffを確認してからapplyする

## v0.4.1

kit内部の `docs/INDEX.md` のリンク修正のみ。配布先プロジェクトへのupgradeは不要。

## v0.4.0

### technology-profiles

単一 `docs/PLATFORM_GUIDELINE.md` を、複数選択可能な `docs/TECHNOLOGY/` 方式へ移行する。

profile未指定で基盤だけ導入する場合:

```bash
node scripts/upgrade-project.mjs \
  --target /path/to/repo \
  --feature technology-profiles \
  --ai-surface codex \
  --diff
```

既存profileを移行、またはWORK/0.1で確定したprofileを追加する場合:

```bash
node scripts/upgrade-project.mjs \
  --target /path/to/repo \
  --feature technology-profiles \
  --technology-profile cloudflare-workers \
  --technology-profile slack \
  --ai-surface both \
  --diff
```

- `--technology-profile` は任意かつ複数回指定できる
- `docs/PLATFORM_GUIDELINE.md` が選択profileと同一なら削除する
- 独自編集されたlegacy guidelineは `LEGACY_PLATFORM_GUIDELINE.md` へ移動して保全する
- legacy guidelineをprofileへ安全に対応付けできない場合はapplyを停止する
- profile側文書が独自編集されている場合は `SKIP(KEEP)` とし、自動上書きしない
- apply後は `docs/TECHNOLOGY/ADOPTION.md` に初期採否と未決事項を記入する
- `project-bootstrap` と `phase-transition` skillもTechnology Profileライフサイクル対応版へ同期する
- `knowledge-feedback` はkit全体の改善を対象とし、internal版と匿名化済みexport版を分離する
- export版は利用プロジェクト側のskill付属 `verify-feedback-export.mjs` とユーザー確認を通過してからkitへ移送する
- kit側では受領時に `scripts/verify-feedback-export.mjs` を再実行する

## v0.3.0

### versioning

配布先プロジェクトのversion管理に、ルート `CHANGELOG.md`、リリース境界、未リリース変更、モノレポの更新単位、リリース確定手順を追加する。

```bash
node scripts/upgrade-project.mjs \
  --target /path/to/repo \
  --feature versioning \
  --ai-surface codex \
  --diff
```

`--ai-surface` は利用する環境に合わせて `codex | rovo | claude | both` から指定する。既存の `docs/VERSIONING.md` は全面上書きせず、プロジェクト固有のversion正本やrelease方式を保持したまま、不足する汎用方針を追加する。`CHANGELOG.md` がなければ標準雛形を追加し、既存ファイルは上書きしない。既存ファイルに `Unreleased` がない場合は、dry-runの警告に従って手動で運用を合わせる。

## v0.2.0

### claude-project-instructions

Claude Code向けに、`AGENTS.md` を読み込むプロジェクト直下の `CLAUDE.md` を追加する feature。

```bash
node scripts/upgrade-project.mjs \
  --target /path/to/repo \
  --feature claude-project-instructions \
  --ai-surface claude \
  --diff
```

`--ai-surface` は `claude` または `both` を指定する。`CLAUDE.md` が存在しない場合は追加し、既知の旧内容は一般化した内容へ更新する。独自編集された内容は `SKIP(KEEP)` として保全する。このfeatureは `~/.claude/` 配下を操作しない。

### initial-planning-document-names

`docs/WORK/0.1/` の初期構想文書を `_template` なしの正規名へ移行し、WBS を `docs/PLAN_PHASE_CURRENT.md` に一本化する feature。

```bash
node scripts/upgrade-project.mjs \
  --target /path/to/repo \
  --feature initial-planning-document-names \
  --diff
```

旧名だけが存在する文書は内容を保持してリネームする。旧名と新名が両方存在して内容が異なる場合と、記入済みの `wbs_breakdown_template.md` がある場合は `WARN` とし、自動上書き・削除を行わない。既存の `project-bootstrap` skill がある場合は、非機能要件の出力先と WBS の正本も更新する。

### project-bootstrap-planning

初期構想を、対話的な要求開発、技術候補比較、非機能要件、PoC と初期実用提供の段階設計へ更新する feature。

dry-run と想定差分:

```bash
node scripts/upgrade-project.mjs \
  --target /path/to/repo \
  --feature project-bootstrap-planning \
  --ai-surface codex \
  --diff
```

主な更新対象:

- `AGENTS.md`
- `docs/DEVELOPMENT_GUIDELINE.md`
- `docs/DOCUMENTATION.md`
- `docs/WORK/0.1/product_definition.md`
- `docs/WORK/0.1/README.md`
- `.agents/skills/project-bootstrap/` または `.claude/skills/project-bootstrap/`

既存の `concept_template.md`、記入済みの idea、phase、interaction、roadmap、checklist は削除・上書きしない。`SKIP(KEEP)` は、既存文書を意図的に保持することを示す。

### web-ui-planning

Web GUI のデザインモック / 仮実装と、外部公開 / 外部連携エンドポイントの FQDN 設計を WBS 検討に組み込むための feature。

既存プロジェクトへ反映する場合:

```bash
node scripts/upgrade-project.mjs \
  --target /path/to/repo \
  --feature web-ui-planning \
  --ai-surface codex \
  --diff
```

`--ai-surface` は `codex`, `rovo`, `claude`, `both` のいずれかを指定する。指定した場合は `project-bootstrap` skill も更新する。

主な更新対象:

- `AGENTS.md`
- `docs/DEVELOPMENT_GUIDELINE.md`
- `docs/DOCUMENTATION.md`
- `docs/WORK/0.1/interaction_design.md`
- `docs/WORK/0.1/implementation_ready_checklist.md`
- `.agents/skills/project-bootstrap/` または `.claude/skills/project-bootstrap/`

## v0.1.0

初版。既存プロジェクトへ upgrade する対象ではなく、以後の upgrade の基準点とする。

## 将来の運用

今後 version が上がるごとに、以下を記録する。

- 何が変わったか
- 既存プロジェクトで反映が必要な項目
- 手動で確認すべきファイル
- 自動化可能かどうか
