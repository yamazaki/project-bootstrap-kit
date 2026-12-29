# SPEC 009: Security Assurance Contract

- Date: 2026-10-25
- Status: Accepted for implementation; live audit acceptance remains pending

developmentにはsecurity-gate、SECURITY_ASSURANCE文書・JSON方針を配布する。Cloudflareが標準コード監査、OSVが依存関係検査。Mantisを標準の不足一覧やinstall案内に含めず、利用者の明示指示時だけ導入・実行計画を作る。

tooling固有pinとadapterは2つのTechnology Profileで配布し、profile任意選択・EPIC-7のstate追加契約を維持する。新規・既存projectともprofile配置と外部tool導入を分離する。init / upgrade handlerはnetwork・有料監査・Git書込を行わない。

共通実行契約の正本は配布する`security-gate/scripts/security-lib.mjs`と`providers.mjs`、操作手順はskillの`references/commands.md`。schemaVersion 1のplan / resultをcanonical SHA-256で結び付け、source、policy、adapterが変わればplanはstale。digestは人の承認や実施者を証明しない。actual human authorizationは呼出側のagent / trusted workflowで確認する。

planは対象、surface、trigger、scope、外部private出力先、network、入力hash、policy・provider pin・capability・有限予算を持つ。導入時は具体planをpreviewし、承認後に不足分だけ固定originから取得してhash / sizeを検証する。既存衝突・symlink・特殊file・途中配置を拒否し、勝手な更新やglobal変更をしない。導入成功は実監査の完了ではない。

Cloudflareのcomplete standard/deep report一式と一致するsource_ref・scope、独立agent、必要sandbox条件、両上流validatorを確認する。metadataの`completed_at`には実際の監査完了ISO時刻を記録し、取込・再取込で更新せずresultの`completedAt`へ引き継ぐ。欠落・不正・許容時計差（1分）を超える未来時刻は拒否する。deferred / dangling candidateはcoverage不足とする。OSVは固定binary、全package JSON、source一覧、exit code、DB情報を確認し、0件と対象なし・未対応・API errorを分ける。実行errorのraw情報はprivateに保持する。

両roleの結果を別々に保持し、必須不足・高重大度・必要境界の未確認・証跡不正・古さはBLOCKED、残る所見はREVIEW_REQUIREDとする。READYは証跡の条件を満たす状態であり公開承認ではない。release triggerでは対象全体のbaselineを要求し、scoped audit単独ではREADYにしない。owner reviewによる期限付きのlow/medium等の受容は対象result / findingへ束縛し、high/criticalと未確認境界は自動waiveしない。

runtime tool・raw report・DBはbootstrap baselineに含めない。adapterとpinは通常stateで追跡する。公開exportにはkitのコード・手順・pinだけを含め、利用projectのreport・承認・credentialは含めない。実装の回帰はstubと固定fixture、実tool・独立agentによる監査受入は別に記録し、未実施を完了扱いにしない。

## 実行環境に応じた案内（2026-10-26）

動的検証が必要な場合、共通skillは現在の担当AIと実行場所、利用者の指定、projectで受入済みの隔離環境に応じて候補を示す。既存環境を優先し、なければCodexではCodex Cloud、Claude CodeではClaudeのcloud sessionを候補として確認する。Claudeの契約・組織権限・必要な隔離能力が不足する場合は専用VM・コンテナ・CIを案内する。その他AIも実際のcapabilityで判断し、他社製品への切替を必須化しない。`both`や配置pathだけで担当AI・Cloud利用権を断定しない。

配布手順の正本は`security-gate/references/execution-environments.md`。これはagentによる提案・preflight・引継ぎの契約で、Cloudの自動作成APIや汎用runnerを追加するものではない。plan/result/policyのschemaは変更しない。Cloud設定・built-in sandbox・capability booleanだけでは対象の隔離を証明できず、対象へのOS制限と自己診断を必要とする。Claude実機の動的確認は未受入と明示し、Codexでの固定fixture成功を他環境へ一般化しない。

引継ぎではsource path/mode/hash一覧、scope、候補、provider、承認、予算、実行先の制限と結果を結び付ける。移動先で必要に応じて再planし、元planとの対応を記録する。生の動的結果は完全監査reportの代わりに取込まず、担当監査へ戻して現行のfull workflowと両validatorを満たす。条件不足は`needs_validation`を保持し、既定sandboxや組織の制限を緩めて解決しない。

## 別環境からの受領と再利用

事前照合は preflight で相対範囲、除外、内容識別、対象位置の digest、固定版、能力、予算に限定する。別環境での静的監査では、監査側の source-identity.json と原本の source_identity_digest、target、source_ref、scope_paths を照合する。両側の Git HEAD・対象相対パス集合・各ファイルの内容が一致すれば絶対位置・権限・scope 順序の差を許容し、順序差を結果に残す。範囲の追加・欠落、動的実行、同一性不明には適用しない。承認・固定版確認後に不受理となった報告は計画別の cloudflare-rejection として追記保存し、実行申告・両 validator・不一致理由を分ける。gate は明示された同一計画の診断と受理結果を排他に扱い、未提出・診断のみ・検証待ちは BLOCKED とする。原本を修正して整合させない。

方針の evidenceStages は planning、test、real-data、release の順で availableAt が requiredAt より後の条件を計画時に差し戻す。承認は各操作で独立。OSV 再利用時は新旧の入力一覧・実内容、通信方式、offline DB 内容・取得日時、結果と DB の鮮度を確認し、不明時は再検査する。再利用で日時を変更しない。

## 監査単位と除外判断

Cloudflare 取込時に原本台帳の covered、candidate、out_of_scope、not_applicable、その他を別集計する。全件除外は受理不可。計画の requiredCoverageIds が未確認、または責任者が必須・境界未確認と判断した場合は BLOCKED。対象外には outOfScopeIds との一致、非該当には適用条件の確認が必要。両方とも owner・理由・期限・単位 ID を計画と結果の digest に束縛し、情報不足は REVIEW_REQUIRED とする。既存の停止条件を維持する。個別判断は非公開の decisions に置く。再利用時に元台帳の digest と集計を再検証し、判断は引き継がない。旧結果の内訳は null とし、再取込まで再利用しない。

## 証跡の差分診断

diagnose は有効な現計画と整合性確認済みの旧計画を読み、版・対象・設定・規則・依存入力・DBの変化を併記する。非公開計画の sourceEntries は snapshot の相対パス・mode・hash で、整形済み計画が16 MiBを超える場合は省略する。旧明細がない場合は内訳不明。用途は旧方針の diagnosticPaths による完全一致の参考分類で、無影響の推定や自動免除に使わない。

新旧の証跡は同一時点で個別評価し、共有出力を固定語彙・件数・真偽・不明に限る。旧計画は当時の作業領域の有効性を保証しない。診断は書込み・日時更新・承認移植・合否判定を行わない。現計画の gate と reuse の要件は維持する。

## コード監査の予算と実績

新計画は auditBudget に対象規模、実効上限、見積もりと個別の費用承認額を固定する。standard / deep 全体監査のみ codeAuditMaxSeconds を優先し、既定・限定範囲・OSV は maxSeconds。回数は maxAgentInvocations、追加費用は maxAdditionalCostYen（既定0円）以下の個別承認額が上限。明示的な承認の確認は担当者の責務。実行中に各上限を監視し、超過時は未完了とする。

見積もりなしの新計画はコード監査を受理しない。別環境では両 preflight の予算一致と実行側の計画識別を求める。原本の経過秒、送信ごとの結果と再試行区分、追加費用を独立に検査する。変更時は新計画・再承認・再照合が必要。旧計画は従前の時間・回数を維持する。audit-stats は結果・不受理記録から規模・予算別に集計し、不明値を補完しない。個別の指摘やパスを出力せず、合否や旧証跡を変更しない。

## コード監査の開始と計測

新規計画は auditRunVersion 1。準備と OSV は従来どおり。コード監査では初回送信前に start-audit で依頼コミット、計画・事前照合、対象範囲と除外、固定ツール、方針、見積もり、承認と能力確認の参照を照合する。親が観測した根拠と権限の確認が必要。担当はこのコマンドから自動起動しない。

実行側が source-identity.json、audit-ticket.json、audit-run.json を保存する。実行票は依頼側の事前照合、実行側の対象内容・計画・事前照合と承認記録を結び付ける。親は試行ごとに予約・送信・終了を記録し、終了処理を含む残予算を確認する。担当分離の最低条件として親以外の異なる成功セッションを2つ確認し、実際の独立性は親の記録で別途判断する。

開始から最後の形式検査と再照合までを同一プロセスの単調時計と UTC で計測する。秒に切り上げた申告との差と時計間の差は最大1秒。丸め前のどちらかが上限を超えれば停止する。申告と計測の不一致、上限超過、欠測を分け、再起動や中断を完了として受理しない。

提出前の check-cloudflare と import-cloudflare は共通の検査を行う。親が別途管理する実行記録の digest、実行票、元の報告書、試行と費用、最終の事前照合を確認する。別環境では静的監査に限って実行側と受領側の各計画を許容する。提出前検査は受理結果・不受理記録を作らない。旧計画に新項目を補わず、新しい契約への結果の再利用は拒否する。実行票・親の記録・出力は非公開。

## 静的監査の依頼と受領

auditRunVersion 1 の任意の役割対は receive-static と execute-static。後者は受領側 preflight から範囲、見積もりと依頼識別値を取り込み、自側で対象と方針を再計算する。初回送信前と受領時に同じ依頼との対応を検査する。実行側に担当分離と認識、双方に固定ツールを要求する。実行側は提出前検査、受領側は別計画の静的原本の取込を担う。役割間でコード結果を再利用しない。

明示的な静的観測を伴う finish では完了時に限り親が metadata を排他的に生成できる。実測と承認の根拠は従来どおり。readiness、gate の補助表示、diagnose の差分理由は承認や例外判断を代行しない。

## 外部受領の開始前診断と判断の期限

外部静的監査の実行側は --intent external-static を明示する。readiness は依頼票待ち・役割・依頼の一致・対象・共通条件を確認し、外部向けの準備完了と権限を分離する。受領側の票は集約値だけなのでクロス環境の内訳不明を許容し、各側の明細から得たローカル差分と区別する。中断時は最終確認の残工程と停止理由を保持する。旧原本に追記しない。

指摘受容は作成・評価とも owner が方針と一致し、現在より後かつ結果完了から当該検査の最大有効期間以内に限る。根拠となる検査を超えて判断を有効にしないため、コードは baselineMaxAgeHours、依存は dependencyMaxAgeHours を使う。DB 鮮度と重大度の条件は独立に維持する。除外は従来どおりコード結果の完了起算。判断は計画・結果に固定し再利用しない。

## コード監査の受付と進捗

自然文の受付は共通skillで行う。目的・受領担当・権限を区別し、今回の明示的な分担または確認済みの依頼票があれば再質問しない。不明時に一度確認し、未回答・票待ち・不一致では起動しない。事前確認と見積もりのみの依頼は回答で終了する。従来の明示的な単独処理と自動処理を維持する。

新規の不受理記録は reportedStatus に担当側の申告を固定語彙で残す。既存の execution は確認状態を維持する。gate の assessment.progress は reported、intake、overall を分離し、handoffIssues では依頼・対象・見積もりの該当理由を併記する。旧記録の申告不明は unknown。補助表示から承認や正式受領を生成しない。

## 事前依頼のない外部資料

review-external は実行権限を作らず、現在の比較用計画、原本バイト、開発担当の確認記録を結合する。提供確認・取得経路・実施者・独立性の根拠と別途確認した原本照合値を必須とする。形式上の入力と人による真正性確認を区別する。未確認事項は補わない。正式資料の受理は provider の成功を生成しない。既存の事前依頼がある案件の不一致を救済する経路には使わない。

gate は対象の全資料を明示入力し、未受理、鮮度、対象・範囲不足、未解決指摘を追加停止条件とする。指摘は原本識別子を維持し、過去の判断は継承しない。対象と証跡の変更時は旧記録を残して再評価する。外部試験と公開は個別に判定し、依存しない作業の進捗をWBSで維持する。

## 事後受領型の必須コード監査判定

事前依頼のない全体静的監査では、現在の比較計画に結び付く受理記録と期限付き責任者判断を external-audit で指定できる。事前計画型の結果や却下記録との併用、既存の受領・実行ロールへの適用は不可。元の報告・明細・独立性・実行実績・検証記録・台帳・解消証跡を再照合する。事前予算を再構成せず実績を現行上限と照合する。元の完了日時から鮮度を測る。オーナー判断は原本・照合記録・対象計画を含む受理記録に束縛し、受理後から鮮度上限までに限る。真正性と証跡の意味は責任者と受領者が確認する。

v0.29.0 から、全体静的監査で事前指定済みの非必須 out_of_scope だけを個別に評価する。非公開 --decisions の external_coverage は計画と受領票の integrity、単位、責任者、理由、確認証跡、後続工程、境界確認済み、outside_plan を必須とする。受理以降かつ採用判断以前に判断し、現在有効で原監査の鮮度を超えないこと。採用未提出の診断でも現在までの範囲判断を検査する。全件除外、重複、未知、判断不足は停止。事前型の判断は代用不可。後続工程の完了は別途確認する。

原本の candidate にある単数・複数の ID を維持し、必要時に external_links で計画・受領票・単位別に全 ID と対応根拠を結合する。単数は集合に含め、原本の配列は集合一致とする。candidate があれば全未解決 ID の対応を要求する。対応根拠の意味は受領者が検査する。

静的確認対象は全件 covered または解消証跡付きの candidate を要求し、必須範囲漏れ、未解決・未知の差異、資料の不足は BLOCKED。全差分の独立確認と回帰証跡による補完は末尾の条件に従う。外部資料の充足は Cloudflare 結果を生成せず、OSVや補足資料の停止理由を解除しない。READY は試験実行・公開許可を与えない。

### 外部資料の採用前診断

inspect-external は受理記録の再現と採用時の証跡検査を共有し、判断未提出を許容して不足を返す。実測秒数は欠測・形式不正・超過・範囲内を区別。実在する判断は期限と結合を検査する。補足資料は個別の状態と停止理由を残す。runtimeOnly は受理記録に対応する実測必須の項目集合と全未解決IDが一致し、影響・根拠があり、当該項目由来の未解決・台帳候補、従来経路未提出と採用前の判断待ち以外に停止理由がない場合に限る。診断は保存・合否変更・権限付与を行わない。

## 対象経路の検査（v0.27.1）

承認済みの実体ルートと検査中に変化しないツリーを前提に、共通 snapshot は部分指定の各要素を列挙前に確認する。全体・部分とも計画・再照合・実行で対象経路のリンクや判別不能時に停止し、実パスをエラーに含めない。除外・明細・照合方式は維持する。連携前の選択・変換、独自閲覧、同時差替えやマウントの制御は実行側の権限・隔離で担う。

## 実行中の任意照会と送受信練習

v0.28.0 以降、親の非公開 JSONL で progress 単独に同期応答する。受理済み end の件数、未終了 ID、最後の send / end 受理からの単調時計の経過ミリ秒（未受理なら null）に限る。照会は予算・期限・証跡を変更しない。終了件数は成功数とは独立。rehearse-audit は同じ送受信を2試行・120秒・0円で練習し、全応答を rehearsal と明示する。正式票・実績・受領用 digest は発行せず、実行・独立性・完了の証明に使えない。

## 事後受領の差分補完（v0.30.0）

旧 Git 全件と原本明細、現行 Git 全件と固定 snapshot の内容、祖先関係と実行ビットを確認する。既存変更、旧版にない追跡追加、旧明細に由来がある管理外生成物の内容変更を一意に列挙する。追加のみ、同一コミットの生成物のみも対象。削除・改名・モード変更、原本欠落、追跡区分変更、不明な由来・配布影響は停止。旧形式の補完は管理対象の内容変更だけに限る。

新形式は計画・原本・旧明細・全差分に結合した独立確認と回帰結果で、未変更の影響先を含む対象の一致を求める。生成物は入力ハッシュ、条件、出力ハッシュ、配布判断、配布先または非配布の根拠を照合する。受領者が真正性・網羅性・意味を検査し、影響を限定できなければ全体を再確認する。差分由来の停止だけを解除し、監査期限、未解決事項、必須範囲、依存検査、責任者判断、試験と公開の許可を維持する。
