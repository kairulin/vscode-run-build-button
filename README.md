# Run Build Button

在 VS Code 狀態列提供一個「Run Build」按鈕，  
一鍵執行目前專案的 build 指令，適合前端開發流程。

## Features

- 狀態列一鍵執行 build
- 自動偵測 npm / pnpm / yarn
- 只在 workspace 有 package.json 時顯示
- build 執行中可顯示 Stop
- build 結束自動切回 Run

## Extension Settings

此 extension 提供以下設定：

- `runBuildButton.script`  
  要執行的 npm script（預設：`build`）

- `runBuildButton.packageManager`  
  使用的套件管理器（`auto` / `npm` / `pnpm` / `yarn`）

- `runBuildButton.args`  
  傳給 script 的額外參數陣列

## Usage

1. 用 VS Code 開啟含有 `package.json` 的專案
2. 右下角狀態列會出現 ▶ Run Build
3. 點擊即可執行 build

---

Made for personal and team productivity.