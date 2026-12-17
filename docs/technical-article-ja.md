# TypeScriptの型クイズの正答をCompiler APIで検証する

## はじめに

TypeScriptの型を問うクイズでは、問題文だけでなく正答の維持も課題になります。問題を増やした後に型の解釈を間違えていたり、コンパイラのバージョン更新で推論結果の表記が変わったりすると、誤った選択肢を正解として表示しかねません。

[Type Duel](https://github.com/tonbiattack/type-duel)は、型の代入可否、推論結果、エラー原因を問うブラウザーゲームです。この記事では、問題データをどのように作り、TypeScript Compiler APIで何を検証しているかを説明します。ゲームの状態遷移と学習記録の保存についても、検証できる範囲と限界を整理します。

参照する実装はコミット[`88320228167e22d27d05c42479cbc0d21201bc86`](https://github.com/tonbiattack/type-duel/tree/88320228167e22d27d05c42479cbc0d21201bc86)です。実装や問題数は更新される可能性があります。

## 問題データとブラウザーの責務を分ける

アプリはReact 19、TypeScript 6、Vite 8を使った静的SPAです。問題と進行ロジックをブラウザーに配布し、学習記録はlocalStorageに保存します。コンパイラによる問題の照合はプレイ中ではなく、Vitestを使った開発時・CIのテストで行います。[依存関係](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/package.json#L7-L45)でバージョンを確認できます。これらの技術を選んだ経緯までは確認できていません。

```mermaid
flowchart LR
  Questions[問題データ] --> UI[Reactの画面]
  Questions --> Validation[スキーマ検証]
  Questions --> Compiler[Compiler APIによるテスト]
  UI --> Game[ゲーム状態の遷移]
  UI --> Storage[localStorageの学習記録]
  CI[GitHub Actions] --> Validation
  CI --> Compiler
```

問題は[判別可能なunion](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/src/types/question.ts#L134-L171)で表し、`mode`に応じた情報を持たせています。Duelは代入可否、Inferは推論される型、Detectiveは診断コードを扱います。画面側は共通の選択肢と正答IDを使って採点し、問題の種類ごとの技術的な確認はテストに分けています。

## テスト用の仮想ファイルをコンパイラに渡す

問題はTypeScriptのコード断片として保存します。例えば次の例は、文字列リテラルのunionから`string`への代入を問うものです。

```typescript
type A = "hello" | "world";
type B = string;
declare const value: A;
const result: B = value;
```

[検証処理](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/tests/questions.test.ts#L22-L108)は`question.ts`という仮想ファイルを用意し、`createCompilerHost`の読み取りを差し替えて問題コードを返します。その上で`createProgram`と`getPreEmitDiagnostics`を使い、対象ファイルに紐づく診断を集めます。問題自体をディスクへ書き出す必要はありませんが、標準ライブラリなどの読み込みは元のホストに委ねています。

検証条件には`strict`、`strictNullChecks`、`noEmit`を指定しています。一方、`exactOptionalPropertyTypes`と`noUncheckedIndexedAccess`は無効です。そのため、ここでの正答は固定された設定とインストールされたTypeScriptのバージョンにおける結果です。読者のプロジェクトで同じ結果になるとは限りません。

テストは問題を3種類に分けて、コンパイラの結果と次のように照合します。ただし、参照コミットではInferとDetectiveの通常問題を対象にしており、Advancedの問題はこのコンパイラ照合に含まれていません。

| モード | テストすること |
| --- | --- |
| Duel | 対象ファイルに診断がないかを代入可能とみなし、保存した正答と比較する |
| Infer | `value`という変数の型を`checker.typeToString`で取得し、期待する文字列と完全一致させる。コードに診断がないことも別に確認する |
| Detective | 診断コードの一覧に期待するコードが含まれるか確認する。修正例がある場合は診断がないことも確認する |

Duelは「対象ファイルに診断がない」ことを判定しているため、想定外の別の診断でも不正解側になります。Detectiveのテストは期待コードの存在を確認しますが、追加の診断がないことまでは要求しません。Inferの文字列一致は変更を検出しやすい反面、型の意味が同じでも表記が変わればテストが失敗し得ます。

[問題集のエントリポイント](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/src/data/questions/index.ts#L18-L54)は通常の`inferQuestions`・`detectiveQuestions`と、Advancedを含む`allInferQuestions`・`allDetectiveQuestions`を別に公開しています。[Compiler APIテスト](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/tests/questions.test.ts#L205-L258)が参照するのは前者です。DuelはAdvancedを含む`duelQuestions`を参照します。問題データの定義数を数えると、Duel 107問と通常のInfer 64問・Detective 80問が照合対象で、AdvancedのInfer 27問・Detective 23問は対象外です。READMEには全301問を検証するとありますが、このコミットの実装では一致しません。公開前にテスト対象を広げるか、説明を修正する必要があります。

また、コンパイラが診断コードを返したことと、問題文・誤答・日本語の解説が適切であることは別です。テストだけで教材の正しさをすべて証明できるわけではありません。問題追加やTypeScript更新時には、診断の内容と解説を人が確認する必要があります。

## 選択肢の生成と検証を分ける

InferとDetectiveでは、正解ラベルと3つの誤答から選択肢を作ります。[ヘルパー](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/src/data/questions/shared.ts#L91-L125)は問題IDを種に並びを決定し、並べ替え後に正解ラベルを探して`answer`に選択肢IDを設定します。

```typescript
const labels = [input.expectedType, ...input.distractors];
const shuffled = deterministicShuffle(labels, input.id);
const choices = shuffled.map((label, index) => ({
  id: `choice-${index + 1}`,
  label,
}));
const answerChoice = choices.find((choice) => choice.label === input.expectedType);
```

正解の位置を問題作成者が手で更新しなくて済み、同じIDと入力なら並びも再現できます。一方、正解位置はプレイごとには変わりません。IDを変更すれば並びが変わる可能性があり、学習記録も問題IDをキーにしているため、既存IDは慎重に扱う必要があります。

さらに[バリデーション](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/src/lib/validate.ts#L45-L182)で、選択肢数、IDやラベルの重複、正答IDの存在、解説の空欄などを確認します。型定義だけでは、ラベルの重複や文字列が空かどうかまでは表しきれません。[スキーマテスト](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/tests/schema.test.ts#L111-L190)では問題集全体のIDや正解位置の分布も確認しています。これらも解説の内容や難易度の妥当性そのものを判断するものではありません。

## 時間切れと二重回答を状態遷移で扱う

[ゲームロジック](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/src/lib/game.ts#L323-L424)はReactから分離し、状態と入力から次の状態を返します。`answer`は回答待ち以外なら元の状態を返すため、同じ問題に二度回答しても結果を追加しません。残り時間が0以下のときは選択を無視して時間切れとして採点します。

```typescript
if (state.phase !== "answering") {
  return state;
}
const timedOut = state.timeLimitEnabled && state.remainingMs <= 0;
const correct = !timedOut && choiceId !== null && choiceId === question.answer;
```

時間の扱いはプレイ形式で異なります。通常の10問チャレンジでは回答待ちの時間切れを不正解として採点します。タイムアタックでは全体の残り時間が0になると終了し、未回答の問題は採点しません。復習には制限時間を設けていません。[テスト](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/tests/game.test.ts#L154-L240)では二重回答と時間切れなどをUIを介さず確認しています。

タイマーそのものは[React側](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/src/App.tsx#L241-L272)が`performance.now()`で前回との差分を計算し、状態遷移に渡します。純粋な状態遷移をテストしやすくする一方、実際のイベント配送、画面操作、端末ごとの動作は別の確認が必要です。

## 保存に失敗してもプレイを続ける

学習記録は[localStorageの読み書き](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/src/lib/storage.ts#L134-L207)に分けています。JSONが壊れている場合やスキーマバージョンが異なる場合は空の進捗を使い、一部の問題記録が不正ならその項目を読み捨てます。保存に失敗した場合は`false`を返し、呼び出し側はプレイを続けます。

この設計では、保存領域を利用できない環境でも問題を解けます。一方、保存失敗時には学習記録が残る保証はありません。別端末への同期もなく、ブラウザーのデータ削除によって記録が失われます。[保存のテスト](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/tests/storage.test.ts#L71-L148)では不正なJSONや部分的に壊れた記録を、[書き込みのテスト](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/tests/storage.test.ts#L153-L197)では例外を起こす代替実装を使って確認しています。

## 検証範囲と今後の確認

[CI](https://github.com/tonbiattack/type-duel/blob/88320228167e22d27d05c42479cbc0d21201bc86/.github/workflows/ci.yml#L18-L48)はNode.js 22で依存関係をインストールし、整形、型チェック、Lint、テスト、ビルドを実行します。記事作成時は問題・スキーマ・ゲーム・保存の4テストファイルを実行し、431件が成功しました。この結果には前述のAdvanced問題のコンパイラ照合は含まれません。

[PR #17](https://github.com/tonbiattack/type-duel/pull/17)には拡張時のテストとChromiumでの確認結果が記録されています。これはその時点の記録であり、すべての端末・ブラウザーを確認した結果ではありません。

問題の誤りを人が手作業だけで確認する方法に比べ、Compiler APIのテストは設定を固定した繰り返しの照合に向いています。その代わり、コンパイラのバージョンと出力表記への依存が増え、問題ごとに解析するコストもかかります。テスト時間やプレイ時の性能はこの記事では比較測定していません。

## まとめ

Type Duelでは、問題の構造、コンパイラによる判定、ゲームの状態遷移を別々に検証しています。固定設定のCompiler APIでDuel全問とInfer・Detectiveの通常問題の正答や診断を照合し、選択肢の重複や二重回答は別のテストで確認します。

ただし、自動検証で分かるのはコードと期待値の対応までです。解説の分かりやすさ、誤答の妥当性、別のTypeScript設定や実際のブラウザーでの体験は、人によるレビューと追加の確認が必要です。
