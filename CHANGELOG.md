# CHANGELOG

## Unreleased

### Distribution

## v0.39.0 - 2026-12-31

### Distribution

- 事後受領で監査が未充足でも、全条件の確認と責任者の明示承認に基づきプロジェクトが証拠取得の限定試験を実施できる手順を定めた。監査判定・公開条件は維持し、固定候補の外からの採用方法を追加した。

## v0.38.0 - 2026-12-30

### Distribution

- 事後受領した監査資料の移転先と未確認事項の追補を、依存検査更新時に旧票・新票と照合できる。実測待ちの診断から試験・公開の許可は付与しない。

## v0.37.0 - 2026-12-30

### Distribution

- 正式受領した全体静的監査と同一の候補に、指摘別の直接観測を追加して再判定できる。独立した補完計測、期限内の責任者判断、新しい依存検査が必要。
- 配備コピーの Git 差異を計画時に開示。限定試験と公開を区別し、再試行時は直前の失敗と事前許可を照合。許可を立証できない旧再送は再検証時に停止する。

## v0.36.0 - 2026-12-30

### Distribution

- 事前依頼した静的監査の差分補完を別環境へ委託できる。受領側で予算を予約し、実施側で全派遣と隔離回帰を計測する。独立監視者の署名と実績が一致した場合だけ受領し、移設後の履歴にも保持する。
- 外部委託の発行前に署名付き適合証明を確認し、未対応のトークン上限がある場合は予約前に停止する。受領後の通信断では `lookup-followup` で保存済みの実績を再照合できる。

## v0.35.0 - 2026-12-30

### Distribution

- 外部静的監査の実施環境に antigravity を追加。実施計画に製品と配置を固定し、準備確認と開始時に合成検査の証拠と追加課金防止を照合する。

## v0.34.0 - 2026-12-30

### Distribution

- 正式受領した事前依頼型の静的監査で、旧保管先が消失した後も `relocate-static` で移設先を検証し、差分補完を再開できる。原本と追加監査の全履歴を再照合し、累積実績と当初の期限を維持する。

## v0.33.0 - 2026-12-30

### Distribution

- 事後受領した差分監査の原本を再計画後にも照合できるようにした。OSV の再検査と今回の本人判断を分け、元の監査期限と残る確認事項を維持する。

## v0.32.0 - 2026-12-30

### Distribution

- development に任意の ZenBou 連携を追加。CLI 契約2 で Git ルートごとに接続先と案件の登録IDを照合し、本人が選択した進捗・検査証跡を端末内で受け付ける。旧設定や照合不能時は配送を停止。複数計画の照会と個別失効に対応し、外部共有は開始しない。

## v0.31.0 - 2026-12-30

### Distribution

- 正式依頼で受領した全体静的監査の指摘修正後に、旧原本を保持し、独立した差分確認・回帰検査・責任者判断と現行の依存検査で公開候補を再評価できる。v0.29.0 の受領結果にも対応。
- 修正版を別の Git 複製で確認できる。共有残枠と個別承認の追加枠、履歴と旧指摘を照合し、追加確認も親が計測する。
- 全体監査の上限を限定監査・OSV と分け、正式な承認待ち、終了予約、無進捗通知、利用制限による中断と取得不能な使用量を区別する。既存設定は維持する。
- 全体・追加監査の開始前と承認待ちからの再開前に、計画を含む各期限と残作業を照合し、不足時は再計画や再承認を案内する。

## v0.30.0 - 2026-12-29

### Distribution

- 外部の全体静的監査を再評価する際、追加ファイルや既存生成物の変更を含む差分を提示する。全差分と影響先の独立確認・回帰証跡を照合し、生成物にはビルドと配布の根拠を求める。

## v0.29.0 - 2026-12-29

### Distribution

- 事後受領した全体静的監査で、事前に対象外とした単位ごとの責任者判断と後続工程を記録できる。inspect-external と gate が同じ範囲判断と複数指摘の対応を確認する。原本、必須範囲、試験・公開の承認は維持する。

## v0.28.0 - 2026-12-29

### Distribution

- security-gate の start-audit に任意の progress 照会を追加。終了受理件数、未終了の試行 ID、最終受理からの経過時間を確認できる。rehearse-audit で同じ送受信を証跡を作らずに練習できる。

## v0.27.1 - 2026-12-29

### Distribution

- security-gate の部分指定で、指定位置までの各要素を列挙前に検査する。計画・再照合・実行で経路を確認できない場合は停止する。正常な明細・照合値の形式は維持する。

## v0.27.0 - 2026-12-28

### Distribution

- inspect-external で責任者の採用判断前に外部監査の不足を確認できる。実測秒数の欠測と超過、隔離実測待ちの指摘、補足資料ごとの停止理由を区別する。合否と許可は変わらない。

## v0.26.0 - 2026-12-28

### Distribution

- 同等性を確認した外部静的監査で必須コード監査を充足できる。事前依頼票なしで、原本・範囲・指摘の解消・期限付き判断を照合する。OSVは独立して判定する。
- 監査後に修正した管理対象ファイルは、変更全件の独立した追加確認と回帰証跡を照合する。資料の受理のみでは合格にしない。

## v0.25.0 - 2026-12-27

### Distribution

- 事前の依頼票がない外部報告書を独立した資料として照合・受理できる。対象ファイルの差異、指摘の対応関係と未解決事項を記録し、総合判定に停止理由を加える。
- 受理と必須監査の合否、WBSの作業実績を分ける手順を追加した。

## v0.24.0 - 2026-12-27

### Distribution

- 「コード監査お願いします」のような短い依頼でも、既知の分担を使い、結果の受け取り先が不明な場合だけ確認する手順を追加した。
- 担当側の完了申告、開発側の受領、総合判定を分け、依頼の不一致・対象差・見積もり不足を併記できる。

## v0.23.0 - 2026-12-26

### Distribution

- 外部静的監査で依頼票待ち、単独計画、別の依頼、対象差を開始前に診断できる。中断時は残った最終確認を記録する。
- 指摘の個別受容で作成時と読込時に同じ責任者・期限条件を適用する。従来の判断が再確認になる場合がある。

## v0.22.0 - 2026-12-25

### Distribution

- 外部の静的監査で依頼・受領と実行を分担できる。共通の依頼から範囲と見積もりを読み込み、実測に基づく記録作成と担当別の不足確認を支援する。

## v0.21.0 - 2026-12-25

### Distribution

- security-gate でコード監査の開始前に依頼版と承認を確認し、担当ごとの記録と実測時間を提出前と受領時に照合できる。

## v0.20.0 - 2026-12-25

### Distribution

- security-gate で全体コード監査の時間枠を個別に設定できるようにした。見積もり、呼出しの内訳、追加費用を照合し、audit-stats で規模別の実績を比較できる。

## v0.19.0 - 2026-12-22

### Distribution

- security-gate に読み取り専用の diagnose を追加。新旧計画の変更点、証跡の鮮度、停止理由と除外判断待ちを集計する。

## v0.18.0 - 2026-12-21

### Distribution

- Cloudflare の監査台帳で対象外と非該当を別々に集計し、計画と責任者の判断を照合する。必須項目の未確認は停止し、根拠不足や旧形式の内訳欠落は要確認とする。再利用時も原本を照合する。

## v0.17.0 - 2026-12-20

### Distribution

- security-gate に Git コミット・対象ファイル・内容が一致する別環境での静的監査の受入、事前照合、Cloudflare 不受理記録、証拠の取得時期の確認を追加。OSV の再利用で入力・通信方式・DB と鮮度を照合する。

## v0.16.2 - 2026-12-05

### Distribution

- development の終話条件を、依頼された成果と合意した停止条件に合わせる。承認済みの残作業をWBSやコミットの区切りで止めず、検証結果を最後にまとめる。

## v0.16.1 - 2026-12-01

### Distribution

- development で、AIが着手前に編集・テスト・再テスト・結果記録まで進めるための承認案を提示する。外部試験の条件もAIが別枠で提案し、追加費用または範囲外への影響のおそれがある操作は止める。

## v0.16.0 - 2026-11-23

### Distribution

- development の WORK/0.1 に初期構想の完了レビューを追加。実装着手前に決定事項を現在フェーズの WBS と照合し、版の正本、セキュリティ確認の準備、プロジェクト固有のコーディング規約を確認する。
- 後続フェーズや長期バックログへ送る事項の台帳を追加。現在の計画とロードマップから参照し、次フェーズ計画で確認結果を記録してから旧フェーズの計画を退避する。

## v0.15.3 - 2026-11-23

### Distribution

- knowledge-feedback の Target Map で、まだ存在しない追加予定ファイルを `[new]` 付きで指定できる。

## v0.15.2 - 2026-11-15

### Distribution

- `run-osv --save` の保存ファイルを加工せず `gate --osv-result` に渡せるよう修正。過去に保存したファイルと、直接の結果ファイルも評価できる。
- 配布用開発ガイドに、既存のWBS番号を維持したタスク分割の採番と、親タスクの完了条件を追加。

## v0.15.1 - 2026-11-03

### Distribution

- UIデザイン運用REFに、新規・既存projectの開始手順と、具体案の選択・細部の規則化・実画面確認・継続的な拡充のプロンプト例を追加

## v0.15.0 - 2026-11-03

### Distribution

- UIデザインの共通基準と名前空間付き3スキルを追加。共有brandとアプリ・用途・媒体別の方針を分け、初期構想・文書分類・実画面確認・ガイドライン育成を既存workflowへ接続。固有文書は必要時に雛形から作り、kit更新で再生成しない

## v0.14.1 - 2026-11-03

### Distribution

- 配布用AGENTSに、タスク途中の進捗報告だけの停止を避け、タスクの区切りでは完了範囲と次の行動を示して停止できる規則を追加。既存適用先は通常state upgradeで受入可能

## v0.14.0 - 2026-10-28

### Distribution

- state upgradeの判断を受入時にも検証し、scanでpathごとの選択肢とownership復帰候補を表示。旧upstreamと完全一致するmanaged-merge / project-ownedは明示confirmでsafe-updateでき、ownershipを保持する
- manual-mergedでupstreamと完全一致する通常管理pathはkit-managedとなり、project-owned等の明示方針は保持する。ownershipの変更前後をCLI・履歴へ記録し、受入済みupstreamとの完全一致を条件にkit-managedへ戻す操作を追加。adoption replaceが仮のproject-ownedを引き継ぐ不具合を修正

## v0.13.0 - 2026-10-26

### Distribution

- developmentへセキュリティ確認ゲート、Cloudflare標準監査 / OSV依存検査のtooling profile、承認付き導入と結果検証、既存project向け追加経路を導入。Mantisは明示指示時の追加調査に限定
- Cloudflare報告の取込・再取込でも実際の監査完了時刻を保持し、古い証跡が新しい監査結果として扱われないよう修正
- 動的検証の案内を担当AIに応じて分岐。CodexにはCodex Cloud、Claude CodeにはClaudeのcloud sessionや専用VM・コンテナ・CIを候補として示し、安全条件確認・引継ぎ・結果確認の共通手順を追加

- 進行中projectのTechnology Profile選択をpreview付きCLIで追加し、通常のstate upgradeから文書・skillを受け入れる経路を追加。配置済みの追跡外profileも修復可能。stateありの旧feature適用とscanのprofile指定は新手順を案内して停止
- 未登録だが既存local contentがある新upstream pathを`manual-merged`で受け入れ、独自編集を保持できるようにした

## v0.12.0 - 2026-10-17

### Distribution

- 旧stateに人向け名称を保存したprojectでも、schema 1から2への移行時に初期slugを明示して更新できるよう修正。schema 2の既存identity変更は引き続き拒否

- captureに`learning`を追加し、作業中の知見記録とタスク・マイルストーン終了時の回収を明示
- internal/export knowledge feedbackを`docs/project-bootstrap-kit-feedback/`へ集約し、既存ファイルの参照を保つ手動移行を案内

## v0.11.0 - 2026-10-03

### Distribution

- 旧adopterのscanにslug指定を追加し、pending adoption planへpreview付きの判断表一括記入を提供
- development Modelへ `project-bootstrap-kit-upgrade` skillを追加し、逐次統合、plan保管、更新経路の判別と並行文書作業の順序を案内。指定外managed pathの安全検査は維持

## v0.10.1 - 2026-09-27

### Distribution

- development Modelのasset追加後も54件を期待していた公開回帰testを、現行manifestの56件と一致させた

## v0.10.0 - 2026-09-26

### Distribution

- `development`とpreview `task-workspace`のProject Model catalog / manifest / composition、4 AI surface初期化を追加
- `--project-name`を人向け名称、`--project-slug`を機械識別子へ分離し、developmentの任意`--product-name`とlegacy CLI明示拒否を追加
- BOOTSTRAP_STATE schema 2へProject Model identity / manifest digestを追加し、schema 1のmetadata-only plan / owner name確認 / stale検査 / `SKIP(SAME)` migrationを追加
- Technology Profileとupgrade featureをProject Model別にfail-closed判定し、task-workspaceへのdevelopment資産混入を防止
- 全Modelへkit MIT全文を`.project-bootstrap/licenses/project-bootstrap-kit-MIT.txt`として生成し、root licenseを維持
- 公開向けにdesign philosophy、Project Model選択、project lifecycle、3つの導入journey、FAQ、troubleshooting、support・language方針を追加し、exact pathのdocumentation preview検証を追加
- 軽量なIssue / PR / security受付、privacy-safe feedback preparation、public contributionのownership分類・3-way import plan・attribution・idempotency基盤を追加

## v0.9.0 - 2026-09-23

### Distribution

- knowledge feedback exportにsource evidenceとKit Target Mapを分離した再現性section、およびユーザー確認前の`pre-review`と確認後の`final`検査を追加
- フェーズ完了時にmapped session rootと既存referenceを尊重してsession archive、active root、resume promptを確認する配布規則と既存adopter向け補正featureを追加

## v0.8.3 - 2026-09-22

### Distribution

- legacy adopter state migrationのsnapshot再現値と実apply時刻を分離し、既存adoption historyを保持したまま実操作を記録するよう修正
- v0.8.2でsynthetic timestampが露出したschema 1 stateを、通常のstate upgrade planからhuman record、Technology Profile record、baselineとともに訂正する互換経路を追加

## v0.8.2 - 2026-09-21

### Distribution

- `BOOTSTRAP_STATE.json`がない旧adopterをupgrade scanで検出し、adoption metadataを復元してstate migration plan schema 2を自動生成する導線を追加
- upgrade scriptからmigration planのsafe-only、manual merge受入、complete applyへ進めるようCLIを統合

## v0.8.1 - 2026-09-21

### Distribution

- manual merge対象path自身の変更だけを許可してimmutable evidenceと他managed pathを検証し、`--accept-adoption-manual-merge`が仕様どおり受入できるよう修正

## v0.8.0 - 2026-09-21

### Distribution

- fresh initとmature adoptionへ機械可読なbootstrap stateとcontent-addressed upstream baselineを追加
- ADDのpath単位add/skip判断、existing専用検証、managed fingerprint、project外plan bundle、EXTRA要約を追加
- ownership別のU0/U1/L0/L1判定、3-way evidence、safe update、manual merge、accepted-deviation、deferred、ownership transitionを追加
- plan schema 2とstate schema 1を導入し、v0.7.0以前のplanは最新kitでの再生成へ移行

## v0.7.0 - 2026-09-21

### Distribution

- 既存ファイルを持つ未適用projectへ、同名fileを上書きせず`ADD / SKIP(SAME) / CONFLICT / EXTRA`をplan確認して導入する`--adopt-existing`を追加
- `--apply-safe-only`、file単位のkeep理由・replace確認、replace前backup、complete adoption前検証を追加し、非空targetへの`--force-overwrite`を拒否

## v0.6.1 - 2026-09-21

### Distribution

- 未適用、空フォルダ、空Gitリポジトリへのupgrade scanをfail-closedで拒否し、新規projectには`init-project.mjs`の利用を案内

## v0.6.0 - 2026-09-20

### Distribution

- 適用先の初回kit versionと全upgrade featureの現在状態をscanし、確認用planから依存順で一括適用する機能を追加
- stale plan拒否、dry-runとapply previewの不整合隔離、一時コピーpreflightにより、独自編集や古いhandler資産の意図しない上書きを抑止

## v0.5.0 - 2026-09-20

### Distribution

- 新規プロジェクトにルート `CHANGELOG.md` を展開し、意味のある変更を `Unreleased` へ継続記録する標準運用を追加
- リリース時にChangeLog、version正本、tag、release名を整合させる規則を `VERSIONING.md` と `DEVELOPMENT_GUIDELINE.md` へ追加
- 既存プロジェクトへChangeLog運用を安全に追加する `versioning` upgrade featureを更新
- 明示承認後の Git commit に、日本語で目的、理由、変更内容、確認内容を残す品質要件を追加
- 既存プロジェクトにコミットの承認境界とメッセージ規約を追加する `git-commit-guidance` upgrade featureを追加
- 計画開発と運用中の後続作業を Epic / MNT / OPS / ADVへ振り分ける標準規約を追加
- 利用者による明示起動とAIによる自動判定の両方に対応する `maintenance-work`、`operations-work`、`experience-advisory` skillを追加
- MNT / OPS / ADVの索引・件別記録・成果物正本の配置を `docs/WORK/` に追加
- 既存プロジェクトへ一括導入する `work-line-routing` upgrade featureを追加

## v0.4.1 - 2026-09-13

## v0.4.0 - 2026-09-13

## v0.3.0 - 2026-09-12

## v0.2.0 - 2026-09-12

## v0.1.0 - 2026-04-05
