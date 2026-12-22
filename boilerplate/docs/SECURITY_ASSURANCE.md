# セキュリティ確認

コード監査はCloudflare security-audit-skill、依存関係の既知脆弱性はOSV-Scannerで確認する。Mantisは利用者が明示的に選んだ追加調査に限り、通常の処理では導入を促さない。報告窓口を示すSECURITY.mdとは役割が異なる。

## 別環境でのソース監査

計画側と監査側の Git コミット、対象ファイルの相対パス一覧、各ファイルの内容を照合する。静的監査では、この3点が一致すれば絶対パスが異なっても受理できる。監査開始時に security-gate の preflight で照合記録を作り、原本にひもづける。実行権限や OS 固有の動作を確認する場合は、その環境での検証記録を別に扱う。

## 試験前に証拠の取得時期を確認する

責任者と各条件を棚卸しし、最初に取得できる段階と、証拠が必要になる段階を SECURITY_ASSURANCE.json の任意の `evidenceStages` に登録する。順序は planning（計画時）、test（試験中）、real-data（実データ利用中）、release（公開時）。試験を開始する条件は planning、試験結果を公開前に確認する条件は release とする。各段階での条件確認と、試験・実データ利用・公開の承認を個別に記録する。

```json
"evidenceStages": [
  { "condition": "合成データの準備", "availableAt": "planning", "requiredAt": "planning" },
  { "condition": "試験の実施記録", "availableAt": "test", "requiredAt": "release" }
]
```

2件目を planning で必須にすると、計画作成時に2番目の条件を報告して停止する。責任者が証拠の取得方法や試験範囲、判定時期を見直す。未登録の条件や同一段階内の順序は自動判定できない。矛盾の解消や READY で検査の免除・承認を自動付与しない。

## 実施時期

| 時期 | 確認 |
| --- | --- |
| 新規開始 | 標準tooling profile、外部tool、owner、保存先、予算、実行capabilityの準備 |
| 認証・認可、tenant、入力、file / command、webhook、AI tool権限の変更 | 関連経路と設定を含むCloudflare監査。依存変更があればOSVも実行 |
| 依存・lockfile変更 | OSV検査と公開範囲への影響判断 |
| milestone / phase受入 | 未実施、未検証、古い結果と残riskの棚卸し |
| 初回公開・一般配布 | 対象全体のコード監査と依存検査。secret・private情報、公開履歴、license、実artifactも別途確認 |
| 通常release / deploy | 全体baselineと今回差分、依存情報の鮮度、artifact・設定との一致 |
| 公開後CVE・incident・権限変更 | 影響をOPS / MNTで再評価 |

## 準備と導入

共通`security-gate` skillは外部toolがなくても不足を案内できる。tooling profile `security-audit-cloudflare`と`security-dependencies-osv`の選択は任意のままで、未選択なら既存のprofile追加・state登録→scan→plan受入を使う。profile配置と外部toolのinstallを混同しない。

不足時は、固定版・取得先・変更先・差分・実行範囲・network送信情報・費用上限・private出力先・戻し方を提示する。承認を得た後、エージェントが導入・実体確認・監査・結果検証へ進める。範囲が同じ既存承認は再確認しない。保留や失敗は未実施のまま残す。無関係な設計作業を止めず、必要な受入・公開判断は保留する。

init / upgrade applyから外部取得や有料監査を起動しない。global skill、MCP、system package managerを暗黙変更しない。Cloudflareの実行には独立agentと必要に応じたOS隔離が要る。skillを置いただけでは実行可能としない。

## 実行による再現確認

コードを動かす必要がある場合は、利用中のAIと実際の実行場所に合わせて環境を提示する。projectで受入済みの隔離環境を優先し、なければCodexではCodex Cloud、Claude CodeではClaudeのcloud sessionを候補として確認する。Claude側で利用できない場合は専用VM・コンテナ・CIを比較する。別のAIを使う場合も実行能力で判断し、Codexへの切替や別契約を標準要件にしない。

Cloudやローカルsandboxを使えるだけでは安全確認済みにならない。対象の通信・書込み・credential分離・資源上限を自己診断し、成功後だけダミーデータで再現と修正対照を確認する。環境・費用・持込情報・承認を照合してから進め、未確認は未検証として残す。詳細は利用中の`security-gate` skillの`references/execution-environments.md`を読む。環境の自動作成機能ではなく、agentによる案内・準備・引継ぎの手順である。

## project policyと結果

`docs/SECURITY_ASSURANCE.json`はproject固有の方針。ownerを設定し、初期推奨値の全体baseline 30日・依存情報24時間、監査900秒・32agent以内をriskと実際のprovider要件に照らしてreviewする。Cloudflareの検証・critic予約を削らない。費用上限と実際の実行権限も監査計画で示す。生のreportは原則repository外のアクセスを限定した場所へ保存する。

両検査の実施状態を分け、未実施・中断・不正JSON・DB不足・scope不足を「0件」にしない。Cloudflare confirmed high / criticalとOSVのhigh / critical該当はBLOCKED、medium以下と不明severityはREVIEW_REQUIRED。必要な境界の未検証も解消まで止める。自動の例外受容・finding却下は行わない。ownerが理由・代替策・期限を示した明示的な受容は、対象resultとfindingへ束縛して記録できる。high / criticalと未確認境界、実行・coverage失敗はこの操作で免除しない。

READYは現在のscopeに対応する証跡が揃う状態。脆弱性不存在や公開承認の保証ではない。code・依存・設定・artifact変更で古い結果を再評価し、差分監査を全体baselineと扱わない。公開操作・CI強制は別の仕組みと判断になる。

## 監査単位の対象外と非該当

ファイルの一致だけでは各境界の検証状況は分からない。責任者は計画前に監査範囲を確認し、必要に応じて SECURITY_ASSURANCE.json の `requiredCoverageIds`（必須）と `outOfScopeIds`（明示的な計画外）に台帳の coverage_id を文字列配列で指定する。重複指定は不可。未指定なら両方とも空として扱う。全体監査で取り込んだ原本にも対象外があれば件数を表示する。

| 台帳と計画 | 判定 |
| --- | --- |
| 必須単位の欠落、未確認の必須項目、検証すべき境界が残る | BLOCKED。再監査で解消する |
| 限定監査などで計画前に対象外とし、責任者がその理由を確認 | その除外だけでは停止しない。限定監査で公開用の全体監査は代替できない |
| 非該当 | 適用条件が成立しない理由を確認する。検証済みに加えない |
| 計画外と確認できない、判断の欠落・重複・失効、旧結果で内訳不明 | REVIEW_REQUIRED。既存の停止理由があれば BLOCKED を優先する |

責任者は台帳の unresolved と計画を照合し、判断者、根拠、対象単位、期限を原本と分けて非公開で記録する。判断の効力は当該計画と結果に限る。範囲、ソース、適用条件が変わった場合や再利用時は再確認する。判断内容の妥当性と記録者の本人確認は責任者が担う。具体的な形式は security-gate の references/commands.md を参照。

## 候補版を固定した監査と後続記録

候補のコミットと作業領域を固定し、計画・原本・受領記録・責任者判断は対象外の非公開領域へ別々に保存する。後続の記録を加えた版を配備する場合は新計画を作り、security-gate の diagnose で旧計画と比べる。旧計画に任意指定した diagnosticPaths は分類の参考に限る。

- 責任者が事前に指定した記録への追記だけで、履歴・原本・差分、ビルド入力と配布物の対応から無影響を確認できる場合に限り、元の証跡を参照した限定再評価を提案できる。根拠を別記録に残す。通常の gate と再利用条件は維持する。
- 画面に埋め込む文書、生成物、エージェント指示、配備設定、監査規則は影響を調べる。変更が混在する場合や権限・依存・追跡範囲が不明な場合は通常の再確認を行う。同じコミットでも生成物が異なれば作業領域を確認する。
- 依存DBだけの更新でも新しい依存検査の日時とDB取得日時を確認する。コード監査の終了日時は延長しない。旧判断は参照に限り、新計画に対して責任者が改めて判断する。診断は署名・本人確認、未検証事項の解消、動的検証や公開承認を代行しない。
